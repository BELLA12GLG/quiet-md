use crate::session::{Kind, Session};
use crate::utf16::{len16, to8, to16};
use serde_json::{Value, json};

const FIXTURE: &str = include_str!("../../core/tests/fixtures/all-blocks.xml");

#[test]
fn offsets_round_trip_through_utf16() {
    // ASCII, Chinese (3 bytes, 1 unit), emoji (4 bytes, 2 units), U+FFFC (3 bytes, 1 unit), a ZWJ sequence.
    let s = "a中😀\u{fffc}b👩‍💻";
    assert_eq!(len16(s), 1 + 1 + 2 + 1 + 1 + 5);
    let bytes: Vec<usize> = s.char_indices().map(|(i, _)| i).chain([s.len()]).collect();
    for &b in &bytes { assert_eq!(to8(s, to16(s, b)), b, "byte {b}"); }
    assert_eq!(to16(s, 1), 1);
    assert_eq!(to16(s, 4), 2);
    assert_eq!(to16(s, 8), 4);
    assert_eq!(to16(s, 11), 5);
    // Inside a character: its start.
    assert_eq!(to16(s, 2), 1);
    assert_eq!(to16(s, 6), 2);
    // Between an emoji's two surrogates: the emoji's start.
    assert_eq!(to8(s, 3), 4);
    assert_eq!(to8(s, 99), s.len());
    assert_eq!(to16(s, 99), len16(s));
    assert_eq!(to8("", 3), 0);
}

fn open(x: &str) -> Session { Session::open(x.as_bytes(), Kind::Xml, "t").unwrap() }
fn run(s: &mut Session, op: Value) -> Value { s.exec(&op).unwrap_or_else(|e| panic!("{op}: {e}")) }
fn text(s: &Session, id: u64) -> String { s.block(id)["spans"].as_array().unwrap().iter().map(|sp| sp["text"].as_str().unwrap().to_string()).collect() }

#[test]
fn fixture_round_trips_byte_for_byte() {
    let mut s = open(FIXTURE);
    assert_eq!(s.serialize(), FIXTURE);
    // Every block renders.
    let mut n = 0;
    fn walk(s: &Session, ids: &[u64], n: &mut usize) {
        for &id in ids {
            let b = s.block(id);
            assert!(b.is_object(), "block {id}");
            *n += 1;
            let kids: Vec<u64> = b["children"].as_array().unwrap().iter().filter_map(|x| x.as_u64()).collect();
            walk(s, &kids, n);
            if let Some(rows) = b["kind"]["rows"].as_array() {
                for c in rows.iter().flat_map(|r| r.as_array().unwrap()) { walk(s, &c["blocks"].as_array().unwrap().iter().filter_map(|x| x.as_u64()).collect::<Vec<_>>(), n) }
            }
        }
    }
    walk(&s, &s.roots(), &mut n);
    assert!(n > 40, "{n} blocks");
}

#[test]
fn typing_enter_backspace_undo() {
    let mut s = open("<title>T</title><p>中文😀</p>");
    let p = s.roots()[0];
    // After the emoji: 2 + 2 UTF-16 units.
    let c = run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": p, "offset": 4 }, "head": { "block": p, "offset": 4 } } }));
    assert_eq!(c["selection"]["head"]["offset"], 4);
    let c = run(&mut s, json!({ "op": "insertText", "text": "好" }));
    assert_eq!(c["blocks"], json!([p]));
    assert_eq!(c["structure"], false);
    assert_eq!(c["selection"]["head"]["offset"], 5);
    assert_eq!(text(&s, p), "中文😀好");
    let c = run(&mut s, json!({ "op": "enter" }));
    assert_eq!(c["structure"], true);
    let roots = s.roots();
    assert_eq!(roots.len(), 2);
    assert_eq!(c["selection"]["head"], json!({ "block": roots[1], "offset": 0 }));
    let c = run(&mut s, json!({ "op": "backspace" }));
    assert_eq!(c["removed"], json!([roots[1]]));
    assert_eq!(s.roots(), vec![p]);
    run(&mut s, json!({ "op": "backspace" }));
    assert_eq!(text(&s, p), "中文😀");
    assert_eq!(s.selection()["head"]["offset"], 4);
    // The emoji goes as one.
    run(&mut s, json!({ "op": "backspace" }));
    assert_eq!(text(&s, p), "中文");
    run(&mut s, json!({ "op": "undo" }));
    run(&mut s, json!({ "op": "undo" }));
    run(&mut s, json!({ "op": "undo" }));
    run(&mut s, json!({ "op": "undo" }));
    assert_eq!(text(&s, p), "中文😀");
    let c = run(&mut s, json!({ "op": "redo" }));
    assert!(c["generation"].as_u64().unwrap() > 0);
}

