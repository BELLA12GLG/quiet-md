#!/bin/zsh
# The board's Mermaid dialog's converter (crates/web-parts `board`: fdl_core::board::mermaid, the
# desktop's port of mermaid-to-excalidraw on pele-rs) as wasm into webapp/packages/board/wasm/
# (not in git), fetched when the dialog first opens. The same module as @quiet/blocks' Mermaid
# blocks (its scripts/build-parts.sh); FAST=1: the quick profile.
set -e
here=${0:A:h}; pkg=${here:h}; repo=${pkg:h:h:h}
out=$pkg/wasm
ver=$(grep -A1 '^name = "wasm-bindgen"$' "$repo/Cargo.lock" | sed -n 's/version = "\(.*\)"/\1/p')
wb=${WASM_BINDGEN:-$HOME/.local/wasm-bindgen-$ver/bin/wasm-bindgen}
[ -x "$wb" ] || wb=$(command -v wasm-bindgen)
profile=${FAST:+quick}; profile=${profile:-web}
cd "$repo"; mkdir -p "$out"
nice -n 10 cargo build --profile $profile --target wasm32-unknown-unknown -p quiet_web_parts --lib --features mermaid
"$wb" --target web --out-name quiet_mermaid --out-dir "$out" "${CARGO_TARGET_DIR:-target}/wasm32-unknown-unknown/$profile/quiet_web_parts.wasm"
if [ -z "$FAST" ] && command -v wasm-opt > /dev/null; then wasm-opt -Oz --strip-debug --strip-producers --enable-bulk-memory --enable-simd --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --enable-reference-types "$out/quiet_mermaid_bg.wasm" -o "$out/quiet_mermaid_bg.wasm"; fi
echo "quiet_mermaid_bg.wasm ($profile): $(( $(wc -c < "$out/quiet_mermaid_bg.wasm" | tr -d " ") / 1024 )) KiB"
