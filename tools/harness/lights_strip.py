"""The traffic lights on the tab strip's line (user report, 2026-12-15): with the sidebar closed and
the strip in the window's top-left corner (two tabs, or 向右分屏), the lights' middle stands level
with the sidebar's button and the tabs; with one tab, on the header's middle as before.

Each case (light, dark) runs in a temporary library (Alpha, Bravo). It takes `winshot`s, the
window as the system composes it, lights included: closed with one tab, two tabs, split right,
then the sidebar open again; and measures each mark's vertical middle in the top-left corner.
macOS; build with --release --features devtools. QUIET_KEEP_TEST_DIRS=1 keeps the shots;
`PLACE="x y"` puts the window there first.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
from PIL import Image
from hlib import scratch_dir

here = Path(__file__).resolve().parent
work = scratch_dir("quiet-lights-strip-")
PLACE = os.environ.get("PLACE", "1935 -300")


def library(src, look):
    (src / "docs").mkdir(parents=True)
    ids = [f"aaaaaaaa-0000-0000-0000-{i:012d}" for i in (1, 2)]
    (src / "index.json").write_text(json.dumps({d: {"created": i, "modified": i, "opened": i} for i, d in enumerate(ids, 1)}))
    (src / "preferences.json").write_text(json.dumps({"theme": "craft", "appearance": look, "english": True, "seen_version": "9.9.9", "auto_update": False, "quick_hotkey": False, "remote_images": False}))
    for d, t in zip(ids, ("Alpha", "Bravo")): (src / "docs" / (d + ".xml")).write_text(f"<title>{t}</title>\n<p>BODY {t.upper()}</p>\n")
    return src


def middle(img, x0, x1, scale):
    """The vertical middle (points) of what differs from the window's top row, between x0 and x1 (points)."""
    px, ys = img.load(), []
    for y in range(2, 32 * scale):
        for x in range(x0 * scale, x1 * scale):
            if sum(abs(a - b) for a, b in zip(px[x, y], px[x, 4])) > 40: ys.append(y)
    return (min(ys) + max(ys)) / 2 / scale


def run(look):
    out = work / look
    away = "move 990 630\nwait 500"
    steps = [f"place {PLACE}", "resize 1000 640", "wait 1500", "row lib", "wait 600", "row Alpha", "wait 600",
             "key cmd-\\", "wait 800", away, "winshot single",
             "key cmd-\\", "wait 600", "key cmd-t", "wait 400", "row Bravo", "wait 600", "key cmd-\\", "wait 800", away, "winshot tabs",
             "rclick 200 18", "wait 500", "row Split Right", "wait 800", away, "winshot split",
             "key cmd-\\", "wait 800", away, "winshot open", "quit"]
    (work / f"{look}.txt").write_text("\n".join(steps) + "\n")
    r = subprocess.run([sys.executable, str(here / "run.py"), str(work / f"{look}.txt"), str(library(work / f"src-{look}", look)), str(out)],
                       env=dict(os.environ, FDL_NOBLINK="1"), timeout=180)
    log = (out / "log").read_text(errors="replace") if (out / "log").exists() else ""
    assert r.returncode == 0, log[-800:]
    for s in ("single", "tabs", "split"):
        img = Image.open(out / f"{s}.png").convert("RGB")
        scale = round(img.size[0] / 1000)
        lights, button = middle(img, 21, 35, scale), middle(img, 97, 116, scale)
        print(f"{look} {s}: lights {lights}, sidebar button {button}")
        assert abs(lights - button) <= 1, f"{look} {s}: the lights' middle {lights} is off the sidebar button's {button}"
        if s != "single":
            tab = middle(img, 142, 165, scale)
            assert abs(lights - tab) <= 1, f"{look} {s}: the lights' middle {lights} is off the tab's {tab}"
    left = subprocess.run(["pgrep", "-fl", "quiet_md"], capture_output=True, text=True).stdout
    assert str(out / "lib") not in left, f"still running: {left}"


for look in ("light", "dark"): run(look)
print("ok")
