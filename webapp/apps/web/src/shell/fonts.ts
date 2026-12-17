// 外观's font lists (settings.rs font_row). The desktop lists every family the system has; a page may
// not read them without asking (queryLocalFonts is a permission prompt, and Chromium's alone), so
// here a list of the families the three systems and the common CJK and code faces bring, shown
// only when this machine draws them: a family is installed if text set in it, with each of three
// generic fallbacks behind, measures differently from the fallback alone.

/** What a family is (font_classes.rs Class), the classes 外观's list groups by. */
export type FontClass = "hei" | "song" | "kai" | "yuan" | "mono" | "latinSerif" | "latinSans" | "other";
/** sc / tc: simplified / traditional Chinese first; ja, ko, ar: another language's face; sym: symbols. */
type Script = "sc" | "tc" | "ja" | "ko" | "ar" | "sym" | "";
export interface FontInfo { family: string; cls: FontClass; script: Script; zh?: string; py?: string }

// family, class, script, its Chinese name and that name's pinyin (syllables by spaces) for 拼音 search
const F = (family: string, cls: FontClass, script: Script = "", zh?: string, py?: string): FontInfo => ({ family, cls, script, zh, py });
/** The families offered, in each class most used first (font_classes::known_rank). */
const KNOWN: FontInfo[] = [
  F("PingFang SC", "hei", "sc", "苹方", "ping fang"), F("Hiragino Sans GB", "hei", "sc", "冬青黑体", "dong qing hei ti"), F("Microsoft YaHei", "hei", "sc", "微软雅黑", "wei ruan ya hei"),
  F("Noto Sans SC", "hei", "sc", "思源黑体", "si yuan hei ti"), F("Noto Sans CJK SC", "hei", "sc", "思源黑体", "si yuan hei ti"), F("Source Han Sans SC", "hei", "sc", "思源黑体", "si yuan hei ti"),
  F("HarmonyOS Sans SC", "hei", "sc", "鸿蒙黑体", "hong meng hei ti"), F("MiSans", "hei", "sc"), F("Lantinghei SC", "hei", "sc", "兰亭黑", "lan ting hei"),
  F("Heiti SC", "hei", "sc", "黑体-简", "hei ti"), F("STHeiti", "hei", "sc", "华文黑体", "hua wen hei ti"), F("SimHei", "hei", "sc", "黑体", "hei ti"),
  F("PingFang TC", "hei", "tc", "苹方-繁", "ping fang"), F("Microsoft JhengHei", "hei", "tc", "微软正黑体", "wei ruan zheng hei ti"),
  F("Songti SC", "song", "sc", "宋体-简", "song ti"), F("STSong", "song", "sc", "华文宋体", "hua wen song ti"), F("SimSun", "song", "sc", "宋体", "song ti"),
  F("Noto Serif SC", "song", "sc", "思源宋体", "si yuan song ti"), F("Noto Serif CJK SC", "song", "sc", "思源宋体", "si yuan song ti"), F("Source Han Serif SC", "song", "sc", "思源宋体", "si yuan song ti"),
  F("FangSong", "song", "sc", "仿宋", "fang song"), F("STFangsong", "song", "sc", "华文仿宋", "hua wen fang song"), F("Songti TC", "song", "tc", "宋体-繁", "song ti"),
  F("Kaiti SC", "kai", "sc", "楷体-简", "kai ti"), F("STKaiti", "kai", "sc", "华文楷体", "hua wen kai ti"), F("KaiTi", "kai", "sc", "楷体", "kai ti"),
  F("LXGW WenKai", "kai", "sc", "霞鹜文楷", "xia wu wen kai"), F("Xingkai SC", "kai", "sc", "行楷-简", "xing kai"), F("Hannotate SC", "kai", "sc", "手札体-简", "shou zha ti"), F("Wawati SC", "kai", "sc", "娃娃体-简", "wa wa ti"),
  F("Yuanti SC", "yuan", "sc", "圆体-简", "yuan ti"),
  F("SF Mono", "mono"), F("Menlo", "mono"), F("Monaco", "mono"), F("Consolas", "mono"), F("Cascadia Code", "mono"), F("Cascadia Mono", "mono"), F("JetBrains Mono", "mono"),
  F("Fira Code", "mono"), F("Source Code Pro", "mono"), F("IBM Plex Mono", "mono"), F("Roboto Mono", "mono"), F("Ubuntu Mono", "mono"), F("DejaVu Sans Mono", "mono"),
  F("Noto Sans Mono", "mono"), F("Courier New", "mono"), F("Sarasa Mono SC", "mono", "sc", "更纱黑体", "geng sha hei ti"), F("Maple Mono", "mono"),
  F("New York", "latinSerif"), F("Georgia", "latinSerif"), F("Times New Roman", "latinSerif"), F("Palatino", "latinSerif"), F("Charter", "latinSerif"), F("Iowan Old Style", "latinSerif"),
  F("Baskerville", "latinSerif"), F("Hoefler Text", "latinSerif"), F("Didot", "latinSerif"), F("Cambria", "latinSerif"), F("Garamond", "latinSerif"), F("Noto Serif", "latinSerif"), F("Merriweather", "latinSerif"),
  F("SF Pro Text", "latinSans"), F("Helvetica Neue", "latinSans"), F("Helvetica", "latinSans"), F("Arial", "latinSans"), F("Segoe UI", "latinSans"), F("Inter", "latinSans"), F("Roboto", "latinSans"),
  F("Noto Sans", "latinSans"), F("Ubuntu", "latinSans"), F("Avenir Next", "latinSans"), F("Lato", "latinSans"), F("Open Sans", "latinSans"), F("Verdana", "latinSans"), F("Tahoma", "latinSans"),
  F("Calibri", "latinSans"), F("Gill Sans", "latinSans"), F("Futura", "latinSans"), F("Optima", "latinSans"),
  F("Hiragino Sans", "hei", "ja"), F("Hiragino Mincho ProN", "song", "ja"), F("Yu Gothic", "hei", "ja"), F("Meiryo", "hei", "ja"),
  F("Apple SD Gothic Neo", "hei", "ko"), F("Malgun Gothic", "hei", "ko"), F("Geeza Pro", "other", "ar"), F("Noto Naskh Arabic", "other", "ar"),
  F("Apple Symbols", "other", "sym"), F("Symbol", "other", "sym"), F("Zapf Dingbats", "other", "sym"), F("Wingdings", "other", "sym"), F("Webdings", "other", "sym"),
];

