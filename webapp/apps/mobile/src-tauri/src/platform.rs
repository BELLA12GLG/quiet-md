//! What only the system can do, per platform: where the library lives and the process's
//! environment (`prepare`), the sign-in sheet (iOS's ASWebAuthenticationSession, the browser
//! elsewhere), background time to finish a sync, the share sheet, links (`quietmd://`) and the
//! home screen's shortcuts arriving before the page listens (`take_inbox`).
use crate::cloud::Cloud;
use serde_json::Value;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};
#[allow(unused_imports)]
use tauri::{AppHandle, Emitter, Manager};

static APP: OnceLock<AppHandle> = OnceLock::new();
static INBOX: Mutex<Vec<Value>> = Mutex::new(Vec::new());

/// Something from outside for the page (a link, a shortcut, shared text or files): sent now, and
/// kept for `take_inbox` in case the page isn't listening yet.
pub fn arrived(v: Value) {
    INBOX.lock().unwrap().push(v.clone());
    if let Some(a) = APP.get() { let _ = a.emit("quiet://inbox", v); }
}
/// The screen's safe area for the page, where the web view doesn't give it (Android).
pub fn safe_area() -> Option<Value> {
    #[cfg(target_os = "android")]
    return android::safe_area().and_then(|s| serde_json::from_str(&s).ok());
    #[cfg(not(target_os = "android"))]
    None
}

pub fn take_inbox() -> Vec<Value> {
    #[cfg(target_os = "android")]
    android::pull_inbox();
    std::mem::take(&mut *INBOX.lock().unwrap())
}

/// A `quietmd://` link opened from outside (iOS: the system hands it to the app delegate, RunEvent::Opened).
pub fn opened(url: &str) {
    match url.strip_prefix("quietmd://shortcut/") {
        Some(what) => arrived(serde_json::json!({ "kind": "shortcut", "type": format!("quiet-shortcut:{what}") })),
        None => arrived(serde_json::json!({ "kind": "link", "url": url })),
    }
}

/// Runs `f` on the main thread (UIKit's calls must).
#[allow(dead_code)]
pub fn on_main(f: impl FnOnce() + Send + 'static) {
    if let Some(a) = APP.get() { let _ = a.run_on_main_thread(f); }
}

/// The environment fdl_core reads, set before anything runs; the folder the library is in.
pub fn prepare(app: &AppHandle) -> Result<PathBuf, Box<dyn std::error::Error>> {
    let _ = APP.set(app.clone());
    #[cfg(target_os = "ios")]
    {
        // The app's own Documents: shown in the Files app (On My iPhone › Quiet), kept by the system.
        let home = std::env::var_os("HOME").map(PathBuf::from).ok_or("no HOME")?;
        let docs = home.join("Documents");
        std::fs::create_dir_all(&docs)?;
        return Ok(docs)
    }
    #[cfg(target_os = "android")]
    {
        // HOME and TMPDIR are the app's private folders (fdl_core's data and temporary files go there);
        // the library is <files>/Documents, which the Files app shows through the documents provider.
        let data = app.path().app_data_dir()?;
        let cache = app.path().app_cache_dir()?;
        std::fs::create_dir_all(&data)?;
        std::fs::create_dir_all(&cache)?;
        // SAFETY: set once at start, before the threads that read the environment are started.
        unsafe { std::env::set_var("HOME", &data); std::env::set_var("TMPDIR", &cache); }
        crate::platform::android::keystore();
        // MainActivity.documentsDir: <files>/Documents, where QuietDocumentsProvider looks (the
        // activity may not be reachable this early: the same place from the data dir)
        let docs = android::documents_dir().map(PathBuf::from).unwrap_or_else(|| data.join("files").join("Documents"));
        std::fs::create_dir_all(&docs)?;
        return Ok(docs)
    }
    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    {
        // A computer (building and checking only): everything in this app's own folder, never the
        // desktop app's settings, library or keychain entries.
        let data = app.path().app_data_dir()?.join("sandbox");
        std::fs::create_dir_all(&data)?;
        // SAFETY: set once at start, before any other thread runs.
        unsafe { std::env::set_var("HOME", &data); std::env::set_var("QUIET_CLOUD_HOME", data.join("cloud")); }
        let docs = data.join("Documents");
        std::fs::create_dir_all(&docs)?;
        Ok(docs)
    }
}

