"""评论加在任何元素上 (docs/design/comments-anywhere.md) in a scratch library: one page with a table (a cell
commented, and a comment on two cells together), a picture commented as a whole, and a code block with a comment on
one word of it, each with its card in the comment column. Shots: the page (`page`), the caret in the commented
cell, its card picked (`cell`), the picture clicked, its toolbar with 评论 and its ring lit (`image`), the code
(`code`), scrolled on to a callout and a formula commented (`more`). Run offscreen on the test machine (not a visible window here); build with --release --features
devtools. SHOTS_DIR keeps the screenshots, APPEARANCE=dark takes them dark.
"""
from pathlib import Path
import json
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw

here = Path(__file__).resolve().parent
work = Path(tempfile.mkdtemp(prefix="quiet-comments-anywhere-"))
src = work / "source"
(src / ".assets").mkdir(parents=True)
(src / ".quiet").mkdir()
im = Image.new("RGB", (640, 360), (226, 236, 248)); d = ImageDraw.Draw(im)
d.ellipse((60, 60, 300, 300), fill=(120, 160, 220)); d.rectangle((340, 120, 580, 300), fill=(240, 180, 110))
im.save(src / ".assets" / "sketch.png")
(src / ".quiet" / "preferences.json").write_text(json.dumps({"theme": "craft", "appearance": os.environ.get("APPEARANCE", "light"), "language": "zh",
                                                             "seen_version": "9.9.9", "auto_update": False, "quick_hotkey": False, "spell_check": False}))
reply = lambda rid, who, minute, text: f'    <reply id="{rid}" author="{who}" at="2026-12-18T09:{minute:02d}:00.000Z">{text}</reply>\n'
(src / "季度预算.xml").write_text(
    '<title>季度预算</title>\n<p>下表是第一季度的预算，请大家逐项看一下。</p>\n'
    '<table>\n  <colgroup><col width="160"/><col width="120"/><col width="120"/></colgroup>\n'
    '  <thead>\n    <tr><th><p>项目</p></th><th><p>预算</p></th><th><p>实际</p></th></tr>\n  </thead>\n'
    '  <tbody>\n    <tr><td><p>服务器</p></td><td><p>12,000</p></td><td comment-ids="ccell00000001"><p>15,400</p></td></tr>\n'
    '    <tr><td comment-ids="ccell00000002"><p>设计外包</p></td><td comment-ids="ccell00000002"><p>8,000</p></td><td><p>7,200</p></td></tr>\n'
    '    <tr><td><p>差旅</p></td><td><p>5,000</p></td><td><p></p></td></tr>\n  </tbody>\n</table>\n'
    '<p>首页草图：</p>\n<img path=".assets/sketch.png" width="320" comment-ids="cimage0000001"/>\n'
    '<pre lang="python"><code>def total(rows):\n    return sum(r.<span comment-ids="ccode00000001">actual</span> for r in rows)</code></pre>\n'
    '<callout emoji="💡" background-color="light-orange" border-color="orange" comment-ids="ccallout00001">\n  <p>上线前请财务再核一遍。</p>\n</callout>\n'
    '<p>毛利率按 <span comment-ids="cmath00000001"><latex>\\frac{收入-成本}{收入}</latex></span> 计算。</p>\n'
    '<comments>\n'
    '  <comment id="ccell00000001" quote="15,400">\n' + reply("r000000000001", "韩梅梅", 1, "超了 3,400，原因是什么？") + reply("r000000000002", "李雷", 4, "加了两台备用机") + '  </comment>\n'
    '  <comment id="ccell00000002" quote="设计外包 8,000">\n' + reply("r000000000003", "韩梅梅", 6, "这一行下季度合到「设计」里") + '  </comment>\n'
    '  <comment id="cimage0000001" quote="sketch.png">\n' + reply("r000000000004", "李雷", 8, "配色再浅一点") + '  </comment>\n'
    '  <comment id="ccode00000001" quote="actual">\n' + reply("r000000000005", "Claude", 9, "空格子要按 0 算") + '  </comment>\n'
    '  <comment id="ccallout00001" quote="高亮块">\n' + reply("r000000000006", "韩梅梅", 11, "这条提醒放到表格前面") + '  </comment>\n'
    '  <comment id="cmath00000001" quote="公式">\n' + reply("r000000000007", "李雷", 12, "分母写成「收入」更清楚") + '  </comment>\n'
    '</comments>\n')
script = work / "run.txt"
script.write_text(os.environ.get("SCRIPT") or """resize 1280 800
wait 3000
move 1260 780
shot page
click 700 277
wait 800
move 1260 780
shot cell
click 630 515
wait 800
move 1260 120
shot image
click 553 689
wait 800
move 1260 780
shot code
scroll 640 500 500 300
wait 1000
move 1260 780
shot more
quit
""")
out = work / "out"
code = subprocess.run([sys.executable, str(here / "run.py"), str(script), str(src), str(out)]).returncode
if os.environ.get("SHOTS_DIR"):
    dd = Path(os.environ["SHOTS_DIR"]); dd.mkdir(parents=True, exist_ok=True)
    tag = "-dark" if os.environ.get("APPEARANCE") == "dark" else "-light"
    for p in out.glob("*.png"): shutil.copy(p, dd / f"{p.stem}{tag}.png")
assert code == 0, f"the run failed; see {out / 'log'}"
print(f"comments anywhere: shots in {out} ({work})")