#[test]
fn inline_objects_are_one_unit() {
    let mut s = open("<title>T</title><p>a</p>");
    let p = s.roots()[0];
    run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": p, "offset": 1 }, "head": { "block": p, "offset": 1 } } }));
    run(&mut s, json!({ "op": "insertInline", "object": { "t": "equation", "latex": "x^2" } }));
    assert_eq!(s.selection()["head"]["offset"], 2);
    let b = s.block(p);
    assert_eq!(b["spans"][1]["text"], "\u{fffc}");
    assert_eq!(b["spans"][1]["marks"]["inline"], json!({ "t": "equation", "latex": "x^2" }));
    run(&mut s, json!({ "op": "insertText", "text": "b" }));
    assert_eq!(text(&s, p), "a\u{fffc}b");
    assert_eq!(s.selection()["head"]["offset"], 3);
    assert!(s.serialize().contains("x^2"));
}

#[test]
fn marks_shortcuts_and_turn_into() {
    let mut s = open("<title>T</title><p>hello world</p>");
    let p = s.roots()[0];
    run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": p, "offset": 0 }, "head": { "block": p, "offset": 5 } } }));
    run(&mut s, json!({ "op": "toggleMark", "mark": "bold" }));
    assert_eq!(s.block(p)["spans"][0], json!({ "text": "hello", "marks": { "bold": true } }));
    run(&mut s, json!({ "op": "setColor", "color": "red" }));
    assert_eq!(s.block(p)["spans"][0]["marks"]["color"], "red");
    run(&mut s, json!({ "op": "setLink", "href": "https://quiet.md" }));
    assert_eq!(s.block(p)["spans"][0]["marks"]["link"], "https://quiet.md");
    run(&mut s, json!({ "op": "turnInto", "kind": "heading", "level": 2 }));
    assert_eq!(s.block(p)["kind"]["t"], "heading");
    assert_eq!(s.block(p)["kind"]["level"], 2);
    // `- ` at the start of a new line makes a list.
    run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": p, "offset": 11 }, "head": { "block": p, "offset": 11 } } }));
    run(&mut s, json!({ "op": "enter" }));
    run(&mut s, json!({ "op": "insertText", "text": "-" }));
    let c = run(&mut s, json!({ "op": "insertText", "text": " " }));
    let q = s.roots()[1];
    assert_eq!(s.block(q)["kind"]["t"], "bullet", "{c} {}", s.docxml());
    run(&mut s, json!({ "op": "insertText", "text": "item" }));
    assert!(s.serialize().contains("<ul>\n  <li>item</li>"), "{}", s.docxml());
}

#[test]
fn moves_and_block_selection() {
    let mut s = open("<title>T</title><p>a</p><p>b</p><p>c</p>");
    let r = s.roots();
    let c = run(&mut s, json!({ "op": "moveBlocks", "ids": [r[2]], "target": r[0], "place": "before" }));
    assert_eq!(c["structure"], true);
    assert_eq!(s.roots(), vec![r[2], r[0], r[1]]);
    let c = run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": r[0], "offset": 0 }, "head": { "block": r[0], "offset": 0 } }, "extra": { "blocks": [r[0], r[1]] } }));
    assert_eq!(c["extra"]["blocks"], json!([r[0], r[1]]));
    run(&mut s, json!({ "op": "backspace" }));
    assert_eq!(s.roots(), vec![r[2]]);
    run(&mut s, json!({ "op": "undo" }));
    assert_eq!(s.roots(), vec![r[2], r[0], r[1]]);
}

#[test]
fn paste_and_copy() {
    let mut s = open("<title>T</title><p>x</p>");
    let p = s.roots()[0];
    run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": p, "offset": 1 }, "head": { "block": p, "offset": 1 } } }));
    run(&mut s, json!({ "op": "paste", "text": "# Head\n\n- one\n- two" }));
    let x = s.docxml();
    assert!(x.contains("<h1>Head</h1>") && x.contains("<li>one</li>"), "{x}");
    run(&mut s, json!({ "op": "paste", "html": "<p><b>bold</b> text</p>", "text": "bold text" }));
    assert!(s.docxml().contains("<b>bold</b>"), "{}", s.docxml());
    run(&mut s, json!({ "op": "selectAll" }));
    run(&mut s, json!({ "op": "selectAll" }));
    let c = s.copy();
    assert!(c["docxml"].as_str().unwrap().contains("Head"), "{c}");
    assert!(c["html"].as_str().unwrap().contains("<h1"), "{c}");
}

