//! Cloud sync on the phone, natively (docs/design/cloud-sync.md; the phone is sync-first, as in
//! docs/design/mobile.md §8): signing in (Google, Apple, an emailed code), every folder of the
//! account kept here under the app's Documents (joined as soon as it shows up in the cloud), each
//! synced by fdl_core (`remote::cloud::local::sync_folder`, the CLI's and the desktop's engine),
//! end-to-end encryption's keys asked for from a device that has them or restored with the
//! recovery code. The session is in the system's keychain (iOS: the data-protection keychain;
//! Android: the Keystore), as fdl_core keeps it on each platform.
//!
//! One thread runs the syncs (`run_loop`): woken when something was saved, when the app comes
//! forward, when the network is back, and every 30 s while the app is open.
use crate::http::{self, SharedHttp};
use crate::library::Lib;
use fdl_core::remote::Error;
use fdl_core::remote::cloud::api::{self, Library, User};
use fdl_core::remote::cloud::local::{self, Home, Link, Run};
use fdl_core::remote::cloud::signin;
use fdl_core::remote::cloud::status::{Phase, SyncState};
use serde::Serialize;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

pub type Emit = Arc<dyn Fn(&str, Value) + Send + Sync>;

#[derive(Clone, Debug, Default, Serialize)]
pub struct FolderInfo { pub library: String, pub name: String, pub dir: PathBuf, pub state: SyncState, pub encrypted: bool }

/// What the views are told (event `quiet://sync`, command `sync_state`).
#[derive(Clone, Debug, Default, Serialize)]
pub struct Status {
    pub user: Option<User>,
    pub expired: bool,
    /// idle, syncing, offline, error or locked (the contract's `SyncState.status`).
    pub status: &'static str,
    pub message: Option<String>,
    pub folders: Vec<FolderInfo>,
    /// Encrypted folders this device has no keys for yet: `locked` roots.
    pub locked: Vec<(String, String)>,
    /// Folders an old version encrypted: off (none), ready (opened here), or needs (a newer Quiet elsewhere, or the recovery code).
    pub keys: &'static str,
    pub signing_in: bool,
    pub sign_in_error: Option<String>,
    pub server: String,
}

pub struct Cloud {
    pub home: Home,
    http: SharedHttp,
    docs: PathBuf,
    lib: Lib,
    emit: Emit,
    pub st: Mutex<Status>,
    wake: (Mutex<bool>, Condvar),
    signing: Mutex<Option<Arc<AtomicBool>>>,
    edits: std::sync::atomic::AtomicU64,
}

fn platform() -> &'static str { local::platform() }

/// What a failure says to the person: the closed beta's sentence alone; which server couldn't be reached.
fn said(e: Error) -> String {
    match e {
        Error::Auth(m) if m == api::CLOSED_BETA => "closed_beta".into(),
        Error::Offline(m) => format!("unreachable:{}:{m}", if m.contains("google") { "google" } else { "quiet" }),
        e => e.to_string(),
    }
}

/// A directory name for a cloud folder under Documents, not taken by another.
fn place(docs: &Path, name: &str, taken: &[PathBuf]) -> PathBuf {
    let clean: String = name.chars().map(|c| if matches!(c, '/' | '\\' | ':' | '\0') { '-' } else { c }).collect::<String>().trim().trim_start_matches('.').to_string();
    let clean = if clean.is_empty() { "Notes".to_string() } else { clean };
    let mut p = docs.join(&clean);
    let mut i = 2;
    while p.exists() || taken.iter().any(|t| t == &p) { p = docs.join(format!("{clean} {i}")); i += 1; }
    p
}

impl Cloud {
    pub fn new(docs: PathBuf, lib: Lib, emit: Emit) -> Arc<Cloud> {
        let home = Home::new();
        let http = http::for_base(&home.base);
        let c = home.load();
        let st = Status { user: c.user.clone().filter(|_| home.token().is_some()), expired: c.expired, status: "idle", keys: "off", server: home.base.clone(), ..Default::default() };
        Arc::new(Cloud { home, http, docs, lib, emit, st: Mutex::new(st), wake: (Mutex::new(false), Condvar::new()), signing: Mutex::new(None), edits: Default::default() })
    }