pub fn start(_app: &AppHandle, _cloud: Arc<Cloud>) {
    #[cfg(target_os = "ios")]
    {
        ios::no_accessory_bar();
        // The page lays itself out in the window and scrolls its own panes: the web view's own
        // scroll view stays put (the keyboard would push the whole page up under the status bar).
        if let Some(w) = _app.get_webview_window("main") {
            let _ = w.with_webview(|v| unsafe {
                let wk = v.inner() as *mut objc2::runtime::AnyObject;
                let sv: *mut objc2::runtime::AnyObject = objc2::msg_send![wk, scrollView];
                if sv.is_null() { return }
                let _: () = objc2::msg_send![sv, setScrollEnabled: false];
                let _: () = objc2::msg_send![sv, setBounces: false];
                let _: () = objc2::msg_send![sv, setContentInsetAdjustmentBehavior: 2isize]; // never
                ios::fit_keyboard(wk);
            });
        }
    }
}

/// Google's or Apple's page to sign in: iOS's sheet closing on `scheme`; the browser elsewhere.
pub fn open_sign_in(app: &AppHandle, url: &str, scheme: &str) {
    #[cfg(target_os = "ios")]
    {
        let (url, scheme) = (url.to_string(), scheme.to_string());
        let _ = app;
        on_main(move || { if !crate::ios_auth::present(&url, &scheme) { log::warn!("the sign-in sheet didn't open") } });
    }
    #[cfg(not(target_os = "ios"))]
    {
        use tauri_plugin_opener::OpenerExt;
        let _ = scheme;
        if let Err(e) = app.opener().open_url(url, None::<&str>) { log::warn!("couldn't open {url}: {e}") }
    }
}

/// Going to the background: the system is asked for time to finish the sync under way (iOS gives about 30 s).
pub fn background_time() {
    #[cfg(target_os = "ios")]
    on_main(ios::background_task);
}

/// The system's share sheet with a page's file, or text.
pub fn share(app: &AppHandle, file: Option<PathBuf>, text: Option<String>, title: Option<String>) -> Result<(), String> {
    let _ = (app, &title);
    #[cfg(target_os = "ios")]
    { on_main(move || ios::share(file, text)); return Ok(()) }
    #[cfg(target_os = "android")]
    { return android::share(file, text, title) }
    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    { let _ = (file, text); Err("sharing is for phones".into()) }
}

#[cfg(target_os = "ios")]
mod ios {
    use objc2::msg_send;
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2_foundation::{NSString, NSURL};
    use std::path::PathBuf;

    /// WKWebView puts its form bar (previous, next, done) over the keyboard; the editor brings its
    /// own toolbar (L12's), so the web view's content view answers no accessory view.
    pub fn no_accessory_bar() {
        unsafe extern "C-unwind" fn none(_this: *mut AnyObject, _cmd: objc2::runtime::Sel) -> *mut AnyObject { std::ptr::null_mut() }
        unsafe extern "C" {
            fn class_getInstanceMethod(cls: *const AnyClass, sel: objc2::runtime::Sel) -> *const std::ffi::c_void;
            fn method_setImplementation(m: *const std::ffi::c_void, imp: *const std::ffi::c_void) -> *const std::ffi::c_void;
        }
        let Some(cls) = AnyClass::get(c"WKContentView") else { return };
        unsafe {
            let m = class_getInstanceMethod(cls, objc2::sel!(inputAccessoryView));
            if !m.is_null() { method_setImplementation(m, none as *const std::ffi::c_void); }
        }
    }

    #[repr(C)] #[derive(Clone, Copy)] struct Point { x: f64, y: f64 }
    #[repr(C)] #[derive(Clone, Copy)] struct Size { w: f64, h: f64 }
    #[repr(C)] #[derive(Clone, Copy)] struct Rect { o: Point, s: Size }
    unsafe impl objc2::Encode for Point { const ENCODING: objc2::Encoding = objc2::Encoding::Struct("CGPoint", &[f64::ENCODING, f64::ENCODING]); }
    unsafe impl objc2::Encode for Size { const ENCODING: objc2::Encoding = objc2::Encoding::Struct("CGSize", &[f64::ENCODING, f64::ENCODING]); }
    unsafe impl objc2::Encode for Rect { const ENCODING: objc2::Encoding = objc2::Encoding::Struct("CGRect", &[Point::ENCODING, Size::ENCODING]); }
    use objc2::Encode;

