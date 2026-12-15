//! The folders on the phone, each a `fdl_core::store::Store` on its real directory under the
//! app's Documents (the account's cloud folders, kept in sync by `cloud`). The views' paths are
//! those of the browser backend (webapp/packages/backend-web: `src/library/paths.ts`): a root is
//! `/Cloud/<name>` or `/Local/<name>`, a page or folder in it `<root>#<id>` (fdl_core's id, which
//! stays across renames and moves). What a call answers is what the browser's library worker
//! answers, so the two backends behave alike.
//!
//! The stores live on one thread of their own (`Lib::call`): a Store is the library's single
//! writer, as on the desktop, and the commands reach it in the order they were made.
use fdl_core::store::{DocKind, Entry, Store};
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::mpsc;

pub type R<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String { e.to_string() }

pub const CLOUD: &str = "/Cloud";
pub const LOCAL: &str = "/Local";
pub const DEVICE: &str = "/Device";

#[derive(Clone, Debug, Serialize)]
pub struct Root { pub path: String, pub name: String, pub kind: &'static str, #[serde(skip_serializing_if = "std::ops::Not::not")] pub locked: bool }

struct Folder { name: String, dir: PathBuf, cloud: bool, device: bool, store: Option<Store>, seen: HashMap<String, u64> }

pub struct State {
    /// Where the folders are: the app's Documents.
    pub docs: PathBuf,
    folders: BTreeMap<String, Folder>,
    /// Folders the cloud says are synced here: their directories (from the sync config).
    cloud_dirs: Vec<PathBuf>,
    /// Folders whose first download is still going: not opened until it is done.
    pub fetching: Vec<PathBuf>,
    /// Folders elsewhere on the phone opened in place (device.rs): name, working copy.
    devices: Vec<(String, PathBuf)>,
}

pub fn split(p: &str) -> (&str, Option<&str>) {
    match p.find('#') { Some(i) => (&p[..i], Some(&p[i + 1..]).filter(|s| !s.is_empty())), None => (p, None) }
}
pub fn path_of(root: &str, id: &str) -> String { format!("{root}#{id}") }

fn kind_of(store: &Store, e: &Entry) -> &'static str {
    if e.meta.folder.is_some() { return "folder" }
    match store.kind(&e.id) { DocKind::Doc if store.is_markdown(&e.id) => "md", DocKind::Doc => "doc", DocKind::Board => "board", DocKind::Table => "table" }
}

/// A page's generation: its file's modification time in milliseconds (the index keeps seconds,
/// too coarse: a sync landing in the second of a save would go unseen). A folder: the index's.
fn stamp(store: &Store, e: &Entry) -> u64 { stamp_of(store, &e.id, e.meta.modified as u64) }
fn stamp_of(store: &Store, id: &str, secs: u64) -> u64 {
    store.file_path(id).and_then(|p| std::fs::metadata(p).ok()?.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64)
        .unwrap_or(secs * 1000)
}

fn entry(root: &str, store: &Store, e: &Entry) -> Value {
    json!({ "path": path_of(root, &e.id), "title": e.title, "kind": kind_of(store, e), "parent": e.meta.parent.as_ref().map(|p| path_of(root, p)),
        "modified": e.meta.modified * 1000, "created": e.meta.created * 1000, "pinned": e.meta.pinned, "icon": e.icon, "gen": stamp(store, e),
        "note": e.note.as_ref().map(|n| path_of(root, n)), "order": e.meta.order })
}

/// Up to `n` characters round the first place `q` is in `body` (as the web engine's search).
fn snippet(body: &str, at: usize, n: usize) -> String {
    let start = body[..at].char_indices().rev().nth(n / 3).map_or(0, |(i, _)| i);
    body[start..].chars().take(n).collect::<String>().replace('\n', " ")
}