    pub fn status(&self) -> Status { self.st.lock().unwrap().clone() }

    fn set(&self, f: impl FnOnce(&mut Status)) {
        let s = { let mut st = self.st.lock().unwrap(); f(&mut st); st.clone() };
        (self.emit)("quiet://sync", serde_json::to_value(&s).unwrap_or_default());
    }

    /// Sync soon: after a save, when the app comes forward, when the network is back.
    pub fn nudge(&self) { *self.wake.0.lock().unwrap() = true; self.wake.1.notify_all(); }

    /// Sync two seconds after the last of a run of edits (each save calls it).
    pub fn nudge_later(self: &Arc<Self>) {
        let n = self.edits.fetch_add(1, Ordering::SeqCst) + 1;
        let me = self.clone();
        std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(2)); if me.edits.load(Ordering::SeqCst) == n { me.nudge() } });
    }

    pub fn start(self: &Arc<Self>) {
        let me = self.clone();
        std::thread::Builder::new().name("cloud".into()).spawn(move || me.run_loop()).expect("cloud thread");
    }

    fn run_loop(self: Arc<Self>) {
        // the folders already here, before the first sync answers
        self.refresh_library();
        let mut last = Instant::now() - Duration::from_secs(3600);
        loop {
            {
                let g = self.wake.0.lock().unwrap();
                let (mut g, _) = self.wake.1.wait_timeout_while(g, Duration::from_secs(30).saturating_sub(last.elapsed()), |w| !*w).unwrap();
                *g = false;
            }
            last = Instant::now();
            if let Err(e) = self.sync_all() { log::warn!("sync: {e}"); }
        }
    }

    fn run(&self) -> Result<Run<'_>, Error> {
        let c = self.home.load();
        let (Some(token), Some(user)) = (self.home.token(), c.user) else { return Err(Error::Auth("signed out".into())) };
        if c.expired { return Err(Error::Auth("expired".into())) }
        Ok(Run { home: &self.home, http: self.http.clone(), token, user: user.id, device: self.home.device()?, stop: None, app: local::app_header(platform()) })
    }

    /// One round: the account's folders (new ones joined), then each synced; the views told what changed.
    fn sync_all(&self) -> Result<(), Error> {
        let run = match self.run() { Ok(r) => r, Err(_) => { self.set(|s| { s.user = None; s.status = "idle" }); return Ok(()) } };
        let api = run.api();
        let mut libs = match api.libraries() {
            Ok(l) => l,
            Err(Error::Auth(m)) => { let _ = self.home.update(|c| c.expired = true); self.set(|s| { s.expired = true; s.status = "error"; s.message = Some(m) }); return Ok(()) }
            Err(Error::Offline(m)) => { self.set(|s| { s.status = "offline"; s.message = Some(m) }); return Ok(()) }
            Err(e) => { self.set(|s| { s.status = "error"; s.message = Some(e.to_string()) }); return Err(e) }
        };
        let encrypted = libs.iter().any(Library::encrypted);
        // a folder an old version encrypted (cloud-e2ee-removal.md): opened with this device's keys from then, or
        // the recovery code typed here; else it waits, closed, for a newer Quiet elsewhere to make it plaintext
        let ready = !encrypted || matches!(self.home.unlocked(&api), Ok(Some(_)));
        self.home.open_names(&api, &mut libs, &mut Default::default());
        let locked: Vec<(String, String)> = libs.iter().filter(|l| l.encrypted() && !ready).map(|l| (l.id.clone(), l.name.clone())).collect();
        self.set(|s| { s.keys = if !encrypted { "off" } else if ready { "ready" } else { "needs" }; s.locked = locked; s.expired = false });
        // every cloud folder here (a phone holds the account's folders); new ones joined
        let mut cfg = self.home.load();
        let gone: Vec<Link> = cfg.folders.iter().filter(|l| !libs.iter().any(|x| x.id == l.library)).cloned().collect();
        for g in &gone { let _ = local::turn_off(&self.home, &g.key); }
        let taken: Vec<PathBuf> = cfg.folders.iter().map(|l| l.path.clone()).collect();
        let mut fresh = vec![];
        for l in libs.iter().filter(|l| !l.encrypted() || ready) {
            if cfg.folders.iter().any(|x| x.library == l.id) { continue }
            let dir = place(&self.docs, &l.name, &taken.iter().chain(fresh.iter().map(|x: &Link| &x.path)).cloned().collect::<Vec<_>>());
            fresh.push(Link { key: l.id.clone(), path: dir, library: l.id.clone(), merge: false, paused: false, apart: false });
        }
        // sync_folder wants the folder there (the desktop's `clone` makes it the same way)
        for l in &fresh { std::fs::create_dir_all(&l.path).map_err(|e| Error::Local(format!("{}: {e}", l.path.display())))? }
        if !fresh.is_empty() {
            self.home.update(|c| c.folders.extend(fresh.iter().cloned()))?;
            cfg = self.home.load();
        }
        let folders = |states: &std::collections::HashMap<String, SyncState>| -> Vec<FolderInfo> {
            cfg.folders.iter().map(|l| FolderInfo {
                library: l.library.clone(), dir: l.path.clone(), encrypted: cfg.encrypted.contains(&l.library),
                name: libs.iter().find(|x| x.id == l.library).map(|x| x.name.clone()).unwrap_or_else(|| l.path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()),
                state: states.get(&l.key).cloned().or_else(|| self.home.last_state(&l.key)).unwrap_or(SyncState::Syncing { phase: Phase::FirstDownload, done: 0, total: 0, bytes: None }),
            }).collect()
        };
        let mut states = std::collections::HashMap::new();
        self.set(|s| { s.folders = folders(&states); s.status = "syncing" });
        let mut worst: Option<(&'static str, String)> = None;
        for link in cfg.folders.clone() {
            if !link.path.exists() { let _ = std::fs::create_dir_all(&link.path); }
            let first = !link.path.join(".quiet").exists() && self.home.last_state(&link.key).is_none();
            let key = link.key.clone();
            let prev = self.home.last_state(&key).unwrap_or_default();
            let emit_at = Mutex::new(Instant::now());
            let progress = |phase: Phase, done: u64, total: u64, bytes: Option<(u64, u64)>| {
                let mut at = emit_at.lock().unwrap();
                if at.elapsed() < Duration::from_millis(300) { return }
                *at = Instant::now();
                let st = SyncState::Syncing { phase, done, total, bytes };
                self.set(|s| if let Some(f) = s.folders.iter_mut().find(|f| f.library == link.library) { f.state = st });
            };
            let r = local::sync_folder(&run, &link, &|| false, &progress);
            let st = local::folder_state(&prev, &r);
            self.home.set_last_state(&key, &st);
            match &r {
                Err(Error::Offline(m)) => worst = Some(("offline", m.clone())),
                Err(Error::Auth(m)) => { let _ = self.home.update(|c| c.expired = true); worst = Some(("error", m.clone())) }
                Err(e) if worst.is_none() => worst = Some(("error", e.to_string())),
                _ => {}
            }
            states.insert(key, st);
            self.set(|s| s.folders = folders(&states));
            if first { self.refresh_library(); }
        }
        self.refresh_library();
        let (status, message) = worst.map_or(("idle", None), |(s, m)| (s, Some(m)));
        self.set(|s| { s.status = status; s.message = message; s.folders = folders(&states) });
        Ok(())
    }

    /// The library told which folders sync (and which are still on their first download), then what changed on disk.
    pub fn refresh_library(&self) {
        let c = self.home.load();
        let signed_in = c.user.is_some();
        let dirs: Vec<PathBuf> = if signed_in { c.folders.iter().map(|l| l.path.clone()).collect() } else { vec![] };
        let fetching: Vec<PathBuf> = c.folders.iter().filter(|l| !l.path.join(".quiet").exists() && !matches!(self.home.last_state(&l.key), Some(SyncState::Synced { .. }))).map(|l| l.path.clone()).collect();
        let changed = self.lib.call(move |s| { s.refresh(dirs, fetching); s.rescan() }).unwrap_or_default();
        (self.emit)("quiet://roots", json!(null));
        if !changed.is_empty() { (self.emit)("quiet://changed", json!(changed)); }
    }

    // ------------------------------------------------------------ signing in

    fn begin(self: &Arc<Self>, cancelled: Arc<AtomicBool>, wait: impl FnOnce(&Cloud, &dyn Fn() -> bool) -> Result<User, Error> + Send + 'static) {
        if let Some(c) = self.signing.lock().unwrap().replace(cancelled.clone()) { c.store(true, Ordering::SeqCst) }
        self.set(|s| { s.signing_in = true; s.sign_in_error = None });
        let me = self.clone();
        std::thread::spawn(move || {
            let r = wait(&me, &|| cancelled.load(Ordering::SeqCst));
            if cancelled.load(Ordering::SeqCst) { me.set(|s| s.signing_in = false); return }
            match r {
                Ok(u) => { me.set(|s| { s.user = Some(u); s.expired = false; s.signing_in = false; s.status = "syncing" }); me.nudge(); }
                Err(e) => { let m = said(e); me.set(|s| { s.signing_in = false; s.sign_in_error = Some(m) }) }
            }
        });
    }

    pub fn cancel_sign_in(&self) {
        if let Some(c) = self.signing.lock().unwrap().take() { c.store(true, Ordering::SeqCst) }
        #[cfg(target_os = "ios")]
        crate::platform::on_main(crate::ios_auth::close);
        self.set(|s| s.signing_in = false);
    }

    /// Google: the service's test sign-in when the environment names one (staging), else the
    /// phone's own sheet (iOS, the app's iOS client) or Google's page in the browser answering
    /// on a port here (the desktop client; Android, and iOS without a client).
    pub fn sign_in_google(self: &Arc<Self>, open: impl Fn(&str, &str) + Send + 'static) -> Result<(), String> {
        let cancelled = Arc::new(AtomicBool::new(false));
        if let Some(t) = signin::test_id_token() {
            self.begin(cancelled, move |me, _| local::sign_in(&me.home, me.http.clone(), &t, platform()));
            return Ok(())
        }
        #[cfg(target_os = "ios")]
        {
            let m = signin::begin_mobile(crate::ios_auth::GOOGLE_IOS_CLIENT).map_err(|e| e.to_string())?;
            open(&m.url, &m.scheme);
            self.begin(cancelled, move |me, cancelled| {
                let t0 = Instant::now();
                let callback = loop {
                    if cancelled() || crate::ios_auth::take_closed() { return Err(Error::Other("cancelled".into())) }
                    if let Some(c) = crate::ios_auth::take_callback() { break c }
                    if t0.elapsed() > signin::WAIT { return Err(Error::Other("the sign-in took too long; try again".into())) }
                    std::thread::sleep(Duration::from_millis(100));
                };
                let t = m.finish(&*me.http, &callback)?;
                local::sign_in(&me.home, me.http.clone(), &t, platform())
            });
            Ok(())
        }
        #[cfg(not(target_os = "ios"))]
        {
            let pending = signin::begin().map_err(|e| e.to_string())?;
            open(&pending.url, "");
            let done = format!("{}/signed-in", local::web_base(&self.home.base));
            self.begin(cancelled, move |me, cancelled| {
                let c = pending.wait_code(&done, cancelled)?;
                let h = me.http.clone();
                local::sign_in_code(&me.home, me.http.clone(), &c.google, &|| c.exchange(&*h), platform())
            });
            Ok(())
        }
    }

    /// Apple: app.quiet.md's page (the website's Services ID), handing Apple's answer to a port
    /// here: in the sign-in sheet on iOS (it closes on `quietmd://signed-in`), the browser elsewhere.
    /// The phone's own Sign in with Apple sheet needs this app's id among the service's
    /// `APPLE_CLIENT_IDS` first (`ios_apple`, used once it is).
    pub fn sign_in_apple(self: &Arc<Self>, open: impl Fn(&str, &str) + Send + 'static) -> Result<(), String> {
        let cancelled = Arc::new(AtomicBool::new(false));
        let pending = signin::begin_apple(&local::web_base(&self.home.base)).map_err(|e| e.to_string())?;
        #[cfg(target_os = "ios")]
        let (scheme, done) = ("quietmd", "quietmd://signed-in".to_string());
        #[cfg(not(target_os = "ios"))]
        let (scheme, done) = ("", format!("{}/signed-in", local::web_base(&self.home.base)));
        open(&pending.url, scheme);
        self.begin(cancelled, move |me, cancelled| {
            let a = pending.wait(&done, &|| cancelled() || { #[cfg(target_os = "ios")] { crate::ios_auth::take_closed() } #[cfg(not(target_os = "ios"))] { false } })?;
            local::sign_in_apple(&me.home, me.http.clone(), &a, platform())
        });
        Ok(())
    }

    pub fn email_start(&self, email: &str) -> Result<(), String> {
        self.home.api(self.http.clone(), platform()).email_start(email.trim()).map(|_| ()).map_err(said)
    }

    pub fn email_verify(self: &Arc<Self>, email: &str, code: &str) -> Result<(), String> {
        let u = local::sign_in_email(&self.home, self.http.clone(), email.trim(), &local::clean_code(code), platform()).map_err(said)?;
        self.set(|s| { s.user = Some(u); s.expired = false; s.sign_in_error = None; s.status = "syncing" });
        self.nudge();
        Ok(())
    }

    /// Signs out: the session ends and leaves the keychain; this device's copies of the account's
    /// folders go too (the cloud has them; a phone holds only the account's folders).
    pub fn sign_out(&self) -> Result<(), String> {
        let dirs: Vec<PathBuf> = self.home.load().folders.iter().map(|l| l.path.clone()).collect();
        local::sign_out(&self.home, self.http.clone(), platform()).map_err(|e| e.to_string())?;
        for d in dirs { if d.starts_with(&self.docs) { let _ = std::fs::remove_dir_all(&d); } }
        self.home.forget_device_keys();
        self.set(|s| { *s = Status { status: "idle", keys: "off", server: s.server.clone(), ..Default::default() } });
        self.refresh_library();
        Ok(())
    }

    /// 输入恢复码 (cloud-e2ee-removal.md): the account's keys opened for this run, nothing written; the folders an old
    /// version encrypted open, and are made plaintext as they sync.
    pub fn recover(self: &Arc<Self>, text: &str) -> Result<(), String> {
        let run = self.run().map_err(said)?;
        self.home.unlock_with_code(&run.api(), text).map_err(|e| e.to_string())?;
        self.set(|s| s.keys = "ready");
        self.nudge();
        Ok(())
    }

    /// A new folder in the cloud (and so here): made, then joined on the next round.
    pub fn new_folder(&self, name: &str) -> Result<String, String> {
        let run = self.run().map_err(said)?;
        let api = run.api();
        let l = local::create_library(&api, &local::fresh_name(name, &api.libraries().unwrap_or_default())).map_err(said)?;
        self.nudge();
        Ok(l.id)
    }

    /// The account's details for 设置 › 同步: usage, devices, ways to sign in.
    pub fn account(&self) -> Result<Value, String> {
        let run = self.run().map_err(said)?;
        let api = run.api();
        let space = api.space().ok();
        let sessions = api.sessions().unwrap_or_default();
        let me = api.me().ok();
        Ok(json!({ "space": space, "sessions": sessions, "me": me, "device": run.device.id }))
    }

    pub fn revoke_device(&self, device: &str) -> Result<(), String> { let run = self.run().map_err(said)?; run.api().revoke_device(device).map(|_| ()).map_err(said) }
}
