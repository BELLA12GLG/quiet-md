//! Converting documents: Markdown in and out, DocxXML (the file format), pasted text and HTML, and
//! imports from other apps (思源).

pub use crate::{docxml, markdown, paste, siyuan};
pub use crate::clip_html;

use crate::model::Document;
use std::path::{Path, PathBuf};

/// What 导出 › Markdown gives a client without the library's files beside it: the text (its 属性 as front
/// matter), the pictures to fetch and pack (`files`: the source as the document names it, the path beside
/// the .md) and what the export made (`generated`: path beside the .md, contents).
pub struct MarkdownExport { pub text: String, pub files: Vec<(String, String)>, pub generated: Vec<(String, String)> }

/// 导出 › Markdown (the desktop's transfer.rs `export_markdown`, markdown.rs `export_to`) where the
/// library's files are elsewhere (the web page; its Worker has them): with `assets` (所有内容) its local
/// pictures named under that folder. `library` is the document's top-level folder, its sources absolute
/// paths under it; none: a scratch root, the sources relative.
pub fn export_markdown(doc: &Document, assets: Option<&str>, library: Option<&str>) -> MarkdownExport {
    use crate::vfs;
    // export resolves a local source only where a file is, so each one the document names is stood in
    // for, empty, under `library` (in this process's file system), and `files` gives the sources back as
    // the document has them (the client fetches their bytes); the stand-ins go again after.
    let root = PathBuf::from(library.filter(|l| l.starts_with('/')).unwrap_or("/quiet-export"));
    let mut made = Vec::new();
    if assets.is_some() {
        let xml = docxml::serialize(doc);
        for attr in ["src=\"", "path=\""] {
            for v in xml.split(attr).skip(1).filter_map(|r| r.split('"').next()) {
                let v = v.replace("&amp;", "&").replace("&quot;", "\"").replace("&lt;", "<").replace("&gt;", ">").replace("&apos;", "'");
                if v.is_empty() || v.contains("://") || v.starts_with("data:") || v.split('/').any(|c| c == "..") { continue }
                let at = if v.starts_with('/') { PathBuf::from(&v) } else { root.join(&v) };
                if !at.starts_with(&root) || vfs::PathExt::fs_exists(at.as_path()) { continue }
                if let Some(d) = at.parent() { let _ = vfs::create_dir_all(d); }
                if vfs::write(&at, b"").is_ok() { made.push(at); }
            }
        }
    }
    let out = markdown::export(doc, &markdown::Options { assets, library_dir: Some(&root), ..Default::default() });
    let src = |p: &Path| if library.is_some() { p.to_string_lossy().into_owned() } else { p.strip_prefix(&root).map(|r| r.to_string_lossy().into_owned()).unwrap_or_else(|_| p.to_string_lossy().into_owned()) };
    let files = out.files.iter().map(|(p, rel)| (src(p), rel.clone())).collect();
    for f in made { let _ = vfs::remove_file(f); }
    let mut text = out.text;
    if let Some(yaml) = doc.props.as_deref().filter(|y| !crate::props::parse(y).is_empty()) { text = format!("{}{text}", markdown::framed_front(yaml, "")); }
    MarkdownExport { text, files, generated: out.generated }
}

/// A document as an HTML page under its title (导出 › HTML and the clipboard's HTML).
pub fn to_html(doc: &Document) -> String {
    let title = crate::model::display_title(&doc.title.text);
    let body = clip_html::blocks_to_html(&doc.blocks, Path::new(""));
    let title = title.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    clip_html::html_page(&format!("<h1>{title}</h1>{body}"))
}
