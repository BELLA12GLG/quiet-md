#!/bin/zsh
# Quiet Next for TestFlight (L9): the page built by Vite, the Rust library in release for
# aarch64-apple-ios with the page embedded, an App Store archive of the generated project, then
# with EXPORT=1 the .ipa and with UPLOAD=1 straight to App Store Connect.
#
#   scripts/ios-archive.sh                       # archive only
#   UPLOAD=1 EXPORT=1 scripts/ios-archive.sh     # and upload (the app record com.s1dashu.quietmd.next must exist)
#
# Signing and the upload use the App Store Connect API key (keychain quiet-asc-api-key, base64 .p8),
# written to a private temporary folder for the run only. The build number is the commit count of
# HEAD; BUILD=<n> overrides. Export compliance is not declared here (own E2EE: the release answers it).
set -e
export PATH=/usr/bin:/bin:/usr/sbin:/sbin:$PATH:$HOME/.cargo/bin:/opt/homebrew/bin
here=${0:A:h}; app=${here:h}; tauri=$app/src-tauri; apple=$tauri/gen/apple
key_id=${ASC_KEY_ID:-44X66QKZA5}; issuer=${ASC_ISSUER:-c6ac8719-c7eb-4335-bcf2-a379750a4390}
version=$(python3 -c "import json; print(json.load(open('$tauri/tauri.conf.json'))['version'])")
build=${BUILD:-$(git -C $app rev-list --count HEAD)}
out=$tauri/target/ios-release; mkdir -p $out
(cd $app && npx vite build --logLevel warn)
cd $tauri
IPHONEOS_DEPLOYMENT_TARGET=17.0 CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-7} nice -n 10 cargo build --lib --release --target aarch64-apple-ios --features tauri/custom-protocol
mkdir -p $apple/Externals/arm64/release
cp target/aarch64-apple-ios/release/libquiet_mobile_lib.a $apple/Externals/arm64/release/libapp.a
mkdir -p $apple/assets  # the page is in the Rust library (custom-protocol); project.yml still names this folder
(cd $apple && xcodegen generate --quiet)
keys=$(mktemp -d); chmod 700 $keys; trap 'rm -rf $keys' EXIT
security find-generic-password -s quiet-asc-api-key -w | base64 -d > $keys/AuthKey_$key_id.p8
auth=(-allowProvisioningUpdates -authenticationKeyPath $keys/AuthKey_$key_id.p8 -authenticationKeyID $key_id -authenticationKeyIssuerID $issuer)
archive=$out/QuietNext-$version-$build.xcarchive
rm -rf $archive
QUIET_PREBUILT_RUST=1 xcodebuild archive -project $apple/quiet_mobile.xcodeproj -scheme quiet_mobile_iOS -configuration release \
  -destination 'generic/platform=iOS' -archivePath $archive -derivedDataPath $tauri/target/xcode-device $auth \
  ARCHS=arm64 CURRENT_PROJECT_VERSION=$build MARKETING_VERSION=$version 2>&1 | tee $out/archive.log | grep -E '^\*\*|error:' || true
[[ -d $archive/Products/Applications ]] || { echo "archive failed: see $out/archive.log" >&2; exit 1 }
echo "archived $archive ($version ($build))"
if [[ ${EXPORT:-0} == 1 ]]; then
  opts=$out/ExportOptions.plist
  cat > $opts <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>teamID</key><string>9UXM7M6CX5</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
  $([[ ${UPLOAD:-0} == 1 ]] && echo '<key>destination</key><string>upload</string>')
</dict></plist>
PLIST
  xcodebuild -exportArchive -archivePath $archive -exportOptionsPlist $opts -exportPath $out/export $auth 2>&1 | tee $out/export.log | grep -E '^\*\*|error|Upload|Progress' | tail -20
  echo "exported to $out/export (build $build)"
fi
