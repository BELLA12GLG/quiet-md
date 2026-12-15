// What the menus offer (src/editor/menus.rs, overlays.rs) and what each does through Ops.
import type { BlockKind } from "@quiet/core";
import { TITLE } from "@quiet/core";
import type { EditorApi } from "../api";
import { insertFiles } from "../clipboard";

export interface Action {
  id: string; label: string; icon: string; color: string; keywords?: string; run(api: EditorApi): void;
  /** 表格 and 分栏: the size picker beside the row (overlays.rs size_picker), rows × cols */
  sized?: { rows: number; cols: number; def: [number, number]; title: string; run(api: EditorApi, rows: number, cols: number): void };
}

const turn = (kind: BlockKind["t"], level?: number) => (api: EditorApi) => api.exec({ op: "turnInto", kind, level });
const TEXT_KINDS = new Set(["text", "heading", "bullet", "ordered", "todo", "code"]);
/** Blocks in at the caret; one that ends on an object (a countdown, a board, a 数据库) leaves the caret
 *  in the text line after it, made when there is none (core.rs ensure_paragraph_after, as the desktop's
 *  run_slash does). */
const insert = (docxml: string) => (api: EditorApi) => {
  if (!/<(countdown|whiteboard|datatable)\b[^>]*\/?>(?:[^<]*<\/\1>)?$/.test(docxml)) { api.exec({ op: "insertBlocks", docxml }); return }
  api.exec({ op: "insertBlocks", docxml: docxml + "<p></p>" });
  const p = api.session.selection().head;
  if (p.block === TITLE) return;
  const us = api.session.units(), next = us[us.indexOf(p.block) + 1];
  if (next != null && TEXT_KINDS.has(api.session.block(next).kind.t) && api.parentOf(next) === api.parentOf(p.block)) {
    api.exec({ op: "deleteBlock", block: p.block });
    api.caretTo({ block: next, offset: 0 });
  }
};
const BLUE = "#336df4", LIST = "#5b65f5", GREEN = "#35bd4b", ORANGE = "#ff811a";

/** The block-type dropdown and the handle menu's turn-into grid (menus.rs:357-369). */
export const TURN_INTO: Action[] = [
  { id: "text", label: "正文", icon: "type", color: BLUE, keywords: "text p zhengwen", run: turn("text") },
  ...[1, 2, 3, 4, 5].map(l => ({ id: `h${l}`, label: ["一", "二", "三", "四", "五"][l - 1] + "级标题", icon: `heading-${l}`, color: BLUE, keywords: `h${l} heading biaoti`, run: turn("heading", l) })),
  { id: "ordered", label: "有序列表", icon: "list-ordered", color: LIST, keywords: "ol ordered number youxu", run: turn("ordered") },
  { id: "bullet", label: "无序列表", icon: "list", color: LIST, keywords: "ul bullet list wuxu", run: turn("bullet") },
  { id: "todo", label: "任务", icon: "list-todo", color: LIST, keywords: "todo task checkbox renwu", run: turn("todo") },
  { id: "code", label: "代码块", icon: "code", color: GREEN, keywords: "code pre daima", run: turn("code") },
  { id: "quote", label: "引用", icon: "quote", color: BLUE, keywords: "quote blockquote yinyong", run: turn("quote") },
  { id: "callout", label: "高亮块", icon: "callout", color: ORANGE, keywords: "callout gaoliang", run: turn("callout") },
];

export const pickFiles = (accept: string) => (api: EditorApi) => {
  const i = document.createElement("input");
  i.type = "file"; i.accept = accept; i.multiple = true;
  i.onchange = () => { if (i.files?.length) void insertFiles(api, Array.from(i.files)) };
  i.click();
};

