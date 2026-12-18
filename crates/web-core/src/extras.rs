//! What the other lines take from the engine besides a document: boards (L8, Excalidraw), 数据表
//! (L7), exports. The least each needs now; more as they ask.
use crate::session::{Kind, parse};
use serde_json::{Value, json};

/// A `.excalidraw` file as the compact scene a board block holds (Excalidraw's `elements`,
/// `files`, `appState`).
pub fn board_scene(file: &str) -> Result<String, String> {
    fdl_core::api::board::whiteboard::Board::from_file(file).map(|b| b.scene_json()).map_err(|e| e.to_string())
}

/// A scene (what Excalidraw's onChange gives, as JSON) as a `.excalidraw` file, the way the
/// desktop writes it: deleted elements dropped, our `source`.
pub fn board_file(scene: &str) -> Result<String, String> {
    fdl_core::api::board::whiteboard::Board::from_scene(scene, fdl_core::api::board::whiteboard::DEFAULT_HEIGHT).map(|b| b.file_json()).ok_or_else(|| "not an Excalidraw scene".into())
}

/// A board block's picture before Excalidraw loads (L8): `export_svg` as the desktop's thumbnail and
/// exports draw it, the canvas color behind, `dark` through upstream's dark filter. `hrefs` maps an
/// image file's id to the URL it shows (a blob: from `Backend.assetUrl`); text is measured by `m`
/// (the page's canvas with the board fonts). No fonts are inlined: the page has them. None when
/// `scene` isn't a scene.
pub fn board_svg(scene: &str, dark: bool, hrefs: &serde_json::Map<String, Value>, m: &dyn fdl_core::api::board::text_measure::Measure) -> Option<String> {
    use fdl_core::api::board::export_svg::{SvgExportOpts, export_to_svg};
    let b = fdl_core::api::board::whiteboard::Board::from_scene(scene, fdl_core::api::board::whiteboard::DEFAULT_HEIGHT)?;
    let href = |f: &fdl_core::api::board::types::FileData| hrefs.get(&f.id).and_then(Value::as_str).map(str::to_string).or_else(|| f.data_url.clone());
    let opts = SvgExportOpts { background: b.app.view_background_color.clone(), dark, image_href: Some(&href), ..Default::default() };
    Some(export_to_svg(&b.elements, &b.files, m, &opts))
}

/// The library paths of a scene's image files (id → `.assets/…`), for `Backend.assetUrl`.
pub fn board_files(scene: &str) -> String {
    let Some(b) = fdl_core::api::board::whiteboard::Board::from_scene(scene, fdl_core::api::board::whiteboard::DEFAULT_HEIGHT) else { return "{}".into() };
    let m: serde_json::Map<String, Value> = b.files.iter().filter_map(|(k, f)| Some((k.clone(), json!({ "path": f.path.clone()?, "mimeType": f.mime_type })))).collect();
    Value::Object(m).to_string()
}

/// Elements copied from a board (ours or excalidraw.com's) or a whole `.excalidraw`, as a scene.
pub fn board_from_clipboard(text: &str) -> Option<String> { fdl_core::api::board::whiteboard::Board::from_clipboard(text).map(|b| b.scene_json()) }

/// A document (its file's bytes) as Markdown, the way 导出 › Markdown writes it.
pub fn to_markdown(bytes: &[u8], kind: Kind, name: &str) -> Result<String, String> {
    Ok(fdl_core::api::convert::markdown::export(&parse(bytes, kind, name)?, &Default::default()).text)
}

