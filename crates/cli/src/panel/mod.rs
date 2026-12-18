//! `quiet mcp --app`: Quiet itself in an agent's side panel (Codex's and Claude's MCP Apps), integrations/codex/PANEL.md.
//! The MCP side adds the app's tools and its `ui://` resource: one HTML page with everything inlined (the web
//! stack's panel build, webapp/apps/panel), whose data all goes through `tools/call` of the app-only tool
//! `quiet_panel` (app.rs). No server of its own: Claude's CSP lets the page reach nothing but its host.

mod app;
mod web;

use std::path::PathBuf;
use std::sync::Mutex;

use fdl_core::api::library::top_folders::TopFolders;
use serde_json::{Value, json};

use crate::{Input, execute};

const URI: &str = "ui://quiet/panel";
const MIME: &str = "text/html;profile=mcp-app";
const DOC: &str = "quiet://doc/";
/// What the web build and this server agree on: `quiet_panel`'s ops and their answers (app.rs, the page's
/// webapp/apps/panel/src/backend.ts). The build is published apart (web.rs) and fetched by this number and
/// `store::FORMAT`, so a build must work with every `quiet` of its number: change the ops so that an older
/// `quiet` or an older build would misread the other, and raise it (then publish a build: scripts/publish-web-panel.sh).
/// 1: the GPUI build on a 127.0.0.1 server (0.2.10–0.2.12); 2: the web stack's, through tools/call.
pub const API: u32 = 2;

pub struct Panel {
    web: Option<PathBuf>,
    app: app::App,
    /// The document `open_quiet` named last, for the page's next `boot`.
    open: Mutex<Option<String>>,
    library: Vec<String>,
}

/// Get the panel ready. `args`: `quiet mcp`'s; `library`: its `--library DIR` for every call.
pub fn start(args: &[String], library: &[String]) -> std::io::Result<Panel> {
    let opt = |k: &str| args.iter().position(|a| a == k).and_then(|i| args.get(i + 1)).cloned();
    // Given; else the one fetched from download.quiet.md for this API (web.rs), started now so the panel finds it ready.
    let web = opt("--web").map(PathBuf::from).or_else(|| std::env::var_os("QUIET_WEB_DIR").map(PathBuf::from));
    if web.is_none() { web::start(); }
    // As `Session::open` finds them: `--library DIR` alone, else the app's list (`QUIET_MD_HOME`, `QUIET_MD_FOLDERS`).
    let tops: Vec<(String, PathBuf)> = match library.get(1) {
        Some(d) => vec![("library".into(), std::path::absolute(d).unwrap_or_else(|_| PathBuf::from(d)))],
        None => TopFolders::entries().0.into_iter().filter(|e| e.path.is_dir()).map(|e| (e.key, e.path)).collect(),
    };
    Ok(Panel { web, app: app::App::new(tops), open: Mutex::new(None), library: library.to_vec() })
}

/// The panel's web build, fetched now if it isn't here (`quiet mcp --fetch-web`); `tick` sees how far it has got.
pub fn fetch_web(tick: &dyn Fn(&Value)) -> Result<PathBuf, String> { web::fetch(tick) }

