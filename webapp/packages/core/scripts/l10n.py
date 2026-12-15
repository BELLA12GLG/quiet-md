#!/usr/bin/env python3
"""The interface's strings for the web client, one JSON file per language: `<out>/<code>.json`
maps each Chinese source string (the key `tr` and `localized_format!` carry, src/l10n.rs) to
that language's text. English from tools/l10n/keys.py (the `tr("…", "…")` pairs); the other
languages from src/l10n/<lang>.rs over English, as the desktop falls back; 简体中文 is the keys
themselves ({} : look the key up as it is).

    python3 webapp/packages/core/scripts/l10n.py webapp/packages/core/wasm/l10n
"""
import json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
LIT = r'"((?:[^"\\]|\\.)*)"'
LANGS = {"zh-TW": "zh_tw", "ja": "ja", "ko": "ko", "fr": "fr", "es": "es", "ar": "ar", "tr": "tr", "vi": "vi"}


def unescape(s):
    return re.sub(r'\\(u\{[0-9a-fA-F]+\}|.)', lambda m: chr(int(m[1][2:-1], 16)) if m[1].startswith('u{') else {'n': '\n', 't': '\t'}.get(m[1], m[1]), s)


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    keys = json.loads(subprocess.run([sys.executable, str(ROOT / "tools/l10n/keys.py")], capture_output=True, check=True, text=True).stdout)
    en = {k["zh"]: k["en"][0] for k in keys if k.get("en")}
    files = {"zh": {}, "en": en}
    for code, mod in LANGS.items():
        src = (ROOT / "src/l10n" / f"{mod}.rs").read_text()
        table = {unescape(a): unescape(b) for a, b in re.findall(r'\(\s*' + LIT + r'\s*,\s*' + LIT + r'\s*\)', src)}
        files[code] = {**en, **table}
    for code, table in files.items():
        (out / f"{code}.json").write_text(json.dumps(table, ensure_ascii=False, separators=(",", ":"), sort_keys=True))
    print(f"{len(files)} languages, {len(en)} strings -> {out}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ROOT / "webapp/packages/core/wasm/l10n")