#[test]
fn receive_merges_other_edits() {
    let base = "<title>T</title><p>one</p><p>two</p>";
    let mut s = open(base);
    let r = s.roots();
    run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": r[0], "offset": 3 }, "head": { "block": r[0], "offset": 3 } } }));
    run(&mut s, json!({ "op": "insertText", "text": "!" }));
    let c = s.receive("<title>T</title><p>one</p><p>two?</p>".as_bytes()).unwrap();
    assert!(c["blocks"].as_array().is_some_and(|b| !b.is_empty()), "{c}");
    let x = s.docxml();
    assert!(x.contains("<p>one!</p>") && x.contains("<p>two?</p>"), "{x}");
}

#[test]
fn markdown_files_round_trip() {
    let md = "---\ntags: [a]\n---\n# Title\n\nSome *text* and `code`.\n\n- [ ] todo\n- [x] done\n\n```rust\nfn main() {}\n```\n";
    let mut s = Session::open(md.as_bytes(), Kind::Md, "Note").unwrap();
    assert_eq!(s.serialize(), md);
    let first = s.roots()[0];
    assert_eq!(s.block(first)["kind"]["t"], "heading");
}

/// Every document of a built guide library (`python3 shared-mock/guides/build.py <dir>`) opens and
/// saves as the desktop's engine saves it, and saving again changes nothing (the desktop's own
/// `library_round_trips`); a Markdown file comes back byte for byte. With WEB_ROUNDTRIP_OUT the
/// native output is written there by relative path, for webapp/packages/core/test/roundtrip.mjs to
/// hold the wasm build to: WEB_ROUNDTRIP_DIR=<dir> cargo test -p quiet_web_core -- --ignored
#[test]
#[ignore]
fn guide_library_round_trips() {
    let dir = std::path::PathBuf::from(std::env::var("WEB_ROUNDTRIP_DIR").expect("WEB_ROUNDTRIP_DIR"));
    let out_dir = std::env::var("WEB_ROUNDTRIP_OUT").ok().map(std::path::PathBuf::from);
    let mut files = vec![];
    fn walk(d: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
        for e in std::fs::read_dir(d).unwrap().flatten() {
            let p = e.path();
            if p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.')) { continue }
            if p.is_dir() { walk(&p, out) } else if p.extension().is_some_and(|x| x == "xml" || x == "md") { out.push(p) }
        }
    }
    walk(&dir, &mut files);
    assert!(!files.is_empty());
    let mut bad = vec![];
    for f in &files {
        let bytes = std::fs::read(f).unwrap();
        let md = f.extension().is_some_and(|x| x == "md");
        let kind = if md { Kind::Md } else { Kind::Xml };
        let name = f.file_stem().unwrap().to_string_lossy();
        let text = String::from_utf8(bytes.clone()).unwrap();
        let native = if md { None } else { Some(fdl_core::docxml::serialize(&fdl_core::docxml::parse(&text).unwrap())) };
        let out = Session::open(&bytes, kind, &name).unwrap().serialize();
        let want = native.clone().unwrap_or(text);
        if out != want { bad.push(format!("{} differs from the desktop's", f.display())) }
        let again = Session::open(out.as_bytes(), kind, &name).unwrap().serialize();
        if again != out { bad.push(format!("{} is not stable", f.display())) }
        if let Some(o) = &out_dir {
            let p = o.join(f.strip_prefix(&dir).unwrap());
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(p, &want).unwrap();
        }
    }
    assert!(bad.is_empty(), "{}", bad.join("\n"));
    eprintln!("{} documents round-trip", files.len());
}

#[test]
fn library_in_a_temporary_folder() {
    let dir = fdl_core::vfs::TestDir::new("web-core-lib");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let id = lib.create("doc", "第一篇", None).unwrap();
    let opened = lib.open_doc(&id).unwrap();
    let mut s = Session::open(opened["docxml"].as_str().unwrap().as_bytes(), Kind::Xml, "第一篇").unwrap();
    let p = s.roots()[0];
    run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": p, "offset": 0 }, "head": { "block": p, "offset": 0 } } }));
    run(&mut s, json!({ "op": "insertText", "text": "正文里的词" }));
    lib.save_doc(&id, &s.docxml()).unwrap();
    let hits = lib.search("正文", 10);
    assert_eq!(hits[0]["id"], id, "{hits}");
    let folder = lib.create("folder", "资料", None).unwrap();
    lib.set_parent(&id, Some(&folder)).unwrap();
    lib.set_pinned(&id, true).unwrap();
    lib.rename(&id, "改名了").unwrap();
    let list = lib.list();
    assert!(list.as_array().unwrap().iter().any(|e| e["title"] == "改名了" && e["pinned"] == true), "{list}");
    let md = lib.create("md", "笔记", None).unwrap();
    assert_eq!(lib.open_doc(&md).unwrap()["markdown"], true);
    lib.trash(&md).unwrap();
    assert_eq!(lib.list_trash()[0]["id"], md);
    assert!(lib.restore(&md).is_ok());
}

