//! What the other lines take from the engine besides a document: boards (L8, Excalidraw), 数据表
//! (L7), exports. The least each needs now; more as they ask.
use crate::session::{Kind, parse};
use serde_json::{Value, json};

/// A `.excalidraw` file as the compact scene a board block holds (Excalidraw's `elements`,
/// `files`, `appState`).
pub fn board_scene(file: &str) -> Result<String, String> {
    fdl_core::whiteboard::Board::from_file(file).map(|b| b.scene_json()).map_err(|e| e.to_string())
}

/// A scene (what Excalidraw's onChange gives, as JSON) as a `.excalidraw` file, the way the
/// desktop writes it: deleted elements dropped, our `source`.
pub fn board_file(scene: &str) -> Result<String, String> {
    fdl_core::whiteboard::Board::from_scene(scene, fdl_core::whiteboard::DEFAULT_HEIGHT).map(|b| b.file_json()).ok_or_else(|| "not an Excalidraw scene".into())
}

/// Elements copied from a board (ours or excalidraw.com's) or a whole `.excalidraw`, as a scene.
pub fn board_from_clipboard(text: &str) -> Option<String> { fdl_core::whiteboard::Board::from_clipboard(text).map(|b| b.scene_json()) }

/// A document (its file's bytes) as Markdown, the way 导出 › Markdown writes it.
pub fn to_markdown(bytes: &[u8], kind: Kind, name: &str) -> Result<String, String> {
    Ok(fdl_core::markdown::export(&parse(bytes, kind, name)?, &Default::default()).text)
}

/// A document as an HTML page (导出 › HTML and the clipboard's HTML).
pub fn to_html(bytes: &[u8], kind: Kind, name: &str) -> Result<String, String> {
    let doc = parse(bytes, kind, name)?;
    let title = fdl_core::model::display_title(&doc.title.text);
    let body = fdl_core::clip_html::blocks_to_html(&doc.blocks, std::path::Path::new(""));
    Ok(fdl_core::clip_html::html_page(&format!("<h1>{}</h1>{body}", escape(&title))))
}

fn escape(s: &str) -> String { s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;") }

/// A document's plain text (search, the list's snippet, word counts).
pub fn plain_text(bytes: &[u8], kind: Kind, name: &str) -> Result<String, String> { Ok(parse(bytes, kind, name)?.plain_text()) }

/// Markdown (pasted or imported) as DocxXML blocks, for `insertBlocks` or a new page.
pub fn markdown_to_docxml(md: &str) -> String {
    let blocks = fdl_core::paste::markdown_to_blocks(md, Default::default());
    fdl_core::docxml::serialize(&fdl_core::model::Document { blocks, ..Default::default() })
}

/// HTML as DocxXML blocks.
pub fn html_to_docxml(html: &str) -> String {
    fdl_core::docxml::serialize(&fdl_core::model::Document { blocks: fdl_core::paste::html_to_blocks(html), ..Default::default() })
}

/// 数据表: a new base (`table::wire`, what the panel and the Worker pass), one table of one text column.
pub fn table_blank(name: &str, column: &str) -> Vec<u8> {
    let base = fdl_core::table::model::Base::blank_named(fdl_core::time::now_ms() as i64, name, column);
    fdl_core::table::wire::encode(&base, &Default::default())
}

/// 数据表: the records a view shows, in its order, filtered and sorted (`table::query::run`).
pub fn table_query(wire: &[u8], table: Option<&str>, view: Option<&str>) -> Result<Value, String> {
    let (base, _) = fdl_core::table::wire::decode(wire).map_err(|e| e.to_string())?;
    let t = match table { Some(n) => base.table_named(n), None => base.tables.first() }.ok_or("no such table")?;
    let v = match view { Some(n) => t.views.iter().find(|v| v.name == n), None => t.views.first() }.ok_or("no such view")?;
    let r = fdl_core::table::query::run(&base, t, v);
    Ok(json!({ "table": t.name, "view": v.name, "records": r.records.iter().map(|&i| t.records[i].id).collect::<Vec<_>>() }))
}
