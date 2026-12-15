// A page as lines of plain text, and what the pages around the editor read from it: 文档信息's counts,
// 版本历史's comparison, 资源's pictures and files, 评论's threads.
import { getLang } from "@quiet/ui/i18n";
import type { BlockId, DocSession, Engine, RenderBlock } from "@quiet/core";

export interface Line { id: BlockId; text: string; kind: string; depth: number }

export function lines(s: DocSession): Line[] {
  const out: Line[] = [];
  const walk = (ids: BlockId[], depth: number) => {
    for (const id of ids) {
      const b: RenderBlock = s.block(id);
      const k = b.kind;
      if (k.t === "table") { for (const row of k.rows) out.push({ id, depth, kind: "table", text: row.map((c) => c.blocks.map((x) => s.block(x).spans.map((sp) => sp.text).join("")).join(" ")).join(" | ") }); }
      else if (k.t === "image") out.push({ id, depth, kind: "image", text: k.caption ?? "" });
      else if (k.t === "file") out.push({ id, depth, kind: "file", text: k.file.name ?? "" });
      else if (k.t !== "grid" && k.t !== "column" && k.t !== "divider") out.push({ id, depth, kind: k.t, text: b.spans.map((sp) => sp.marks.inline ? "" : sp.text).join("") });
      walk(b.children, depth + 1);
    }
  };
  walk(s.roots(), 0);
  return out;
}

export function textOf(engine: Engine, bytes: Uint8Array, kind: "xml" | "md"): { title: string; lines: Line[] } {
  const s = engine.open(bytes, kind, "");
  try { return { title: s.title().map((x) => x.text).join(""), lines: lines(s) }; }
  finally { s.dispose(); }
}

/** 总字数 the way the desktop counts: each CJK character a word, other runs of letters and digits one each. */
export function counts(text: string) {
  const cjk = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0;
  const latin = text.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ").match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)?.length ?? 0;
  return { words: cjk + latin, chars: [...text.replace(/\s/g, "")].length };
}

export type Op = { t: "same" | "add" | "del"; text: string };
/** A line diff (LCS), old → new. */
export function diff(a: string[], b: string[]): Op[] {
  const n = a.length, m = b.length;
  if (n * m > 4_000_000) return [...a.map((text) => ({ t: "del" as const, text })), ...b.map((text) => ({ t: "add" as const, text }))];
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  const out: Op[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push({ t: "same", text: a[i]! }); i++; j++; }
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) out.push({ t: "del", text: a[i++]! });
    else out.push({ t: "add", text: b[j++]! });
  }
  while (i < n) out.push({ t: "del", text: a[i++]! });
  while (j < m) out.push({ t: "add", text: b[j++]! });
  return out;
}

/** The pictures and files a page holds. */
export function assets(s: DocSession): { src: string; name: string; image: boolean; block: BlockId }[] {
  const out: { src: string; name: string; image: boolean; block: BlockId }[] = [];
  const walk = (ids: BlockId[]) => {
    for (const id of ids) {
      const b = s.block(id), k = b.kind;
      if (k.t === "image" && k.src) out.push({ src: k.src, name: k.caption || k.src.split("/").pop()!, image: true, block: id });
      if (k.t === "file") out.push({ src: k.file.src ?? "", name: k.file.name ?? "", image: false, block: id });
      if (k.t === "table") for (const r of k.rows) for (const c of r) walk(c.blocks);
      walk(b.children);
    }
  };
  walk(s.roots());
  return out;
}

/** A library time as JS milliseconds: the library keeps seconds (`Entry.modified`, `created`, trash's `deleted`), JS dates count ms. */
export const ms = (t: number) => t > 0 && t < 1e11 ? t * 1000 : t;
/** The locale dates are written in: the interface's language, not the browser's. */
export const loc = () => ({ zh: "zh-CN", "zh-Hant": "zh-TW", ja: "ja-JP", ko: "ko-KR" } as Record<string, string>)[getLang()] ?? getLang();
