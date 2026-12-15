// ⌥⇧M / ⌥⇧N: a JSON value's whitespace rewritten, pretty (two spaces) or compact, by the engine's
// `formatJson` (editor::Core format_json_selection, crates/core editor/json.rs): the selection's JSON —
// across paragraphs, within a table cell or one code block — or, with the caret in a code block, the
// whole block (the caret left at its start: a selected block would raise the format bar). One undo
// step. What went wrong is said as the desktop's toasts (src/editor/view.rs format_json).
import type { EditorApi } from "./api";

/** The key: always taken (the desktop's is). */
export function formatJsonSelection(api: EditorApi, pretty: boolean): boolean {
  if (api.readOnly) return true;
  const r = api.exec({ op: "formatJson", format: pretty ? "pretty" : "compact" }).json;
  const t = api.t, say = (m: string, kind: "error" | "info") => api.toast?.(m, kind);
  if (!r || r.ok) return true;
  if (r.error === "syntax") say((r.whole ? t("JSON 格式有误（第 {} 行，第 {} 列）") : t("JSON 格式有误（选区内第 {} 行，第 {} 列）"))
    .replace("{}", String(r.line)).replace("{}", String(Math.max(1, r.column))), "error");
  else if (r.error === "selection") say(t("请选中正文或同一代码块中的纯文本 JSON"), "info");
  else say(t("格式化后的 JSON 缩进过多"), "error");
  return true;
}