    /// The keyboard takes the bottom of the window, and the web view stops at its top edge (as
    /// Capacitor's "native" resize): the page keeps its own layout, the editor's toolbar (L12) sits
    /// on the keyboard, and WebKit never scrolls the whole page up to show the caret.
    pub fn fit_keyboard(wk: *mut AnyObject) {
        static WK: std::sync::atomic::AtomicPtr<AnyObject> = std::sync::atomic::AtomicPtr::new(std::ptr::null_mut());
        if WK.swap(wk, std::sync::atomic::Ordering::SeqCst).is_null() == false { return }
        unsafe {
            let Some(nc) = AnyClass::get(c"NSNotificationCenter") else { return };
            let center: *mut AnyObject = msg_send![nc, defaultCenter];
            let Some(oq) = AnyClass::get(c"NSOperationQueue") else { return };
            let main: *mut AnyObject = msg_send![oq, mainQueue];
            let name = NSString::from_str("UIKeyboardWillChangeFrameNotification");
            let block = block2::RcBlock::new(|note: std::ptr::NonNull<AnyObject>| {
                let wk = WK.load(std::sync::atomic::Ordering::SeqCst);
                if wk.is_null() { return }
                let info: *mut AnyObject = msg_send![note.as_ptr(), userInfo];
                let key = NSString::from_str("UIKeyboardFrameEndUserInfoKey");
                let v: *mut AnyObject = msg_send![info, objectForKey: &*key];
                let sup: *mut AnyObject = msg_send![wk, superview];
                if v.is_null() || sup.is_null() { return }
                let end: Rect = msg_send![v, CGRectValue];
                // the keyboard's frame is the screen's; the window's may differ (iPad's windows)
                let window: *mut AnyObject = msg_send![sup, window];
                let screen: *mut AnyObject = if window.is_null() { std::ptr::null_mut() } else { msg_send![window, screen] };
                let end: Rect = if screen.is_null() { end } else {
                    let space: *mut AnyObject = msg_send![screen, coordinateSpace];
                    msg_send![sup, convertRect: end, fromCoordinateSpace: space]
                };
                let b: Rect = msg_send![sup, bounds];
                let bottom = b.o.y + b.s.h;
                let covered = if end.o.y < bottom && end.o.y + end.s.h >= bottom - 1. && end.s.w >= b.s.w * 0.6 { bottom - end.o.y.max(b.o.y) } else { 0. };
                let frame = Rect { o: b.o, s: Size { w: b.s.w, h: b.s.h - covered } };
                let _: () = msg_send![wk, setFrame: frame];
                let sv: *mut AnyObject = msg_send![wk, scrollView];
                if !sv.is_null() { let _: () = msg_send![sv, setContentOffset: Point { x: 0., y: 0. }, animated: false]; }
            });
            let obs: *mut AnyObject = msg_send![center, addObserverForName: &*name, object: std::ptr::null_mut::<AnyObject>(), queue: main, usingBlock: &*block];
            let _ = obs; // kept by the center for the life of the app
        }
    }

    pub fn background_task() {
        unsafe {
            let Some(cls) = AnyClass::get(c"UIApplication") else { return };
            let app: *mut AnyObject = msg_send![cls, sharedApplication];
            if app.is_null() { return }
            let name = NSString::from_str("quiet-sync");
            // The task ends itself when the time runs out (the handler), else after 25 s.
            static TASK: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
            let end = block2::RcBlock::new(|| {
                let id = TASK.swap(0, std::sync::atomic::Ordering::SeqCst);
                if id != 0 && let Some(cls) = AnyClass::get(c"UIApplication") { let app: *mut AnyObject = msg_send![cls, sharedApplication]; let _: () = msg_send![app, endBackgroundTask: id]; }
            });
            let id: usize = msg_send![app, beginBackgroundTaskWithName: &*name, expirationHandler: &*end];
            TASK.store(id, std::sync::atomic::Ordering::SeqCst);
            std::thread::spawn(move || { std::thread::sleep(std::time::Duration::from_secs(25)); super::on_main(move || { let id = TASK.swap(0, std::sync::atomic::Ordering::SeqCst); if id != 0 { unsafe { let app: *mut AnyObject = msg_send![AnyClass::get(c"UIApplication").unwrap(), sharedApplication]; let _: () = msg_send![app, endBackgroundTask: id]; } } }) });
        }
    }