const BASES = ["monospace", "sans-serif", "serif"] as const;
const SAMPLE = "mmmmmmmmmmlli 永和九年 Quiet 0123";
let ctx: CanvasRenderingContext2D | null | undefined;

function width(font: string): number {
  if (ctx === undefined) ctx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!ctx) return 0;
  ctx.font = `72px ${font}`;
  return ctx.measureText(SAMPLE).width;
}

const seen = new Map<string, boolean>();
/** Whether this machine draws `family`. */
export function installed(family: string): boolean {
  let on = seen.get(family);
  if (on === undefined) {
    on = BASES.some((b) => width(`"${family}", ${b}`) !== width(b));
    seen.set(family, on);
  }
  return on;
}

/** Which list: 界面字体, 文档字体, 代码字体 or 第二字体 (settings.rs FontTarget). */
export type FontKind = "ui" | "doc" | "code" | "fallback";

/** The families to offer: 界面 and 文档 every text face, 代码 the monospace ones first. */
export function families(kind: FontKind): string[] {
  return KNOWN.filter((f) => (kind !== "code" || f.cls === "mono") && installed(f.family)).map((f) => f.family).sort((a, b) => a.localeCompare(b));
}

const CLASS_LABEL: Record<FontClass, [string, string]> = { hei: ["黑体", "Chinese sans"], song: ["宋体", "Chinese serif"], kai: ["楷体·手写", "Kai & handwriting"], yuan: ["圆体", "Rounded"],
  mono: ["等宽", "Monospace"], latinSerif: ["西文衬线", "Serif"], latinSans: ["西文无衬线", "Sans serif"], other: ["其他", "Other"] };
/** A class's heading (font_classes.rs Class::label), in Chinese and English. */
export const classLabel = (c: FontClass): [string, string] => CLASS_LABEL[c];

/** What `family` is: from the list, else a guess by its name (font_classes::guess). */
export function fontInfo(family: string): FontInfo {
  const k = KNOWN.find((f) => f.family.toLowerCase() === family.toLowerCase());
  if (k) return k;
  const n = family.toLowerCase();
  return F(family, /mono|code|courier/.test(n) ? "mono" : /serif|times|garamond|mincho/.test(n) && !/sans/.test(n) ? "latinSerif" : "latinSans");
}