fn mime(p: &Path) -> &'static str {
    match p.extension().and_then(|e| e.to_str()).map(str::to_lowercase).as_deref() {
        Some("png") => "image/png", Some("jpg" | "jpeg") => "image/jpeg", Some("gif") => "image/gif", Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml", Some("avif") => "image/avif", Some("bmp") => "image/bmp", Some("heic") => "image/heic",
        Some("pdf") => "application/pdf", Some("mp4") => "video/mp4", Some("mov") => "video/quicktime", Some("webm") => "video/webm",
        Some("mp3") => "audio/mpeg", Some("m4a") => "audio/mp4", Some("wav") => "audio/wav", Some("txt") => "text/plain",
        Some("md") => "text/markdown", Some("json") => "application/json", _ => "application/octet-stream",
    }
}
pub fn mime_of(p: &Path) -> &'static str { mime(p) }

/// `a/b/../c/./d` → `a/c/d`, never above the start (None then).
fn normalize(p: &Path) -> Option<PathBuf> {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::ParentDir => { if !out.pop() { return None } }
            std::path::Component::CurDir => {}
            c => out.push(c),
        }
    }
    Some(out)
}

fn decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() && let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) { out.push(v); i += 3; continue }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn encode(s: &str) -> String {
    s.bytes().map(|c| if c.is_ascii_alphanumeric() || b"-_.~!$&'()*+,;=:@/".contains(&c) { (c as char).to_string() } else { format!("%{c:02X}") }).collect()
}

impl State {
    pub fn new(docs: PathBuf) -> State { State { docs, folders: BTreeMap::new(), cloud_dirs: vec![], fetching: vec![], devices: vec![] } }

    /// The folders here as they are on disk now: the directories under Documents (hidden ones
    /// and those still downloading left out), cloud ones first. Stores of folders gone are dropped.
    pub fn refresh(&mut self, cloud_dirs: Vec<PathBuf>, fetching: Vec<PathBuf>) {
        self.cloud_dirs = cloud_dirs;
        self.fetching = fetching;
        let _ = std::fs::create_dir_all(&self.docs);
        let mut now: BTreeMap<String, (String, PathBuf, bool, bool)> = BTreeMap::new();
        if let Ok(rd) = std::fs::read_dir(&self.docs) {
            for d in rd.flatten() {
                let name = d.file_name().to_string_lossy().into_owned();
                if name.starts_with('.') || !d.path().is_dir() { continue }
                let dir = d.path();
                if self.fetching.iter().any(|f| same(f, &dir)) { continue }
                let cloud = self.cloud_dirs.iter().any(|c| same(c, &dir));
                now.insert(format!("{}/{name}", if cloud { CLOUD } else { LOCAL }), (name, dir, cloud, false));
            }
        }
        for (name, dir) in &self.devices {
            // two picked folders of the same name: the second one numbered
            let mut key = format!("{DEVICE}/{name}");
            let mut n = 2;
            while now.contains_key(&key) { key = format!("{DEVICE}/{name} {n}"); n += 1; }
            let shown = key[DEVICE.len() + 1..].to_string();
            if dir.is_dir() { now.insert(key, (shown, dir.clone(), false, true)); }
        }
        self.folders.retain(|k, f| now.get(k).is_some_and(|(_, d, ..)| *d == f.dir));
        for (k, (name, dir, cloud, device)) in now {
            self.folders.entry(k).or_insert(Folder { name, dir, cloud, device, store: None, seen: HashMap::new() });
        }
    }

    /// The folders opened in place (device.rs), as `refresh` lists them next time.
    pub fn set_devices(&mut self, d: Vec<(String, PathBuf)>) {
        self.devices = d;
        self.refresh(self.cloud_dirs.clone(), self.fetching.clone());
    }
    /// The working copy of a `/Device/…` root, for sending what changed in it.
    pub fn device_dir(&self, root: &str) -> Option<PathBuf> { self.folders.get(root).filter(|f| f.device).map(|f| f.dir.clone()) }

