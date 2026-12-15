#!/bin/zsh
# A signed release APK of Quiet Next (L9, internal testing only, not a Release): the Tauri build
# unsigned, then zipalign and apksigner with the release key (keychain quiet-android-keystore, base64
# PKCS12, alias quiet; password quiet-android-keystore-password), written to a private temporary
# folder for the signing only. Out: src-tauri/target/android-release/quiet-next-<version>-android-arm64.apk
set -e
here=${0:A:h}; app=${here:h}; tauri=$app/src-tauri
export ANDROID_HOME=$HOME/Library/Android/sdk NDK_HOME=$HOME/Library/Android/sdk/ndk/27.1.12297006
export JAVA_HOME=$(/usr/libexec/java_home -v 17) CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-7}
version=$(python3 -c "import json; print(json.load(open('$tauri/tauri.conf.json'))['version'])")
cd $app
nice -n 10 npx tauri android build --apk --target aarch64 --ci
unsigned=$(ls -t $tauri/gen/android/app/build/outputs/apk/universal/release/*unsigned*.apk | head -1)
bt=$(ls -d $ANDROID_HOME/build-tools/* | sort -V | tail -1)
out=$tauri/target/android-release; mkdir -p $out
apk=$out/quiet-next-$version-android-arm64.apk
tmp=$(mktemp -d); chmod 700 $tmp; trap 'rm -rf $tmp' EXIT
$bt/zipalign -f -P 16 4 $unsigned $tmp/aligned.apk
security find-generic-password -s quiet-android-keystore -w | base64 -d > $tmp/quiet.p12
QUIET_KS_PASS="$(security find-generic-password -s quiet-android-keystore-password -w)" \
  $bt/apksigner sign --ks $tmp/quiet.p12 --ks-type PKCS12 --ks-key-alias quiet --ks-pass env:QUIET_KS_PASS --out $apk $tmp/aligned.apk
$bt/apksigner verify --print-certs $apk | grep -E 'Signer #1 certificate (DN|SHA-256)'
shasum -a 256 $apk
