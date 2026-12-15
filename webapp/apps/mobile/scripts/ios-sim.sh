#!/bin/zsh
# Quiet Next on an iOS simulator (L9), without the Tauri CLI's simulator path (it wants a simulator
# runtime as new as Xcode's SDK; the maintainer keeps iOS 26.5 with two devices): the page built by
# Vite, the Rust library for aarch64-apple-ios-sim with the page embedded (tauri/custom-protocol),
# then xcodebuild on the generated project, installed and launched on the device.
#
#   scripts/ios-sim.sh [device name or UDID]       # default: iPhone 17 Pro
#   QUIET_CLOUD_API=https://staging.api.quiet.md QUIET_CLOUD_TEST_SECRET=… QUIET_CLOUD_TEST_EMAIL=… scripts/ios-sim.sh
#     (the service's test sign-in, staging only: Google's button signs in as that email at once)
set -e
here=${0:A:h}; app=${here:h}; tauri=$app/src-tauri; apple=$tauri/gen/apple
dev=${1:-iPhone 17 Pro}
udid=$(xcrun simctl list devices -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; print(next((x['udid'] for r in d.values() for x in r if x['name']=='$dev' or x['udid']=='$dev'), ''))")
[[ -n $udid ]] || { echo "no simulator $dev" >&2; exit 1 }
xcrun simctl boot $udid 2>/dev/null || true
(cd $app && npx vite build --logLevel warn)
cd $tauri
IPHONEOS_DEPLOYMENT_TARGET=17.0 CARGO_BUILD_JOBS=${CARGO_BUILD_JOBS:-7} nice -n 10 cargo build --lib --target aarch64-apple-ios-sim --features tauri/custom-protocol
mkdir -p $apple/Externals/arm64/debug
cp target/aarch64-apple-ios-sim/debug/libquiet_mobile_lib.a $apple/Externals/arm64/debug/libapp.a
(cd $apple && xcodegen generate --quiet)
QUIET_PREBUILT_RUST=1 xcodebuild -project $apple/quiet_mobile.xcodeproj -scheme quiet_mobile_iOS -configuration debug -sdk iphonesimulator \
  -destination "id=$udid" -derivedDataPath $tauri/target/xcode-sim ARCHS=arm64 ONLY_ACTIVE_ARCH=YES CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- build -quiet 2>&1 | grep -vE "^\s*$|warning:" | tail -20
built=$(find $tauri/target/xcode-sim/Build/Products -maxdepth 2 -name "*.app" -path "*iphonesimulator*" | head -1)
[[ -d $built ]] || { echo "no app built" >&2; exit 1 }
xcrun simctl install $udid "$built"
env=(); for k in QUIET_CLOUD_API QUIET_CLOUD_TEST_SECRET QUIET_CLOUD_TEST_EMAIL QUIET_CLOUD_TRACE QUIET_TRACE_DOCS; do [[ -n ${(P)k} ]] && env+=(SIMCTL_CHILD_$k=${(P)k}); done
xcrun simctl terminate $udid com.s1dashu.quietmd.next 2>/dev/null || true
env $env xcrun simctl launch ${QUIET_SIM_LOG:+--stderr=$QUIET_SIM_LOG} ${QUIET_SIM_LOG:+--stdout=$QUIET_SIM_LOG} $udid com.s1dashu.quietmd.next
echo "launched on $dev ($udid)"
