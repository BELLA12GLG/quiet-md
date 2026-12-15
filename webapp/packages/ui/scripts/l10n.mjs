// The interface's strings for the web (docs/design/web-stack.md, L4): src/l10n/<lang>.rs, the
// desktop's tables keyed by the Chinese text, become src/i18n/locales/<code>.json, fetched per
// language. English is no table on the desktop — each call carries it (`tr("中文", "English")`,
// `localized_format!`, `localized_count!`); the pairs found in src/ go to en.json, so `t("中文")`
// finds its English when the caller gives none. The ten languages are frozen: no new ones.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../../..");
const out = path.resolve(here, "../src/i18n/locales");
const FILES = { "zh-TW": "zh_tw", ja: "ja", ko: "ko", fr: "fr", es: "es", ar: "ar", tr: "tr", vi: "vi" };

/** Rust string literals from `i` on: "…" with escapes, or r"…" / r#"…"#. */
function literal(src, i) {
  let j = i;
  if (src[j] === "r") {
    j++; let hashes = 0; while (src[j] === "#") { hashes++; j++ }
    if (src[j] !== '"') return null;
    const end = src.indexOf('"' + "#".repeat(hashes), j + 1);
    return end < 0 ? null : { s: src.slice(j + 1, end), end: end + 1 + hashes };
  }
  if (src[j] !== '"') return null;
  let s = ""; j++;
  while (j < src.length && src[j] !== '"') {
    if (src[j] === "\\") {
      const c = src[j + 1];
      if (c === "n") { s += "\n"; j += 2 } else if (c === "t") { s += "\t"; j += 2 } else if (c === "r") { s += "\r"; j += 2 }
      else if (c === "0") { s += "\0"; j += 2 }
      else if (c === "u") { const m = src.slice(j).match(/^\\u\{([0-9a-fA-F]+)\}/); s += String.fromCodePoint(parseInt(m[1], 16)); j += m[0].length }
      else if (c === "\n") { j += 2; while (/\s/.test(src[j])) j++ }
      else { s += c; j += 2 }
    } else s += src[j++];
  }
  return { s, end: j + 1 };
}
const ws = (src, i) => { while (/\s/.test(src[i] ?? "")) i++; return i };
/** Two literals separated by a comma, starting at `i` (after whitespace). */
function pair(src, i) {
  const a = literal(src, ws(src, i)); if (!a) return null;
  let j = ws(src, a.end); if (src[j] !== ",") return null;
  const b = literal(src, ws(src, j + 1)); if (!b) return null;
  return [a.s, b.s, b.end];
}

fs.mkdirSync(out, { recursive: true });
let total = 0;
for (const [code, file] of Object.entries(FILES)) {
  const src = fs.readFileSync(path.join(repo, "src/l10n", `${file}.rs`), "utf8");
  const table = {};
  const body = src.slice(src.indexOf("STRINGS"));
  for (let i = body.indexOf("("); i >= 0; i = body.indexOf("(", i + 1)) {
    const p = pair(body, i + 1);
    if (p && body[ws(body, p[2])] === ")") { table[p[0]] = p[1]; i = p[2] }
  }
  fs.writeFileSync(path.join(out, `${code}.json`), JSON.stringify(table, null, 0) + "\n");
  total += Object.keys(table).length;
  console.log(`${code}: ${Object.keys(table).length}`);
}

// English from the calls themselves.
const en = {};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".rs") ? [path.join(d, e.name)] : []);
for (const f of walk(path.join(repo, "src")).filter((f) => !f.includes(`${path.sep}l10n${path.sep}`))) {
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(/\b(?:tr|localized_format!|tr_s|text)\(/g)) {
    const p = pair(src, m.index + m[0].length);
    if (p && /[㐀-鿿]/.test(p[0]) && !(p[0] in en)) en[p[0]] = p[1];
  }
  // localized_count!(n, "中文", "one", "other"): English as a plural
  for (const m of src.matchAll(/\blocalized_count!\(/g)) {
    let i = m.index + m[0].length, depth = 0;
    for (; i < src.length; i++) { const c = src[i]; if (c === "(" ) depth++; else if (c === ")") depth--; else if (c === "," && depth === 0) break; else if (c === '"') { const l = literal(src, i); i = l.end - 1 } }
    const zh = literal(src, ws(src, i + 1)); if (!zh) continue;
    let j = ws(src, zh.end); if (src[j] !== ",") continue;
    const one = literal(src, ws(src, j + 1)); if (!one) continue;
    j = ws(src, one.end); if (src[j] !== ",") continue;
    const other = literal(src, ws(src, j + 1)); if (!other) continue;
    if (!(zh.s in en)) en[zh.s] = { one: one.s, other: other.s };
  }
}
fs.writeFileSync(path.join(out, "en.json"), JSON.stringify(en, null, 0) + "\n");
console.log(`en: ${Object.keys(en).length} (from the calls in src/); ${total} translations in all`);
