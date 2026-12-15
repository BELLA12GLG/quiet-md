// ⌥⇧M / ⌥⇧N: a JSON value's whitespace rewritten, pretty (two spaces) or compact: crates/core
// editor/json.rs, the same pass (checked first, then only whitespace outside strings changes, so
// duplicate keys, numbers and escapes stay as typed). Here for a code block or a selection within one
// block; across paragraphs the desktop's format_json_selection wants a web-core op (not yet there).
import type { EditorApi } from "./api";
import { TITLE } from "@quiet/core";

export type JsonError = { line: number; column: number } | "large";

export function formatJson(source: string, pretty: boolean): string | JsonError {
  try { JSON.parse(source) } catch (e) { return where(source, String((e as Error).message)) }
  let out = "", previous = "", inString = false, escaped = false, depth = 0, indentBytes = 0;
  for (const ch of source) {
    if (inString) {
      out += ch;
      if (!escaped && ch === '"') inString = false;
      escaped = !escaped && ch === "\\";
      continue;
    }
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") continue;
    if (pretty) {
      const closing = ch === "}" || ch === "]";
      if (closing) depth--;
      // a break after an opener or before a closer, except for an empty pair
      const afterOpen = previous === "{" || previous === "[";
      if (afterOpen !== closing || previous === ",") {
        const indent = 2 * depth;
        indentBytes += indent;
        if (indentBytes > 8 * 1024 * 1024) return "large";
        out += "\n" + " ".repeat(indent);
      } else if (previous === ":") out += " ";
      if (ch === "{" || ch === "[") depth++;
    }
    out += ch;
    inString = ch === '"';
    previous = ch;
  }
  return out;
}

/** Where JSON.parse stopped, as serde_json reports it: line and column, from 1. Engines say it
 *  differently ("at position 12", "line 2 column 3"); without either, the end. */
function where(src: string, msg: string): JsonError {
  const lc = /line (\d+) column (\d+)/.exec(msg);
  if (lc) return { line: +lc[1]!, column: Math.max(1, +lc[2]!) };
  const pos = /position (\d+)/.exec(msg);
  const at = pos ? +pos[1]! : src.length;
  const before = src.slice(0, at), line = before.split("\n").length;
  return { line, column: Math.max(1, at - before.lastIndexOf("\n")) };
}

/** The key: the selection's JSON (the whole code block when the caret is in one) rewritten as one undo
 *  step; a whole block isn't left selected (that would raise the format bar): the caret at its start.
 *  True when the key was taken. */
export function formatJsonSelection(api: EditorApi, pretty: boolean): boolean {
  const s = api.session, sel = s.selection();
  const t = api.t;
  const say = (m: string, kind: "error" | "info") => api.toast?.(m, kind);
  if (sel.anchor.block !== sel.head.block || sel.head.block === TITLE) { say(t("请选中正文或同一代码块中的纯文本 JSON"), "info"); return true }
  const b = s.block(sel.head.block);
  const text = b.spans.map(x => x.text).join("");
  const whole = sel.anchor.offset === sel.head.offset;
  if (whole && b.kind.t !== "code") return false;
  let [from, to] = whole ? [0, text.length] : [Math.min(sel.anchor.offset, sel.head.offset), Math.max(sel.anchor.offset, sel.head.offset)];
  const src = text.slice(from, to);
  // plain text only: no inline objects (the core's json_source)
  if (!src || src.includes("￼")) { say(t("请选中正文或同一代码块中的纯文本 JSON"), "info"); return true }
  const r = formatJson(src, pretty);
  if (r === "large") { say(t("格式化后的 JSON 缩进过多"), "error"); return true }
  if (typeof r !== "string") {
    say((whole ? t("JSON 格式有误（第 {} 行，第 {} 列）") : t("JSON 格式有误（选区内第 {} 行，第 {} 列）")).replace("{}", String(r.line)).replace("{}", String(r.column)), "error");
    return true;
  }
  if (r === src) return true;
  const backward = sel.head.offset < sel.anchor.offset;
  api.group(() => {
    api.exec({ op: "breakCoalescing" });
    api.exec({ op: "replaceInBlock", block: b.id, from, to, text: r });
    const start = { block: b.id, offset: from }, end = { block: b.id, offset: from + r.length };
    api.exec({ op: "select", selection: whole ? { anchor: start, head: start } : backward ? { anchor: end, head: start } : { anchor: start, head: end } , extra: null });
  });
  return true;
}