/// 导出 › Markdown (transfer.rs `export_markdown`, markdown.rs `export_to`): the text with its 属性 as
/// front matter; with `assets` (所有内容) its local pictures named under that folder, as `files`
/// (source, path beside the .md) for the page to fetch and pack, and what the export made (`generated`).
pub fn export_markdown(bytes: &[u8], kind: Kind, name: &str, assets: Option<&str>, library: Option<&str>) -> Result<Value, String> {
    let doc = parse(bytes, kind, name)?;
    // The page has no library files (the worker keeps them): export resolves a local source only
    // where a file is, so each one the document names is stood in for, empty, in the page's own
    // memory under `library` (the document's top-level folder), and `files` gives the sources back as
    // the document has them (the page fetches their bytes); the stand-ins go again after.
    let root = std::path::PathBuf::from(library.filter(|l| l.starts_with('/')).unwrap_or("/quiet-export"));
    let mut made = Vec::new();
    if assets.is_some() {
        let xml = fdl_core::api::convert::docxml::serialize(&doc);
        for attr in ["src=\"", "path=\""] {
            for v in xml.split(attr).skip(1).filter_map(|r| r.split('"').next()) {
                let v = v.replace("&amp;", "&").replace("&quot;", "\"").replace("&lt;", "<").replace("&gt;", ">").replace("&apos;", "'");
                if v.is_empty() || v.contains("://") || v.starts_with("data:") || v.split('/').any(|c| c == "..") { continue }
                let at = if v.starts_with('/') { std::path::PathBuf::from(&v) } else { root.join(&v) };
                if !at.starts_with(&root) || fdl_core::api::util::vfs::PathExt::fs_exists(at.as_path()) { continue }
                if let Some(d) = at.parent() { let _ = fdl_core::api::util::vfs::create_dir_all(d); }
                if fdl_core::api::util::vfs::write(&at, b"").is_ok() { made.push(at); }
            }
        }
    }
    let out = fdl_core::api::convert::markdown::export(&doc, &fdl_core::api::convert::markdown::Options { assets, library_dir: Some(&root), ..Default::default() });
    // a library's sources are its absolute paths, as the page's documents carry them; the scratch root's, relative
    let src = |p: &std::path::Path| if library.is_some() { p.to_string_lossy().into_owned() } else { p.strip_prefix(&root).map(|r| r.to_string_lossy().into_owned()).unwrap_or_else(|_| p.to_string_lossy().into_owned()) };
    let files: Vec<Value> = out.files.iter().map(|(p, rel)| json!({ "src": src(p), "rel": rel })).collect();
    for f in made { let _ = fdl_core::api::util::vfs::remove_file(f); }
    let mut text = out.text;
    if let Some(yaml) = doc.props.as_deref().filter(|y| !fdl_core::api::doc::props::parse(y).is_empty()) { text = format!("{}{text}", fdl_core::api::convert::markdown::framed_front(yaml, "")); }
    Ok(json!({ "text": text, "files": files,
        "generated": out.generated.iter().map(|(rel, text)| json!({ "rel": rel, "text": text })).collect::<Vec<_>>() }))
}

/// A document as an HTML page (导出 › HTML and the clipboard's HTML).
pub fn to_html(bytes: &[u8], kind: Kind, name: &str) -> Result<String, String> {
    let doc = parse(bytes, kind, name)?;
    let title = fdl_core::api::doc::model::display_title(&doc.title.text);
    let body = fdl_core::api::convert::clip_html::blocks_to_html(&doc.blocks, std::path::Path::new(""));
    Ok(fdl_core::api::convert::clip_html::html_page(&format!("<h1>{}</h1>{body}", escape(&title))))
}

