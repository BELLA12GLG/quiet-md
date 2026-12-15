#!/bin/zsh
# The web engine writes the guides' 阅读清单 (tests/engine.mjs: an edited cell, a new record, a new
# select field), and the desktop's `quiet` CLI reads it back from a temporary library.
# usage: tests/roundtrip.sh   (QUIET: the CLI, `quiet` on the PATH by default)
set -e
here=${0:A:h}; tmp=$(mktemp -d)
TABLE_OUT=$tmp/lib/Databases node $here/engine.mjs > /dev/null
out=$(QUIET_MD_HOME=$tmp/lib ${QUIET:-quiet} table "Databases/Reading list")
for want in "(21 rows)" "| 网页里改的标题 | Daniel Kahneman |" "| 网页新加的一条 |" "网页字段: single_select [新选项]" "| 新选项 |"; do
  print -r -- "$out" | grep -qF -- "$want" || { echo "roundtrip: missing $want"; rm -rf $tmp; exit 1; }
done
rm -rf $tmp
echo "roundtrip: the desktop reads what the web wrote"