    pub fn roots(&self) -> Vec<Root> {
        let mut r: Vec<Root> = self.folders.iter().map(|(k, f)| Root { path: k.clone(), name: f.name.clone(), kind: if f.cloud { "cloud" } else if f.device { "device" } else { "local" }, locked: false }).collect();
        r.sort_by_key(|x| (match x.kind { "cloud" => 0, "local" => 1, _ => 2 }, x.name.to_lowercase()));
        r
    }

    pub fn dir_of(&self, root: &str) -> Option<&Path> { self.folders.get(root).map(|f| f.dir.as_path()) }
    pub fn root_of_dir(&self, dir: &Path) -> Option<String> { self.folders.iter().find(|(_, f)| same(&f.dir, dir)).map(|(k, _)| k.clone()) }

    fn folder(&mut self, root: &str) -> R<&mut Folder> {
        let f = self.folders.get_mut(root).ok_or_else(|| format!("no folder {root}"))?;
        if f.store.is_none() {
            let key = format!("mobile-{}", f.name);
            f.store = Some(Store::open_at_as(f.dir.clone(), &key).map_err(err)?);
        }
        Ok(f)
    }
    fn store(&mut self, root: &str) -> R<&mut Store> { Ok(self.folder(root)?.store.as_mut().expect("opened")) }

    fn find(&mut self, root: &str, id: &str) -> R<Entry> {
        self.store(root)?.list().into_iter().find(|e| e.id == id).ok_or_else(|| format!("no page {id} in {root}"))
    }

    pub fn list(&mut self, root: &str) -> R<Value> {
        let f = self.folder(root)?;
        let store = f.store.as_mut().expect("opened");
        let es = store.list();
        for e in &es { f.seen.insert(e.id.clone(), stamp(store, e)); }
        Ok(Value::Array(es.iter().map(|e| entry(root, store, e)).collect()))
    }

    pub fn open(&mut self, path: &str) -> R<Value> {
        let (root, id) = split(path);
        let id = id.ok_or("not a page")?;
        let e = self.find(root, id)?;
        let store = self.store(root)?;
        let g = stamp(store, &e);
        let doc = store.load_for_edit(id, false).map_err(err)?;
        let kind = match store.kind(id) { DocKind::Doc => "doc", DocKind::Board => "board", DocKind::Table => "table" };
        let xml = fdl_core::docxml::serialize(&doc);
        trace(&format!("open {path} gen {g}"), &xml);
        Ok(json!({ "docxml": xml, "gen": g, "kind": "xml", "title": doc.title.text, "markdown": store.is_markdown(id), "docKind": kind }))
    }

    /// The editor's page back, saved as the desktop's editor saves: merged with a change made
    /// outside (sync, another app) since it was opened; the merge comes back to take in.
    pub fn save(&mut self, path: &str, docxml: &str) -> R<Value> {
        let (root, id) = split(path);
        let id = id.ok_or("not a page")?.to_string();
        let doc = fdl_core::docxml::parse(docxml).map_err(err)?;
        let f = self.folder(root)?;
        let store = f.store.as_mut().expect("opened");
        let m = store.save_editor(&id, &doc).map_err(err)?;
        let merged = store.take_outside_merge(&id).map(|o| fdl_core::docxml::serialize(&o.doc));
        let g = stamp_of(store, &id, m.modified as u64);
        f.seen.insert(id, g);
        trace(&format!("save {path} gen {g} merged {}", merged.is_some()), docxml);
        if let Some(x) = &merged { trace("  merged", x) }
        Ok(json!({ "gen": g, "merged": merged }))
    }

    pub fn close(&mut self, path: &str) -> R<()> {
        let (root, id) = split(path);
        if let Some(id) = id { self.store(root)?.forget_loaded(id) }
        Ok(())
    }