fn escape(s: &str) -> String { s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;") }

/// A document's plain text (search, the list's snippet, word counts).
pub fn plain_text(bytes: &[u8], kind: Kind, name: &str) -> Result<String, String> { Ok(parse(bytes, kind, name)?.plain_text()) }

/// Markdown (pasted or imported) as DocxXML blocks, for `insertBlocks` or a new page.
pub fn markdown_to_docxml(md: &str) -> String {
    let blocks = fdl_core::api::convert::paste::markdown_to_blocks(md, Default::default());
    fdl_core::api::convert::docxml::serialize(&fdl_core::api::doc::model::Document { blocks, ..Default::default() })
}

/// HTML as DocxXML blocks.
pub fn html_to_docxml(html: &str) -> String {
    fdl_core::api::convert::docxml::serialize(&fdl_core::api::doc::model::Document { blocks: fdl_core::api::convert::paste::html_to_blocks(html), ..Default::default() })
}

/// 数据表: a new base (`table::wire`, what the panel and the Worker pass), one table of one text column.
pub fn table_blank(name: &str, column: &str) -> Vec<u8> {
    let base = fdl_core::api::doc::table_model::Base::blank_named(fdl_core::api::util::time::now_ms() as i64, name, column);
    fdl_core::api::table::wire::encode(&base, &Default::default())
}

/// 数据表: the records a view shows, in its order, filtered and sorted (`table::query::run`).
pub fn table_query(wire: &[u8], table: Option<&str>, view: Option<&str>) -> Result<Value, String> {
    let (base, _) = fdl_core::api::table::wire::decode(wire).map_err(|e| e.to_string())?;
    let t = match table { Some(n) => base.table_named(n), None => base.tables.first() }.ok_or("no such table")?;
    let v = match view { Some(n) => t.views.iter().find(|v| v.name == n), None => t.views.first() }.ok_or("no such view")?;
    let r = fdl_core::api::table::query::run(&base, t, v);
    Ok(json!({ "table": t.name, "view": v.name, "records": r.records.iter().map(|&i| t.records[i].id).collect::<Vec<_>>() }))
}

/// 待确认的改动 of a top-level folder at `root` (its key the cloud library's id): the conflict records
/// sync left in this worker's file system (`store::local_data_dir()`, as the sync worker wrote them),
/// each on its file as it is now (`conflict::pending`).
pub fn conflicts(key: &str, root: &str) -> Value {
    use fdl_core::api::sync::remote::cloud::conflict;
    serde_json::to_value(conflict::pending(&fdl_core::api::library::store::local_data_dir(), key, std::path::Path::new(root))).unwrap_or(Value::Array(vec![]))
}

/// A document's records (`path` in the folder), with what each kept and the other side's blocks: the bars over it.
pub fn conflicts_of(key: &str, path: &str) -> Value {
    use fdl_core::api::sync::remote::cloud::conflict;
    Value::Array(conflict::load(&fdl_core::api::library::store::local_data_dir(), key, path).into_iter().map(|(record, c)| {
        let mut v = serde_json::to_value(&c).unwrap_or(Value::Null);
        if let Value::Object(m) = &mut v { m.insert("record".into(), Value::String(record.to_string_lossy().into_owned())); }
        v
    }).collect())
}

/// A pick on record `record` of the folder at `root` (mine, theirs, both): applied to the file, the record gone.
pub fn settle(root: &str, record: &str, pick: &str) -> Result<(), String> {
    use fdl_core::api::sync::remote::cloud::conflict::{self, Pick};
    let pick = match pick { "mine" => Pick::Mine, "theirs" => Pick::Theirs, "both" => Pick::Both, p => return Err(format!("no such pick: {p}")) };
    conflict::settle(std::path::Path::new(root), std::path::Path::new(record), pick).map_err(|e| e.to_string())
}

// ---- 文档属性 (the desktop's editor/props.rs over fdl_core::api::doc::props): the panel reads the front matter as
// properties and writes it back through these, then `setProps` on the page

/// The properties in `yaml`, in order: `[{key, kind, value}]`, `kind` one of text, list, number,
/// checkbox, date, datetime with `value` a string (number as written), a string list or a bool; YAML
/// the panel doesn't edit `kind` null and `value` its lines as written.
pub fn props_parse(yaml: &str) -> Value {
    use fdl_core::api::doc::props::Value as V;
    Value::Array(fdl_core::api::doc::props::parse(yaml).into_iter().map(|p| {
        let (kind, value) = match p.value {
            V::Text(s) => ("text", json!(s)),
            V::List(l) => ("list", json!(l)),
            V::Number(s) => ("number", json!(s)),
            V::Checkbox(b) => ("checkbox", json!(b)),
            V::Date(s) => ("date", json!(s)),
            V::DateTime(s) => ("datetime", json!(s)),
            V::Raw(s) => return json!({ "key": p.key, "kind": null, "value": s }),
        };
        json!({ "key": p.key, "kind": kind, "value": value })
    }).collect())
}

/// `{kind, value}` as `props_parse` gives it, back to a value.
fn prop_value(v: &Value) -> Result<fdl_core::api::doc::props::Value, String> {
    use fdl_core::api::doc::props::Value as V;
    let s = || v["value"].as_str().map(str::to_string).ok_or_else(|| format!("{} needs a string value", v["kind"]));
    Ok(match v["kind"].as_str() {
        Some("text") => V::Text(s()?),
        Some("list") => V::List(v["value"].as_array().ok_or("list needs an array")?.iter().map(|x| x.as_str().unwrap_or_default().to_string()).collect()),
        Some("number") => V::Number(match &v["value"] { Value::Number(n) => n.to_string(), _ => s()? }),
        Some("checkbox") => V::Checkbox(v["value"].as_bool().ok_or("checkbox needs a bool")?),
        Some("date") => V::Date(s()?),
        Some("datetime") => V::DateTime(s()?),
        None if v["kind"].is_null() => V::Raw(s()?),
        k => return Err(format!("no such kind: {k:?}")),
    })
}

/// `yaml` with `key` set to `value` (`{kind, value}`), in its place or added last (`props::set`).
pub fn props_set(yaml: &str, key: &str, value: &str) -> Result<String, String> {
    let v: Value = serde_json::from_str(value).map_err(|e| e.to_string())?;
    Ok(fdl_core::api::doc::props::set(yaml, key, &prop_value(&v)?))
}
pub fn props_remove(yaml: &str, key: &str) -> String { fdl_core::api::doc::props::remove(yaml, key) }
pub fn props_rename(yaml: &str, from: &str, to: &str) -> String { fdl_core::api::doc::props::rename(yaml, from, to) }
/// `key` to position `to` among the properties (0 first).
pub fn props_move(yaml: &str, key: &str, to: usize) -> String { fdl_core::api::doc::props::move_to(yaml, key, to) }
/// A key not yet in `yaml`: `base`, else `base 1`, `base 2`…
pub fn props_free_key(yaml: &str, base: &str) -> String { fdl_core::api::doc::props::free_key(yaml, base) }

/// The colour panels' swatches in their order (`fdl_core::api::render::palette`, the desktop's overlays.rs): 字体颜色
/// (name, null first for the default, with its light-look hex), 背景颜色 (highlights), 高亮块 fills and
/// cell / block fills, two rows of eight each, null restoring the default; and how many colours of one's
/// own 最近使用 keeps and how many 我的配色 there are (settings.rs CUSTOM_COLORS, COLOR_PRESETS). Both
/// lists are the desktop's preferences, kept per device (preferences.json `custom_colors`,
/// `color_presets`, `last_colors`), not in the library.
pub fn palette() -> Value {
    use fdl_core::api::render::palette as p;
    json!({
        "text": p::FONT_COLORS.iter().map(|(n, v)| json!({ "name": n, "hex": format!("#{v:06x}") })).collect::<Vec<_>>(),
        "highlight": p::BG_COLORS, "callout": p::CALLOUT_BG_COLORS, "block": p::CELL_BG_COLORS, "hues": p::HUES,
        "recentMax": 8, "presetMax": 8,
    })
}

/// What one types in a panel's hex field as a colour of one's own (`#3370FF`, `3370ff`, `#37f` →
/// `#3370ff`), or None.
pub fn custom_color(input: &str) -> Option<String> { fdl_core::api::render::palette::custom_from_input(input) }

