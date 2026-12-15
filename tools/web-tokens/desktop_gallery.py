"""Screenshots of the desktop's 组件库 (src/gallery, QUIET_MD_COMPONENTS), light and dark, offscreen,
to set beside the web one's (webapp/packages/ui/gallery, scripts/shots.mjs). Build with
`cargo build --profile quick --features devtools --bin quiet_md` (FDL_BIN picks another) and run
`python3 tools/web-tokens/desktop_gallery.py <out dir>`. Nothing on screen, no library touched."""
import os, subprocess, sys, tempfile
from pathlib import Path

here = Path(__file__).resolve().parent
binary = os.environ.get("FDL_BIN") or str(here.parent.parent / "target" / "quick" / "quiet_md")
out = Path(sys.argv[1] if len(sys.argv) > 1 else "desktop-gallery").resolve()
out.mkdir(parents=True, exist_ok=True)
W, H = 1440, 900
PAGES = ["按钮", "输入", "选择控件", "标签", "菜单", "对话框", "卡片", "提示", "面板", "工具栏", "表格", "记录详情", "单元格编辑器", "编辑器工具条", "同步", "版本历史"]
LIST_X, LIST_Y, LIST_DY = 31, 66, 36
# the look segments at the top right (浅色 / 深色): measured from the first shot
LOOK = {"light": (int(os.environ.get("LIGHT_X", 1276)), 26), "dark": (int(os.environ.get("DARK_X", 1321)), 26)}
steps = f"resize {W} {H}\nwait 300\nmove {W - 6} {H - 6}\nwait 1200\n"
for look, (x, y) in LOOK.items():
    steps += f"click {x} {y}\nwait 300\n"
    for i, p in enumerate(PAGES):
        steps += f"click {LIST_X} {LIST_Y + i * LIST_DY}\nmove {W - 6} {H - 6}\nwait 400\nshot {i:02}-{p}-{look}\n"
steps += "quit\n"
with tempfile.TemporaryDirectory() as lib:
    script = out / "s.txt"
    script.write_text(steps)
    env = {"HOME": os.path.expanduser("~"), "QUIET_MD_HOME": lib, "FDL_SCRIPT": str(script), "FDL_SHOTS": str(out), "PATH": "/usr/bin:/bin", "FDL_NOBLINK": "1", "QUIET_MD_COMPONENTS": "1"}
    code = subprocess.run(binary, env=env, cwd=out, stdout=open(out / "log", "w"), stderr=subprocess.STDOUT, timeout=600).returncode
    sys.exit(code)
