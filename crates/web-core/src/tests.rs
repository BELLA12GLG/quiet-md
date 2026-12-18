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

/// A page saved through `docxml` (the web's save) takes in the file another device wrote over that save
/// whole: what was saved is the base, not what was opened (SY-006: A's page kept its own paragraph).
#[test]
fn receive_after_a_docxml_save_takes_the_other_version() {
    let mut s = open("<title>T</title><p>one</p><p>two</p>");
    let r = s.roots();
    run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": r[1], "offset": 3 }, "head": { "block": r[1], "offset": 3 } } }));
    run(&mut s, json!({ "op": "insertText", "text": " from A" }));
    let x = s.docxml();
    s.saved(&x).unwrap();
    s.receive("<title>T</title><p>one</p><p>two from B</p>".as_bytes()).unwrap();
    let now = s.docxml();
    assert!(now.contains("<p>two from B</p>") && !now.contains("from A"), "{now}");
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
fn web_guides_round_trip() {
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
        let native = if md { None } else { Some(fdl_core::api::convert::docxml::serialize(&fdl_core::api::convert::docxml::parse(&text).unwrap())) };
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
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-lib");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let id = lib.create("doc", "第一篇", None).unwrap();
    let opened = lib.open_doc(&id).unwrap();
    let mut s = Session::open(opened["docxml"].as_str().unwrap().as_bytes(), Kind::Xml, "第一篇").unwrap();
    let p = s.roots()[0];
    run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": p, "offset": 0 }, "head": { "block": p, "offset": 0 } } }));
    run(&mut s, json!({ "op": "insertText", "text": "正文里的词" }));
    lib.save_doc(&id, &s.docxml()).unwrap();
    let hits = lib.search("正文", 10, &json!({}));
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
fn library_order_moves_versions_untitled() {
    let (da, db) = (fdl_core::api::util::vfs::TestDir::new("web-core-a"), fdl_core::api::util::vfs::TestDir::new("web-core-b"));
    let mut a = crate::library::Library::open(da.path().to_str().unwrap()).unwrap();
    let mut b = crate::library::Library::open(db.path().to_str().unwrap()).unwrap();
    let (x, y, z) = (a.create("doc", "甲", None).unwrap(), a.create("doc", "乙", None).unwrap(), a.create("doc", "丙", None).unwrap());
    let order = |l: &mut crate::library::Library| { let v = l.list(); let mut es: Vec<(u64, String)> = v.as_array().unwrap().iter().filter(|e| e["parent"].is_null()).map(|e| (e["order"].as_u64().unwrap(), e["title"].as_str().unwrap().to_string())).collect(); es.sort(); es.into_iter().map(|e| e.1).collect::<Vec<_>>() };
    // Each dropped last (pages made in one second have no order of their own), then 丙 before 甲,
    // then 甲 to the end: the top level numbered by hand, as `root_order`.
    for id in [&x, &y, &z] { a.move_to(id, None, None).unwrap(); }
    assert_eq!(order(&mut a), ["甲", "乙", "丙"]);
    a.move_to(&z, None, Some(&x)).unwrap();
    a.move_to(&x, None, None).unwrap();
    assert_eq!(order(&mut a), ["丙", "乙", "甲"]);
    let e = a.list();
    let ex = e.as_array().unwrap().iter().find(|e| e["id"] == x).unwrap();
    assert!(ex["modified"].as_u64().unwrap() > 1_000_000_000_000, "milliseconds: {ex}");
    // Into a folder of another top-level folder, first in it.
    let f = b.create("folder", "收件", None).unwrap();
    let w = b.create("doc", "已有", Some(&f)).unwrap();
    a.move_across(&mut b, &y, Some(&f), Some(&w)).unwrap();
    assert_eq!(order(&mut a), ["丙", "甲"]);
    let l = b.list();
    let in_f: Vec<_> = l.as_array().unwrap().iter().filter(|e| e["parent"] == f.as_str()).map(|e| (e["order"].as_u64().unwrap(), e["title"].as_str().unwrap())).collect();
    assert!(in_f.contains(&(1, "乙")) && in_f.contains(&(2, "已有")), "{in_f:?}");
    // 保存当前版本: once, not again for the same text.
    let v0 = a.versions(&x).as_array().unwrap().len();
    assert!(a.save_version(&x).unwrap());
    assert!(!a.save_version(&x).unwrap());
    assert_eq!(a.versions(&x).as_array().unwrap().len(), v0 + 1);
    // A page with no title takes the interface's word for it.
    crate::library::Library::set_untitled("Untitled");
    let (u, md) = (a.create("doc", "", None).unwrap(), a.create("md", "", None).unwrap());
    let l = a.list();
    let get = |id: &str| l.as_array().unwrap().iter().find(|e| e["id"] == id).unwrap().clone();
    crate::library::Library::set_untitled(fdl_core::api::doc::model::UNTITLED);
    // A page keeps no title (the view shows its 未命名); a Markdown file's title is its name.
    assert_eq!((get(&u)["title"].as_str(), get(&u)["path"].as_str()), (Some(""), Some("Untitled.xml")));
    assert_eq!((get(&md)["title"].as_str(), get(&md)["path"].as_str()), (Some("Untitled"), Some("Untitled.md")));
}

#[test]
fn boards_and_exports() {
    let doc = fdl_core::api::convert::docxml::parse(FIXTURE).unwrap();
    let bd = doc.blocks.iter().find_map(|b| match &b.kind { fdl_core::api::doc::model::BlockKind::Board(bd) => Some(bd.clone()), _ => None }).unwrap();
    let file = crate::extras::board_file(&bd.scene_json()).unwrap();
    let scene = crate::extras::board_scene(&file).unwrap();
    assert_eq!(crate::extras::board_file(&scene).unwrap(), file);
    let md = crate::extras::to_markdown(FIXTURE.as_bytes(), Kind::Xml, "").unwrap();
    assert!(md.contains("被折叠的段落"));
    assert!(crate::extras::to_html(FIXTURE.as_bytes(), Kind::Xml, "").unwrap().contains("<html"));
    let wire = crate::extras::table_blank("表", "名称");
    let q = crate::extras::table_query(&wire, None, None).unwrap();
    assert!(q["records"].is_array(), "{q}");
    let svg = crate::extras::board_svg(&scene, true, &Default::default(), &fdl_core::api::board::text_measure::TestMeasure).unwrap();
    assert!(svg.starts_with("<svg"), "{svg}");
    assert!(crate::extras::board_svg("nope", false, &Default::default(), &fdl_core::api::board::text_measure::TestMeasure).is_none());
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

#[test]
fn table_ops_on_the_cell_selection() {
    let mut s = open("<title>T</title><table><colgroup><col width=\"100\"/><col width=\"100\"/></colgroup><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></tbody></table>");
    let t = s.roots()[0];
    let rows = |s: &Session| s.block(t)["kind"]["rows"].as_array().unwrap().clone();
    run(&mut s, json!({ "op": "tableInsert", "table": t, "cols": false, "at": 1 }));
    assert_eq!(rows(&s).len(), 3);
    { let sel = s.selection(); run(&mut s, json!({ "op": "select", "selection": sel, "extra": { "cells": { "table": t, "rows": [1, 1], "cols": [0, 1], "kind": "rows" } } })); }
    assert_eq!(s.extra()["cells"]["rows"], json!([1, 1]));
    run(&mut s, json!({ "op": "tableDelete" }));
    assert_eq!(rows(&s).len(), 2);
    { let sel = s.selection(); run(&mut s, json!({ "op": "select", "selection": sel, "extra": { "cells": { "table": t, "rows": [0, 1], "cols": [0, 0] } } })); }
    run(&mut s, json!({ "op": "tableMerge" }));
    assert_eq!(rows(&s)[0][0]["rowspan"], 2);
    run(&mut s, json!({ "op": "tableUnmerge" }));
    assert_eq!(rows(&s)[0][0]["rowspan"], 1);
    run(&mut s, json!({ "op": "tableCellBg", "bg": "light-blue" }));
    assert_eq!(rows(&s)[0][0]["bg"], "light-blue");
    run(&mut s, json!({ "op": "tableHeaderRow", "table": t }));
    assert_eq!(s.block(t)["kind"]["headerRows"], 1);
    run(&mut s, json!({ "op": "tableWidth", "table": t, "col": 1, "width": 180, "avail": 820 }));
    assert_eq!(s.block(t)["kind"]["colWidths"][1], 180.0);
    run(&mut s, json!({ "op": "undo" }));
    assert_eq!(s.block(t)["kind"]["colWidths"][1], 100.0);
}

#[test]
fn comments_threads_and_replies() {
    let mut s = open("<title>T</title><p>hello world</p>");
    let p = s.roots()[0];
    run(&mut s, json!({ "op": "select", "selection": { "anchor": { "block": p, "offset": 0 }, "head": { "block": p, "offset": 5 } } }));
    let c = run(&mut s, json!({ "op": "addComment", "author": "韩梅梅", "spans": [{ "text": "改一下", "marks": {} }] }));
    let id = c["comment"].as_str().unwrap().to_string();
    assert!(c["blocks"].as_array().unwrap().contains(&json!(p)));
    assert_eq!(s.block(p)["spans"][0]["marks"]["comments"], json!([id]));
    run(&mut s, json!({ "op": "replyComment", "id": id, "author": "李雷", "spans": [{ "text": "好", "marks": { "bold": true } }] }));
    let th = s.threads();
    assert_eq!(th[0]["quote"], "hello");
    assert_eq!(th[0]["anchored"], true);
    assert_eq!(th[0]["replies"][1]["spans"][0]["marks"]["bold"], true);
    let r = th[0]["replies"][0]["id"].as_str().unwrap().to_string();
    run(&mut s, json!({ "op": "reactComment", "id": id, "reply": r, "who": "李雷", "emoji": "👍" }));
    run(&mut s, json!({ "op": "solveComment", "id": id, "by": "李雷" }));
    assert_eq!(s.threads()[0]["solved"]["by"], "李雷");
    assert_eq!(s.threads()[0]["replies"][0]["reactions"], json!([["👍", "李雷"]]));
    run(&mut s, json!({ "op": "deleteComment", "id": id }));
    assert_eq!(s.threads(), json!([]));
    assert!(s.block(p)["spans"][0]["marks"].get("comments").is_none());
    let page = run(&mut s, json!({ "op": "addPageComment", "author": "韩梅梅", "spans": [{ "text": "全文", "marks": {} }] }));
    assert!(page["comment"].is_string());
    assert_eq!(s.threads()[0]["whole"], true);
}

#[test]
fn inline_objects_edited_in_place() {
    let mut s = open("<title>T</title><p>a <b><latex>x</latex></b> b</p>");
    let p = s.roots()[0];
    run(&mut s, json!({ "op": "setInline", "block": p, "offset": 2, "object": { "t": "equation", "latex": "y^2" } }));
    let sp = &s.block(p)["spans"][1];
    assert_eq!(sp["marks"]["inline"]["latex"], "y^2");
    assert_eq!(sp["marks"]["bold"], true);
    run(&mut s, json!({ "op": "undo" }));
    assert_eq!(s.block(p)["spans"][1]["marks"]["inline"]["latex"], "x");
}

#[test]
fn files_between_block_and_inline() {
    let mut s = open("<title>T</title><p>see </p><source path=\".assets/a.pdf\" name=\"a.pdf\"/>");
    let f = s.roots()[1];
    run(&mut s, json!({ "op": "fileToInline", "block": f }));
    assert_eq!(s.block(f)["kind"]["t"], "text");
    let p = f;
    let spans = s.block(p)["spans"].clone();
    let at = spans.as_array().unwrap().iter().take_while(|sp| sp["marks"].get("inline").is_none()).map(|sp| sp["text"].as_str().unwrap().encode_utf16().count()).sum::<usize>();
    run(&mut s, json!({ "op": "inlineToFile", "at": { "block": p, "offset": at }, "view": "preview" }));
    assert_eq!(s.block(f)["kind"]["file"]["view"], "preview");
}

#[test]
fn marks_and_colours_on_selected_cells() {
    let mut s = open("<title>T</title><table><tbody><tr><td><p>a</p></td><td><p>b</p></td></tr></tbody></table>");
    let t = s.roots()[0];
    let sel = s.selection();
    run(&mut s, json!({ "op": "select", "selection": sel, "extra": { "cells": { "table": t, "rows": [0, 0], "cols": [0, 1], "kind": "rows" } } }));
    assert_eq!(s.extra()["cells"]["kind"], "rows");
    run(&mut s, json!({ "op": "toggleMark", "mark": "bold" }));
    run(&mut s, json!({ "op": "setColor", "color": "red" }));
    let cell = |s: &Session, c: usize| s.block(s.block(t)["kind"]["rows"][0][c]["blocks"][0].as_u64().unwrap())["spans"][0]["marks"].clone();
    assert_eq!(cell(&s, 0)["bold"], true);
    assert_eq!(cell(&s, 1)["color"], "red");
    run(&mut s, json!({ "op": "toggleMark", "mark": "bold" }));
    assert!(cell(&s, 1).get("bold").is_none());
}

#[test]
fn highlight_in_utf16() {
    let h = crate::render::highlight("let 名字 = \"😀\"; // é", "Rust");
    assert_eq!(h, json!([{ "from": 0, "to": 3, "cls": "keyword" }, { "from": 9, "to": 13, "cls": "string" }, { "from": 15, "to": 19, "cls": "comment" }]));
    assert_eq!(crate::render::highlight("x", "Plain Text"), json!([]));
}

#[test]
fn a_siyuan_export_comes_in_with_its_report() {
    // core's fixture notebook as a .sy.zip (siyuan/tests.rs lays one out the same way)
    let data = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../core/tests/fixtures/siyuan/data");
    fn add(dir: &std::path::Path, rel: &str, out: &mut Vec<(String, Vec<u8>)>) {
        for e in std::fs::read_dir(dir).unwrap().flatten() {
            let r = format!("{rel}/{}", e.file_name().to_string_lossy());
            if e.path().is_dir() { add(&e.path(), &r, out) } else { out.push((r, std::fs::read(e.path()).unwrap())) }
        }
    }
    let mut files = vec![];
    add(&data.join("20240101000000-nbnotes"), "读书笔记", &mut files);
    add(&data.join("assets"), "读书笔记/assets", &mut files);
    add(&data.join("storage"), "读书笔记/storage", &mut files);
    let refs: Vec<(&str, &[u8])> = files.iter().map(|(n, b)| (n.as_str(), b.as_slice())).collect();
    let zip = fdl_core::api::convert::siyuan::zip::pack(&refs);
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-siyuan");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let labels = json!({ "attributes": "思源笔记属性", "block": "块", "name": "属性", "value": "值", "document": "文档", "query": "查询：", "note": "文档", "end": "（结束）", "links": "（链接）" });
    let r = lib.import_siyuan(&zip, "读书笔记.sy.zip", None, &labels, "思源笔记").unwrap();
    assert_eq!(r["docs"], 3, "{r}");
    assert!(r["failed"].as_array().unwrap().is_empty(), "{r}");
    // one notebook: its folder is what to show, and the pages are in it
    let top = r["top"].as_str().unwrap().to_string();
    let list = lib.list();
    let entries = list.as_array().unwrap();
    assert!(entries.iter().any(|e| e["id"] == top.as_str() && e["title"] == "读书笔记"), "{list}");
    assert!(entries.iter().any(|e| e["title"] == "全部块类型"), "{list}");
    assert!(!r["block_refs"].as_array().unwrap().is_empty() && r["attributes"].as_u64().unwrap() > 0, "{r}");
    // its database a 数据表, as the desktop's import makes it: a .sqlite file, and the page shows it
    assert_eq!(r["tables"].as_array().map(|t| t.len()), Some(1), "{r}");
    assert!(r["table_losses"].is_object(), "{r}");
    fn walk(at: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
        use fdl_core::api::util::vfs::PathExt;
        for e in fdl_core::api::util::vfs::read_dir(at).into_iter().flatten().flatten() { let p = e.path(); if p.fs_is_dir() { walk(&p, out) } else { out.push(p) } }
    }
    let mut all = vec![];
    walk(dir.path(), &mut all);
    let sheet = all.iter().find(|p| p.extension().is_some_and(|x| x == "sqlite")).unwrap_or_else(|| panic!("no .sqlite in {all:?}"));
    assert!(!fdl_core::api::table::sqlite::load(sheet).unwrap().tables.is_empty());
    assert!(all.iter().any(|p| p.extension().is_some_and(|x| x == "xml") && fdl_core::api::util::vfs::read_to_string(p).unwrap_or_default().contains("<datatable ")), "no page shows it");
    // the export was a file only while it was read
    { use fdl_core::api::util::vfs::PathExt; assert!(!std::path::Path::new("/tmp/quiet-siyuan").fs_exists()); }
}

/// formatJson says what came of it (the desktop's toasts), and setCover is one undo step each.
#[test]
fn format_json_outcomes_and_cover_steps() {
    let sel = |s: &mut Session, b: u64, from: u64, to: u64| { s.exec(&json!({ "op": "select", "selection": { "anchor": { "block": b, "offset": from }, "head": { "block": b, "offset": to } } })).unwrap(); };
    let mut s = open(r#"<title>T</title><p>{"a":1,}</p><p>{"a":1}</p><h1>{"b":2}</h1>"#);
    let u = s.units();
    sel(&mut s, u[1], 0, 9);
    assert_eq!(s.exec(&json!({ "op": "formatJson", "format": "pretty" })).unwrap()["json"], json!({ "ok": false, "error": "syntax", "line": 1, "column": 8, "whole": false }));
    sel(&mut s, u[2], 0, 7);
    assert_eq!(s.exec(&json!({ "op": "formatJson", "format": "compact" })).unwrap()["json"], json!({ "ok": true, "changed": false }));
    assert_eq!(s.exec(&json!({ "op": "formatJson", "format": "pretty" })).unwrap()["json"], json!({ "ok": true, "changed": true }));
    sel(&mut s, u[3], 0, 7);
    assert_eq!(s.exec(&json!({ "op": "formatJson", "format": "pretty" })).unwrap()["json"], json!({ "ok": false, "error": "selection" }), "a heading isn't body text");
    // the next change says nothing of it
    assert!(s.exec(&json!({ "op": "insertText", "text": "x" })).unwrap().get("json").is_none());
    let mut c = open("<title>T</title><p>x</p>");
    let ch = c.exec(&json!({ "op": "setCover", "cover": { "src": ".assets/c.jpg", "y": 0.5 } })).unwrap();
    assert_eq!(ch["title"], true, "the head is drawn again");
    assert_eq!(c.cover(), json!({ "src": ".assets/c.jpg", "x": 0.0, "y": 0.5 }));
    assert_eq!(c.exec(&json!({ "op": "setCover", "cover": { "src": ".assets/c.jpg", "y": 0.5 } })).unwrap()["title"], false, "the same cover: nothing");
    c.exec(&json!({ "op": "setCover", "cover": null })).unwrap();
    assert_eq!(c.cover(), Value::Null);
    c.exec(&json!({ "op": "undo" })).unwrap();
    assert_eq!(c.cover()["src"], ".assets/c.jpg");
    c.exec(&json!({ "op": "undo" })).unwrap();
    assert_eq!(c.cover(), Value::Null);
    assert!(c.exec(&json!({ "op": "setCover", "cover": { "x": 1 } })).is_err());
}

/// 反向引用 as the desktop lists them (app.rs `sync_links`): the pages mentioning one, by id, so a rename on
/// either side keeps them; the titles in a line are the pages' titles now; one line per block; not itself.
#[test]
fn backlinks_follow_mentions_through_renames() {
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-backlinks");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let target = lib.create("doc", "目标", None).unwrap();
    let other = lib.create("doc", "旁人", None).unwrap();
    let from = lib.create("doc", "引用方", None).unwrap();
    let cite = |id: &str, t: &str| format!(r#"<cite type="doc" doc-id="{id}" file-type="docx">{t}</cite>"#);
    lib.save_doc(&from, &format!("<title>引用方</title><p>见 {} 和 {}</p><p>无关</p><h2>再提 {}</h2>", cite(&target, "目标"), cite(&other, "旁人"), cite(&target, "目标"))).unwrap();
    lib.save_doc(&target, &format!("<title>目标</title><p>自己 {}</p>", cite(&target, "目标"))).unwrap();
    let b = lib.backlinks(&target);
    let list = b.as_array().unwrap();
    assert_eq!(list.len(), 1, "{b}");
    assert_eq!(list[0]["id"], from.as_str());
    assert_eq!(list[0]["snippet"], "见 目标 和 旁人");
    assert_eq!(list[0]["lines"].as_array().unwrap().iter().map(|l| l["block"].as_u64().unwrap()).collect::<Vec<_>>(), [0, 2]);
    assert_eq!(list[0]["lines"][0]["parts"][1], json!({ "text": "目标", "link": target }));
    // renamed, both of them: still found, and the line shows the mentioned pages' titles now
    lib.rename(&target, "新目标").unwrap();
    lib.rename(&other, "新旁人").unwrap();
    lib.rename(&from, "新引用方").unwrap();
    let b = lib.backlinks(&target);
    assert_eq!(b[0]["title"], "新引用方", "{b}");
    assert_eq!(b[0]["snippet"], "见 新目标 和 新旁人");
    assert_eq!(lib.backlinks(&other)[0]["lines"].as_array().unwrap().len(), 1);
    // the mention gone: so is the backlink
    lib.save_doc(&from, "<title>新引用方</title><p>没了</p>").unwrap();
    assert_eq!(lib.backlinks(&target), json!([]));
}

/// 转换为 Markdown / 转换为 Quiet 文档 and 删除 a version, as the desktop's docmenu.rs and history.rs call
/// the Store (core's store.rs `convert_between_markdown_and_docxml` has the rest).
#[test]
fn convert_and_delete_version() {
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-convert");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let id = lib.create("doc", "周报", None).unwrap();
    lib.save_doc(&id, r##"<title icon="📝">周报</title><p>正文 <span text-color="red">红</span></p>"##).unwrap();
    assert_eq!(lib.convert_losses(&id, true).unwrap(), json!(["iconCover", "colors"]));
    assert_eq!(lib.convert_losses(&id, false).unwrap(), json!([]));
    assert_eq!(lib.convert(&id, true).unwrap(), json!({ "warnings": [] }));
    let e = lib.list().as_array().unwrap().iter().find(|e| e["id"] == id.as_str()).cloned().unwrap();
    assert_eq!((e["markdown"].as_bool(), e["title"].as_str(), e["path"].as_str()), (Some(true), Some("周报"), Some("周报.md")), "{e}");
    assert_eq!(lib.list_trash().as_array().unwrap().len(), 1, "the old file in the 回收站");
    assert!(lib.open_doc(&id).unwrap()["markdown"].as_bool().unwrap());
    // and back: the same id, a Quiet document again
    lib.convert(&id, false).unwrap();
    assert_eq!(lib.open_doc(&id).unwrap()["markdown"], false);
    // the text before each conversion kept as a version; 删除 takes one away
    let vs = lib.versions(&id);
    let n = vs.as_array().unwrap().len();
    assert!(n >= 2, "{vs}");
    let name = vs[0]["name"].as_str().unwrap().to_string();
    lib.delete_version(&id, &name).unwrap();
    let after = lib.versions(&id);
    assert_eq!(after.as_array().unwrap().len(), n - 1, "{after}");
    assert!(!after.as_array().unwrap().iter().any(|v| v["name"] == name.as_str()));
}

/// 设置 › 版本历史 and 导入最新的开始指南, as the desktop's settings.rs and transfer.rs call the Store.
#[test]
fn history_settings_and_guides() {
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-history");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    assert!(lib.keeps_history());
    assert_eq!(lib.history_limit(), 20);
    assert_eq!(lib.set_history_limit(99).unwrap(), 30, "clamped");
    assert_eq!(lib.set_history_limit(0).unwrap(), 1);
    lib.set_history_limit(20).unwrap();
    let id = lib.create("doc", "页", None).unwrap();
    for i in 0..5 { lib.save_doc(&id, &format!("<title>页</title><p>第 {i} 稿</p>")).unwrap(); lib.save_version(&id).unwrap(); }
    assert!(lib.versions(&id).as_array().unwrap().len() >= 4, "{}", lib.versions(&id));
    // fewer: what is past it goes now, the newest kept
    let newest = lib.versions(&id)[0]["name"].clone();
    lib.set_history_limit(2).unwrap();
    assert!(lib.versions(&id).as_array().unwrap().len() <= 2, "{}", lib.versions(&id));
    assert_eq!(lib.versions(&id)[0]["name"], newest);
    // off: what is there stays, nothing new is kept
    let before = lib.versions(&id).as_array().unwrap().len();
    lib.set_keeps_history(false).unwrap();
    assert!(!lib.keeps_history());
    lib.save_doc(&id, "<title>页</title><p>关掉以后</p>").unwrap();
    let _ = lib.save_version(&id);
    assert_eq!(lib.versions(&id).as_array().unwrap().len(), before);
    lib.set_keeps_history(true).unwrap();
    assert!(lib.history_usage()["count"].as_u64().unwrap() > 0);
    lib.clear_history().unwrap();
    assert_eq!(lib.history_usage()["count"], 0);
    assert_eq!(lib.versions(&id), json!([]));
    // the web's guides bundle (build-guides.mjs: the built library, here the one in the repo), twice: two
    // folders, 「Quiet 指南」 then numbered, what was there untouched
    let bundle = guides_bundle(&std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../shared-mock/library-zh"));
    let a = lib.import_guides(&bundle, "Quiet 指南").unwrap();
    let b = lib.import_guides(&bundle, "Quiet 指南").unwrap();
    let list = lib.list();
    let entries = list.as_array().unwrap();
    let title = |id: &str| entries.iter().find(|e| e["id"] == id).map(|e| e["title"].as_str().unwrap().to_string()).unwrap();
    assert_eq!(title(&a), "Quiet 指南");
    assert_ne!(title(&b), "Quiet 指南", "numbered");
    assert!(entries.iter().any(|e| e["parent"] == a.as_str() && e["title"] == "文档"), "{list}");
    assert!(entries.iter().filter(|e| e["kind"] == "table").count() >= 4, "its 数据库 too");
    assert_eq!(title(&id), "页");
    assert!(lib.import_guides(b"junk", "x").is_err());
}

/// A guides bundle as webapp/packages/backend-web/scripts/build-guides.mjs makes one of a built library:
/// a u32 LE header length, JSON `[[path, size]…]`, then the bytes in order.
fn guides_bundle(dir: &std::path::Path) -> Vec<u8> {
    fn walk(d: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
        for e in std::fs::read_dir(d).unwrap().flatten() { if e.path().is_dir() { walk(&e.path(), out) } else { out.push(e.path()) } }
    }
    let mut files = vec![];
    walk(dir, &mut files);
    files.sort();
    let files: Vec<(String, Vec<u8>)> = files.iter().map(|p| (p.strip_prefix(dir).unwrap().to_string_lossy().replace('\\', "/"), std::fs::read(p).unwrap())).collect();
    let head = serde_json::to_vec(&files.iter().map(|(p, b)| (p.as_str(), b.len())).collect::<Vec<_>>()).unwrap();
    let mut out = (head.len() as u32).to_le_bytes().to_vec();
    out.extend(head);
    for (_, b) in files { out.extend(b) }
    out
}

/// 显示引用列表: the page's `refs_hidden`, as app.rs `set_refs_hidden` keeps it.
#[test]
fn refs_hidden_in_the_meta() {
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-refs");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let id = lib.create("doc", "页", None).unwrap();
    let hidden = |lib: &mut crate::library::Library| lib.list().as_array().unwrap().iter().find(|e| e["id"] == id.as_str()).unwrap()["refsHidden"].clone();
    assert_eq!(hidden(&mut lib), false);
    lib.set_refs_hidden(&id, true).unwrap();
    assert_eq!(hidden(&mut lib), true);
    let mut again = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    assert_eq!(hidden(&mut again), true, "kept");
    again.set_refs_hidden(&id, false).unwrap();
    assert_eq!(hidden(&mut again), false);
    // 阅读模式, kept the same way
    let reading = |lib: &mut crate::library::Library| lib.list().as_array().unwrap().iter().find(|e| e["id"] == id.as_str()).unwrap()["reading"].clone();
    assert_eq!(reading(&mut again), false);
    again.set_reading(&id, true).unwrap();
    let mut third = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    assert_eq!(reading(&mut third), true, "kept");
}

/// 斜杠菜单 › 数据库: a blank table in the assets, named as the desktop's `new_table_file` names it.
#[test]
fn a_new_table_asset() {
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-table-asset");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let src = lib.new_table_asset("未命名数据库", "文本").unwrap();
    assert!(src.starts_with(".assets/") && src.ends_with(".sqlite"), "{src}");
    let path = dir.path().join(&src);
    let base = fdl_core::api::table::sqlite::load(&path).unwrap();
    assert_eq!(base.tables.len(), 1);
    assert_eq!(base.tables[0].name, "未命名数据库");
    assert!(base.tables[0].fields.iter().any(|f| f.name.starts_with("文本")));
    // not a page of its own
    assert!(!lib.list().as_array().unwrap().iter().any(|e| e["kind"] == "table"));
    assert_ne!(lib.new_table_asset("未命名数据库", "文本").unwrap(), src);
}

/// 文档属性: the props functions and `setProps` (one undo step, `props` in the Change), as editor/props.rs.
#[test]
fn props_panel_round_trip() {
    use crate::extras::*;
    let yaml = "title: 周报\ntags: [a, b]\ncount: 4.50\ndone: true\nday: 2026-12-16\nat: 2026-12-16T09:30\nnested:\n  x: 1\n";
    let p = props_parse(yaml);
    let kinds: Vec<_> = p.as_array().unwrap().iter().map(|x| x["kind"].clone()).collect();
    assert_eq!(kinds, vec![json!("text"), json!("list"), json!("number"), json!("checkbox"), json!("date"), json!("datetime"), Value::Null]);
    assert_eq!(p[1]["value"], json!(["a", "b"]));
    assert_eq!(p[2]["value"], "4.50", "as written");
    assert_eq!(p[6]["value"], "nested:\n  x: 1");
    let y = props_set(yaml, "done", r#"{"kind":"checkbox","value":false}"#).unwrap();
    assert_eq!(props_parse(&y)[3]["value"], false);
    let y = props_set(&y, "new", r#"{"kind":"list","value":["x"]}"#).unwrap();
    assert_eq!(props_parse(&y).as_array().unwrap().last().unwrap()["key"], "new");
    assert!(props_set(&y, "k", r#"{"kind":"nope","value":1}"#).is_err());
    let y = props_rename(&y, "title", "名称");
    let y = props_move(&y, "名称", 2);
    assert_eq!(props_parse(&y)[2]["key"], "名称");
    let y = props_remove(&y, "nested");
    assert!(!y.contains("nested"));
    assert_eq!(props_free_key(&y, "tags"), "tags 1");
    assert_eq!(props_free_key(&y, "属性"), "属性");
    // on a page: one step, drawn again in the other pane
    let mut s = Session::open("---\ntags: [a]\n---\n# T\n\nx\n".as_bytes(), Kind::Md, "Note").unwrap();
    s.exec(&json!({ "op": "insertText", "text": "" })).ok();
    let before = s.props();
    let next = props_set(before.as_deref().unwrap(), "status", r#"{"kind":"text","value":"草稿"}"#).unwrap();
    let ch = s.exec(&json!({ "op": "setProps", "yaml": next })).unwrap();
    assert_eq!(ch["props"], true);
    assert!(s.serialize().contains("status: 草稿"), "{}", s.serialize());
    assert_eq!(s.exec(&json!({ "op": "setProps", "yaml": next })).unwrap()["props"], false, "the same: nothing");
    s.exec(&json!({ "op": "undo" })).unwrap();
    assert_eq!(s.props(), before);
}

/// Vim 编辑模式 through exec ops (the desktop's src/editor/vim.rs): keys edit as any op does (undo,
/// the Change), the view's commands come back, Visual and Flash in UTF-16.
#[test]
fn vim_keys_through_exec() {
    let key = |s: &mut Session, k: Value| s.exec(&json!({ "op": "vim", "key": k })).unwrap();
    let ch = |s: &mut Session, c: &str| key(s, json!({ "ch": c }));
    let mut s = open("<title>T</title><p>一二 hello world</p><p>second line</p>");
    let u = s.units();
    s.exec(&json!({ "op": "select", "selection": { "anchor": { "block": u[1], "offset": 0 }, "head": { "block": u[1], "offset": 0 } } })).unwrap();
    // off: nothing taken
    assert_eq!(ch(&mut s, "x")["vim"]["consumed"], false);
    assert_eq!(text(&s, u[1]), "一二 hello world");
    s.set_typing(&json!({ "vim": true }));
    let c = ch(&mut s, "x");
    assert_eq!((c["vim"]["consumed"].clone(), c["vim"]["mode"].clone()), (json!(true), json!("normal")));
    assert_eq!(c["blocks"], json!([u[1]]), "drawn again");
    assert_eq!(text(&s, u[1]), "二 hello world");
    // a pending operator shows in the badge; dd takes the line, one undo step
    assert_eq!(ch(&mut s, "d")["vim"]["pending"], "d");
    ch(&mut s, "d");
    assert_eq!(s.roots().len(), 1, "{:?}", s.roots());
    s.exec(&json!({ "op": "undo" })).unwrap();
    assert_eq!(text(&s, u[1]), "二 hello world");
    // the view's commands
    assert_eq!(ch(&mut s, "j")["vim"]["view"], json!({ "t": "moveVertical", "count": 1, "down": true, "extend": false }));
    assert_eq!(ch(&mut s, "/")["vim"]["view"]["t"], "openFind");
    assert_eq!(key(&mut s, json!({ "ch": "d", "ctrl": true }))["vim"]["view"]["t"], "halfPage");
    // Insert, typed text noted for `.`, Esc back
    s.exec(&json!({ "op": "select", "selection": { "anchor": { "block": u[2], "offset": 0 }, "head": { "block": u[2], "offset": 0 } } })).unwrap();
    assert_eq!(ch(&mut s, "i")["vim"]["mode"], "insert");
    s.exec(&json!({ "op": "insertText", "text": "ab" })).unwrap();
    s.exec(&json!({ "op": "vimNote", "text": "ab" })).unwrap();
    assert_eq!(key(&mut s, json!({ "named": "escape" }))["vim"]["mode"], "normal");
    assert_eq!(text(&s, u[2]), "absecond line");
    ch(&mut s, ".");
    assert_eq!(text(&s, u[2]), "aabbsecond line", "`.` types it again before the caret");
    // Visual: its part of the block in UTF-16 (after the CJK)
    s.exec(&json!({ "op": "select", "selection": { "anchor": { "block": u[1], "offset": 2 }, "head": { "block": u[1], "offset": 2 } } })).unwrap();
    s.exec(&json!({ "op": "vimMode", "to": "clamp" })).unwrap();
    assert_eq!(ch(&mut s, "v")["vim"]["mode"], "visual");
    ch(&mut s, "e");
    assert_eq!(s.vim_visual_range(u[1]), json!([2, 7]));
    key(&mut s, json!({ "named": "escape" }));
    assert_eq!(s.vim_visual_range(u[1]), Value::Null);
    // Flash: `s`, a letter, the targets in view, a label jumps
    assert_eq!(ch(&mut s, "s")["vim"]["view"]["t"], "startFlash");
    let r = ch(&mut s, "w");
    assert_eq!(r["vim"]["flash"], "refresh");
    let f = s.exec(&json!({ "op": "vimFlash", "visible": [{ "block": u[1], "from": 0, "to": 14 }, { "block": u[2], "from": 0, "to": 15 }] })).unwrap();
    let targets = f["vim"]["targets"].as_array().unwrap().clone();
    assert!(targets.iter().any(|t| t["block"] == u[1] && t["offset"] == 8), "{targets:?}");
    let t = targets.iter().find(|t| t["block"] == u[1] && t["offset"] == 8).unwrap();
    let j = ch(&mut s, t["label"].as_str().unwrap());
    assert_eq!(j["vim"]["flash"], "jumped");
    assert_eq!(s.selection()["head"], json!({ "block": u[1], "offset": 8 }));
    // off again: reset, nothing taken
    s.set_typing(&json!({ "vim": false }));
    assert_eq!(ch(&mut s, "x")["vim"]["consumed"], false);
}

/// 页面设置 › 全文首行缩进 (view.rs `indent_all_paragraphs`): one undo step, the counts for its toast.
#[test]
fn indent_all_with_its_counts() {
    let mut s = open("<title>T</title><p>一</p><p>二</p><h1>标题</h1><p></p>");
    let c = s.exec(&json!({ "op": "indentAll" })).unwrap();
    assert_eq!((c["indented"].clone(), c["paraIndents"].clone()), (json!(2), json!(2)), "{c}");
    assert_eq!(c["blocks"].as_array().unwrap().len(), 2, "drawn again");
    let again = s.exec(&json!({ "op": "indentAll" })).unwrap();
    assert_eq!((again["indented"].clone(), again["paraIndents"].clone()), (json!(0), json!(2)), "所有正文段落已有首行缩进");
    s.exec(&json!({ "op": "undo" })).unwrap();
    assert_eq!(s.exec(&json!({ "op": "indentAll" })).unwrap()["indented"], 2, "one step undone");
    let mut none = open("<title>T</title><h1>只有标题</h1>");
    let c = none.exec(&json!({ "op": "indentAll" })).unwrap();
    assert_eq!((c["indented"].clone(), c["paraIndents"].clone()), (json!(0), json!(0)), "文档中没有可缩进的正文段落");
    assert!(none.exec(&json!({ "op": "insertText", "text": "x" })).unwrap().get("indented").is_none(), "only after indentAll");
}

/// 文档信息 (docinfo.rs): times, counts, size and the row's settings, kept in the meta.
#[test]
fn doc_info_and_its_row() {
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-info");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let id = lib.create("doc", "页", None).unwrap();
    lib.save_doc(&id, "<title>页</title><p>Hello world 你好</p>").unwrap();
    let i = lib.doc_info(&id).unwrap();
    assert_eq!((i["words"].clone(), i["chars"].clone()), (json!(5), json!(13)), "the title counted, as quiet info counts: {i}");
    assert!(i["size"].as_u64().unwrap() > 0 && i["created"].as_u64().unwrap() > 0 && i["modified"].as_u64().unwrap() > 0, "{i}");
    assert_eq!(i["row"], json!({ "hidden": false, "created": false, "modified": true }), "the default: 修改时间 alone");
    lib.set_info_row(&id, false, true, false).unwrap();
    let mut again = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let e = again.list().as_array().unwrap().iter().find(|e| e["id"] == id.as_str()).unwrap().clone();
    assert_eq!(e["infoRow"], json!({ "hidden": false, "created": true, "modified": false }), "kept");
    assert_eq!(again.doc_info(&id).unwrap()["row"]["created"], true);
    assert!(again.doc_info("nope").is_err());
    // the open page's own counts, unsaved edits too; a front-matter date as its creation
    let s = open("<title>T</title><p>one two</p>");
    assert_eq!(s.stats(), json!({ "words": 3, "chars": 7, "created": null }));
    let p = crate::extras::palette();
    assert_eq!((p["text"].as_array().unwrap().len(), p["highlight"].as_array().unwrap().len(), p["text"][2]["hex"].clone()), (8, 16, json!("#d83931")));
    assert_eq!(crate::extras::custom_color("#37F").as_deref(), Some("#3377ff"));
}

/// What a sync writes over is kept as a version first (`Store::keep_replaced`, the desktop's
/// `objects::before_sync`), found by its file: within 本机版本历史's switch.
#[test]
fn a_synced_replacement_is_kept_as_a_version() {
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-sync-keep");
    let root = dir.path().to_str().unwrap().to_string();
    let mut lib = crate::library::Library::open(&root).unwrap();
    let id = lib.create("doc", "页", None).unwrap();
    lib.save_doc(&id, "<title>页</title><p>A 在线改</p>").unwrap();
    let file = lib.list().as_array().unwrap().iter().find(|e| e["id"] == id.as_str()).unwrap()["path"].as_str().unwrap().to_string();
    let path = format!("{root}/{file}");
    let before = lib.versions(&id).as_array().unwrap().len();
    let previous = String::from_utf8(fdl_core::api::util::vfs::read(&path).unwrap()).unwrap();
    assert!(lib.keep_replaced_at(&path, &previous));
    let after = lib.versions(&id);
    assert_eq!(after.as_array().unwrap().len(), before + 1, "{after}");
    let name = after[0]["name"].as_str().unwrap().to_string();
    assert!(lib.version(&id, &name).unwrap().contains("A 在线改"));
    assert!(!lib.keep_replaced_at(&format!("{root}/nope.xml"), "x"), "not a page");
    lib.set_keeps_history(false).unwrap();
    assert!(lib.keep_replaced_at(&path, "<title>页</title><p>别的</p>"));
    assert_eq!(lib.versions(&id).as_array().unwrap().len(), before + 1, "本机版本历史 off: none kept");
}

/// 创建副本, 存为模板 and 从模板新建 as the core makes them (folders.rs): a folder whole, what its pages
/// mention of each other pointing at the copies; a template's names and pages with placeholders filled.
#[test]
fn copies_and_templates_as_the_core_makes_them() {
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-copies");
    let mut lib = crate::library::Library::open(dir.path().to_str().unwrap()).unwrap();
    let folder = lib.create("folder", "周报 {{date}}", None).unwrap();
    let a = lib.create("doc", "甲", Some(&folder)).unwrap();
    let b = lib.create("doc", "乙", Some(&folder)).unwrap();
    lib.save_doc(&a, &format!("<title>甲</title><p>见 <cite type=\"doc\" doc-id=\"{b}\" file-type=\"docx\">乙</cite>，{{{{星期}}}}</p>")).unwrap();
    let kids = |lib: &mut crate::library::Library, f: &str| -> Vec<(String, String)> {
        lib.list().as_array().unwrap().iter().filter(|e| e["parent"] == f).map(|e| (e["id"].as_str().unwrap().to_string(), e["title"].as_str().unwrap().to_string())).collect()
    };
    let id_of = |v: &[(String, String)], t: &str| v.iter().find(|(_, x)| x == t).map(|(i, _)| i.clone()).unwrap();
    // 创建副本: the folder with both pages, 甲's copy mentioning 乙's copy
    let r = lib.duplicate(&folder, "周报 副本").unwrap();
    let copy = r["id"].as_str().unwrap().to_string();
    assert_eq!(r["warnings"], json!([]));
    let inside = kids(&mut lib, &copy);
    assert_eq!(inside.len(), 2, "{inside:?}");
    let (a2, b2) = (id_of(&inside, "甲"), id_of(&inside, "乙"));
    let xml = lib.open_doc(&a2).unwrap()["docxml"].as_str().unwrap().to_string();
    assert!(xml.contains(&format!("doc-id=\"{b2}\"")) && !xml.contains(&format!("doc-id=\"{b}\"")), "relinked: {xml}");
    assert!(xml.contains("{{星期}}"), "a copy leaves placeholders as they are");
    // 存为模板: the 模板 folder made, the copy under its own name
    assert_eq!(lib.templates_folder(None).unwrap(), None);
    let t = lib.save_as_template(&folder, "模板").unwrap()["id"].as_str().unwrap().to_string();
    let tf = lib.templates_folder(None).unwrap().expect("made");
    assert_eq!(lib.templates(), vec![t.clone()]);
    assert!(lib.save_as_template(&tf, "模板").is_err(), "模板文件夹不能存为模板");
    lib.save_doc(&b, "<title>乙 {{date:MM/DD}}</title><p>{{weekday}}</p>").unwrap();
    let page = lib.save_as_template(&b, "模板").unwrap()["id"].as_str().unwrap().to_string();
    assert_eq!(lib.templates().len(), 2, "in the same folder");
    // 从模板新建 at 2026-12-16 12:00 local: the folder's name and the pages filled, links to the copies
    let now = (fdl_core::api::util::time::local_to_unix(2026, 12, 16, 12, 0)) as u64;
    let made = lib.from_template(&t, None, now, true).unwrap()["id"].as_str().unwrap().to_string();
    let e = lib.list().as_array().unwrap().iter().find(|e| e["id"] == made.as_str()).unwrap().clone();
    assert_eq!(e["title"], "周报 2026-12-16", "{e}");
    let inside = kids(&mut lib, &made);
    let (a3, b3) = (id_of(&inside, "甲"), id_of(&inside, "乙"));
    let xml = lib.open_doc(&a3).unwrap()["docxml"].as_str().unwrap().to_string();
    assert!(xml.contains("星期三") && xml.contains(&format!("doc-id=\"{b3}\"")), "{xml}");
    let one = lib.from_template(&page, Some(&folder), now, false).unwrap()["id"].as_str().unwrap().to_string();
    let xml = lib.open_doc(&one).unwrap()["docxml"].as_str().unwrap().to_string();
    assert!(xml.contains("Wednesday") && xml.contains("<title>乙 12/16</title>"), "a page's title and text filled: {xml}");
    assert!(lib.from_template("nope", None, now, true).is_err());
}

/// 置顶's own order kept in the library (`pins`): each entry's key and pin time, a key written alone,
/// the keys for an order across top-level folders (ids opaque), a new pin's key on top.
#[test]
fn pins_keep_their_order_in_the_library() {
    use crate::library::Library;
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-pins");
    let mut lib = Library::open(dir.path().to_str().unwrap()).unwrap();
    let (a, b) = (lib.create("doc", "甲", None).unwrap(), lib.create("doc", "乙", None).unwrap());
    lib.set_pinned(&a, true).unwrap();
    let e = |lib: &mut Library, id: &str| lib.list().as_array().unwrap().iter().find(|e| e["id"] == id).unwrap().clone();
    let ea = e(&mut lib, &a);
    assert_eq!(ea["pinOrder"], json!(null));
    assert!(ea["pinnedAt"].as_u64().unwrap() > 1_700_000_000_000, "ms: {ea}");
    let top = Library::pin_top_key(&[None]);
    lib.set_pin_key(&b, &top).unwrap();
    assert_eq!((e(&mut lib, &b)["pinned"].clone(), e(&mut lib, &b)["pinOrder"].clone()), (json!(true), json!(top)), "pinned, at its key");
    // 乙 placed, 甲 not: 甲 dragged above 乙 places 甲 alone, before 乙's key
    let w = Library::pin_keys_for(&json!([["r2#甲", null], ["r1#乙", top]])).unwrap();
    let w = w.as_array().unwrap();
    assert_eq!(w.len(), 1, "{w:?}");
    assert_eq!(w[0][0], "r2#甲");
    assert!(w[0][1].as_str().unwrap() < top.as_str());
    lib.set_pin_key(&a, w[0][1].as_str().unwrap()).unwrap();
    let again = Library::open(dir.path().to_str().unwrap()).map(|mut l| e(&mut l, &a)).unwrap();
    assert_eq!(again["pinOrder"], w[0][1], "kept in the meta");
    assert!(again["pinnedAt"].is_u64(), "read back as the core dates it (never written): {again}");
    let new = Library::pin_top_key(&[None, Some("bad key".into()), Some(top.clone())]);
    assert!(new < top, "a new pin goes on top: {new} {top}");
    assert!(Library::pin_keys_for(&json!({"no": 1})).is_err());
}

/// 搜索 as the desktop's dialog (`fdl_core::api::library::search`): terms, titles first, a summary with its hits,
/// further hits on later lines found again in the open page, tags and their line, 在文件夹内置顶.
#[test]
fn search_tags_and_folder_pins_as_the_desktop() {
    use crate::library::Library;
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-search");
    let mut lib = Library::open(dir.path().to_str().unwrap()).unwrap();
    let a = lib.create("doc", "苹果笔记", None).unwrap();
    let b = lib.create("md", "Notes", None).unwrap();
    lib.save_doc(&a, "<title>苹果笔记</title><p>只有标题</p>").unwrap();
    lib.save_doc(&b, "<title>Notes</title><properties><property name=\"tags\" type=\"list\"><item>读书/科幻</item></property><property name=\"状态\">在读</property></properties><p>一个苹果 here</p><p>no fruit</p><p>苹果 pie 苹果</p><p>big 苹果</p><p>苹果</p><p>苹果 again</p>").unwrap();
    let hits = lib.search("  苹果 ", 50, &json!({}));
    let h = hits.as_array().unwrap();
    assert_eq!((h[0]["id"].clone(), h[0]["in"].clone(), h[1]["id"].clone(), h[1]["in"].clone()), (json!(a), json!("title"), json!(b), json!("body")), "{hits}");
    assert_eq!(h[0]["snippet"], "", "no hit in its body: no summary");
    let s = h[1]["snippet"].as_str().unwrap();
    assert!(s.starts_with("一个苹果 here"), "{s}");
    assert_eq!(h[1]["hits"][0], json!([2, 4]), "UTF-16");
    let lines = h[1]["lines"].as_array().unwrap();
    assert_eq!(lines.len(), 3, "up to three further lines: {lines:?}");
    assert_eq!(lines[0]["text"], "苹果 pie 苹果");
    assert_eq!(lines[0]["hits"], json!([[0, 2], [7, 9]]));
    assert_eq!(lines[1]["anchor"], json!({ "term": "苹果", "line": "big 苹果", "nth": 0 }));
    assert_eq!(h[1]["anchor"]["line"], "一个苹果 here");
    assert_eq!(h[1]["tags"], json!(["读书/科幻"]));
    // opened at a further hit: its block and range
    let doc = lib.open_doc(&b).unwrap();
    let sess = Session::open(doc["docxml"].as_str().unwrap().as_bytes(), Kind::Xml, "Notes").unwrap();
    let at = sess.body_hit("苹果", Some("big 苹果"), 0);
    assert_eq!((at["start"].clone(), at["end"].clone()), (json!(4), json!(6)), "{at}");
    assert_eq!(sess.block(at["block"].as_u64().unwrap())["spans"][0]["text"], "big 苹果");
    assert_eq!(sess.body_hit("苹果", None, 0)["start"], 2, "the first");
    assert!(sess.body_hit("梨", None, 0).is_null());
    // the toggles, tags and 属性 filters
    assert_eq!(lib.search("苹果", 50, &json!({ "titleOnly": true })).as_array().unwrap().len(), 1);
    assert_eq!(lib.search("PIE", 50, &json!({ "case": true })), json!([]));
    assert_eq!(lib.search("#读书", 50, &json!({}))[0]["id"], b.as_str());
    assert_eq!(lib.search("tag:读书/科幻 here", 50, &json!({}))[0]["id"], b.as_str());
    assert_eq!(lib.search("tag:工作", 50, &json!({})), json!([]));
    assert_eq!(lib.prop_keys(), ["tags", "状态"]);
    assert_eq!(lib.search("状态:在读", 50, &json!({}))[0]["id"], b.as_str());
    assert_eq!(lib.search("状态:在读", 50, &json!({ "propKeys": ["owner"] })), json!([]), "another library's keys: text then");
    let pages = lib.page_tags();
    assert_eq!(pages, vec![vec!["读书/科幻".to_string()]]);
    assert_eq!(Library::tag_counts(&pages), json!([{ "tag": "读书/科幻", "count": 1 }]));
    assert_eq!(Library::tag_line(&pages, ""), json!({ "under": null, "chips": [{ "tag": "读书", "label": "读书", "count": 1, "nested": true }] }));
    assert_eq!(Library::tag_line(&pages, "tag:读书 ")["under"], "读书");
    assert!(Library::tag_line(&pages, "nothing").is_null());
    // 在文件夹内置顶
    assert_eq!(lib.list().as_array().unwrap().iter().find(|e| e["id"] == a.as_str()).unwrap()["folderPinned"], false);
    lib.set_folder_pinned(&a, true).unwrap();
    let again = Library::open(dir.path().to_str().unwrap()).unwrap().list();
    assert_eq!(again.as_array().unwrap().iter().find(|e| e["id"] == a.as_str()).unwrap()["folderPinned"], true, "kept in the meta");
}

/// 瀑布流's pictures (src/masonry/scan.rs): a folder's own, deep under it too (not hidden folders),
/// sizes from the headers, less those a page shows.
#[test]
fn a_folders_pictures_as_the_masonry_lists_them() {
    use crate::library::Library;
    let dir = fdl_core::api::util::vfs::TestDir::new("web-core-pictures");
    let root = dir.path().to_path_buf();
    let mut lib = Library::open(root.to_str().unwrap()).unwrap();
    let png = |w: u32, h: u32| [b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".as_slice(), &w.to_be_bytes(), &h.to_be_bytes(), &[8, 6, 0, 0, 0]].concat();
    let folder = lib.create("folder", "相册", None).unwrap();
    let at = root.join("相册");
    for (p, b) in [("wide.png", png(30, 10)), ("sub/tall.PNG", png(10, 40)), (".hidden/x.png", png(5, 5)), ("broken.jpg", b"nope".to_vec()), ("note.txt", b"x".to_vec())] {
        fdl_core::api::util::vfs::create_dir_all(at.join(p).parent().unwrap()).unwrap();
        fdl_core::api::util::vfs::write(at.join(p), b).unwrap();
    }
    // a page's own picture, beside it in the folder: not the folder's
    let page = lib.create("doc", "游记", Some(&folder)).unwrap();
    fdl_core::api::util::vfs::write(at.join("shown.png"), png(2, 2)).unwrap();
    // as the editor gives it (the picture's place resolved, `load_for_edit`), written back relative
    lib.save_doc(&page, &format!("<title>游记</title><img href=\"{}\"/>", at.join("shown.png").display())).unwrap();
    assert!(lib.open_doc(&page).unwrap()["docxml"].as_str().unwrap().contains("shown.png"));
    let names = |v: &Value| { let mut n: Vec<String> = v.as_array().unwrap().iter().map(|p| p["name"].as_str().unwrap().to_string()).collect(); n.sort(); n };
    let top = lib.pictures(Some(&folder), false).unwrap();
    assert_eq!(names(&top), ["broken.jpg", "wide.png"], "{top}");
    let wide = top.as_array().unwrap().iter().find(|p| p["name"] == "wide.png").unwrap();
    assert_eq!((wide["path"].clone(), wide["w"].clone(), wide["h"].clone()), (json!("相册/wide.png"), json!(30), json!(10)));
    assert!(wide["modified"].as_u64().unwrap() > 1_700_000_000 && wide["created"].as_u64().unwrap() <= wide["modified"].as_u64().unwrap());
    let broken = top.as_array().unwrap().iter().find(|p| p["name"] == "broken.jpg").unwrap();
    assert_eq!((broken["w"].clone(), broken["h"].clone()), (json!(0), json!(0)), "unread: shown square");
    let deep = lib.pictures(Some(&folder), true).unwrap();
    assert_eq!(names(&deep), ["broken.jpg", "tall.PNG", "wide.png"]);
    assert_eq!(deep.as_array().unwrap().iter().find(|p| p["name"] == "tall.PNG").unwrap()["path"], "相册/sub/tall.PNG");
    assert_eq!(names(&lib.pictures(None, true).unwrap()), ["broken.jpg", "tall.PNG", "wide.png"], "from the top-level folder");
    assert_eq!(lib.pictures(None, false).unwrap(), json!([]));
    assert!(lib.pictures(Some(&page), false).is_err(), "a page is not a folder");
}
