#!/usr/bin/env bash
set -euo pipefail

APK="${1:?Usage: $0 <apk_path> [out_dir]}"
OUT="${2:-e2e-audit-out}"
PKG="com.s1dashu.quietmd"
ACT="$PKG/.QuietActivity"

mkdir -p "$OUT"

echo "=== 1. Wait for device & unlock ==="
adb wait-for-device
adb shell input keyevent 82 || true
adb shell settings put global window_animation_scale 0 || true
adb shell settings put global transition_animation_scale 0 || true
adb shell settings put global animator_duration_scale 0 || true

SIZE=$(adb shell wm size | tr -d '\r' | awk '/Physical size:/ {print $3}' | tail -1)
W=${SIZE%x*}
H=${SIZE#*x}
echo "Screen size: ${W}x${H}"

tap_pct() {
  local px=$1 py=$2
  local x=$(( W * px / 100 ))
  local y=$(( H * py / 100 ))
  echo "TAP (${px}%, ${py}%) -> (${x}, ${y})"
  adb shell input tap "$x" "$y"
}

check_alive() {
  local step="$1"
  sleep 2
  adb exec-out screencap -p > "$OUT/${step}.png" || true
  local pid focus
  pid=$(adb shell pidof "$PKG" | tr -d '\r' || true)
  focus=$(adb shell dumpsys window | grep -E "mCurrentFocus|mFocusedApp" | head -n 2 | tr '\n' ' ' || true)
  echo "[$step] pid=${pid:-DEAD} | $focus"
  adb logcat -d > "$OUT/logcat-latest.txt" || true
  if grep -E "FATAL EXCEPTION|panicked at|Fatal signal 11|Fatal signal 6|ANR in $PKG" "$OUT/logcat-latest.txt" > "$OUT/crash-${step}.txt" 2>/dev/null; then
    echo "!!! CRASH DETECTED AT STEP: $step !!!"
    grep -n -C 15 -E "FATAL EXCEPTION|panicked at|Fatal signal 11|Fatal signal 6|ANR in $PKG" "$OUT/logcat-latest.txt" | head -n 120
    return 1
  fi
  if [ -z "$pid" ]; then
    echo "!!! PROCESS DIED SILENTLY AT STEP: $step !!!"
    tail -n 120 "$OUT/logcat-latest.txt"
    return 1
  fi
  if ! echo "$focus" | grep -q "$PKG"; then
    echo "!!! APP LOST FOREGROUND FOCUS AT STEP: $step ($focus) !!!"
    return 1
  fi
  return 0
}

echo "=== 2. Install APK (offline: disable wifi & data) ==="
adb install -r "$APK"
adb shell svc wifi disable || true
adb shell svc data disable || true
adb logcat -c

echo "=== 3. Cold launch (must bypass sign-in and open local folder home) ==="
adb shell am start -W -n "$ACT"
sleep 8
check_alive "01-cold-home"

echo "=== 4. Open drawer sidebar (measured hamburger center: 10%, 8%) ==="
tap_pct 10 8
check_alive "02-drawer"

echo "=== 5. Open Settings index (measured footer center: 16%, 92%) ==="
tap_pct 20 92
check_alive "03-settings-index"

echo "=== 6. Open Settings -> General ==="
tap_pct 50 20
check_alive "04-settings-general"
tap_pct 10 8
check_alive "05-back-to-settings-from-general"

echo "=== 7. Open Settings -> Appearance ==="
tap_pct 50 26
check_alive "06-settings-appearance"
tap_pct 10 8
check_alive "07-back-to-settings-from-appearance"

echo "=== 8. Open Settings -> Editing (CRITICAL RETEST) ==="
tap_pct 50 31
check_alive "08-settings-editing"
adb shell input swipe $((W/2)) $((H*75/100)) $((W/2)) $((H*20/100)) 300
check_alive "09-settings-editing-scrolled-1"
adb shell input swipe $((W/2)) $((H*75/100)) $((W/2)) $((H*20/100)) 300
check_alive "10-settings-editing-scrolled-2"
tap_pct 10 8
check_alive "11-back-to-settings-from-editing"

echo "=== 9. Open Settings -> Trash ==="
tap_pct 50 40
check_alive "12-settings-trash"
tap_pct 10 8
check_alive "13-back-to-settings-from-trash"

echo "=== 10. Open Settings -> Changelog (About must be removed) ==="
tap_pct 50 46
check_alive "14-settings-changelog"
tap_pct 10 8
check_alive "15-back-to-settings-from-changelog"

echo "=== 11. Test quiet-shortcut:new + Chinese IME ==="
adb shell am start -a android.intent.action.VIEW -d "quiet-shortcut:new" -n "$ACT"
sleep 2
check_alive "16-new-doc-shortcut"
adb shell am broadcast -a com.s1dashu.quietmd.TEST_IME --es op commit --es text "离线复测标题"
sleep 1
check_alive "17-chinese-ime-committed"

echo "=== 12. Test ACTION_SEND shared text import ==="
adb shell am start -a android.intent.action.SEND -t "text/plain" \
  --es android.intent.extra.SUBJECT "外部分享测试" \
  --es android.intent.extra.TEXT "这是一段完全离线导入的测试正文。" \
  -n "$ACT"
sleep 3
check_alive "18-action-send-imported"

echo "=== ALL E2E AUDIT CHECKS PASSED WITH ZERO CRASHES ==="
adb logcat -d > "$OUT/logcat-full.txt" || true