#[test]
fn boards_and_exports() {
    let doc = fdl_core::docxml::parse(FIXTURE).unwrap();
    let bd = doc.blocks.iter().find_map(|b| match &b.kind { fdl_core::model::BlockKind::Board(bd) => Some(bd.clone()), _ => None }).unwrap();
    let file = crate::extras::board_file(&bd.scene_json()).unwrap();
    let scene = crate::extras::board_scene(&file).unwrap();
    assert_eq!(crate::extras::board_file(&scene).unwrap(), file);
    let md = crate::extras::to_markdown(FIXTURE.as_bytes(), Kind::Xml, "").unwrap();
    assert!(md.contains("被折叠的段落"));
    assert!(crate::extras::to_html(FIXTURE.as_bytes(), Kind::Xml, "").unwrap().contains("<html"));
    let wire = crate::extras::table_blank("表", "名称");
    let q = crate::extras::table_query(&wire, None, None).unwrap();
    assert!(q["records"].is_array(), "{q}");
    let svg = crate::extras::board_svg(&scene, true, &Default::default(), &fdl_core::board::text_measure::TestMeasure).unwrap();
    assert!(svg.starts_with("<svg"), "{svg}");
    assert!(crate::extras::board_svg("nope", false, &Default::default(), &fdl_core::board::text_measure::TestMeasure).is_none());
    assert_eq!(crate::extras::board_files("nope"), "{}");
}

/// Runs an edit script (webapp/packages/core/test/edits.json): `"u3"` / `"r1"` stand for the
/// unit / root at that index when the op runs. The result: the document, and the selection with
/// its blocks as unit indexes. webapp/packages/core/test/edits.mjs runs the same scripts on the
/// wasm build and holds it to the same expectations.
pub fn run_script(case: &Value) -> Value {
    let mut s = open(case["doc"].as_str().unwrap());
    for op in case["ops"].as_array().unwrap() {
        fn resolve(v: &Value, s: &Session) -> Value {
            match v {
                Value::String(x) if x.len() > 1 && (x.starts_with('u') || x.starts_with('r')) && x[1..].bytes().all(|b| b.is_ascii_digit()) => {
                    let i: usize = x[1..].parse().unwrap();
                    let list = if x.starts_with('u') { s.units() } else { s.roots() };
                    json!(list[i])
                }
                Value::Array(a) => Value::Array(a.iter().map(|x| resolve(x, s)).collect()),
                Value::Object(o) => Value::Object(o.iter().map(|(k, x)| (k.clone(), if k == "op" || k == "text" { x.clone() } else { resolve(x, s) })).collect()),
                v => v.clone(),
            }
        }
        let op = resolve(op, &s);
        s.exec(&op).unwrap_or_else(|e| panic!("{}: {op}: {e}", case["name"]));
    }
    let units = s.units();
    let at = |p: &Value| json!({ "unit": units.iter().position(|u| Some(*u) == p["block"].as_u64()), "offset": p["offset"] });
    let sel = s.selection();
    json!({ "name": case["name"], "docxml": s.serialize(), "anchor": at(&sel["anchor"]), "head": at(&sel["head"]) })
}

#[test]
fn edit_scripts_match_expected() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../webapp/packages/core/test");
    let cases: Value = serde_json::from_str(&std::fs::read_to_string(dir.join("edits.json")).unwrap()).unwrap();
    let got: Vec<Value> = cases.as_array().unwrap().iter().map(run_script).collect();
    let file = dir.join("edits.expected.json");
    if std::env::var("UPDATE_EDITS").is_ok() {
        std::fs::write(&file, serde_json::to_string_pretty(&got).unwrap() + "\n").unwrap();
        return;
    }
    let want: Vec<Value> = serde_json::from_str(&std::fs::read_to_string(&file).expect("UPDATE_EDITS=1 cargo test edit_scripts writes it")).unwrap();
    assert_eq!(got.len(), want.len());
    for (g, w) in got.iter().zip(&want) { assert_eq!(g, w, "{}", w["name"]); }
}
