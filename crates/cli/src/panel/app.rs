//! The panel's data, all through MCP `tools/call` (no server of our own: Claude's CSP lets the panel's page
//! reach nothing): the app-only tool `quiet_panel` `{ op, args }` is the web stack's `Backend`
//! (webapp/packages/backend/src/index.ts) on this computer's top-level folders, run here natively on the
//! library the web build runs in its Worker (`quiet_web_core::library`), so the two behave alike. The page's
//! side is webapp/apps/panel/src/backend.ts. Paths are the contract's: a root is `/<key>` (the folder's key
//! in the app's list), a page `<root>#<id>`. Bytes go as base64; a document as DocxXML text.
//! Changes made outside (the desktop app, `quiet` from the agent, a sync service) come with `changes`, which
//! the page asks for every second or two: the folders listed again and compared.

use std::collections::HashMap;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use quiet_web_core::library::Library;
use serde_json::{Value, json};

pub struct App {
    /// (key, folder) of every top-level folder.
    tops: Vec<(String, PathBuf)>,
    libs: Mutex<HashMap<String, Library>>,
    /// What the last `changes` (or a write here) saw of each page: `stamp`.
    seen: Mutex<HashMap<String, HashMap<String, String>>>,
}

type R = Result<Value, String>;

fn arg<'a>(a: &'a Value, k: &str) -> Result<&'a str, String> { a.get(k).and_then(Value::as_str).ok_or_else(|| format!("{k}: missing")) }
fn kind_of(e: &Value) -> &str {
    if e["folder"] == true { "folder" } else { match e["kind"].as_str().unwrap_or("doc") { "doc" if e["markdown"] == true => "md", k => k } }
}
fn mime(p: &str) -> &'static str {
    match p.rsplit('.').next().map(str::to_ascii_lowercase).as_deref() {
        Some("png") => "image/png", Some("jpg" | "jpeg") => "image/jpeg", Some("gif") => "image/gif", Some("webp") => "image/webp", Some("svg") => "image/svg+xml",
        Some("avif") => "image/avif", Some("heic") => "image/heic", Some("pdf") => "application/pdf", Some("mp4" | "m4v") => "video/mp4", Some("mov") => "video/quicktime",
        Some("webm") => "video/webm", Some("mp3") => "audio/mpeg", Some("m4a") => "audio/mp4", Some("wav") => "audio/wav", Some("txt" | "md") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}
/// `p` with `.` and `..` worked out, without touching the disk.
fn tidy(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() { match c { Component::ParentDir => { out.pop(); } Component::CurDir => {} c => out.push(c) } }
    out
}
fn decode(s: &str) -> String { fdl_core::api::util::paths::percent_decode(s) }

impl App {
    pub fn new(tops: Vec<(String, PathBuf)>) -> App { App { tops, libs: Mutex::new(HashMap::new()), seen: Mutex::new(HashMap::new()) } }

    fn dir(&self, key: &str) -> Result<&Path, String> { self.tops.iter().find(|(k, _)| k == key).map(|(_, p)| p.as_path()).ok_or_else(|| format!("no folder /{key}")) }