    pub fn create(&mut self, at: &str, title: &str, kind: &str) -> R<Value> {
        let (root, parent) = split(at);
        let (root, parent) = (root.to_string(), parent.map(str::to_string));
        let store = self.store(&root)?;
        let parent = parent.as_deref();
        let mut doc = fdl_core::model::Document { title: fdl_core::model::RichText::plain(title), ..Default::default() };
        let id = match kind {
            "md" => { doc.props = Some(String::new()); store.create_markdown_in(&doc, "", parent).map_err(err)? }
            "folder" => store.create_folder(title, parent).map_err(err)?,
            "board" => store.create_board_in(title, &Default::default(), parent).map_err(err)?,
            "table" => {
                let base = fdl_core::table::model::Base::blank_named(fdl_core::time::now_ms() as i64, title, "名称");
                store.create_table_in(title, &base, parent).map_err(err)?
            }
            _ => store.create_from_in(&doc, parent).map_err(err)?,
        };
        let e = self.find(&root, &id)?;
        let store = self.store(&root)?;
        Ok(entry(&root, store, &e))
    }

    pub fn rename(&mut self, path: &str, title: &str) -> R<String> {
        let (root, id) = split(path);
        let (root, id) = (root.to_string(), id.ok_or("not a page")?.to_string());
        let was = self.find(&root, &id)?;
        self.store(&root)?.rename(&id, title).map_err(err)?;
        // A page whose id is its path (found on disk) has a new one: the page that took its place.
        let now = self.store(&root)?.list();
        let same = now.iter().find(|e| e.id == id)
            .or_else(|| now.iter().find(|e| e.title == title && e.meta.parent == was.meta.parent && e.meta.created == was.meta.created))
            .or_else(|| now.iter().find(|e| e.title == title && e.meta.parent == was.meta.parent));
        Ok(path_of(&root, &same.map_or(id, |e| e.id.clone())))
    }

    pub fn move_to(&mut self, paths: &[String], to: &str) -> R<()> {
        let (troot, tid) = split(to);
        let (troot, tid) = (troot.to_string(), tid.map(str::to_string));
        for p in paths {
            let (root, id) = split(p);
            if root != troot { return Err("moving between folders isn't supported yet".into()) }
            self.store(root)?.set_parent(id.ok_or("not a page")?, tid.as_deref()).map_err(err)?;
        }
        Ok(())
    }

    pub fn trash(&mut self, paths: &[String]) -> R<()> {
        for p in paths { let (root, id) = split(p); self.store(root)?.delete(id.ok_or("not a page")?, None).map_err(err)?; }
        Ok(())
    }
    pub fn pin(&mut self, path: &str, on: bool) -> R<()> { let (root, id) = split(path); self.store(root)?.set_pinned(id.ok_or("not a page")?, on).map_err(err) }
    pub fn list_trash(&mut self, root: &str) -> R<Value> {
        let r = root.to_string();
        Ok(Value::Array(self.store(root)?.list_trash().iter().map(|t| json!({ "path": path_of(&r, &t.id), "title": t.title, "icon": t.icon, "deleted": t.deleted * 1000, "parent": t.parent.as_ref().map(|p| path_of(&r, p)) })).collect()))
    }
    pub fn restore(&mut self, path: &str) -> R<bool> { let (root, id) = split(path); self.store(root)?.restore(id.ok_or("not a page")?).map_err(err) }
    pub fn purge(&mut self, path: &str) -> R<()> { let (root, id) = split(path); self.store(root)?.purge(id.ok_or("not a page")?).map_err(err) }