/** The slash menu (menus.rs:49-187): 基础 as an icon grid, then lists. */
export const SLASH_BASIC: Action[] = [
  ...TURN_INTO.filter(a => a.id !== "callout" || true).slice(0, 12),
  { id: "divider", label: "分隔线", icon: "divider", color: ORANGE, keywords: "hr divider line fengexian", run: insert("<hr/>") },
  { id: "link", label: "链接", icon: "link", color: BLUE, keywords: "link url lianjie", run: api => api.root()?.dispatchEvent(new CustomEvent("q-open-link")) },
];
export const SLASH_GROUPS: { title: string; items: Action[] }[] = [
  { title: "常用", items: [
    { id: "todo2", label: "任务", icon: "list-todo", color: LIST, keywords: "todo task renwu", run: turn("todo") },
    { id: "image", label: "图片", icon: "image", color: "#ffc60a", keywords: "image picture tupian", run: pickFiles("image/*") },
    { id: "file", label: "视频或文件", icon: "paperclip", color: "#1295ca", keywords: "file video attachment wenjian", run: pickFiles("*/*") },
    { id: "table", label: "表格", icon: "table", color: "#2dbeab", keywords: "table biaoge", run: api => insertTableOf(api, 3, 3),
      sized: { rows: 9, cols: 9, def: [0, 0], title: "插入支持富文本的表格", run: (api, r, c) => insertTableOf(api, r, c) } },
    { id: "grid", label: "分栏", icon: "columns-2", color: LIST, keywords: "columns grid fenlan", run: api => insert(gridXml(2))(api),
      sized: { rows: 1, cols: 5, def: [1, 1], title: "选择栏数", run: (api, _r, c) => insert(gridXml(c))(api) } },
    { id: "callout2", label: "高亮块", icon: "callout", color: ORANGE, keywords: "callout gaoliang", run: turn("callout") },
    { id: "equation", label: "公式", icon: "sigma", color: BLUE, keywords: "equation latex math gongshi", run: api => { api.exec({ op: "insertInline", object: { t: "equation", latex: "" } }); openObjectBeforeCaret(api) } },
    { id: "datatable", label: "数据库", icon: "doc-table", color: "#2dbeab", keywords: "database datatable shujuku", run: api => void api.newDataTable?.().then(src => { if (src) insert(`<datatable src="${src.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}"/>`)(api) }) },
    { id: "board", label: "画板", icon: "board", color: GREEN, keywords: "board whiteboard huaban", run: insert(`<whiteboard type="excalidraw" height="360">{"elements":[]}</whiteboard>`) },
    { id: "button", label: "按钮", icon: "button", color: BLUE, keywords: "button anniu", run: api => api.exec({ op: "insertInline", object: { t: "button", text: "按钮", action: "OpenLink", src: "", color: "blue" } }) },
  ] },
  { title: "团队协作", items: [
    { id: "reminder", label: "日期提醒", icon: "alarm-clock", color: ORANGE, keywords: "reminder date tixing", run: insertReminder },
  ] },
  { title: "小应用", items: [
    { id: "countdown", label: "倒计时", icon: "timer", color: ORANGE, keywords: "countdown timer daojishi", run: insert(`<countdown/>`) },
  ] },
];

/** What a Markdown file can't hold (menus.rs markdown_ok): files, columns, 高亮块, buttons, reminders,
 *  countdowns, boards and data tables. */
const MD_NO = new Set(["file", "grid", "callout", "callout2", "button", "reminder", "countdown", "board", "datatable"]);
export const mdOk = (api: { markdown?: boolean }, a: Action) => !api.markdown || !MD_NO.has(a.id);

export const ALIGNS = [
  { id: "left", label: "左对齐", icon: "align-left" },
  { id: "center", label: "居中对齐", icon: "align-center" },
  { id: "right", label: "右对齐", icon: "align-right" },
  { id: "justify", label: "两端对齐", icon: "align-justify" },
] as const;

export const HUES = ["gray", "red", "orange", "yellow", "green", "blue", "purple"] as const;

/** ⌘⌥W and /日期提醒 (reminder.rs insert_new_reminder): tomorrow at this half hour (default_reminder,
 *  in local time), its editor opened under it. */
export function insertReminder(api: EditorApi) {
  const SLOT = 30 * 60_000, now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  const expire = tomorrow + Math.floor((now.getTime() - day) / SLOT) * SLOT;
  api.exec({ op: "insertInline", object: { t: "reminder", expire, notify: expire, shouldNotify: true, wholeDay: false } });
  openObjectBeforeCaret(api);
}

/** An inline object just put in opens its editor (the desktop's open_reminder, open_equation_editor):
 *  a click on the object right before the caret, once drawn. */
function openObjectBeforeCaret(api: EditorApi) {
  requestAnimationFrame(() => {
    const h = api.session.selection().head;
    const at = api.root()?.querySelector(`[data-block="${h.block}"]`);
    const chips = at ? [...at.querySelectorAll<HTMLElement>(".q-obj")] : [];
    const r = document.createRange();
    const caret = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null;
    const before = caret ? chips.filter(c => { r.selectNode(c); return r.compareBoundaryPoints(Range.END_TO_START, caret) <= 0 }) : chips;
    before.at(-1)?.querySelector<HTMLElement>("[role=button]")?.click();
  });
}

const tableXml = (r: number, c: number) => `<table><colgroup>${'<col width="100"/>'.repeat(c)}</colgroup><tbody>${`<tr>${"<td><p></p></td>".repeat(c)}</tr>`.repeat(r)}</tbody></table>`;
const gridXml = (n: number) => `<grid>${`<column width-ratio="${+(1 / n).toFixed(4)}"><p></p></column>`.repeat(n)}</grid>`;

/** ⌘⌥A (view.rs on_insert_table): the 表格 the slash menu inserts, 3 × 3. */
export const insertTable = (api: EditorApi) => insertTableOf(api, 3, 3);

/** view.rs insert_table: columns 100 wide, a text line after it (ensure_paragraph_after), the caret in
 *  its first cell. */
function insertTableOf(api: EditorApi, rows: number, cols: number) {
  const before = new Set(api.session.units());
  api.group(() => {
    // the table and a line after it; that line goes again when a text line already follows
    api.exec({ op: "insertBlocks", docxml: `${tableXml(rows, cols)}<p></p>` });
    const us = api.session.units(), fresh = us.filter(u => !before.has(u));
    const after = fresh.at(-1), next = after == null ? undefined : us[us.indexOf(after) + 1];
    if (after != null && next != null && TEXT_KINDS.has(api.session.block(next).kind.t) && api.parentOf(next) === api.parentOf(after)) api.exec({ op: "deleteBlock", block: after });
    if (fresh[0] != null) api.caretTo({ block: fresh[0], offset: 0 });
  });
}