    /// `<root>#<id>` → (key, id); a root alone → (key, None).
    fn split<'a>(&self, path: &'a str) -> Result<(&'a str, Option<&'a str>), String> {
        let p = path.strip_prefix('/').ok_or_else(|| format!("not a path: {path}"))?;
        Ok(match p.split_once('#') { Some((k, id)) if !id.is_empty() => (k, Some(id)), Some((k, _)) => (k, None), None => (p, None) })
    }

    fn with<T>(&self, key: &str, f: impl FnOnce(&mut Library) -> Result<T, String>) -> Result<T, String> {
        let dir = self.dir(key)?.to_path_buf();
        let mut libs = self.libs.lock().unwrap_or_else(|e| e.into_inner());
        if !libs.contains_key(key) { libs.insert(key.to_string(), Library::open(&dir.to_string_lossy())?); }
        f(libs.get_mut(key).unwrap())
    }

    fn entry(key: &str, e: &Value) -> Value {
        let path = |id: &Value| id.as_str().filter(|s| !s.is_empty()).map(|id| format!("/{key}#{id}"));
        json!({ "path": path(&e["id"]), "title": e["title"], "kind": kind_of(e), "parent": path(&e["parent"]), "modified": e["modified"], "created": e["created"],
            "pinned": e["pinned"] == true, "icon": e["icon"], "gen": e["modified"] })
    }
    fn list_raw(&self, key: &str) -> Result<Vec<Value>, String> { self.with(key, |l| Ok(l.list().as_array().cloned().unwrap_or_default())) }
    fn find(&self, key: &str, id: &str) -> Result<Value, String> {
        self.list_raw(key)?.into_iter().find(|e| e["id"] == id).ok_or_else(|| format!("no page {id} in /{key}"))
    }
    /// A page as `changes` compares it: its file's time (to the nanosecond: `modified` has seconds) and size,
    /// and what the list shows of it.
    fn stamp(&self, key: &str, e: &Value) -> String {
        let file = self.dir(key).ok().zip(e["path"].as_str()).and_then(|(d, rel)| std::fs::metadata(d.join(rel)).ok());
        let t = file.as_ref().and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos());
        format!("{t}|{}|{}|{}|{}|{}|{}", file.map_or(0, |m| m.len()), e["modified"], e["title"], e["pinned"], e["parent"], e["icon"])
    }
    /// A write made here: not a change for `changes` to report.
    fn note(&self, key: &str, id: &str) {
        let Ok(e) = self.find(key, id) else { return };
        let s = self.stamp(key, &e);
        self.seen.lock().unwrap_or_else(|e| e.into_inner()).entry(key.into()).or_default().insert(id.into(), s);
    }
    /// The folder a page's links are relative to.
    fn base(&self, key: &str, id: Option<&str>) -> Result<PathBuf, String> {
        let top = self.dir(key)?.to_path_buf();
        Ok(match id { Some(id) => { let rel = self.find(key, id)?["path"].as_str().unwrap_or("").to_string(); tidy(&top.join(rel)).parent().map(Path::to_path_buf).unwrap_or(top) } None => top })
    }

    /// `quiet_panel`'s answer: the op's value, or an error's text.
    pub fn call(&self, op: &str, a: &Value) -> R {
        match op {
            "roots" => Ok(Value::Array(self.tops.iter().map(|(k, p)| json!({ "path": format!("/{k}"), "name": p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), "kind": "device" })).collect())),
            "list" => {
                let (key, _) = self.split(arg(a, "root")?)?;
                let es = self.list_raw(key)?;
                let stamps: Vec<(String, String)> = es.iter().filter_map(|e| Some((e["id"].as_str()?.to_string(), self.stamp(key, e)))).collect();
                self.seen.lock().unwrap_or_else(|e| e.into_inner()).entry(key.into()).or_default().extend(stamps);
                Ok(Value::Array(es.iter().map(|e| Self::entry(key, e)).collect()))
            }
            "open" => {
                let (key, id) = self.split(arg(a, "path")?)?;
                let id = id.ok_or("open: a page")?;
                let d = self.with(key, |l| l.open_doc(id))?;
                let e = self.find(key, id)?;
                Ok(json!({ "text": d["docxml"], "gen": e["modified"], "kind": "xml", "title": d["title"], "markdown": d["markdown"], "docKind": d["kind"] }))
            }
            "save" => {
                let (key, id) = self.split(arg(a, "path")?)?;
                let id = id.ok_or("save: a page")?;
                let s = self.with(key, |l| l.save_doc(id, arg(a, "text")?))?;
                self.note(key, id);
                Ok(json!({ "gen": s["modified"], "merged": s["merged"] }))
            }
            "close" => { let (key, id) = self.split(arg(a, "path")?)?; if let Some(id) = id { self.with(key, |l| { l.close_doc(id); Ok(()) })?; } Ok(Value::Null) }
            "create" => {
                let (key, parent) = self.split(arg(a, "folder")?)?;
                let kind = match arg(a, "kind")? { "file" => "doc", k => k };
                let made = self.with(key, |l| l.create(kind, arg(a, "title")?, parent))?;
                let e = self.find(key, &made)?;
                self.note(key, &made);
                Ok(Self::entry(key, &e))
            }
            "rename" => {
                let (key, id) = self.split(arg(a, "path")?)?;
                let id = id.ok_or("rename: a page")?;
                let was = self.find(key, id)?;
                self.with(key, |l| l.rename(id, arg(a, "title")?))?;
                // A page whose id is its path (found on disk) has a new one: the page now where it was in the list.
                let now = self.list_raw(key)?;
                let id = if now.iter().any(|e| e["id"] == id) { id.to_string() } else {
                    now.iter().find(|e| e["created"] == was["created"] && e["parent"] == was["parent"] && e["title"] == a["title"]).and_then(|e| e["id"].as_str()).unwrap_or(id).to_string()
                };
                Ok(json!(format!("/{key}#{id}")))
            }
            "move" => {
                let (tk, to) = self.split(arg(a, "to")?)?;
                for p in a["paths"].as_array().ok_or("paths: missing")? {
                    let (key, id) = self.split(p.as_str().ok_or("paths: strings")?)?;
                    if key != tk { return Err("moving between top-level folders isn't supported yet".into()) }
                    self.with(key, |l| l.set_parent(id.ok_or("move: a page")?, to))?;
                }
                Ok(Value::Null)
            }
            "trash" => {
                for p in a["paths"].as_array().ok_or("paths: missing")? { let (key, id) = self.split(p.as_str().unwrap_or(""))?; self.with(key, |l| l.trash(id.ok_or("trash: a page")?))?; }
                Ok(Value::Null)
            }
            "listTrash" => {
                let (key, _) = self.split(arg(a, "root")?)?;
                let t = self.with(key, |l| Ok(l.list_trash()))?;
                let p = |id: &Value| id.as_str().filter(|s| !s.is_empty()).map(|id| format!("/{key}#{id}"));
                Ok(Value::Array(t.as_array().map(|t| t.iter().map(|t| json!({ "path": p(&t["id"]), "title": t["title"], "icon": t["icon"], "deleted": t["deleted"], "parent": p(&t["parent"]) })).collect()).unwrap_or_default()))
            }
            "restore" => { let (key, id) = self.split(arg(a, "path")?)?; Ok(json!(self.with(key, |l| l.restore(id.ok_or("restore: a page")?))?)) }
            "purge" => { let (key, id) = self.split(arg(a, "path")?)?; self.with(key, |l| l.purge(id.ok_or("purge: a page")?))?; Ok(Value::Null) }
            "pin" => { let (key, id) = self.split(arg(a, "path")?)?; self.with(key, |l| l.set_pinned(id.ok_or("pin: a page")?, a["on"] == true))?; Ok(Value::Null) }
            "asset" => {
                let (key, id) = self.split(arg(a, "doc")?)?;
                let top = tidy(&std::path::absolute(self.dir(key)?).map_err(|e| e.to_string())?);
                let src = arg(a, "src")?;
                // The engine gives a picture's place resolved (an absolute path); a link as written is relative to the page.
                let p = if Path::new(src).is_absolute() { tidy(Path::new(src)) } else { tidy(&self.base(key, id)?.join(decode(src))) };
                if !p.starts_with(&top) { return Err(format!("not in /{key}: {src}")) }
                let b = std::fs::read(&p).map_err(|e| format!("{src}: {e}"))?;
                Ok(json!({ "data": B64.encode(b), "type": mime(&p.to_string_lossy()) }))
            }
            "putAsset" => {
                let (key, id) = self.split(arg(a, "doc")?)?;
                let dir = self.base(key, id)?.join(".assets");
                std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
                let name = arg(a, "name")?.replace(['/', '\\'], "_");
                let (stem, ext) = match name.rfind('.') { Some(i) if i > 0 => (&name[..i], &name[i..]), _ => (name.as_str(), "") };
                let mut n = name.clone();
                for i in 2.. { if !dir.join(&n).exists() { break } n = format!("{stem} {i}{ext}"); }
                std::fs::write(dir.join(&n), B64.decode(arg(a, "data")?).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
                Ok(json!(format!(".assets/{}", super::encode(&n))))
            }
            // 数据库: the table engine on the file (fdl_core::api::table::serve, as the desktop's and the phone's): a 数据库 page
            // (`<root>#<id>`) or a table a page embeds (its src, relative to the page); the body both ways as base64.
            "table" => {
                let path = arg(a, "path")?;
                let (key, id, file) = if path.contains('#') {
                    let (key, id) = self.split(path)?;
                    let id = id.ok_or("table: a page")?;
                    let rel = self.find(key, id)?["path"].as_str().unwrap_or("").to_string();
                    (key, Some(id), self.dir(key)?.join(rel))
                } else {
                    let (key, id) = self.split(arg(a, "doc")?)?;
                    (key, None, tidy(&self.base(key, id)?.join(decode(path))))
                };
                let top = tidy(&std::path::absolute(self.dir(key)?).map_err(|e| e.to_string())?);
                if !tidy(&std::path::absolute(&file).map_err(|e| e.to_string())?).starts_with(&top) { return Err(format!("not in /{key}: {path}")) }
                let q: Vec<(&str, &str)> = a["query"].as_array().into_iter().flatten()
                    .filter_map(|kv| Some((kv.get(0)?.as_str()?, kv.get(1)?.as_str()?))).collect();
                let body = B64.decode(a["body"].as_str().unwrap_or("")).map_err(|e| e.to_string())?;
                let call = arg(a, "call")?;
                Ok(match fdl_core::api::table::serve::call(call, &file, &q, &body) {
                    Ok(r) => {
                        // the panel's own write: not news for `changes`
                        if let Some(id) = id && matches!(call, "save" | "replace" | "rewrite") { self.note(key, id); }
                        json!({ "status": 200, "body": B64.encode(&r.body), "count": r.count, "stamp": r.stamp })
                    }
                    Err((status, error)) => json!({ "status": status, "error": error }),
                })
            }
            "search" => {
                let q = arg(a, "query")?;
                let limit = a["limit"].as_u64().unwrap_or(50) as usize;
                let mut out: Vec<(bool, Value)> = vec![];
                for (key, _) in &self.tops {
                    let hits = self.with(key, |l| Ok(l.search(q, limit, &a["options"])))?;
                    for h in hits.as_array().into_iter().flatten() { out.push((h["in"] == "title", json!({ "path": format!("/{key}#{}", h["id"].as_str().unwrap_or("")), "title": h["title"], "snippet": h["snippet"] }))); }
                }
                out.sort_by_key(|(title, _)| !*title);
                Ok(Value::Array(out.into_iter().take(limit).map(|(_, v)| v).collect()))
            }
            "versions" => {
                let (key, id) = self.split(arg(a, "path")?)?;
                let v = self.with(key, |l| Ok(l.versions(id.ok_or("versions: a page")?)))?;
                Ok(Value::Array(v.as_array().map(|v| v.iter().map(|v| json!({ "id": v["name"], "at": v["ms"], "device": v["label"].as_str().unwrap_or(""), "size": v["size"] })).collect()).unwrap_or_default()))
            }
            "version" => {
                let (key, id) = self.split(arg(a, "path")?)?;
                let x = self.with(key, |l| l.version(id.ok_or("version: a page")?, arg(a, "id")?))?;
                Ok(json!({ "text": x, "gen": 0, "kind": "xml" }))
            }
            "restoreVersion" => {
                let (key, id) = self.split(arg(a, "path")?)?;
                let id = id.ok_or("restoreVersion: a page")?;
                let x = self.with(key, |l| l.restore_version(id, arg(a, "id")?))?;
                let e = self.find(key, id)?;
                self.note(key, id);
                Ok(json!({ "text": x, "gen": e["modified"], "kind": "xml" }))
            }
            "changes" => {
                // Each folder listed again (`Store::list` reads the disk): the pages whose `modified` moved, and the folder itself when any did.
                let mut paths = vec![];
                for (key, _) in &self.tops {
                    let Ok(es) = self.list_raw(key) else { continue };
                    let now: HashMap<String, String> = es.iter().filter_map(|e| Some((e["id"].as_str()?.to_string(), self.stamp(key, e)))).collect();
                    let mut seen = self.seen.lock().unwrap_or_else(|e| e.into_inner());
                    let s = seen.entry(key.clone()).or_default();
                    let mut any = false;
                    for (id, m) in &now { if s.get(id) != Some(m) { paths.push(json!(format!("/{key}#{id}"))); any = true; } }
                    if s.keys().any(|id| !now.contains_key(id)) { any = true; }
                    if any { paths.push(json!(format!("/{key}"))); }
                    *s = now;
                }
                Ok(json!({ "paths": paths }))
            }
            // A document as `quiet` names it (a path from the folder's top, with or without its extension, or a
            // title) or already as the panel does: where it is, `{ root, path }`; null when nothing is.
            "resolve" => {
                let want = arg(a, "path")?.trim();
                if let Ok((key, Some(id))) = self.split(want) && self.find(key, id).is_ok() { return Ok(json!({ "root": format!("/{key}"), "path": want })) }
                let bare = |s: &str| s.trim_start_matches("./").trim_end_matches(".xml").trim_end_matches(".md").to_lowercase();
                let w = bare(want);
                for (key, dir) in &self.tops {
                    let name = dir.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
                    let w = w.strip_prefix(&format!("{name}/")).unwrap_or(&w);
                    let Ok(es) = self.list_raw(key) else { continue };
                    let hit = es.iter().find(|e| e["folder"] != true && e["path"].as_str().is_some_and(|p| bare(p) == w))
                        .or_else(|| es.iter().find(|e| e["folder"] != true && e["title"].as_str().is_some_and(|t| t.to_lowercase() == *w)));
                    if let Some(e) = hit { return Ok(json!({ "root": format!("/{key}"), "path": format!("/{key}#{}", e["id"].as_str().unwrap_or("")) })) }
                }
                Ok(Value::Null)
            }
            "warnings" => {
                let mut w = vec![];
                for (key, _) in &self.tops { if let Ok(v) = self.with(key, |l| Ok(l.warnings())) { w.extend(v); } }
                Ok(json!(w))
            }
            _ => Err(format!("no op {op}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("quiet-panel-app-{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn panel_ops_round_a_library() {
        let dir = temp();
        let app = App::new(vec![("k".into(), dir.clone())]);
        let ok = |op: &str, a: Value| app.call(op, &a).unwrap_or_else(|e| panic!("{op}: {e}"));
        assert_eq!(ok("roots", json!({}))[0]["path"], "/k");
        let e = ok("create", json!({ "folder": "/k", "title": "Notes", "kind": "doc" }));
        let path = e["path"].as_str().unwrap().to_string();
        assert!(path.starts_with("/k#"));
        assert!(ok("list", json!({ "root": "/k" })).as_array().unwrap().iter().any(|x| x["path"] == path.as_str()));
        let o = ok("open", json!({ "path": path }));
        let text = format!("{}\n<p>hello from the panel</p>\n", o["text"].as_str().unwrap().trim_end());
        let s = ok("save", json!({ "path": path, "text": text, "gen": o["gen"] }));
        assert!(s["merged"].is_null());
        assert!(ok("open", json!({ "path": path }))["text"].as_str().unwrap().contains("hello from the panel"));
        assert_eq!(ok("search", json!({ "query": "hello" }))[0]["path"], path.as_str());
        // Nothing changed since: no changes; a page made outside (another program): its folder and itself.
        ok("changes", json!({}));
        assert_eq!(ok("changes", json!({}))["paths"], json!([]));
        // The open page changed by another program (as `quiet insert` does: the same second, the same `modified`).
        let file = dir.join(ok("list", json!({ "root": "/k" })).as_array().unwrap().iter().find(|x| x["path"] == path.as_str()).map(|_| ()).and(app.find("k", path.trim_start_matches("/k#")).ok()).unwrap()["path"].as_str().unwrap());
        let mut t = std::fs::read_to_string(&file).unwrap();
        t.push_str("<p>added outside</p>\n");
        std::fs::write(&file, t).unwrap();
        assert!(ok("changes", json!({}))["paths"].as_array().unwrap().iter().any(|p| p == path.as_str()), "the open page changed outside");
        // The panel takes it in (opens it again), as the page does.
        assert!(ok("open", json!({ "path": path }))["text"].as_str().unwrap().contains("added outside"));
        std::fs::write(dir.join("Outside.md"), "# Outside\n\nwritten by an agent\n").unwrap();
        let c = ok("changes", json!({}));
        assert!(c["paths"].as_array().unwrap().iter().any(|p| p == "/k"), "{c}");
        // A picture: put beside the page, read back, nothing outside the folder.
        let src = ok("putAsset", json!({ "doc": path, "name": "a b.png", "data": B64.encode([137u8, 80, 78, 71]) }));
        assert_eq!(src, ".assets/a%20b.png");
        assert_eq!(ok("asset", json!({ "doc": path, "src": src }))["type"], "image/png");
        assert!(app.call("asset", &json!({ "doc": path, "src": "../../../etc/hosts" })).is_err());
        assert_eq!(ok("resolve", json!({ "path": "Notes" }))["path"], path.as_str());
        assert_eq!(ok("resolve", json!({ "path": "Outside.md" }))["root"], "/k");
        assert!(ok("resolve", json!({ "path": "nothing like it" })).is_null());
        let renamed = ok("rename", json!({ "path": path, "title": "Renamed" }));
        let renamed = renamed.as_str().unwrap();
        ok("trash", json!({ "paths": [renamed] }));
        assert_eq!(ok("listTrash", json!({ "root": "/k" }))[0]["title"], "Renamed");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