    pub fn versions(&mut self, path: &str) -> R<Value> {
        let (root, id) = split(path);
        let id = id.ok_or("not a page")?.to_string();
        Ok(Value::Array(self.store(root)?.versions(&id).iter().map(|v| json!({ "id": v.name, "at": v.ms, "device": v.label.clone().unwrap_or_default(), "size": v.size })).collect()))
    }
    pub fn version(&mut self, path: &str, name: &str) -> R<Value> {
        let (root, id) = split(path);
        let d = self.store(root)?.version_document(id.ok_or("not a page")?, name).map_err(err)?;
        Ok(json!({ "docxml": fdl_core::docxml::serialize(&d), "gen": 0, "kind": "xml" }))
    }
    pub fn restore_version(&mut self, path: &str, name: &str) -> R<Value> {
        let (root, id) = split(path);
        let (root, id) = (root.to_string(), id.ok_or("not a page")?.to_string());
        let store = self.store(&root)?;
        let doc = store.restore_version(&id, name).map_err(err)?;
        store.save(&id, &doc).map_err(err)?;
        let e = self.find(&root, &id)?;
        let g = stamp(self.store(&root)?, &e);
        let xml = fdl_core::docxml::serialize(&doc);
        trace(&format!("open {path} gen {g}"), &xml);
        Ok(json!({ "docxml": xml, "gen": g, "kind": "xml" }))
    }

    /// The file a page's picture or attachment `src` names, inside its folder (None: outside, or not there).
    pub fn asset(&mut self, doc: &str, src: &str) -> R<Option<PathBuf>> {
        let (root, id) = split(doc);
        let (root, id) = (root.to_string(), id.map(str::to_string));
        let dir = self.dir_of(&root).ok_or_else(|| format!("no folder {root}"))?.to_path_buf();
        let base = match &id { Some(id) => self.store(&root)?.file_path(id).and_then(|p| p.parent().map(Path::to_path_buf)).unwrap_or_else(|| dir.clone()), None => dir.clone() };
        let src = decode(src.split(['?', '#']).next().unwrap_or(src));
        // The engine gives a picture's place resolved (an absolute path inside the folder), else as written: relative to the page.
        // A board's pictures (its scene's `files[].path`) are named from the folder's top, `.assets/…`, as the desktop writes them.
        let p = if Path::new(&src).is_absolute() && Path::new(&src).starts_with(&dir) { PathBuf::from(&src) } else { base.join(src.trim_start_matches('/')) };
        let p = if !p.is_file() && src.starts_with(".assets/") { dir.join(&src) } else { p };
        let rel = p.strip_prefix(&dir).ok().and_then(normalize);
        Ok(rel.map(|r| dir.join(r)).filter(|p| p.is_file()))
    }

    /// A picture or attachment put in the page's `.assets/`, under a name not taken; its link as the page writes it.
    pub fn put_asset(&mut self, doc: &str, name: &str, bytes: &[u8]) -> R<String> {
        let (root, id) = split(doc);
        let (root, id) = (root.to_string(), id.map(str::to_string));
        let dir = self.dir_of(&root).ok_or_else(|| format!("no folder {root}"))?.to_path_buf();
        let base = match &id { Some(id) => self.store(&root)?.file_path(id).and_then(|p| p.parent().map(Path::to_path_buf)).unwrap_or_else(|| dir.clone()), None => dir };
        let name = Path::new(name).file_name().map(|n| n.to_string_lossy().into_owned()).filter(|n| !n.is_empty()).unwrap_or_else(|| "file".into());
        let (stem, ext) = match name.rfind('.') { Some(i) if i > 0 => (name[..i].to_string(), name[i..].to_string()), _ => (name.clone(), String::new()) };
        let assets = base.join(".assets");
        std::fs::create_dir_all(&assets).map_err(err)?;
        let mut n = name.clone();
        let mut i = 2;
        while assets.join(&n).exists() { n = format!("{stem} {i}{ext}"); i += 1; }
        let tmp = assets.join(format!(".{n}.part"));
        std::fs::write(&tmp, bytes).and_then(|_| std::fs::rename(&tmp, assets.join(&n))).map_err(err)?;
        Ok(format!(".assets/{}", encode(&n)))
    }

