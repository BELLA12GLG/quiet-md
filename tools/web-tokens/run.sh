#!/bin/zsh
# Regenerate webapp/packages/ui/src/tokens.{css,ts} from the desktop's Theme and crate::design (export.rs).
set -e
cd "${0:A:h}/../.."
nice -n 10 cargo test --profile quick --bin quiet_md web_tokens -- --ignored --exact web_tokens::web_tokens
