// Mermaid blocks (src/mermaid.rs): pele-rs in its own wasm (crates/web-parts `diagram`, built by
// scripts/build-parts.sh), fetched with the first diagram. The look is the desktop's `style()`,
// read off the token variables so light and dark draw as the desktop does; the browser measures
// the text and draws the SVG as an image in the system's fonts. Drawings are kept by source, look
// and width (rounded down to 40, so resizing doesn't draw at every pixel).
import { tr, type BlockHost } from "../host";

export const LANG = "Mermaid";
const WIDTH_STEP = 40;
const MEMORY = 256;
const WEB_FONT = "system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Hiragino Sans\", \"Microsoft YaHei\", \"Noto Sans\", \"Noto Sans CJK SC\", sans-serif";
const WEB_MONO = "ui-monospace, Menlo, Consolas, \"PingFang SC\", \"Microsoft YaHei\", \"Noto Sans Mono\", \"Noto Sans CJK SC\", monospace";

type Rgba = [number, number, number, number];
let probe: CanvasRenderingContext2D | null = null;
/** Any CSS colour the token file writes (#hex, rgb(… / a%)) as 0–255 RGBA, via the canvas. */
function rgba(css: string): Rgba {
  probe ??= document.createElement("canvas").getContext("2d");
  if (!probe) return [0, 0, 0, 1];
  probe.fillStyle = "#000"; probe.fillStyle = css.trim() || "#000";
  const v = String(probe.fillStyle);
  if (v.startsWith("#")) return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16), 1];
  const m = v.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 1];
  return [m[0] ?? 0, m[1] ?? 0, m[2] ?? 0, m[3] ?? 1];
}
const op = (c: Rgba, a: number): Rgba => [c[0], c[1], c[2], c[3] * a];
const mix = (a: Rgba, b: Rgba): Rgba => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 1];
/** `c` as an opaque `#rrggbb`, laid over `under` when translucent (mermaid.rs `hex`). */
function hex(c: Rgba, under: Rgba) {
  const ch = (x: number, y: number) => Math.round(Math.min(255, Math.max(0, x * c[3] + y * (1 - c[3])))).toString(16).padStart(2, "0");
  return "#" + ch(c[0], under[0]) + ch(c[1], under[1]) + ch(c[2], under[2]);
}

/** mermaid.rs `style()` from the variables in force on `el` (Theme::code_bg = --doc-pre-bg, the theme's own code field …). */
export function style(el: Element) {
  const cs = getComputedStyle(el);
  const v = (n: string) => rgba(cs.getPropertyValue(n));
  const page = v("--doc-pre-bg");
  const x = (c: Rgba) => hex(c, page);
  const accent = v("--q-primary");
  const captionC = v("--q-text-caption");
  const caption = x(captionC);
  // Fills: the callout borders; gray's all but vanishes, so half the caption gray; the eighth blue
  // and green mixed. Lines in those pastels vanish too: each mixed with its swatch.
  const hue = (h: string) => v(`--doc-callout-border-${h}`);
  const swatch = (h: string) => v(`--doc-callout-border-swatch-${h}`);
  const strong = (h: string) => mix(hue(h), swatch(h));
  const series = [hue("blue"), hue("green"), hue("orange"), hue("purple"), hue("red"), hue("yellow"), op(captionC, 0.5), mix(hue("blue"), hue("green"))];
  const lines = [strong("blue"), strong("green"), strong("orange"), strong("purple"), strong("red"), strong("yellow"), captionC, mix(strong("blue"), strong("green"))].map(x);
  return {
    palette: {
      bg: x(page), fg: x(v("--q-text")), muted: caption, line: caption, surface: x(op(accent, 0.08)), surface_alt: x(v("--q-bg-overlay")),
      border: x(op(accent, 0.5)), accent: x(accent), critical: x(v("--q-danger")), series: lines,
    },
    fills: series.map(x), font: WEB_FONT, mono: WEB_MONO,
  };
}

export interface Drawn { url: string; width: number; height: number }
export type Look = { t: "ready"; d: Drawn } | { t: "failed"; message: string };
type Failure = "Empty" | "TooMuchText" | "NoSize" | "Unsupported" | "NotMermaid" | { Error: { syntax: boolean; line: number; column: number; message: string; snippet: string } };

type Mod = { default: () => Promise<unknown>; diagram: (s: string, style: string, frame: string) => string };
let mod: Promise<Mod> | null = null;
const load = () => mod ??= (
  // built into wasm/ by scripts/build-parts.sh (not in git): typed as `Mod` here, so the package checks
  // with or without it (@ts-ignore, not @ts-expect-error, which fails once it is built)
  // @ts-ignore
  import("../../wasm/quiet_mermaid.js") as Promise<Mod>).then(async m => { await m.default(); return m });

