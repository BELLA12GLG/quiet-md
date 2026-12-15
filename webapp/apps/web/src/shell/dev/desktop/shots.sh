#!/bin/zsh
# The desktop's screenshots the web shell is compared against (L5): the guides' library (zh, the
# English one's pictures), a temporary copy, offscreen through the harness (tools/harness), light
# and dark, at the web shots' 1440×900. Each script runs alone so one missing row stops only it.
# usage: dev/desktop/shots.sh <out dir>   (FDL_BIN: a quiet_md built with --features devtools)
set -e
here=${0:A:h}; repo=${here:h:h:h:h:h:h:h}; out=${1:A}
cd $repo
work=$(mktemp -d /tmp/quiet-l5-desk.XXXXXX)
python3 shared-mock/guides/build.py --lang zh "$work/zh" >/dev/null
python3 shared-mock/guides/build.py "$work/en" >/dev/null
cp -R "$work/en/.assets" "$work/zh/.assets"
ver=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml | head -1)
mkdir -p $out
for look in light dark; do
  for s in $here/*.txt; do
    n=${s:t:r}
    lib="$work/lib-$look-$n"; rm -rf $lib; cp -R "$work/zh" $lib; mkdir -p $lib/.quiet
    printf '{"english":false,"appearance":"%s","spell_check":false,"seen_version":"%s","theme":"feishu","feishu":true,"start_folder":true}\n' $look $ver > $lib/.quiet/preferences.json
    printf '{"sidebar_width":280}\n' > $lib/.quiet/settings.json
    FDL_LIB_NAME="Quiet Notes" python3 tools/harness/run.py $s $lib "$work/run-$look-$n" >/dev/null 2>&1 || echo "shots: $n ($look) stopped, see $work/run-$look-$n/log" >&2
    for p in $work/run-$look-$n/*.png(N); do cp $p $out/${p:t:r}-$look.png; done
  done
done
echo $work