    pub fn search(&mut self, q: &str, limit: usize) -> R<Value> {
        let q = q.trim();
        if q.is_empty() { return Ok(json!([])) }
        let lower = q.to_lowercase();
        let (mut titles, mut bodies) = (vec![], vec![]);
        let roots: Vec<String> = self.folders.keys().cloned().collect();
        for root in roots {
            let Ok(store) = self.store(&root) else { continue };
            for e in store.list() {
                if e.title.to_lowercase().contains(&lower) || fdl_core::spell::matches(&e.title, q) {
                    titles.push(json!({ "path": path_of(&root, &e.id), "title": e.title, "snippet": snippet(&e.body, 0, 80) }));
                } else if let Some(at) = e.body.to_lowercase().find(&lower) {
                    let at = if e.body.is_char_boundary(at) { at } else { 0 };
                    bodies.push(json!({ "path": path_of(&root, &e.id), "title": e.title, "snippet": snippet(&e.body, at, 80) }));
                }
            }
        }
        titles.extend(bodies);
        titles.truncate(limit);
        Ok(Value::Array(titles))
    }

    /// What changed on disk since the views last listed it (sync wrote it, another app): the
    /// pages, and the folders they are in.
    pub fn rescan(&mut self) -> Vec<String> {
        let mut out = vec![];
        let roots: Vec<String> = self.folders.keys().cloned().collect();
        for root in roots {
            let Some(f) = self.folders.get_mut(&root) else { continue };
            let Some(store) = f.store.as_mut() else { continue };
            let es = store.list();
            let mut any = false;
            for e in &es {
                let g = stamp(store, e);
                if f.seen.get(&e.id) != Some(&g) { out.push(path_of(&root, &e.id)); any = true; }
                f.seen.insert(e.id.clone(), g);
            }
            let before = f.seen.len();
            f.seen.retain(|id, _| es.iter().any(|e| &e.id == id));
            if any || f.seen.len() != before { out.push(root.clone()); }
        }
        out
    }

    /// The file a page is kept in (to share it).
    /// 数据库 (L7's engine, fdl_core::table::serve: SQLite natively, on the file itself): `path` a table
    /// page's (`root#id`) or, for one embedded in a page, its `src` relative to page `doc`'s file, inside
    /// the folder. `{status, body (base64), count?, stamp?}` or `{status, error}`, as the web's Worker answers.
    pub fn table(&mut self, op: &str, path: &str, doc: Option<&str>, q: &[(String, String)], body: &[u8]) -> R<Value> {
        let file = if path.contains('#') { self.file_of(path)? } else {
            let doc = doc.ok_or("a table's src without its page")?;
            let root = split(doc).0.to_string();
            let dir = self.dir_of(&root).ok_or_else(|| format!("no folder {root}"))?.to_path_buf();
            let base = self.file_of(doc)?.parent().map(Path::to_path_buf).unwrap_or_else(|| dir.clone());
            let rel = base.join(decode(path)).strip_prefix(&dir).ok().and_then(normalize).ok_or("outside the folder")?;
            dir.join(rel)
        };
        let q: Vec<(&str, &str)> = q.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
        use base64::Engine as _;
        Ok(match fdl_core::table::serve::call(op, &file, &q, body) {
            Ok(r) => json!({ "status": 200, "body": base64::engine::general_purpose::STANDARD.encode(&r.body), "count": r.count, "stamp": r.stamp }),
            Err((status, error)) => json!({ "status": status, "error": error }),
        })
    }

    pub fn file_of(&mut self, path: &str) -> R<PathBuf> {
        let (root, id) = split(path);
        self.store(root)?.file_path(id.ok_or("not a page")?).ok_or_else(|| "not a file".to_string())
    }

    pub fn warnings(&mut self) -> Vec<String> { self.folders.values_mut().filter_map(|f| f.store.as_mut()).flat_map(|s| std::mem::take(&mut s.warnings)).collect() }
}

