// The Android app: a thin offline host (QuietActivity, vendor/gpui_android's GpuiActivity) around
// the Rust library packaging/android/build-rust.sh puts in jniLibs. Version from the root Cargo.toml.
plugins { id("com.android.application") }

val cargoVersion: String = rootDir.resolve("../../Cargo.toml").readLines()
    .first { it.startsWith("version = ") }.substringAfter('"').substringBefore('"')
// 0.2.3 -> 2003; a release candidate's suffix ignored.
val versionNumber = cargoVersion.substringBefore('-').split('.').map { it.toInt() }.let { (a, b, c) -> a * 1_000_000 + b * 1_000 + c }

android {
    namespace = "com.s1dashu.quietmd"
    compileSdk = 36
    ndkVersion = "27.1.12297006"
    defaultConfig {
        applicationId = "com.s1dashu.quietmd"
        minSdk = 29
        targetSdk = 36
        versionCode = versionNumber
        versionName = cargoVersion
    }
    buildFeatures { buildConfig = true }
    signingConfigs {
        create("release") {
            System.getenv("QUIET_ANDROID_KEYSTORE")?.let { storeFile = file(it) }
            storePassword = System.getenv("QUIET_ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("QUIET_ANDROID_KEY_ALIAS") ?: "quiet"
            keyPassword = System.getenv("QUIET_ANDROID_KEYSTORE_PASSWORD")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            if (System.getenv("QUIET_ANDROID_KEYSTORE") != null) signingConfig = signingConfigs.getByName("release")
        }
    }
    sourceSets["main"].kotlin.srcDir("../../../vendor/gpui_android/android/src/main/kotlin")
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    packaging { jniLibs.useLegacyPackaging = false }
    lint { abortOnError = false; checkReleaseBuilds = false }
}

dependencies {
    // FileProvider & WindowInsetsCompat: local document sharing and system bar/keyboard insets.
    implementation("androidx.core:core:1.17.0")
}
