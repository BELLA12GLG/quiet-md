fn main() {
    // Google's desktop OAuth secret, built in when the build has it (release: from the keychain, never in git).
    println!("cargo:rerun-if-env-changed=QUIET_GOOGLE_DESKTOP_SECRET");
    println!("cargo:rerun-if-env-changed=QUIET_CLOUD_API");
    tauri_build::build()
}