    /// UIActivityViewController over the key window, with the file (its URL) or the text.
    pub fn share(file: Option<PathBuf>, text: Option<String>) {
        unsafe {
            let item: *mut AnyObject = match (&file, &text) {
                (Some(f), _) => match NSURL::fileURLWithPath(&NSString::from_str(&f.to_string_lossy())) { u => objc2::rc::Retained::into_raw(u).cast() },
                (None, Some(t)) => objc2::rc::Retained::into_raw(NSString::from_str(t)).cast(),
                (None, None) => return,
            };
            let Some(arr) = AnyClass::get(c"NSArray") else { return };
            let items: *mut AnyObject = msg_send![arr, arrayWithObject: item];
            let Some(cls) = AnyClass::get(c"UIActivityViewController") else { return };
            let vc: *mut AnyObject = msg_send![cls, alloc];
            let nil: *mut AnyObject = std::ptr::null_mut();
            let vc: *mut AnyObject = msg_send![vc, initWithActivityItems: items, applicationActivities: nil];
            let window = crate::ios_auth::key_window();
            if window.is_null() { return }
            let root: *mut AnyObject = msg_send![window, rootViewController];
            if root.is_null() { return }
            // iPad: the sheet hangs off the window's middle (a popover needs a place).
            let pop: *mut AnyObject = msg_send![vc, popoverPresentationController];
            if !pop.is_null() {
                let view: *mut AnyObject = msg_send![root, view];
                let _: () = msg_send![pop, setSourceView: view];
                let b: objc2_foundation::NSRect = msg_send![view, bounds];
                let r = objc2_foundation::NSRect::new(objc2_foundation::NSPoint::new(b.size.width / 2., b.size.height / 2.), objc2_foundation::NSSize::new(1., 1.));
                let _: () = msg_send![pop, setSourceRect: r];
            }
            let _: () = msg_send![root, presentViewController: vc, animated: true, completion: nil];
        }
    }
}

#[cfg(target_os = "android")]
pub mod android {
    use jni::JNIEnv;
    use jni::objects::{JObject, JValue};
    use std::path::PathBuf;

    fn with_env<T>(f: impl FnOnce(&mut JNIEnv, &JObject) -> jni::errors::Result<T>) -> Result<T, String> {
        let ctx = ndk_context::android_context();
        // SAFETY: the VM and the activity are the ones the system started this process with.
        let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.map_err(|e| e.to_string())?;
        let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
        let activity = unsafe { JObject::from_raw(ctx.context().cast()) };
        let r = f(&mut env, &activity).map_err(|e| { let _ = env.exception_clear(); e.to_string() });
        std::mem::forget(activity);
        r
    }

