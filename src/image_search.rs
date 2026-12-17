//! 图片搜索（本机 AI） (docs/design/image-search.md): pictures found by what they show and by the text in
//! them, with a model run on this computer. Off until turned on in 设置 › 通用; then the model is
//! downloaded once (`packaging/models.json`, about 750 MB, kept in the application data folder) and a
//! background thread works out every picture of every top-level folder into its index
//! (`fdl_core::vision`), a few at a time, at background priority, again as pictures come and go.
//! ⌘K and 图片与附件 ask `search`; nothing leaves the computer and nothing is written into the library.
//!
//! `QUIET_MD_MODEL_URL` points the download at another folder (testing: http and any host);
//! `QUIET_MD_MODEL_DIR` uses a model already unpacked there instead of downloading one.

use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::Duration;

/// Whether this build can do it: desktops (the model is too big for a phone this round, §8).
pub const SUPPORTED: bool = cfg!(not(any(target_family = "wasm", target_os = "ios", target_os = "android")));

/// What it is doing, for 设置 and the line above ⌘K's pictures.
#[derive(Clone, Debug, PartialEq, Default)]
pub enum Phase {
    #[default]
    Off,
    /// Downloading the model: bytes here of all.
    Fetching { got: u64, total: u64 },
    /// The download or the model failed: why. Tried again on the next turn-on or launch.
    Failed(String),
    /// Working out pictures: done of all, over every top-level folder.
    Indexing { done: usize, all: usize },
    Ready { pictures: usize },
}

/// A picture answering a search.
#[derive(Clone, Debug, PartialEq)]
pub struct Found {
    /// Its top-level folder's key and where it is in it (the first place, when it is in several).
    pub top: String,
    pub rel: String,
    pub path: PathBuf,
    /// How many places hold the same picture.
    pub places: usize,
    pub score: f32,
    /// Found by the text in it.
    pub by_text: bool,
}

static PHASE: LazyLock<Mutex<Phase>> = LazyLock::new(Mutex::default);

pub fn phase() -> Phase { PHASE.lock().unwrap().clone() }

fn set_phase(p: Phase) { *PHASE.lock().unwrap() = p; }

/// The download's size, for 设置 before it is turned on.
pub fn download_size() -> u64 { imp::catalog().map_or(0, |c| c.files.iter().map(|f| f.size).sum()) }

/// Starts (`on`) or stops the work for these top-level folders (key, path); called at launch and when
/// the preference or the folders change. Repaints the windows while it downloads or works.
pub fn run(on: bool, tops: Vec<(String, PathBuf)>, cx: &mut gpui::App) {
    if !SUPPORTED { return }
    imp::run(on, tops);
    if on { ticker(cx) }
}

/// The pictures of these top-level folders answering `q`, the best first, at most `limit`. Loads the
/// model if it isn't (a second or two): call it off the main thread. Empty when it is off or not ready.
pub fn search(tops: &[(String, PathBuf)], q: &str, limit: usize) -> Vec<Found> {
    if !SUPPORTED || q.trim().is_empty() || matches!(phase(), Phase::Off | Phase::Fetching { .. } | Phase::Failed(_)) { return vec![] }
    imp::search(tops, q, limit)
}

/// Deletes the model and every index from this computer (设置's 删除模型和索引), after turning it off.
pub fn delete_all() -> std::io::Result<()> {
    imp::run(false, vec![]);
    for d in [imp::model_dir(), fdl_core::store::local_data_dir().join("vision")] {
        match std::fs::remove_dir_all(&d) { Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e), _ => {} }
    }
    Ok(())
}

/// Whether the model is on this computer (so turning it on downloads nothing).
pub fn downloaded() -> bool { SUPPORTED && imp::ready_dir().is_some() }

/// The pictures found for one query, asked for as it is typed.
#[derive(Default)]
pub struct Hits {
    pub query: String,
    pub found: Vec<Found>,
    /// ⌘K's group unfolded (it starts folded, one line, §11).
    pub open: bool,
    task: Option<gpui::Task<()>>,
}

