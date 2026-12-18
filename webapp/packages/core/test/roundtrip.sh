#!/bin/zsh
# Builds both guide libraries into a temporary folder, has the native engine write what it saves
# each page as, and holds the wasm build (wasm/, scripts/build-wasm.sh) to the same, byte for byte.
set -e
here=${0:A:h}; repo=${here:h:h:h:h}
t=$(mktemp -d "${TMPDIR:-/tmp}/quiet-roundtrip.XXXXXX"); trap 'rm -rf "$t"' EXIT
python3 "$repo/shared-mock/guides/build.py" "$t/en" > /dev/null
python3 "$repo/shared-mock/guides/build.py" --lang zh "$t/zh" > /dev/null
cd "$repo"
for l in en zh; do WEB_ROUNDTRIP_DIR=$t/$l WEB_ROUNDTRIP_OUT=$t/native-$l nice -n 10 cargo test -q --profile quick -p quiet_web_core web_guides_round_trip -- --ignored > /dev/null; done
node "$here/roundtrip.mjs" "$t/en" "$t/native-en" "$t/zh" "$t/native-zh"
