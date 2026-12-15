// What the menus offer (src/editor/menus.rs, overlays.rs) and what each does through Ops.
import type { BlockKind } from "@quiet/core";
import type { EditorApi } from "../api";
import { insertFiles } from "../clipboard";

export interface Action { id: string; label: string; icon: string; color: string; keywords?: string; run(api: EditorApi): void }

const turn = (kind: BlockKind["t"], level?: number) => (api: EditorApi) => api.exec({ op: "turnInto", kind, level });
const insert = (docxml: string) => (api: EditorApi) => api.exec({ op: "insertBlocks", docxml });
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
    { id: "table", label: "表格", icon: "table", color: "#2dbeab", keywords: "table biaoge", run: insert(`<table><colgroup><col width="160"/><col width="160"/><col width="160"/></colgroup><tbody>${"<tr><td><p></p></td><td><p></p></td><td><p></p></td></tr>".repeat(3)}</tbody></table>`) },
    { id: "grid", label: "分栏", icon: "columns-2", color: LIST, keywords: "columns grid fenlan", run: insert(`<grid><column width-ratio="0.5"><p></p></column><column width-ratio="0.5"><p></p></column></grid>`) },
    { id: "callout2", label: "高亮块", icon: "callout", color: ORANGE, keywords: "callout gaoliang", run: turn("callout") },
    { id: "equation", label: "公式", icon: "sigma", color: BLUE, keywords: "equation latex math gongshi", run: api => api.exec({ op: "insertInline", object: { t: "equation", latex: "" } }) },
    { id: "datatable", label: "数据库", icon: "doc-table", color: "#2dbeab", keywords: "database datatable shujuku", run: insert(`<datatable/>`) },
    { id: "board", label: "画板", icon: "board", color: GREEN, keywords: "board whiteboard huaban", run: insert(`<whiteboard type="excalidraw" height="360">{"elements":[]}</whiteboard>`) },
    { id: "button", label: "按钮", icon: "button", color: BLUE, keywords: "button anniu", run: api => api.exec({ op: "insertInline", object: { t: "button", text: "按钮", action: "OpenLink", src: "", color: "blue" } }) },
  ] },
  { title: "团队协作", items: [
    { id: "reminder", label: "日期提醒", icon: "alarm-clock", color: ORANGE, keywords: "reminder date tixing", run: api => { const d = new Date(); d.setHours(9, 0, 0, 0); d.setDate(d.getDate() + 1); api.exec({ op: "insertInline", object: { t: "reminder", expire: d.getTime(), notify: d.getTime(), shouldNotify: true, wholeDay: false } }) } },
  ] },
  { title: "小应用", items: [
    { id: "countdown", label: "倒计时", icon: "timer", color: ORANGE, keywords: "countdown timer daojishi", run: insert(`<countdown/>`) },
  ] },
];

export const ALIGNS = [
  { id: "left", label: "左对齐", icon: "align-left" },
  { id: "center", label: "居中对齐", icon: "align-center" },
  { id: "right", label: "右对齐", icon: "align-right" },
  { id: "justify", label: "两端对齐", icon: "align-justify" },
] as const;

export const HUES = ["gray", "red", "orange", "yellow", "green", "blue", "purple"] as const;