    /// `f` with MainActivity itself (ndk_context's context isn't it), on the main thread where wry
    /// runs its JNI calls; waited for here, so never called on the main thread.
    fn with_activity<T: Send + 'static>(f: impl FnOnce(&mut JNIEnv, &JObject) -> jni::errors::Result<T> + Send + 'static) -> Result<T, String> {
        use tauri::Manager;
        let app = super::APP.get().ok_or("not started")?;
        let w = app.get_webview_window("main").ok_or("no window")?;
        let (tx, rx) = std::sync::mpsc::channel();
        w.with_webview(move |v| v.jni_handle().exec(move |env, activity, _| {
            let r = f(env, activity).map_err(|e| { let _ = env.exception_clear(); e.to_string() });
            let _ = tx.send(r);
        })).map_err(|e| e.to_string())?;
        rx.recv_timeout(std::time::Duration::from_secs(3)).map_err(|e| e.to_string())?
    }

    /// MainActivity, kept once it has been reached: its methods that need no main thread (the
    /// Storage Access Framework's, device.rs) called from the thread asking, through a global ref.
    static ACTIVITY: std::sync::OnceLock<jni::objects::GlobalRef> = std::sync::OnceLock::new();
    pub fn with_main_activity<T>(f: impl FnOnce(&mut JNIEnv, &JObject) -> jni::errors::Result<T>) -> Result<T, String> {
        let g = match ACTIVITY.get() { Some(g) => g, None => { let g = with_activity(|env, a| env.new_global_ref(a))?; ACTIVITY.get_or_init(|| g) } };
        with_env(|env, _| f(env, g.as_obj()))
    }
    /// `f` with MainActivity on the main thread (what starts an activity, as the folder picker).
    pub fn on_activity<T: Send + 'static>(f: impl FnOnce(&mut JNIEnv, &JObject) -> jni::errors::Result<T> + Send + 'static) -> Result<T, String> { with_activity(f) }

    /// The cloud session in the Android Keystore (SharedPreferences encrypted with a key that
    /// never leaves it); without it, fdl_core keeps it in a file only this app can read.
    pub fn keystore() {
        let r = with_env(|env, activity| {
            let ctx = env.call_method(activity, "getApplicationContext", "()Landroid/content/Context;", &[])?.l()?;
            Ok(android_native_keyring_store::AndroidContext::new(env, &ctx).map_err(|e| e.to_string())
                .and_then(|c| android_native_keyring_store::Store::new_with_context(c, Default::default()).map_err(|e| e.to_string())))
        });
        match r {
            Ok(Ok(s)) => keyring_core::set_default_store(s),
            Ok(Err(e)) | Err(e) => log::warn!("android keystore unavailable: {e}"),
        }
    }

    /// The bars' insets in CSS px as JSON (MainActivity.safeArea).
    pub fn safe_area() -> Option<String> {
        with_activity(|env, activity| {
            let s = env.call_method(activity, "safeArea", "()Ljava/lang/String;", &[])?.l()?;
            Ok(env.get_string(&s.into())?.into())
        }).ok()
    }

    /// `<files>/Documents` (MainActivity.documentsDir), the folder the Files app shows.
    pub fn documents_dir() -> Option<String> {
        with_env(|env, activity| {
            let s = env.call_method(activity, "documentsDir", "()Ljava/lang/String;", &[])?.l()?;
            Ok(env.get_string(&s.into())?.into())
        }).ok()
    }

    /// What MainActivity kept from intents (links, shortcuts, shared text), into the page's inbox.
    pub fn pull_inbox() {
        let got: Result<String, String> = with_activity(|env, activity| {
            let s = env.call_method(activity, "takeInbox", "()Ljava/lang/String;", &[])?.l()?;
            Ok(env.get_string(&s.into())?.into())
        });
        if let Ok(text) = got { for l in text.lines().filter(|l| !l.is_empty()) { if let Ok(v) = serde_json::from_str(l) { super::INBOX.lock().unwrap().push(v) } } }
    }

    /// The share sheet with text (a page's file goes as its text: no FileProvider yet).
    pub fn share(file: Option<PathBuf>, text: Option<String>, title: Option<String>) -> Result<(), String> {
        let body = match (file, text) { (Some(f), _) => std::fs::read_to_string(f).map_err(|e| e.to_string())?, (None, Some(t)) => t, (None, None) => return Ok(()) };
        with_activity(move |env, activity| {
            let action: JObject = env.new_string("android.intent.action.SEND")?.into();
            let intent = env.new_object("android/content/Intent", "(Ljava/lang/String;)V", &[JValue::Object(&action)])?;
            let kind: JObject = env.new_string("text/plain")?.into();
            env.call_method(&intent, "setType", "(Ljava/lang/String;)Landroid/content/Intent;", &[JValue::Object(&kind)])?;
            let extra = env.new_string("android.intent.extra.TEXT")?;
            let value = env.new_string(&body)?;
            env.call_method(&intent, "putExtra", "(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;", &[JValue::Object(&extra), JValue::Object(&value)])?;
            let t = env.new_string(title.unwrap_or_default())?;
            let chooser = env.call_static_method("android/content/Intent", "createChooser", "(Landroid/content/Intent;Ljava/lang/CharSequence;)Landroid/content/Intent;", &[JValue::Object(&intent), JValue::Object(&t)])?.l()?;
            env.call_method(activity, "startActivity", "(Landroid/content/Intent;)V", &[JValue::Object(&chooser)])?;
            Ok(())
        })
    }
}
