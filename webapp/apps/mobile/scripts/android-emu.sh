#!/bin/zsh
# Quiet Next on the Android emulator (L9): a debug APK for arm64 built by the Tauri CLI (the page by
# Vite, the Rust library by cargo-ndk's toolchain), installed and started on the running emulator.
#
#   scripts/android-emu.sh                    # the emulator `quiet-test` must be running (CLAUDE.local.md)
#   QUIET_CLOUD_API=https://staging.api.quiet.md QUIET_CLOUD_TEST_SECRET=… QUIET_CLOUD_TEST_EMAIL=… scripts/android-emu.sh
#     (a debug build reads QUIET_* from the intent's `env` extra, as the old Android app did)
set -e
here=${0:A:h}; app=${here:h}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Library/Android/sdk}
export NDK_HOME=${NDK_HOME:-$ANDROID_HOME/ndk/27.1.12297006}
export JAVA_HOME=${JAVA_HOME:-$(/usr/libexec/java_home -v 17)}
export CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-7}
cd $app
nice -n 10 npx tauri android build --debug --apk --target aarch64 --ci
apk=$(ls -t src-tauri/gen/android/app/build/outputs/apk/*/debug/*.apk | head -1)
adb install -r "$apk"
envs=(); for k in QUIET_CLOUD_API QUIET_CLOUD_TEST_SECRET QUIET_CLOUD_TEST_EMAIL QUIET_TRACE_DOCS; do [[ -n ${(P)k} ]] && envs+=("$k=${(P)k}"); done
adb shell am force-stop com.s1dashu.quietmd.next
if (( $#envs )); then adb shell am start -n com.s1dashu.quietmd.next/.MainActivity --es env "'${(j: :)envs}'"; else adb shell monkey -p com.s1dashu.quietmd.next 1 >/dev/null; fi
echo "started on $(adb devices | sed -n 2p)"
