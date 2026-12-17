"""图片搜索（本机 AI） (docs/design/image-search.md) in a scratch library: the 43 pictures macOS keeps in
/Library/User Pictures (made JPEGs with sips) and three made here with Chinese and English text in them, in
.assets, two used by a page. With the preference on, the model comes from QUIET_MD_MODEL_URL (a folder
tools/vision/stage.py wrote, as file://…) or QUIET_MD_MODEL_DIR, and the pictures are worked out in the
background; then ⌘J「企鹅」shows the folded 图片 line (shot `search-folded`), a click opens its row
(`search-open`); ⌘J「发票」finds the invoice by its text (`search-text`); 图片与附件's search box
「红色的花」(`assets`); 设置 › 通用's group (`settings`). After the run `quiet find --images` must answer
from the same index. macOS; build with --release --features devtools (and the quiet CLI). SHOTS_DIR
keeps the screenshots, APPEARANCE=dark takes them dark.
"""
from pathlib import Path
import json
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

here = Path(__file__).resolve().parent
repo = here.parent.parent
assert os.environ.get("QUIET_MD_MODEL_URL") or os.environ.get("QUIET_MD_MODEL_DIR"), "set QUIET_MD_MODEL_URL=file://<staged model> or QUIET_MD_MODEL_DIR"
work = Path(tempfile.mkdtemp(prefix="quiet-image-search-"))
src = work / "source"
assets = src / ".assets"
assets.mkdir(parents=True)
(src / ".quiet").mkdir()
for heic in sorted(Path("/Library/User Pictures").glob("*/*.heic")):
    name = heic.stem.lower().replace(" ", "-") + ".jpg"
    subprocess.run(["sips", "-s", "format", "jpeg", "-Z", "512", str(heic), "--out", str(assets / name)], check=True, capture_output=True)
font = ImageFont.truetype("/System/Library/Fonts/Hiragino Sans GB.ttc", 30)
for name, lines in [("invoice.png", ["增值税电子普通发票", "Invoice No. 2026-118", "金额 ¥3,280.00", "开票日期 2026年12月18日"]),
                    ("whiteboard.png", ["Q1 路线图", "1. 本机 AI 搜图", "2. 自部署同步", "3. iPad 手写"]),
                    ("receipt.png", ["Coffee & Co.", "Latte x2  ¥64", "Thank you!"])]:
    im = Image.new("RGB", (720, 480), (250, 250, 246)); d = ImageDraw.Draw(im)
    for i, l in enumerate(lines): d.text((40, 40 + i * 60), l, fill=(30, 30, 30), font=font)
    im.save(assets / name)
(src / ".quiet" / "preferences.json").write_text(json.dumps({"theme": "craft", "appearance": os.environ.get("APPEARANCE", "light"), "language": "zh", "seen_version": "9.9.9",
                                                             "auto_update": False, "quick_hotkey": False, "spell_check": False, "image_search": True}))
(src / "相册.xml").write_text('<title>相册</title>\n<p>去年冬天在南极拍的。</p>\n<img path=".assets/penguin.jpg" width="320"/>\n<p>报销用的发票。</p>\n<img path=".assets/invoice.png" width="320"/>\n<p></p>\n')
script = work / "run.txt"
script.write_text("""resize 1280 800
wait 60000
key cmd-j
wait 500
type 企鹅
wait 2500
move 1260 780
shot search-folded
click 640 155
wait 1500
move 1260 780
shot search-open
key escape
wait 400
key cmd-j
wait 400
type 发票
wait 2500
click 640 155
wait 1500
move 1260 780
shot search-text
key escape
wait 400
rrow lib
wait 600
row 图片与附件
wait 2000
click 640 178
wait 300
type 红色的花
wait 2500
move 1260 780
shot assets
click 988 91
wait 600
key cmd-,
wait 1500
scroll 800 500 3000 600
wait 800
move 1260 780
shot settings
quit
""")
out = work / "out"
code = subprocess.run([sys.executable, str(here / "run.py"), str(script), str(src), str(out)]).returncode
if os.environ.get("SHOTS_DIR"):
    d = Path(os.environ["SHOTS_DIR"]); d.mkdir(parents=True, exist_ok=True)
    tag = "-dark" if os.environ.get("APPEARANCE") == "dark" else "-light"
    for p in out.glob("*.png"): shutil.copy(p, d / f"{p.stem}{tag}.png")
assert code == 0, f"the run failed; see {out / 'log'}"
print(f"image search: shots in {out} ({work})")