pub fn same(a: &Path, b: &Path) -> bool { a == b || a.canonicalize().ok().is_some_and(|x| b.canonicalize().ok() == Some(x)) }

type Job = Box<dyn FnOnce(&mut State) + Send>;

/// The library's thread: calls go in order, each answered on its own channel.
#[derive(Clone)]
pub struct Lib { tx: mpsc::Sender<Job> }

impl Lib {
    pub fn start(docs: PathBuf) -> Lib {
        let (tx, rx) = mpsc::channel::<Job>();
        std::thread::Builder::new().name("library".into()).spawn(move || {
            let mut st = State::new(docs);
            st.refresh(vec![], vec![]);
            for job in rx { job(&mut st) }
        }).expect("library thread");
        Lib { tx }
    }

    pub fn call<T: Send + 'static>(&self, f: impl FnOnce(&mut State) -> T + Send + 'static) -> R<T> {
        let (tx, rx) = mpsc::channel();
        self.tx.send(Box::new(move |s| { let _ = tx.send(f(s)); })).map_err(|_| "the library stopped".to_string())?;
        rx.recv().map_err(|_| "the library stopped".to_string())
    }

    /// `call` from async code (a command): the wait goes to a blocking thread.
    pub async fn run<T: Send + 'static>(&self, f: impl FnOnce(&mut State) -> R<T> + Send + 'static) -> R<T> {
        let me = self.clone();
        tauri::async_runtime::spawn_blocking(move || me.call(f).and_then(|r| r)).await.map_err(err)?
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("quiet-mobile-test-{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(d.join("Notes")).unwrap();
        d
    }

    #[test]
    fn roots_pages_and_saving() {
        let docs = temp();
        let mut s = State::new(docs.clone());
        s.refresh(vec![docs.join("Notes")], vec![]);
        let roots = s.roots();
        assert_eq!(roots.len(), 1);
        assert_eq!(roots[0].path, "/Cloud/Notes");
        let e = s.create("/Cloud/Notes", "First", "doc").unwrap();
        let path = e["path"].as_str().unwrap().to_string();
        let opened = s.open(&path).unwrap();
        assert_eq!(opened["title"], "First");
        let xml = opened["docxml"].as_str().unwrap().replace("</title>", "</title><p>hello there</p>");
        let saved = s.save(&path, &xml).unwrap();
        assert!(saved["merged"].is_null());
        assert_eq!(s.search("hello", 10).unwrap()[0]["path"], path);
        let list = s.list("/Cloud/Notes").unwrap();
        assert!(list.as_array().unwrap().iter().any(|x| x["path"] == path));
        let renamed = s.rename(&path, "Second").unwrap();
        assert_eq!(s.open(&renamed).unwrap()["title"], "Second");
        let link = s.put_asset(&renamed, "pic one.png", b"png").unwrap();
        assert_eq!(link, ".assets/pic%20one.png");
        assert!(s.asset(&renamed, &link).unwrap().is_some());
        assert!(s.asset(&renamed, "../../../etc/passwd").unwrap().is_none());
        s.trash(&[renamed.clone()]).unwrap();
        assert!(s.list_trash("/Cloud/Notes").unwrap().as_array().unwrap().len() == 1);
        let _ = std::fs::remove_dir_all(docs);
    }
}

/// QUIET_TRACE_DOCS=1: each open and save, with the page's text, appended to <tmp>/docs-trace.log
/// (debugging the editor's merges; a simulator's stderr doesn't reach the host).
fn trace(what: &str, xml: &str) {
    if std::env::var_os("QUIET_TRACE_DOCS").is_none() { return }
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(std::env::temp_dir().join("docs-trace.log")) {
        let _ = writeln!(f, "{} {what}: {}", web_time::SystemTime::now().duration_since(web_time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0), xml.replace('\n', " ⏎ "));
    }
}