/// A path for a `quiet://doc/` URI: `%`-encoded but for `/`.
fn encode(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~/".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

fn text(t: impl Into<String>, data: Value, failed: bool) -> Value { json!({ "content": [{ "type": "text", "text": t.into() }], "structuredContent": data, "isError": failed }) }

impl Panel {
    fn boot(&self) -> Value {
        json!({ "open": *self.open.lock().unwrap_or_else(|e| e.into_inner()), "platform": std::env::consts::OS, "api": API })
    }

    /// A `quiet` command line with `--json`: its parsed output, or the error's text.
    fn quiet(&self, args: &[&str]) -> Result<Value, String> {
        let mut raw = self.library.clone();
        raw.extend(args.iter().map(|s| s.to_string()));
        raw.push("--json".into());
        let mut out = String::new();
        match execute(raw, Input(Some(String::new())), &mut out) {
            Ok(()) => serde_json::from_str(out.trim()).map_err(|e| format!("{e}: {out}")),
            Err(e) => Err(e.text()),
        }
    }

    pub fn tools(&self) -> Vec<Value> {
        let s = |d: &str| json!({ "type": "string", "description": d });
        vec![
            json!({ "name": "open_quiet", "title": "Open Quiet", "description": "Open Quiet beside the conversation: the user's notes library, to read and edit. Give `path` (a document path or title, as `quiet` takes it) to show that document.",
                "inputSchema": { "type": "object", "properties": { "path": s("A document to show (optional)") } },
                "annotations": { "readOnlyHint": true, "destructiveHint": false, "openWorldHint": false },
                "_meta": { "ui": { "resourceUri": URI }, "ui/resourceUri": URI, "openai/ui": { "entrypoints": [{ "type": "thread" }, { "type": "global" }] } } }),
            json!({ "name": "open_in_quiet", "title": "Open in Quiet", "description": "Show a document (optionally at a block, DOC#REF) or a folder in the Quiet desktop app. It only navigates, and Quiet stays behind without taking the keyboard; set focus only when the user asks to switch to Quiet.",
                "inputSchema": { "type": "object", "properties": { "path": s("Document path, DOC#REF, or a folder"), "folder": { "type": "boolean" }, "focus": { "type": "boolean", "description": "Bring Quiet to the front (only when the user asks)" } }, "required": ["path"] },
                "annotations": { "readOnlyHint": true, "destructiveHint": false, "openWorldHint": false },
                "_meta": { "ui": { "resourceUri": URI, "visibility": ["model", "app"] }, "ui/resourceUri": URI } }),
            json!({ "name": "search_notes", "title": "Search notes", "description": "Documents in the Quiet library holding these words, best first, as links (quiet://doc/PATH, readable as Markdown).",
                "inputSchema": { "type": "object", "properties": { "query": s("Words to find (empty: recent documents)") }, "required": ["query"] },
                "annotations": { "readOnlyHint": true, "destructiveHint": false, "openWorldHint": false },
                "_meta": { "ui": { "resourceUri": URI, "visibility": ["model", "app"] }, "ui/resourceUri": URI } }),
            json!({ "name": "quiet_panel", "title": "Quiet panel", "description": "The Quiet panel's own calls (its library, documents and pictures). Only the panel uses it.",
                "inputSchema": { "type": "object", "properties": { "op": s("The operation"), "args": { "type": "object" } }, "required": ["op"] },
                "annotations": { "readOnlyHint": false, "destructiveHint": false, "openWorldHint": false },
                "_meta": { "ui": { "resourceUri": URI, "visibility": ["app"] }, "ui/resourceUri": URI } }),
        ]
    }

    /// A panel tool's MCP result; None for a tool that isn't one.
    pub fn call(&self, name: &str, args: &Value) -> Option<Value> {
        let path = args.get("path").and_then(Value::as_str).filter(|s| !s.is_empty());
        Some(match name {
            "open_quiet" => {
                *self.open.lock().unwrap_or_else(|e| e.into_inner()) = path.map(str::to_string);
                text(path.map_or("Quiet opened.".into(), |p| format!("Quiet opened at {p}.")), json!({ "path": path }), false)
            }
            "open_in_quiet" => {
                let Some(p) = path else { return Some(text("path: a document or folder", json!({}), true)) };
                let mut cmd = vec!["open"];
                if args.get("focus").and_then(Value::as_bool) == Some(true) { cmd.push("--focus"); }
                if args.get("folder").and_then(Value::as_bool) == Some(true) { cmd.push("--folder"); }
                cmd.push(p);
                let r = self.quiet(&cmd);
                match r { Ok(v) => text(format!("Opened {p} in Quiet."), v, false), Err(e) => text(e, json!({}), true) }
            }
            "quiet_panel" => {
                let op = args.get("op").and_then(Value::as_str).unwrap_or("");
                let a = args.get("args").cloned().unwrap_or(json!({}));
                let r = match op {
                    "boot" => Ok(self.boot()),
                    // What the host's CSP let the page do (webapp/apps/panel/src/csp.ts), kept where QUIET_PANEL_REPORT says.
                    "report" => {
                        if let Some(f) = std::env::var_os("QUIET_PANEL_REPORT") { let _ = std::fs::write(f, serde_json::to_string_pretty(&a).unwrap_or_default()); }
                        Ok(Value::Null)
                    }
                    _ => self.app.call(op, &a),
                };
                // A `structuredContent` must be an object: the value goes under `value`.
                match r { Ok(v) => json!({ "content": [{ "type": "text", "text": "ok" }], "structuredContent": { "value": v }, "isError": false }), Err(e) => text(e.clone(), json!({ "error": e }), true) }
            }
            "search_notes" => match self.search(args.get("query").and_then(Value::as_str).unwrap_or("")) {
                Ok(items) => {
                    let lines: Vec<String> = items.iter().map(|i| format!("{} — {}", i["title"].as_str().unwrap_or(""), i["uri"].as_str().unwrap_or(""))).collect();
                    text(if lines.is_empty() { "no documents".into() } else { lines.join("\n") }, json!({ "items": items }), false)
                }
                Err(e) => text(e, json!({ "items": [] }), true),
            },
            _ => return None,
        })
    }

    /// Mention search: documents holding every word, best first; no words: the latest changed.
    fn search(&self, query: &str) -> Result<Vec<Value>, String> {
        let words: Vec<&str> = query.split_whitespace().collect();
        let mut hits: Vec<(String, String)> = if words.is_empty() {
            let v = self.quiet(&["ls", "--recursive"])?;
            let mut docs: Vec<&Value> = v.as_array().map(|a| a.iter().filter(|e| e["kind"] != "folder").collect()).unwrap_or_default();
            docs.sort_by(|a, b| b["modified"].as_str().cmp(&a["modified"].as_str()));
            docs.iter().map(|e| (e["path"].as_str().unwrap_or("").to_string(), e["title"].as_str().unwrap_or("").to_string())).collect()
        } else {
            let mut args = vec!["find"];
            args.extend(&words);
            args.extend(["--limit", "20"]);
            let v = self.quiet(&args)?;
            v["results"].as_array().map(|a| a.iter().map(|e| (e["path"].as_str().unwrap_or("").to_string(), e["title"].as_str().unwrap_or("").to_string())).collect()).unwrap_or_default()
        };
        hits.truncate(20);
        Ok(hits.into_iter().filter(|(p, _)| !p.is_empty()).map(|(p, t)| {
            let name = if t.is_empty() { p.rsplit('/').next().unwrap_or(&p).to_string() } else { t.clone() };
            json!({ "type": "resource_link", "uri": format!("{DOC}{}", encode(&p)), "name": name, "title": name, "description": p, "mimeType": "text/markdown" })
        }).collect())
    }

    pub fn resources(&self) -> Value { json!([{ "uri": URI, "name": "Quiet", "title": "Quiet", "mimeType": MIME }]) }

    pub fn templates(&self) -> Value { json!([{ "uriTemplate": format!("{DOC}{{path}}"), "name": "Quiet document", "description": "A document of the Quiet library as Markdown", "mimeType": "text/markdown" }]) }

    /// The page: the given build's, else the fetched one (waited for the first time: web.rs).
    fn page(&self) -> Result<String, String> {
        let dir = match &self.web { Some(d) => d.clone(), None => web::fetch(&|_| {})? };
        std::fs::read_to_string(dir.join(web::PAGE)).map_err(|e| format!("{}: {e}", dir.join(web::PAGE).display()))
    }

    /// `resources/read`: the page, or a document as Markdown.
    pub fn read(&self, uri: &str) -> Result<Value, String> {
        if uri == URI {
            // ttlMs 0: Claude's client keeps a resources/read by its URI for up to a day, and the URI stays when the
            // page does not (a newer build fetched, QUIET_PANEL_WEB): a host asks again each time the panel opens.
            // Nothing in the page reaches this computer: Claude's sandbox drops every local address from connect-src,
            // so the library is the host's `tools/call` of `quiet_panel` (app.rs), the page one inlined file (no domains).
            return Ok(json!({ "contents": [{ "uri": URI, "mimeType": MIME, "text": self.page()?, "_meta": {
                "ui": { "prefersBorder": false, "csp": { "connectDomains": [], "resourceDomains": [] } },
                "openai/ui": { "preferredDisplayMode": "fullscreen", "availableDisplayModes": ["inline", "fullscreen"] } } }], "ttlMs": 0 }));
        }
        let path = uri.strip_prefix(DOC).map(fdl_core::api::util::paths::percent_decode).ok_or_else(|| format!("no resource {uri}"))?;
        let v = self.quiet(&["read", &path, "--as", "md", "--max-chars", "200000"])?;
        Ok(json!({ "contents": [{ "uri": uri, "mimeType": "text/markdown", "text": v["text"].as_str().unwrap_or("") }] }))
    }
}
