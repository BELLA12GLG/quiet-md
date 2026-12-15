#!/usr/bin/env python3
"""The desktop app's drawing of the gallery's documents, for side-by-side checks with the web blocks:
all-blocks.xml and gallery/extra.xml in a scratch library (pictures and media made with ffmpeg),
opened offscreen through the harness (tools/harness/run.py), light and dark, 1440×900 and 390×844,
scrolled page by page. Needs a build with `--features devtools` (FDL_BIN, default
target/quick/quiet_md) and ffmpeg.
usage: python3 webapp/packages/blocks/gallery/desktop_shots.py <out dir>"""
import json, os, shutil, subprocess, sys
from pathlib import Path

here = Path(__file__).resolve().parent
repo = here.parents[3]
sys.path.insert(0, str(repo / "tools/harness"))
from hlib import scratch_dir

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
work = scratch_dir("quiet-l3-desktop-")
os.environ.setdefault("FDL_BIN", str(repo / "target/quick/quiet_md"))
TITLES = {"all": "全部 块 类型", "extra": "画廊补充"}
DOCS = {"all": (repo / "crates/core/tests/fixtures/all-blocks.xml").read_text().replace("<h2 folded=\"true\">", "<h2>"), "extra": (here / "extra.xml").read_text()}

def media(assets: Path):
    assets.mkdir(parents=True, exist_ok=True)
    ff = lambda *a: subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *a], check=True)
    for name, src in [("a.png", "testsrc2=size=960x540"), ("row-1.png", "smptebars=size=640x480"), ("row-2.png", "testsrc=size=640x480")]:
        ff("-f", "lavfi", "-i", src, "-frames:v", "1", str(assets / name))
    shutil.copy(here / "assets/clip.mp4", assets / "clip.mp4")
    shutil.copy(here / "assets/voice.m4a", assets / "voice.m4a")
    for n in ["季度报告.pdf", "报告.pdf"]: (assets / n).write_bytes(b"%PDF-1.4\n%%EOF\n")

def run(doc, theme, w, h, pages):
    name = f"{doc}-{'desktop' if w > 600 else 'phone'}-{theme}"
    source = work / f"{name}-source"
    (source / ".quiet").mkdir(parents=True)
    (source / ".quiet" / "preferences.json").write_text(json.dumps({"language": "zh", "profile_name": "韩梅梅", "appearance": theme}))
    (source / "全部块.xml").write_text(DOCS[doc])
    media(source / ".assets")
    steps = ["resize 1440 900", "wait 1500", f"row {TITLES[doc]}", "wait 1500", f"resize {w} {h}", "wait 2000", f"move {w - 4} {h // 2}", "wait 300"]
    for i in range(pages):
        steps += [f"shot p{i}", f"wheel {w // 2} {h // 2} {h - 120}", "wait 700"]
    script = work / f"{name}.txt"; script.write_text("\n".join(steps + ["quit", ""]))
    res = work / name
    code = subprocess.run([sys.executable, str(repo / "tools/harness/run.py"), str(script), str(source), str(res)]).returncode
    if code != 0: print(f"{name}: exit {code}, see {res / 'log'}", file=sys.stderr)
    for f in sorted(res.glob("p*.png")): shutil.copy(f, out / f"{name}-{f.name}")
    print(name, len(list(res.glob('p*.png'))), "shots")

for doc, pages in [("all", 9), ("extra", 3)][: int(os.environ.get("ONLY_DOCS", "2"))]:
    for theme in ["light", "dark"]:
        if not os.environ.get("PHONE_ONLY"): run(doc, theme, 1440, 900, pages)
        run(doc, theme, 390, 844, pages * 3)