/** settings.rs class_order: a CJK interface's Chinese classes first, else the Latin ones. */
function classOrder(lang: string): FontClass[] {
  return ["zh", "zh-TW", "ja", "ko"].includes(lang) ? ["hei", "song", "kai", "yuan", "mono", "latinSans", "latinSerif", "other"] : ["latinSans", "latinSerif", "mono", "hei", "song", "kai", "yuan", "other"];
}
/** settings.rs folded: symbols, and another language's faces, under 其他语言和符号. */
const folded = (i: FontInfo, lang: string) => i.script === "sym" || ((i.script === "ja" || i.script === "ko" || i.script === "ar") && i.script !== lang);
/** settings.rs rank: within a class, what suits the interface language first. */
function rank(i: FontInfo, lang: string): number {
  if (lang === "zh") return i.script === "sc" ? 0 : i.script === "tc" ? 1 : 2;
  if (lang === "zh-TW") return i.script === "tc" ? 0 : 1;
  if (lang === "ja" || lang === "ko") return i.script === lang ? 0 : 1;
  return i.cls === "latinSans" || i.cls === "latinSerif" || i.cls === "mono" ? 0 : 1;
}

/** Whether `term` finds `i`: its family, its Chinese name, or that name's pinyin whole or by initials
 *  (fdl_core::spell::matches: "siyuan", "syht"). */
export function fontMatches(i: FontInfo, term: string): boolean {
  const q = term.trim().toLowerCase().replace(/\s+/g, "");
  if (!q) return true;
  if (i.family.toLowerCase().replace(/\s+/g, "").includes(q) || i.zh?.includes(q)) return true;
  if (!i.py) return false;
  const syl = i.py.split(" ");
  return syl.join("").includes(q) || syl.map((x) => x[0]).join("").startsWith(q);
}

/** One row of the list (settings.rs Choice): the reset, a heading, a family, or 其他语言和符号 folded. */
export type FontChoice = { t: "reset" } | { t: "head"; label: [string, string] } | { t: "font"; info: FontInfo; flat: boolean } | { t: "others"; n: number; open: boolean };

/** settings.rs arrange: with no search, the reset, 收藏, 最近使用 (5 at most), then a heading per class in
 *  the interface language's order (代码字体: 等宽 first), then 其他语言和符号 folded; a search, every match flat. */
export function fontChoices(term: string, kind: FontKind, favorites: string[], recent: string[], lang: string, others: boolean): FontChoice[] {
  const all = KNOWN.filter((f) => installed(f.family));
  const order = classOrder(lang);
  if (kind === "code") { order.splice(order.indexOf("mono"), 1); order.unshift("mono"); }
  const key = (i: FontInfo) => [order.indexOf(i.cls), rank(i, lang), KNOWN.indexOf(i)];
  const cmp = (a: FontInfo, b: FontInfo) => { const x = key(a), y = key(b); return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!; };
  if (term.trim()) return all.filter((i) => fontMatches(i, term)).sort(cmp).map((info) => ({ t: "font", info, flat: true }));
  const list: FontChoice[] = [{ t: "reset" }];
  const find = (f: string) => all.find((i) => i.family.toLowerCase() === f.toLowerCase());
  for (const [label, picks] of [[["收藏", "Favorites"], favorites], [["最近使用", "Recent"], recent]] as [[string, string], string[]][]) {
    const rows = picks.map(find).filter((i): i is FontInfo => !!i).slice(0, 5);
    if (!rows.length) continue;
    list.push({ t: "head", label });
    for (const info of rows) list.push({ t: "font", info, flat: true });
  }
  const shown = all.filter((i) => !folded(i, lang)).sort(cmp), hidden = all.filter((i) => folded(i, lang)).sort((a, b) => a.family.localeCompare(b.family));
  let cls: FontClass | null = null;
  for (const info of shown) {
    if (info.cls !== cls) { list.push({ t: "head", label: classLabel(info.cls) }); cls = info.cls; }
    list.push({ t: "font", info, flat: false });
  }
  if (hidden.length) {
    list.push({ t: "others", n: hidden.length, open: others });
    if (others) for (const info of hidden) list.push({ t: "font", info, flat: true });
  }
  return list;
}

/** settings.rs font_sample: a row's sample, in the interface language. */
export function fontSample(lang: string): string {
  return lang === "zh" || lang === "zh-TW" ? "永和九年 The quick brown fox" : lang === "ja" ? "いろはにほへと The quick brown fox" : lang === "ko" ? "다람쥐 헌 쳇바퀴 The quick brown fox" : lang === "ar" ? "أبجد هوز The quick brown fox" : "The quick brown fox jumps";
}

/** A CSS font-family with `family` first, then what stood before. */
export const stack = (family: string, fallback: string) => family ? `"${family.replace(/"/g, "")}", ${fallback}` : fallback;
