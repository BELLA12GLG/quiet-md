#!/usr/bin/env python3
"""Desktop 组件库 next to the web gallery, page by page, light and dark: desktop on the left, web on the right.
   python3 tools/web-tokens/compare.py <desktop shots (desktop_gallery.py)> <web shots (packages/ui scripts/shots.mjs)> <out>"""
import sys, os, glob
from PIL import Image, ImageDraw, ImageFont

# web page → desktop page; the desktop's data-table, sync and history pages are features built from these parts
PAIRS = {"按钮": "按钮", "输入": "输入", "选择控件": "选择控件", "标签": "标签", "菜单": "菜单", "对话框": "对话框",
         "卡片": "卡片", "提示": "提示", "工具栏": "工具栏", "状态": "同步"}
desk, web, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
try: font = ImageFont.truetype("/System/Library/Fonts/Hiragino Sans GB.ttc", 40)
except OSError: font = ImageFont.load_default()
def find(d, pat):
    m = glob.glob(os.path.join(d, pat)); return Image.open(m[0]).convert("RGB") if m else None
for w, d in PAIRS.items():
    for look in ("light", "dark"):
        a, b = find(desk, f"*-{d}-{look}.png"), find(web, f"page-{w}-{look}.png")
        if not a or not b: print("missing", w, look); continue
        b = b.resize((a.width, round(b.height * a.width / b.width))) if b.width != a.width else b
        bar, gap = 72, 24
        bg = (255, 255, 255) if look == "light" else (10, 10, 10); fg = (110, 110, 110)
        im = Image.new("RGB", (a.width * 2 + gap, bar + max(a.height, b.height)), bg)
        im.paste(a, (0, bar)); im.paste(b, (a.width + gap, bar))
        t = ImageDraw.Draw(im)
        t.text((24, 14), f"桌面 · {d} · {look}", fill=fg, font=font)
        t.text((a.width + gap + 24, 14), f"网页 · {w} · {look}", fill=fg, font=font)
        im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
        im.save(os.path.join(out, f"compare-{w}-{look}.png"), optimize=True)
print("compared into", out)
