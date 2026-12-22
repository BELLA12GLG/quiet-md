//! Android (docs/design/android.md): offline-first shared library loaded by `QuietActivity`.
//! Sets HOME/TMPDIR and Documents inside app-private storage, initializes `gpui_android`,
//! and enters `crate::main()` with all cloud/network hooks disabled.

use jni::{JNIEnv, JavaVM};
use jni::objects::{GlobalRef, JClass, JObject, JString, JValue};
use std::path::PathBuf;
use std::sync::OnceLock;

/// The Activity, for calls into QuietActivity from any thread.
static HOST: OnceLock<(JavaVM, GlobalRef)> = OnceLock::new();

/// Called by `GpuiActivity` with its first surface; 1 when the app started.
#[unsafe(no_mangle)]
#[allow(clippy::main_recursion)]
pub extern "system" fn Java_org_holool_gpui_GpuiNative_start(mut env: JNIEnv, _: JClass, activity: JObject, surface: JObject, width: i32, height: i32, scale: f32) -> u8 {
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> anyhow::Result<()> {
        if let (Ok(vm), Ok(a)) = (env.get_java_vm(), env.new_global_ref(&activity)) { let _ = HOST.set((vm, a)); }
        // Before anything reads the environment.
        if let Some(home) = dir(&mut env, &activity, "getFilesDir") { unsafe { std::env::set_var("HOME", &home) } }
        if let Some(tmp) = dir(&mut env, &activity, "getCacheDir") { unsafe { std::env::set_var("TMPDIR", &tmp) } }
        documents(&mut env, &activity);
        for (k, v) in env_extras(&mut env, &activity) { unsafe { std::env::set_var(k, v) } }
        if let Some(m) = string(&mut env, &activity, "deviceName") { fdl_core::device::set_device_name(&m) }
        gpui_android::initialize(&mut env, activity, surface, width, height, scale)?;
        crate::main();
        Ok(())
    }));
    match r {
        Ok(Ok(())) => 1,
        Ok(Err(e)) => { crate::logging::write(&format!("android start failed: {e:#}")); 0 }
        Err(_) => 0,
    }
}

/// Where the top-level folders live (QuietActivity.documentsDir: the app's own `Documents`,
/// LibraryPlace.kt) becomes the Documents folder every part of the app asks `dirs::document_dir` for.
fn documents(env: &mut JNIEnv, activity: &JObject) {
    let (Some(docs), Some(home)) = (string(env, activity, "documentsDir"), std::env::var_os("HOME")) else { return };
    let config = PathBuf::from(home).join(".config");
    let _ = std::fs::create_dir_all(&config);
    let line = format!("XDG_DOCUMENTS_DIR=\"{}\"\n", docs.replace('\\', "\\\\").replace('"', "\\\""));
    if std::fs::read_to_string(config.join("user-dirs.dirs")).ok().as_deref() != Some(&line) { let _ = std::fs::write(config.join("user-dirs.dirs"), line); }
    crate::platform::set_documents(PathBuf::from(docs));
}

/// `activity.<method>()` (a `java.io.File`) as a path.
fn dir(env: &mut JNIEnv, activity: &JObject, method: &str) -> Option<PathBuf> {
    let f = env.call_method(activity, method, "()Ljava/io/File;", &[]).and_then(|v| v.l()).ok()?;
    let p = env.call_method(&f, "getAbsolutePath", "()Ljava/lang/String;", &[]).and_then(|v| v.l()).ok()?;
    let p: String = env.get_string(&JString::from(p)).ok()?.into();
    Some(PathBuf::from(p))
}

/// `activity.<method>()` returning a String; None (and the exception cleared) if it failed.
pub(crate) fn string(env: &mut JNIEnv, activity: &JObject, method: &str) -> Option<String> {
    let v = match env.call_method(activity, method, "()Ljava/lang/String;", &[]).and_then(|v| v.l()) {
        Ok(v) => v,
        Err(_) => { let _ = env.exception_clear(); return None }
    };
    if v.is_null() { return None }
    env.get_string(&JString::from(v)).ok().map(Into::into)
}

fn env_extras(env: &mut JNIEnv, activity: &JObject) -> Vec<(String, String)> {
    string(env, activity, "launchEnv").unwrap_or_default().lines()
        .filter_map(|l| l.split_once('=')).map(|(k, v)| (k.trim().to_string(), v.to_string()))
        .filter(|(k, _)| k.starts_with("QUIET_")).collect()
}

/// Runs `f` with this thread's JNI env and the Activity (any thread).
pub(crate) fn with_activity<T>(f: impl FnOnce(&mut JNIEnv, &JObject) -> jni::errors::Result<T>) -> Option<T> {
    let (vm, activity) = HOST.get()?;
    let mut env = vm.attach_current_thread().ok()?;
    match f(&mut env, activity.as_obj()) {
        Ok(v) => Some(v),
        Err(_) => { let _ = env.exception_clear(); None }
    }
}

/// Calls `QuietActivity.<method>` (a void method) from any thread.
fn call(method: &str, sig: &str, args: &[JValue]) -> bool {
    let Some((vm, activity)) = HOST.get() else { return false };
    let Ok(mut env) = vm.attach_current_thread() else { return false };
    if env.call_method(activity.as_obj(), method, sig, args).is_err() { let _ = env.exception_clear(); return false }
    true
}

/// The Home Screen's long-press items (`home_shortcuts`): type and title, one item per two lines.
pub fn set_home_shortcuts(items: &str) -> bool {
    let Some((vm, _)) = HOST.get() else { return false };
    let Ok(env) = vm.attach_current_thread() else { return false };
    let Ok(s) = env.new_string(items) else { return false };
    call("setHomeShortcuts", "(Ljava/lang/String;)V", &[JValue::Object(&s)])
}

/// Opens `url` in the system browser (GpuiActivity.openUrl), from any thread.
pub fn open_url(url: &str) {
    let Some((vm, _)) = HOST.get() else { return };
    let Ok(env) = vm.attach_current_thread() else { return };
    let Ok(u) = env.new_string(url) else { return };
    call("openUrl", "(Ljava/lang/String;)V", &[JValue::Object(&u)]);
}

// Offline stubs kept for cross-platform call-site compatibility.
pub fn google_sign_in(_nonce: &str) -> bool { false }
pub fn cancel_google_sign_in() {}
pub fn take_google() -> Option<Result<String, String>> { None }
pub fn has_play_services() -> bool { false }
pub fn take_online() -> bool { false }
