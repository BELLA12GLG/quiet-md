// 设置 › 外观 › 文档 on the page (EditorHooks.doc; src/themes.rs, src/settings.rs): 正文字号 scales the
// theme's type — body, headings, the title, code — not its margins (themes::doc_len), 行高 and 段间距 set
// the body's line and the gap between text blocks (line_factor, gap_for), 默认页宽 the column, 文档字体 /
// 代码字体 go before the theme's. The theme's own values are read from a probe of its look (`.q-editor
// .q-look-*`, no overrides), and the page gets CSS variables over them.
import type { DocPrefs } from "./api";

/** themes::doc_step */
export function docStep(pref: string): number { return pref === "small" ? -1 : pref === "large" ? 2 : pref === "xlarge" ? 4 : 0 }
/** themes::custom_size: a size in pt, 12–28, rounded. */
export function customSize(pref: string): number | null { const n = Number(pref.trim()); return pref.trim() && Number.isFinite(n) && n >= 12 && n <= 28 ? Math.round(n) : null }
/** themes::doc_size_pt */
export function docSize(pref: string, body: number): number { return customSize(pref) ?? body + docStep(pref) }
/** 放大 / 缩小 / 实际大小 (zoom.rs zoom_text): 正文字号's next stop up or down (`up` null: the theme's own)
 *  for a page in `look`, as the pref keeps it (themes::doc_zoom_step, doc_pref_for), and the percent shown. */
export function docZoom(pref: string, look: string, up: boolean | null): { pref: string; pct: number } {
  const body = themeType(look).body, pt = docSize(pref, body);
  const stops = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 26, 28];
  if (body >= 12 && body <= 28 && !stops.includes(body)) { stops.push(body); stops.sort((a, b) => a - b); }
  const next = up === null ? body : up ? stops.find((s) => s > pt + 0.01) ?? Math.max(pt, 28) : [...stops].reverse().find((s) => s < pt - 0.01) ?? Math.min(pt, 12);
  const preset = ["small", "", "large", "xlarge"].find((n) => docSize(n, body) === next);
  return { pref: preset ?? String(next), pct: Math.round(next / body * 100) };
}
/** themes::line_factor: compact 1.4, loose 1.85, or a multiple 1.2–2.5 to a tenth; null the theme's. */
export function lineFactor(pref: string): number | null {
  const p = pref.trim();
  if (p === "compact") return 1.4;
  if (p === "loose") return 1.85;
  const n = Number(p);
  return p && Number.isFinite(n) && n >= 1.2 && n <= 2.5 ? Math.round(n * 10) / 10 : null;
}
/** themes::gap_for */
export function gapFor(pref: string, gap: number, body: number): number {
  const p = pref.trim();
  if (p === "compact") return Math.round(gap * 0.4);
  if (p === "loose") return Math.round(gap + body * 0.6);
  const n = Number(p);
  return p && Number.isFinite(n) && n >= 0 && n <= 40 ? Math.round(n) : gap;
}
/** store.rs PageWidth::max */
export const PAGE_WIDTH = { standard: 820, wide: 1020, full: null } as const;

/** What a look draws at its own size: read once per look and kept. */
export interface ThemeType { body: number; line: number; gap: number; pre: number; preLine: number; h1: number; h1Line: number; font: string; mono: string; preFont: string }
const themes = new Map<string, ThemeType>();
export function themeType(look: string): ThemeType {
  const had = themes.get(look);
  if (had) return had;
  const probe = document.createElement("div");
  probe.className = `q-editor q-look-${look}`;
  probe.dataset.docTheme = look;
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;width:0;height:0;overflow:hidden";
  const h1 = document.createElement("div"); h1.className = "q-heading q-h1"; probe.appendChild(h1);
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe), hs = getComputedStyle(h1);
  const px = (s: CSSStyleDeclaration, k: string, d: number) => { const v = parseFloat(s.getPropertyValue(k)); return Number.isFinite(v) ? v : d };
  const t: ThemeType = {
    body: px(cs, "--q-body", 15), line: px(cs, "--q-body-line", 22), gap: px(cs, "--q-gap", 13),
    pre: px(cs, "--doc-pre-size", 13), preLine: px(cs, "--doc-pre-line", 20),
    h1: px(hs, "--q-hs", 26), h1Line: px(hs, "--q-hl", 36),
    font: cs.getPropertyValue("--q-font").trim(), mono: cs.getPropertyValue("--q-mono").trim(), preFont: cs.getPropertyValue("--doc-pre-font").trim(),
  };
  probe.remove();
  // a look whose sheet hasn't loaded yet reads the defaults: not kept
  if (cs.getPropertyValue("--q-body").trim()) themes.set(look, t);
  return t;
}

const family = (f: string) => /^[\w-]+$/.test(f) && !/\s/.test(f) ? f : `"${f.replace(/"/g, "")}"`;

/** The page's CSS variables for `doc` over the theme `t` (empty: the theme as it is). */
export function docVars(doc: DocPrefs | undefined, t: ThemeType): Record<string, string> {
  if (!doc) return {};
  const v: Record<string, string> = {};
  const size = docSize(doc.size ?? "", t.body), k = size / t.body;
  if (k !== 1) {
    v["--q-k"] = String(k);
    v["--q-body"] = `${size}px`;
    v["--doc-pre-size"] = `${Math.round(t.pre * k)}px`;
    v["--doc-pre-line"] = `${Math.round(t.preLine * k)}px`;
  }
  const f = lineFactor(doc.line ?? "");
  const line = f ? Math.round(size * f) : Math.round(t.line * k);
  if (line !== t.line) v["--q-body-line"] = `${line}px`;
  const gap = gapFor(doc.gap ?? "", t.gap, size);
  if (gap !== t.gap) v["--q-gap"] = `${gap}px`;
  const w = PAGE_WIDTH[doc.width ?? "standard"] ?? null;
  v["--q-width"] = w === null ? "100000px" : `${w}px`;
  // 第二字体 right after the family (the one picked, else the theme's first), as html.rs stack_with
  const second = doc.fallbackFont ? family(doc.fallbackFont) : "";
  const stack = (picked: string, theme: string) => {
    const s = picked ? `${family(picked)}, ${theme}` : theme;
    if (!second) return s;
    const i = s.indexOf(", ");
    return i < 0 ? `${s}, ${second}` : `${s.slice(0, i)}, ${second}${s.slice(i)}`;
  };
  if (doc.font || second) v["--q-font"] = stack(doc.font, t.font);
  if (doc.codeFont || second) { v["--doc-pre-font"] = stack(doc.codeFont, t.preFont); v["--q-mono"] = stack(doc.codeFont, t.mono) }
  // 标题 小: a first heading's size where that is smaller (editor_theme.rs title)
  if (doc.title === "small") { v["--q-ts"] = `min(var(--q-title-size), ${t.h1}px)`; v["--q-tl"] = `min(var(--q-title-line), ${t.h1Line}px)` }
  return v;
}