/// Pictures shown in ⌘K's group; 图片与附件 asks for more.
pub const IN_SEARCH: usize = 8;
const ASKED: usize = 60;

impl crate::app::Workspace {
    /// Starts or stops the work as the preference says, for the top-level folders open now: at launch,
    /// when a window comes forward and when the folders or the preference change.
    pub(crate) fn sync_image_search(&self, cx: &mut gpui::App) {
        run(crate::prefs::prefs().image_search, self.store.top_keys_dirs(), cx);
    }
}

impl crate::app::Workspace {
    /// The pictures for `q` in every top-level folder, from `image_hits` when they are for it, else
    /// asked for (after a pause in the typing; the answer repaints).
    /// `only`: in that top-level folder only (图片与附件).
    pub(crate) fn want_pictures(&mut self, q: &str, only: Option<&str>, cx: &mut gpui::Context<Self>) -> &[Found] {
        let q = q.trim();
        let on = crate::prefs::prefs().image_search;
        if !on || q.is_empty() { self.image_hits = Hits::default(); return &[] }
        let asked = format!("{}\u{0}{q}", only.unwrap_or(""));
        if self.image_hits.query != asked {
            let tops: Vec<_> = self.store.top_keys_dirs().into_iter().filter(|(k, _)| only.is_none_or(|o| o == k)).collect();
            let (query, q) = (asked, q.to_string());
            self.image_hits.query = query.clone();
            self.image_hits.open = false;
            self.image_hits.task = Some(cx.spawn(async move |this, cx| {
                cx.background_executor().timer(Duration::from_millis(150)).await;
                let found = cx.background_executor().spawn(async move { search(&tops, &q, ASKED) }).await;
                let _ = this.update(cx, |w, cx| { if w.image_hits.query == query { w.image_hits.found = found; cx.notify(); } });
            }));
        }
        &self.image_hits.found
    }

    /// A found picture picked: the first document using it opens; one nothing names opens 图片与附件.
    pub(crate) fn open_found_picture(&mut self, f: Found, window: &mut gpui::Window, cx: &mut gpui::Context<Self>) {
        let Some(root) = self.store.top_path(&f.top) else { return };
        let docs = fdl_core::asset_users::asset_users(&root, std::slice::from_ref(&f.rel));
        let id = docs.get(&f.rel).into_iter().flatten().find_map(|d| {
            let at = root.join(d);
            self.entries.iter().find(|e| self.store.file_path(&e.id).is_some_and(|p| p == at)).map(|e| e.id.clone())
        });
        self.close_search(window, cx);
        match id {
            Some(id) => self.open(&id, window, cx),
            None => self.open_assets_page(f.top, window, cx),
        }
    }
}

/// Repaints every window while the phase moves, then stops.
fn ticker(cx: &mut gpui::App) {
    static TICKING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    if TICKING.swap(true, std::sync::atomic::Ordering::Relaxed) { return }
    cx.spawn(async move |cx| {
        let mut last = phase();
        loop {
            cx.background_executor().timer(Duration::from_millis(500)).await;
            let now = phase();
            if now != last { cx.update(|cx| cx.refresh_windows()); }
            let busy = matches!(now, Phase::Fetching { .. } | Phase::Indexing { .. });
            last = now;
            if !busy && !imp::working() { break }
        }
        TICKING.store(false, std::sync::atomic::Ordering::Relaxed);
    }).detach();
}

#[cfg(not(any(target_family = "wasm", target_os = "ios", target_os = "android")))]
mod imp {
    use super::*;
    use fdl_core::vision::{Index, index_path, pictures, sha256_file};
    use serde::Deserialize;
    use sha2::{Digest, Sha256};
    use std::collections::HashMap;
    use std::io::{Read, Write};
    use std::time::Instant;

    const BASE: &str = "https://download.quiet.md/models/";
    /// Pictures worked out at once: the CPU is quickest at 8–16; the index is written after each batch.
    const BATCH: usize = 8;
    /// The model is dropped (about 1.5 GB of memory) this long after it was last used.
    const IDLE: Duration = Duration::from_secs(300);
    /// How often the folders are looked at again for new pictures.
    const RESCAN: Duration = Duration::from_secs(120);
    /// Pictures bigger than this (in pixels) are left out: decoding one would take more memory than the model.
    const MAX_PIXELS: u64 = 60_000_000;