const done = new Map<string, Look>();
const flying = new Map<string, Promise<Look>>();

/** What `source` looks like drawn in `el`'s look a column `width` wide: at once when known. */
export function cached(source: string, el: Element, width: number) { return done.get(key(source, el, width)) }
function key(source: string, el: Element, width: number) { return JSON.stringify([style(el), frameWidth(width), today(), source]) }
const frameWidth = (w: number) => Math.max(1, Math.floor(w / WIDTH_STEP)) * WIDTH_STEP;
/** Today, 00:00 UTC (a gantt chart's today marker): fixed for the day so a note draws the same. */
const today = () => Math.floor(Date.now() / 86_400_000) * 86_400_000;

export function draw(source: string, el: Element, width: number, editor: BlockHost | null): Promise<Look> {
  const st = style(el), frame = { width: frameWidth(width), today: today(), split_emoji: false };
  const k = JSON.stringify([st, frame.width, frame.today, source]);
  const hit = done.get(k); if (hit) return Promise.resolve(hit);
  const f = flying.get(k); if (f) return f;
  const p = load().then(m => {
    const out = JSON.parse(m.diagram(source, JSON.stringify(st), JSON.stringify(frame)) || "{}") as { Ok?: { svg: string; width: number; height: number }; Err?: Failure };
    const look: Look = out.Ok
      ? { t: "ready", d: { url: URL.createObjectURL(new Blob([out.Ok.svg], { type: "image/svg+xml" })), width: out.Ok.width, height: out.Ok.height } }
      : { t: "failed", message: message(out.Err ?? { Error: { syntax: false, line: 0, column: 0, message: "?", snippet: "" } }, editor) };
    return look;
  }, e => ({ t: "failed", message: String(e) }) as Look).then(look => {
    flying.delete(k);
    if (done.size >= MEMORY) for (const old of [...done.keys()].slice(0, MEMORY / 2)) { const l = done.get(old); if (l?.t === "ready") URL.revokeObjectURL(l.d.url); done.delete(old) }
    done.set(k, look);
    return look;
  });
  flying.set(k, p);
  return p;
}

/** Why a source draws nothing: where (line:column), what, and the line with a caret under it. */
function message(f: Failure, ed: BlockHost | null): string {
  if (f === "Empty") return tr(ed, "图表还是空的");
  if (f === "TooMuchText") return tr(ed, "图表文字太多");
  if (f === "NoSize") return tr(ed, "图表没有尺寸");
  if (f === "Unsupported") return tr(ed, "暂不支持这种图表");
  if (f === "NotMermaid") return tr(ed, "不是 Mermaid 图表");
  const { syntax, line, column, message: raw, snippet } = f.Error;
  const what = syntax ? plainSyntax(raw, snippet, column, ed) : raw;
  let m = line > 0 ? `${line}:${column}: ${what}` : what;
  if (snippet) m += "\n" + snippet;
  return m;
}

/** A parser's token talk in plain words: what is missing at the end, or the text it stopped at. */
function plainSyntax(m: string, snippet: string, column: number, ed: BlockHost | null): string {
  let wanted: string, got: string, r: RegExpMatchArray | null;
  if (m.startsWith("Expecting ") && (r = m.slice(10).match(/^(.*), got (.*)$/s))) { wanted = r[1]!; got = r[2]!.replace(/^'+|'+$/g, "") }
  else if (m.startsWith("Expecting token of type ") && (r = m.slice(24).match(/^(.*?) but found (.*)$/s))) { wanted = r[1]!; got = r[2]!.replace(/^`+|`+$/g, "").trim() }
  else if (m.includes("Unrecognized text")) { wanted = ""; got = "" }
  else return m;
  const chars = [...(snippet.split("\n")[0] ?? "")].slice(Math.max(0, column - 1));
  let s = 0; while (s < chars.length && /\s/.test(chars[s]!)) s++;
  let at = "";
  for (let i = 0; s + i < chars.length && i < 16; i++) { const c = chars[s + i]!; if (/\s/.test(c) || (i > 0 && ",;:[](){}\"".includes(c))) break; at += c }
  const ended = ["EOF", "$end", "EOF_IN_STRUCT", "NEWLINE", "NL", "SPACELINE"].includes(got) || (!got && !!wanted) || !at;
  if (ended && wanted.includes("'STRUCT_STOP'")) return tr(ed, "缺少 }");
  if (ended && wanted.includes("'end'")) return tr(ed, "缺少 end");
  if (ended) return tr(ed, "这一行没写完");
  return tr(ed, "看不懂「{}」").replace("{}", at);
}
