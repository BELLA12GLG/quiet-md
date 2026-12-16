// 外观's font lists (settings.rs font_row). The desktop lists every family the system has; a page may
// not read them without asking (queryLocalFonts is a permission prompt, and Chromium's alone), so
// here a list of the families the three systems and the common CJK and code faces bring, shown
// only when this machine draws them: a family is installed if text set in it, with each of three
// generic fallbacks behind, measures differently from the fallback alone.

const SANS = [
  "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Noto Sans CJK SC", "Source Han Sans SC", "HarmonyOS Sans SC", "MiSans",
  "SF Pro Text", "Helvetica Neue", "Helvetica", "Arial", "Segoe UI", "Inter", "Roboto", "Noto Sans", "Ubuntu", "Avenir Next", "Lato", "Open Sans",
];
const SERIF = [
  "Songti SC", "STSong", "SimSun", "Noto Serif SC", "Noto Serif CJK SC", "Source Han Serif SC", "Kaiti SC", "STKaiti", "KaiTi", "LXGW WenKai",
  "New York", "Georgia", "Times New Roman", "Palatino", "Charter", "Iowan Old Style", "Baskerville", "Noto Serif", "Merriweather",
];
const MONO = [
  "SF Mono", "Menlo", "Monaco", "Consolas", "Cascadia Code", "Cascadia Mono", "JetBrains Mono", "Fira Code", "Source Code Pro", "IBM Plex Mono",
  "Roboto Mono", "Ubuntu Mono", "DejaVu Sans Mono", "Noto Sans Mono", "Courier New", "Sarasa Mono SC", "Maple Mono",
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

/** The families to offer: 界面 and 文档 every text face, 代码 the monospace ones first. */
export function families(kind: "ui" | "doc" | "code"): string[] {
  const list = kind === "code" ? [...MONO] : kind === "ui" ? [...SANS] : [...SANS, ...SERIF, ...MONO];
  return list.filter(installed).sort((a, b) => a.localeCompare(b));
}

/** A CSS font-family with `family` first, then what stood before. */
export const stack = (family: string, fallback: string) => family ? `"${family.replace(/"/g, "")}", ${fallback}` : fallback;