    #[derive(Deserialize)]
    pub struct Catalog { pub id: String, pub files: Vec<File> }
    #[derive(Deserialize)]
    pub struct File { pub name: String, pub size: u64, pub sha256: String, pub parts: Vec<Part> }
    #[derive(Deserialize)]
    pub struct Part { pub name: String, pub size: u64, pub sha256: String }

    pub fn catalog() -> Option<&'static Catalog> {
        static C: LazyLock<Option<Catalog>> = LazyLock::new(|| serde_json::from_str(include_str!("../packaging/models.json")).ok());
        C.as_ref()
    }

    pub fn model_dir() -> PathBuf { fdl_core::vision::model_dir(quiet_vision::MODEL_ID) }
    pub fn ready_dir() -> Option<PathBuf> { fdl_core::vision::model_ready(quiet_vision::MODEL_ID) }

    struct State {
        on: bool,
        tops: Vec<(String, PathBuf)>,
        /// Bumped by `run`: a worker whose turn this isn't stops.
        turn: u64,
        working: bool,
        model: Option<Arc<quiet_vision::Model>>,
        used: Option<Instant>,
        indexes: HashMap<String, Arc<Mutex<Index>>>,
    }
    static STATE: LazyLock<Mutex<State>> = LazyLock::new(|| Mutex::new(State { on: false, tops: vec![], turn: 0, working: false, model: None, used: None, indexes: HashMap::new() }));
    static WAKE: std::sync::Condvar = std::sync::Condvar::new();

    pub fn working() -> bool { STATE.lock().unwrap().working }

    pub fn run(on: bool, tops: Vec<(String, PathBuf)>) {
        let mut s = STATE.lock().unwrap();
        log::debug!("image search: run on={on} tops={}", tops.len());
        if s.on == on && s.tops == tops && (s.working || !on) { return }
        s.on = on;
        s.tops = tops;
        s.turn += 1;
        if !on {
            s.model = None;
            s.indexes.clear();
            drop(s);
            set_phase(Phase::Off);
            WAKE.notify_all();
            return;
        }
        let turn = s.turn;
        s.working = true;
        drop(s);
        WAKE.notify_all();
        std::thread::Builder::new().name("image-search".into()).spawn(move || {
            quiet_vision::background_priority();
            work(turn);
            let mut s = STATE.lock().unwrap();
            if s.turn == turn { s.working = false }
        }).ok();
    }

    fn current(turn: u64) -> bool { STATE.lock().unwrap().turn == turn }

    /// The worker: the model, then every folder's pictures, then a look again every `RESCAN`.
    fn work(turn: u64) {
        log::info!("image search: on, model {:?}", ready_dir());
        if ready_dir().is_none() && let Err(e) = fetch(turn) {
            log::warn!("image search: the model: {e}");
            if current(turn) { set_phase(Phase::Failed(e)) }
            return;
        }
        while current(turn) {
            let tops = STATE.lock().unwrap().tops.clone();
            let mut todo = vec![];
            let (mut done, mut all) = (0, 0);
            for (key, root) in &tops {
                let Some(ix) = index(key) else { continue };
                let found = pictures(root);
                let mut ix = ix.lock().unwrap();
                let t = ix.refresh(&found, &mut |p| sha256_file(p)).unwrap_or_default();
                let (d, a) = ix.counts();
                done += d;
                all += a;
                todo.extend(t.into_iter().map(|t| (key.clone(), t)));
            }
            log::info!("image search: {} pictures to work out", todo.len());
            set_phase(if todo.is_empty() { Phase::Ready { pictures: all } } else { Phase::Indexing { done, all } });
            for chunk in todo.chunks(BATCH) {
                if !current(turn) { return }
                let Some(model) = model() else { return };
                let pics: Vec<Option<image::DynamicImage>> = chunk.iter().map(|(_, t)| decode(&t.path)).collect();
                let ok: Vec<image::DynamicImage> = pics.iter().flatten().cloned().collect();
                let mut vecs = model.embed_images(&ok).unwrap_or_default().into_iter();
                for ((key, t), pic) in chunk.iter().zip(&pics) {
                    let v = pic.as_ref().and_then(|_| vecs.next());
                    let text = if pic.is_some() { quiet_vision::ocr::read(&t.path) } else { String::new() };
                    if let Some(ix) = index(key) { let _ = ix.lock().unwrap().put(&t.hash, v.as_deref(), &text); }
                    done += 1;
                }
                set_phase(Phase::Indexing { done, all });
                // leave the CPU to the rest now and then
                std::thread::sleep(Duration::from_millis(20));
            }
            set_phase(Phase::Ready { pictures: all });
            log::info!("image search: {all} pictures ready");
            let mut s = STATE.lock().unwrap();
            let deadline = Instant::now() + RESCAN;
            while s.turn == turn && Instant::now() < deadline {
                if s.used.is_some_and(|u| u.elapsed() > IDLE) { s.model = None; s.used = None; }
                s = WAKE.wait_timeout(s, Duration::from_secs(10)).unwrap().0;
            }
        }
    }

    /// A picture as the model takes it; `None` when it can't be read or is too big to.
    fn decode(path: &Path) -> Option<image::DynamicImage> {
        let r = image::ImageReader::open(path).ok()?.with_guessed_format().ok()?;
        let (w, h) = r.into_dimensions().ok()?;
        if w as u64 * h as u64 > MAX_PIXELS { return None }
        quiet_vision::open(path)
    }

    fn index(key: &str) -> Option<Arc<Mutex<Index>>> {
        let mut s = STATE.lock().unwrap();
        if let Some(ix) = s.indexes.get(key) { return Some(ix.clone()) }
        let ix = Arc::new(Mutex::new(Index::open(&index_path(key, quiet_vision::MODEL_ID), quiet_vision::MODEL_ID, quiet_vision::DIM).ok()?));
        s.indexes.insert(key.to_string(), ix.clone());
        Some(ix)
    }

    /// The model, loaded if it isn't.
    fn model() -> Option<Arc<quiet_vision::Model>> {
        if let Some(m) = { let mut s = STATE.lock().unwrap(); s.used = Some(Instant::now()); s.model.clone() } { return Some(m) }
        let m = Arc::new(quiet_vision::Model::load(&ready_dir()?).map_err(|e| set_phase(Phase::Failed(e))).ok()?);
        let mut s = STATE.lock().unwrap();
        if !s.on { return None }
        s.model = Some(m.clone());
        Some(m)
    }

    pub fn search(tops: &[(String, PathBuf)], q: &str, limit: usize) -> Vec<Found> {
        let v = model().and_then(|m| m.embed_text(q).ok());
        let mut out = vec![];
        for (key, root) in tops {
            let Some(ix) = index(key) else { continue };
            for h in ix.lock().unwrap().search(v.as_deref(), q, limit) {
                let Some(rel) = h.rels.first().cloned() else { continue };
                out.push(Found { top: key.clone(), path: root.join(&rel), rel, places: h.rels.len(), score: h.score, by_text: h.by_text });
            }
        }
        out.sort_by(|a, b| b.score.total_cmp(&a.score));
        out.truncate(limit);
        out
    }

    /// Downloads the model's files (`catalog`) into `model_dir`, each part checked against its hash and
    /// each file against its own, then marks the folder ready.
    fn fetch(turn: u64) -> Result<(), String> {
        let cat = catalog().ok_or("no model catalog")?;
        let dir = model_dir();
        log::info!("image search: downloading the model into {}", dir.display());
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let total: u64 = cat.files.iter().map(|f| f.size).sum();
        let mut got = 0;
        let base = std::env::var("QUIET_MD_MODEL_URL").ok().filter(|u| !u.is_empty());
        let testing = base.is_some();
        let base = base.unwrap_or_else(|| format!("{BASE}{}/", cat.id));
        for f in &cat.files {
            let path = dir.join(&f.name);
            if std::fs::metadata(&path).is_ok_and(|m| m.len() == f.size) && file_hash(&path).as_deref() == Some(f.sha256.as_str()) { got += f.size; continue }
            let part = path.with_extension(format!("{}.part", fdl_core::vfs::process_id()));
            let mut out = std::fs::File::create(&part).map_err(|e| e.to_string())?;
            for p in &f.parts {
                if !current(turn) { let _ = std::fs::remove_file(&part); return Err("stopped".into()) }
                let piece = dir.join(format!("{}.piece", p.name));
                let start = got;
                let watch = { let piece = piece.clone(); move || set_phase(Phase::Fetching { got: start + std::fs::metadata(&piece).map_or(0, |m| m.len()), total }) };
                set_phase(Phase::Fetching { got, total });
                let r = download(&format!("{}/{}", base.trim_end_matches('/'), p.name), &piece, testing, watch);
                let checked = r.and_then(|_| {
                    let b = std::fs::read(&piece).map_err(|e| e.to_string())?;
                    if b.len() as u64 != p.size || hex(&Sha256::digest(&b)) != p.sha256 { return Err(format!("{}: content does not match", p.name)) }
                    out.write_all(&b).map_err(|e| e.to_string())
                });
                let _ = std::fs::remove_file(&piece);
                if let Err(e) = checked { let _ = std::fs::remove_file(&part); return Err(e) }
                got += p.size;
            }
            drop(out);
            if file_hash(&part).as_deref() != Some(f.sha256.as_str()) { let _ = std::fs::remove_file(&part); return Err(format!("{}: content does not match", f.name)) }
            std::fs::rename(&part, &path).map_err(|e| e.to_string())?;
        }
        std::fs::write(dir.join(".ok"), cat.id.as_bytes()).map_err(|e| e.to_string())?;
        Ok(())
    }

    fn file_hash(path: &Path) -> Option<String> {
        let mut f = std::fs::File::open(path).ok()?;
        let mut h = Sha256::new();
        let mut buf = vec![0; 1 << 20];
        loop {
            let n = f.read(&mut buf).ok()?;
            if n == 0 { break }
            h.update(&buf[..n]);
        }
        Some(hex(&h.finalize()))
    }

    fn hex(b: &[u8]) -> String { b.iter().map(|b| format!("{b:02x}")).collect() }

    /// `url` into `to` with curl (as fonts and updates are: HTTPS only, the system's proxy), reporting
    /// what has arrived every half second.
    fn download(url: &str, to: &Path, testing: bool, mut watch: impl FnMut()) -> Result<(), String> {
        if let Some(src) = url.strip_prefix("file://") { return std::fs::copy(src, to).map(|_| ()).map_err(|e| e.to_string()) }
        let out = std::fs::File::create(to).map_err(|e| e.to_string())?;
        let mut child = crate::update::curl_command(testing).args(["--max-time", "3600", url]).stdin(std::process::Stdio::null())
            .stdout(out).stderr(std::process::Stdio::piped()).spawn().map_err(|e| format!("curl: {e}"))?;
        loop {
            if let Some(st) = child.try_wait().map_err(|e| e.to_string())? {
                if st.success() { return Ok(()) }
                let mut err = String::new();
                if let Some(mut e) = child.stderr.take() { let _ = e.read_to_string(&mut err); }
                return Err(err.trim().to_string());
            }
            watch();
            std::thread::sleep(Duration::from_millis(500));
        }
    }
}

#[cfg(any(target_family = "wasm", target_os = "ios", target_os = "android"))]
mod imp {
    use super::*;
    pub struct Catalog { pub files: Vec<File> }
    pub struct File { pub size: u64 }
    pub fn catalog() -> Option<&'static Catalog> { None }
    pub fn model_dir() -> PathBuf { PathBuf::new() }
    pub fn ready_dir() -> Option<PathBuf> { None }
    pub fn working() -> bool { false }
    pub fn run(_on: bool, _tops: Vec<(String, PathBuf)>) {}
    pub fn search(_tops: &[(String, PathBuf)], _q: &str, _limit: usize) -> Vec<Found> { vec![] }
}
