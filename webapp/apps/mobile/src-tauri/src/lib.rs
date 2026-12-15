//! Quiet on phones and tablets (docs/design/web-stack.md, line L9): Tauri 2 around the web
//! client. The WebView runs the views and the editing core (fdl_core in wasm, as in the browser);
//! this side is the phone's backend (webapp/packages/backend's `Backend`, the TypeScript half
//! in webapp/apps/mobile/src/backend.ts): the library natively on real files (`library`), cloud
//! sync, the session in the system's keychain, end-to-end encryption (`cloud`), and what only
//! the system can do (`platform`: sign-in sheets, links, sharing, the home screen's shortcuts).
mod cloud;
mod http;
mod device;
mod library;
mod platform;
#[cfg(target_os = "ios")]
mod ios_auth;
#[cfg(target_os = "ios")]
#[allow(dead_code)]
mod ios_apple;

use cloud::Cloud;
use library::{DEVICE, Lib, R};
use serde_json::{Value, json};
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{Emitter, Manager};

struct App { lib: Lib, cloud: Arc<Cloud>, docs: PathBuf, dev: Arc<device::Devices> }

type S<'a> = tauri::State<'a, App>;

#[tauri::command]
async fn roots(s: S<'_>) -> R<Value> {
    let st = s.cloud.status();
    let mut r = serde_json::to_value(s.lib.run(|l| Ok(l.roots())).await?).unwrap_or_default();
    // encrypted folders this device has no keys for: shown, locked
    if let Value::Array(a) = &mut r { for (id, name) in st.locked { a.push(json!({ "path": format!("{}/#{id}", library::CLOUD), "name": name, "kind": "cloud", "locked": true })) } }
    // folders still on their first download: shown, still coming
    if let Value::Array(a) = &mut r { for f in st.folders.iter().filter(|f| !f.dir.join(".quiet").exists()) { a.push(json!({ "path": format!("{}/#{}", library::CLOUD, f.library), "name": f.name, "kind": "cloud", "fetching": true })) } }
    Ok(r)
}
/// After a change: a folder opened in place gets what changed in its copy (device.rs).
async fn sent(s: &S<'_>, paths: &[&str]) {
    let roots: Vec<String> = paths.iter().filter(|p| p.starts_with(DEVICE)).map(|p| library::split(p).0.to_string()).collect();
    if roots.is_empty() { return }
    let dev = s.dev.clone();
    let _ = s.lib.run(move |l| { for r in &roots { if let Some(d) = l.device_dir(r) { dev.push_dir(&d) } } Ok(()) }).await;
}
/// The folders opened in place, level with their copies, and the library's list made again; what
/// changed told to the views.
async fn bring_in(app: &tauri::AppHandle, lib: &Lib, dev: &Arc<device::Devices>) {
    if !dev.available() { return }
    let d = dev.clone();
    let changed = lib.run(move |l| { let _ = d.sync_all(); l.set_devices(d.dirs()); Ok(l.rescan()) }).await.unwrap_or_default();
    let _ = app.emit("quiet://roots", json!(null));
    if !changed.is_empty() { let _ = app.emit("quiet://changed", json!(changed)); }
}
/// 打开手机上的文件夹 (#740): the system's folder picker; the folder's root, or None (cancelled).
#[tauri::command]
async fn add_folder(app: tauri::AppHandle, s: S<'_>) -> R<Option<String>> {
    let dev = s.dev.clone();
    let Some(k) = blocking(move || dev.add()).await? else { return Ok(None) };
    bring_in(&app, &s.lib, &s.dev).await;
    let dir = device::copy_dir(&s.docs, &k.uri);
    s.lib.run(move |l| Ok(l.root_of_dir(&dir))).await
}
/// Stops opening a folder here; its files stay where they are.
#[tauri::command]
async fn forget_folder(app: tauri::AppHandle, s: S<'_>, root: String) -> R<()> {
    let dev = s.dev.clone();
    s.lib.run(move |l| { if let Some(d) = l.device_dir(&root) { dev.forget_dir(&d); l.set_devices(dev.dirs()); } Ok(()) }).await?;
    let _ = app.emit("quiet://roots", json!(null));
    Ok(())
}
#[tauri::command]
async fn list(s: S<'_>, root: String) -> R<Value> { s.lib.run(move |l| l.list(&root)).await }
#[tauri::command]
async fn open(s: S<'_>, path: String) -> R<Value> { s.lib.run(move |l| l.open(&path)).await }
#[tauri::command]
async fn save(s: S<'_>, path: String, docxml: String) -> R<Value> {
    let p = path.clone();
    let r = s.lib.run(move |l| l.save(&path, &docxml)).await;
    s.cloud.nudge_later();
    sent(&s, &[&p]).await;
    r
}
#[tauri::command]
async fn close(s: S<'_>, path: String) -> R<()> { s.lib.run(move |l| l.close(&path)).await }
#[tauri::command]
async fn create(s: S<'_>, folder: String, title: String, kind: String) -> R<Value> { let f = folder.clone(); let r = s.lib.run(move |l| l.create(&folder, &title, &kind)).await; s.cloud.nudge_later(); sent(&s, &[&f]).await; r }
#[tauri::command]
async fn rename(s: S<'_>, path: String, title: String) -> R<String> { let p = path.clone(); let r = s.lib.run(move |l| l.rename(&path, &title)).await; s.cloud.nudge_later(); sent(&s, &[&p]).await; r }
#[tauri::command]
async fn move_to(s: S<'_>, paths: Vec<String>, to: String) -> R<()> { let mut all = paths.clone(); all.push(to.clone()); let r = s.lib.run(move |l| l.move_to(&paths, &to)).await; s.cloud.nudge_later(); sent(&s, &all.iter().map(String::as_str).collect::<Vec<_>>()).await; r }
#[tauri::command]
async fn trash(s: S<'_>, paths: Vec<String>) -> R<()> { let all = paths.clone(); let r = s.lib.run(move |l| l.trash(&paths)).await; s.cloud.nudge_later(); sent(&s, &all.iter().map(String::as_str).collect::<Vec<_>>()).await; r }
#[tauri::command]
async fn pin(s: S<'_>, path: String, on: bool) -> R<()> { let p = path.clone(); let r = s.lib.run(move |l| l.pin(&path, on)).await; s.cloud.nudge_later(); sent(&s, &[&p]).await; r }
#[tauri::command]
async fn list_trash(s: S<'_>, root: String) -> R<Value> { s.lib.run(move |l| l.list_trash(&root)).await }
#[tauri::command]
async fn restore(s: S<'_>, path: String) -> R<bool> { let p = path.clone(); let r = s.lib.run(move |l| l.restore(&path)).await; s.cloud.nudge_later(); sent(&s, &[&p]).await; r }
#[tauri::command]
async fn purge(s: S<'_>, path: String) -> R<()> { let p = path.clone(); let r = s.lib.run(move |l| l.purge(&path)).await; sent(&s, &[&p]).await; r }
#[tauri::command]
async fn versions(s: S<'_>, path: String) -> R<Value> { s.lib.run(move |l| l.versions(&path)).await }
#[tauri::command]
async fn version(s: S<'_>, path: String, id: String) -> R<Value> { s.lib.run(move |l| l.version(&path, &id)).await }
#[tauri::command]
async fn restore_version(s: S<'_>, path: String, id: String) -> R<Value> { let p = path.clone(); let r = s.lib.run(move |l| l.restore_version(&path, &id)).await; s.cloud.nudge_later(); sent(&s, &[&p]).await; r }
#[tauri::command]
async fn search(s: S<'_>, query: String, limit: Option<usize>) -> R<Value> { s.lib.run(move |l| l.search(&query, limit.unwrap_or(50))).await }
/// The file a picture or attachment names (the WebView loads it through `qasset:`), or null.
#[tauri::command]
async fn asset_path(s: S<'_>, doc: String, src: String) -> R<Option<String>> { s.lib.run(move |l| l.asset(&doc, &src)).await.map(|p| p.map(|p| p.to_string_lossy().into_owned())) }
#[tauri::command]
async fn put_asset(s: S<'_>, doc: String, name: String, bytes: Vec<u8>) -> R<String> { let p = doc.clone(); let r = s.lib.run(move |l| l.put_asset(&doc, &name, &bytes)).await; s.cloud.nudge_later(); sent(&s, &[&p]).await; r }

/// 数据库: a table engine call (library.rs `table`); a write goes out like a save.
#[tauri::command]
async fn table(s: S<'_>, op: String, path: String, doc: Option<String>, query: Vec<(String, String)>, body: Vec<u8>) -> R<Value> {
    let writes = matches!(op.as_str(), "save" | "create" | "replace" | "rewrite");
    let p = doc.clone().unwrap_or_else(|| path.clone());
    let r = s.lib.run(move |l| l.table(&op, &path, doc.as_deref(), &query, &body)).await;
    if writes { s.cloud.nudge_later(); sent(&s, &[&p]).await; }
    r
}

#[tauri::command]
fn sync_state(s: S<'_>) -> Value { serde_json::to_value(s.cloud.status()).unwrap_or_default() }
#[tauri::command]
fn sync_now(s: S<'_>) { s.cloud.nudge() }
#[tauri::command]
fn sign_in(app: tauri::AppHandle, s: S<'_>, provider: String) -> R<()> {
    let open = move |url: &str, scheme: &str| platform::open_sign_in(&app, url, scheme);
    match provider.as_str() { "google" => s.cloud.sign_in_google(open), "apple" => s.cloud.sign_in_apple(open), p => Err(format!("no sign-in {p}")) }
}
#[tauri::command]
fn cancel_sign_in(s: S<'_>) { s.cloud.cancel_sign_in() }
#[tauri::command]
async fn email_start(s: S<'_>, email: String) -> R<()> { let c = s.cloud.clone(); blocking(move || c.email_start(&email)).await }
#[tauri::command]
async fn email_verify(s: S<'_>, email: String, code: String) -> R<()> { let c = s.cloud.clone(); blocking(move || c.email_verify(&email, &code)).await }
#[tauri::command]
async fn sign_out(s: S<'_>) -> R<()> { let c = s.cloud.clone(); blocking(move || c.sign_out()).await }
#[tauri::command]
fn e2ee_join(s: S<'_>) { s.cloud.join() }
#[tauri::command]
fn e2ee_confirm(s: S<'_>, yes: bool) { s.cloud.confirm_digits(yes) }
#[tauri::command]
fn e2ee_cancel(s: S<'_>) { s.cloud.cancel_join() }
#[tauri::command]
async fn e2ee_recover(s: S<'_>, text: String, password: bool) -> R<()> { let c = s.cloud.clone(); blocking(move || c.recover(&text, password)).await }
#[tauri::command]
async fn new_cloud_folder(s: S<'_>, name: String) -> R<String> { let c = s.cloud.clone(); blocking(move || c.new_folder(&name)).await }
#[tauri::command]
async fn account(s: S<'_>) -> R<Value> { let c = s.cloud.clone(); blocking(move || c.account()).await }
#[tauri::command]
async fn revoke_device(s: S<'_>, device: String) -> R<()> { let c = s.cloud.clone(); blocking(move || c.revoke_device(&device)).await }
/// The app came forward (or went to the background): sync now, and pick up what changed meanwhile.
#[tauri::command]
async fn focus(app: tauri::AppHandle, s: S<'_>, on: bool) -> R<()> {
    if on { s.cloud.nudge(); bring_in(&app, &s.lib, &s.dev).await } else { platform::background_time(); s.cloud.nudge() }
    Ok(())
}
// share, safe_area and take_inbox reach the activity on Android, whose calls run on the main
// thread: they wait off it (a plain command would run there, and wait for itself).
#[tauri::command]
async fn share(app: tauri::AppHandle, s: S<'_>, path: Option<String>, text: Option<String>, title: Option<String>) -> R<()> {
    let file = match path { Some(p) => Some(s.lib.call(move |l| l.file_of(&p))??), None => None };
    tauri::async_runtime::spawn_blocking(move || platform::share(&app, file, text, title)).await.map_err(|e| e.to_string())?
}
/// Links and shared things that arrived before the page was listening (cold start).
#[tauri::command]
async fn safe_area() -> Option<Value> { tauri::async_runtime::spawn_blocking(platform::safe_area).await.ok().flatten() }

#[tauri::command]
async fn take_inbox() -> Vec<Value> { tauri::async_runtime::spawn_blocking(platform::take_inbox).await.unwrap_or_default() }
#[tauri::command]
fn info(s: S<'_>) -> Value { json!({ "platform": local_platform(), "docs": s.docs, "version": env!("CARGO_PKG_VERSION"), "openFolder": s.dev.available() }) }

fn local_platform() -> &'static str { fdl_core::remote::cloud::local::platform() }

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> R<T> + Send + 'static) -> R<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

/// `qasset://…/<path>`: a picture or attachment of the library, only inside Documents.
fn asset(app: &tauri::AppHandle, req: &tauri::http::Request<Vec<u8>>) -> tauri::http::Response<Vec<u8>> {
    let not = |code: u16| tauri::http::Response::builder().status(code).body(vec![]).unwrap();
    let Some(docs) = app.try_state::<App>().map(|a| a.docs.clone()) else { return not(503) };
    let raw = req.uri().path().trim_start_matches('/');
    let path = PathBuf::from(format!("/{}", percent_decode(raw).trim_start_matches('/')));
    let ok = path.canonicalize().ok().zip(docs.canonicalize().ok()).is_some_and(|(p, d)| p.starts_with(d));
    if !ok { return not(404) }
    let Ok(bytes) = std::fs::read(&path) else { return not(404) };
    // A range (video, audio): the bytes asked for.
    if let Some(r) = req.headers().get("range").and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("bytes=")) {
        let (a, b) = r.split_once('-').unwrap_or((r, ""));
        let len = bytes.len() as u64;
        let start = a.parse::<u64>().unwrap_or(0).min(len.saturating_sub(1));
        let end = b.parse::<u64>().ok().unwrap_or(len.saturating_sub(1)).min(len.saturating_sub(1));
        return tauri::http::Response::builder().status(206).header("Content-Type", library::mime_of(&path)).header("Accept-Ranges", "bytes")
            .header("Content-Range", format!("bytes {start}-{end}/{len}")).header("Access-Control-Allow-Origin", "*").body(bytes[start as usize..=end as usize].to_vec()).unwrap();
    }
    // Access-Control-Allow-Origin: the page (tauri.localhost) reads a board's pictures with fetch (into
    // data: URLs for Excalidraw), another origin than qasset.localhost; only Documents is served here.
    tauri::http::Response::builder().header("Content-Type", library::mime_of(&path)).header("Accept-Ranges", "bytes").header("Access-Control-Allow-Origin", "*").body(bytes).unwrap()
}

fn percent_decode(s: &str) -> String {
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .register_uri_scheme_protocol("qasset", |ctx, req| asset(ctx.app_handle(), &req))
        .setup(|app| {
            let docs = platform::prepare(app.handle())?;
            let handle = app.handle().clone();
            let emit: cloud::Emit = Arc::new(move |ev: &str, v: Value| { let _ = handle.emit(ev, v); });
            let lib = Lib::start(docs.clone());
            let dev = Arc::new(device::Devices::new(docs.clone()));
            let cloud = Cloud::new(docs.clone(), lib.clone(), emit);
            cloud.start();
            platform::start(app.handle(), cloud.clone());
            // the folders opened in place: listed now, brought level in the background
            { let (h, l, d) = (app.handle().clone(), lib.clone(), dev.clone()); let _ = l.call({ let d = d.clone(); move |s| s.set_devices(d.dirs()) }); tauri::async_runtime::spawn(async move { bring_in(&h, &l, &d).await }); }
            app.manage(App { lib, cloud, docs, dev });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            roots, list, open, save, close, create, rename, move_to, trash, pin, list_trash, restore, purge, versions, version, restore_version,
            search, asset_path, put_asset, sync_state, sync_now, sign_in, cancel_sign_in, email_start, email_verify, sign_out,
            e2ee_join, e2ee_confirm, e2ee_cancel, e2ee_recover, new_cloud_folder, account, revoke_device, focus, share, take_inbox, safe_area, info,
            add_folder, forget_folder, table,
        ])
        .build(tauri::generate_context!())
        .expect("Quiet couldn't start")
        .run(|_app, ev| match ev {
            // iOS: a quietmd:// link (a QR code, a page link) or a home-screen shortcut (platform.rs).
            #[cfg(any(target_os = "ios", target_os = "macos"))]
            tauri::RunEvent::Opened { urls } => for u in urls { platform::opened(u.as_str()) },
            tauri::RunEvent::Resumed => if let Some(a) = _app.try_state::<App>() {
                a.cloud.nudge();
                let (h, l, d) = (_app.clone(), a.lib.clone(), a.dev.clone());
                tauri::async_runtime::spawn(async move { bring_in(&h, &l, &d).await });
            },
            _ => {}
        });
}
