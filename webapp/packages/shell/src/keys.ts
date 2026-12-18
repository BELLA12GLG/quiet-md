// The shell's shortcuts (设置 › 快捷键, the desktop's keymap as its web build binds it): 新建文档 ⌥⌘N where the
// browser keeps ⌘N (shortcuts.rs NEW_DOC), ⌘\ beside ⌥⌘B for the sidebar (app.rs bind_keys), ⇧⌘D for dark
// (the web is no macOS target), ⌃⇧↩ for 专注模式 (focus.rs KEY), ⌘= ⌘- ⌘0 the text's size (zoom.rs); the
// splits have no key (the 窗口 menu's). The tabs' ⌥ keys are the web's own (tabs.rs binds none there).
// A binding is written the desktop's way, "alt-cmd-b"; `match` reads a KeyboardEvent against it.
import { t } from "@quiet/ui/i18n";
import { EDITOR_SHORTCUTS } from "@quiet/editor";
import type { Prefs } from "./prefs";

export type Action = "new" | "settings" | "sidebar" | "reveal" | "search" | "look" | "newTab" | "closeTab" | "reopen" | "nextTab" | "prevTab"
  | "back" | "forward" | "splitRight" | "splitDown" | "tab1" | "tabLast" | "fullWidth" | "copyMd" | "up"
  | "shortcuts" | "read" | "edit" | "focus" | "newFolder" | "zoomIn" | "zoomOut" | "zoomReset";

/** `also`: the action's other keys (⌘\ beside ⌥⌘B), not shown and not changed in 设置. */
export interface Shortcut { id: Action; label: string; keys: string; also?: string[] }

export const macKeys = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const mac = macKeys;

export function SHORTCUTS(): { title: string; rows: Shortcut[] }[] {
  return [
    { title: t("应用与窗口", "App & Window"), rows: [
      { id: "new", label: t("新建文档", "New Document"), keys: "alt-cmd-n" },
      // local_folders.rs: the web's OpenFolder is 新建文件夹, named in a dialog
      { id: "newFolder", label: t("新建文件夹", "New Folder"), keys: "shift-cmd-o" },
      { id: "settings", label: t("打开设置", "Open Settings"), keys: "cmd-," },
      { id: "sidebar", label: t("展开 / 收起侧栏", "Show / Hide Sidebar"), keys: "alt-cmd-b", also: ["cmd-\\"] },
      { id: "reveal", label: t("在侧栏中显示", "Reveal in Sidebar"), keys: "shift-cmd-b" },
      { id: "search", label: t("搜索文档", "Search"), keys: "cmd-j" },
      { id: "look", label: t("切换深色 / 浅色", "Toggle Dark / Light"), keys: "shift-cmd-d" },
      // editor::CopyMarkdown (docmenu.rs 复制 › 复制为 Markdown)
      { id: "copyMd", label: t("复制为 Markdown", "Copy as Markdown"), keys: "shift-cmd-c" },
      // zoom.rs: the note's text, not the page (⌘+ too)
      { id: "zoomIn", label: t("放大", "Zoom In"), keys: "cmd-=", also: ["shift-cmd-="] },
      { id: "zoomOut", label: t("缩小", "Zoom Out"), keys: "cmd--" },
      { id: "zoomReset", label: t("实际大小", "Actual Size"), keys: "cmd-0" },
      // workspace::ToggleShortcuts (docmenu.rs 快捷键, the drawer of them)
      { id: "shortcuts", label: t("查看快捷键", "Show Shortcuts"), keys: "cmd-/" },
    ] },
    // shortcuts.rs's 文档 group: the shell's (the page's own, 查找 and 打字机模式, are the editor's EDITOR_SHORTCUTS)
    { title: t("文档", "Documents"), rows: [
      { id: "edit", label: t("编辑模式", "Edit Mode"), keys: "ctrl-alt-e" },
      { id: "read", label: t("阅读模式", "Reading Mode"), keys: "ctrl-alt-v" },
      // focus.rs KEY: the web is no macOS target, so ⌃⇧↩ in every browser (⌘. is the Mac app's)
      { id: "focus", label: t("进入 / 退出专注模式", "Enter / Exit Focus Mode"), keys: "ctrl-shift-enter" },
    ] },
    { title: t("标签页与分屏", "Tabs & Splits"), rows: [
      { id: "newTab", label: t("新标签页", "New Tab"), keys: "alt-t" },
      { id: "closeTab", label: t("关闭标签页", "Close Tab"), keys: "alt-w" },
      { id: "reopen", label: t("重新打开关闭的标签页", "Reopen Closed Tab"), keys: "shift-alt-t" },
      { id: "nextTab", label: t("下一个标签页", "Next Tab"), keys: "alt-cmd-right" },
      { id: "prevTab", label: t("上一个标签页", "Previous Tab"), keys: "alt-cmd-left" },
      { id: "tab1", label: t("第 1–8 个标签页", "Tab 1–8"), keys: "alt-1" },
      { id: "tabLast", label: t("最后一个标签页", "Last Tab"), keys: "alt-9" },
      // nav_history.rs: Alt+← / Alt+→ too off the Mac, as browsers and Explorer
      { id: "back", label: t("后退", "Back"), keys: "cmd-[", also: mac ? undefined : ["alt-left"] },
      { id: "forward", label: t("前进", "Forward"), keys: "cmd-]", also: mac ? undefined : ["alt-right"] },
      // nav_history.rs GoUp: a page's folder, a folder's own folder
      { id: "up", label: t("上层文件夹", "Enclosing Folder"), keys: mac ? "cmd-up" : "alt-up" },
    ] },
  ];
}

const CAP: Record<string, string> = { cmd: mac ? "⌘" : "Ctrl", alt: mac ? "⌥" : "Alt", shift: mac ? "⇧" : "Shift", ctrl: mac ? "⌃" : "Ctrl", left: "←", right: "→", up: "↑", down: "↓", space: "Space", enter: mac ? "↩\uFE0E" : "Enter" };

/** A binding as key caps: "alt-cmd-b" → ["⌥", "⌘", "B"]. */
export function caps(keys: string): string[] {
  return keys.replace(/--$/, "-minus").replace(/^-$/, "minus").split("-").map((k) => CAP[k] ?? (k === "minus" ? "-" : k.length === 1 ? k.toUpperCase() : k[0]!.toUpperCase() + k.slice(1)));
}
export function keysOf(p: Prefs, s: Shortcut) { const k = p.keys[s.id] ?? s.keys; return k ? caps(k) : []; }

/** Whether `e` is `keys` (⌘ is Ctrl off a Mac). */
export function match(e: KeyboardEvent, keys: string): boolean {
  const parts = keys.replace(/--$/, "-minus").split("-");
  const key = parts.pop()!;
  const want = new Set(parts);
  const cmd = mac ? e.metaKey : e.ctrlKey;
  // off a Mac ⌃ and ⌘ are both Ctrl (the desktop's ⌃⌥V is Ctrl+Alt+V there)
  if ((want.has("cmd") || (!mac && want.has("ctrl"))) !== cmd || want.has("alt") !== e.altKey || want.has("shift") !== e.shiftKey) return false;
  if (mac && want.has("ctrl") !== e.ctrlKey) return false;
  const code = e.code;
  const name = /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase() : /^Digit\d$/.test(code) ? code.slice(5)
    : ({ Comma: ",", Period: ".", Enter: "enter", BracketLeft: "[", BracketRight: "]", Backslash: "\\", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", Space: "space", Slash: "/", Equal: "=", Minus: "minus" } as Record<string, string>)[code];
  return name === key;
}

/** The editor's rows in English, the desktop's words (shortcuts.rs info); EDITOR_SHORTCUTS gives the Chinese. */
const EDITOR_EN: Record<string, string> = {
  "文档内查找": "Find in document",
  "查找和替换": "Find and replace",
  "打字机模式": "Typewriter mode",
  "段落聚焦": "Paragraph focus",
  "撤销": "Undo",
  "重做": "Redo",
  "复制为 Markdown": "Copy as Markdown",
  "Vim 编辑模式": "Vim mode",
  "粘贴为纯文本": "Paste as plain text",
  "全选": "Select all",
  "格式化 JSON": "Format JSON",
  "压缩 JSON": "Compact JSON",
  "插入链接": "Insert link",
  "插入提醒": "Insert reminder",
  "上移当前块": "Move block up",
  "下移当前块": "Move block down",
  "切换任务完成状态": "Check / uncheck to-do",
  "评论": "Comment",
  "加粗": "Bold",
  "斜体": "Italic",
  "下划线": "Underline",
  "删除线": "Strikethrough",
  "行内代码": "Inline code",
  "应用上次的文字色和背景色": "Apply last colors",
  "正文": "Text",
  "有序列表": "Numbered list",
  "无序列表": "Bulleted list",
  "任务列表": "To-do list",
  "代码块": "Code block",
  "引用": "Quote",
  "分隔线": "Divider",
  "插入表格": "Insert table",
  "左对齐": "Align left",
  "居中对齐": "Align center",
  "右对齐": "Align right",
};

/** Every group the 快捷键 page and drawer list, in shortcuts.rs's order: the shell's (each with its binding,
 *  `id` set) and then the page's own from the editor (fixed, `id` null). */
export function allShortcuts(p: Prefs): { title: string; rows: { id: Action | null; label: string; caps: string[]; custom?: boolean }[] }[] {
  const groups = SHORTCUTS().map((g) => ({ title: g.title, rows: g.rows.map((r) => ({ id: r.id as Action | null, label: r.label, caps: keysOf(p, r), custom: (p.keys[r.id] !== undefined) as boolean | undefined })) }));
  const GROUP_EN: Record<string, string> = { 文档: "Documents", 编辑: "Editing", 文字样式: "Text Styles", 段落与块: "Paragraphs & Blocks" };
  for (const e of EDITOR_SHORTCUTS) {
    const title = t(e.group, GROUP_EN[e.group] ?? e.group);
    let g = groups.find((x) => x.title === title);
    if (!g) groups.push(g = { title, rows: [] });
    const label = t(e.label, EDITOR_EN[e.label] ?? e.label);
    // 复制为 Markdown is the shell's row too (with the user's keys)
    if (groups.some((x) => x.rows.some((r) => r.label === label))) continue;
    g.rows.push({ id: null, label, caps: e.keys, custom: false });
  }
  return groups;
}

// ---- 设置 › 快捷键 (shortcuts.rs change / record_shortcut): one stroke per action on the web

/** While a row records, the window's shortcuts stand aside (shortcuts.rs start_recording clears the bindings). */
export const recording = { on: false };

/** `e` as a binding ("shift-cmd-k"; ⌘ is Ctrl off a Mac); null for a modifier alone. */
export function strokeOf(e: KeyboardEvent): string | null {
  const code = e.code;
  const name = /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase() : /^Digit\d$/.test(code) ? code.slice(5) : /^F\d{1,2}$/.test(code) ? code.toLowerCase()
    : ({ Comma: ",", Period: ".", Enter: "enter", BracketLeft: "[", BracketRight: "]", Backslash: "\\", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
      Space: "space", Slash: "/", Equal: "=", Minus: "-", Semicolon: ";", Quote: "'", Backquote: "`", Tab: "tab", Backspace: "backspace", Delete: "delete", Home: "home", End: "end", PageUp: "pageup", PageDown: "pagedown" } as Record<string, string>)[code];
  if (!name) return null;
  const cmd = mac ? e.metaKey : e.ctrlKey;
  return [mac && e.ctrlKey && "ctrl", e.altKey && "alt", e.shiftKey && "shift", cmd && "cmd", name].filter(Boolean).join("-");
}
/** shortcuts.rs first_group_hint: a stroke needs ⌘, ⌃ or ⌥ (Ctrl or Alt off a Mac). */
export function needsModifier(keys: string): boolean { return !/(^|-)(cmd|ctrl|alt)-/.test(keys.replace(/--$/, "-minus")); }
export function firstGroupHint() { return mac ? t("第一组请包含 ⌘、⌃ 或 ⌥", "Start with ⌘, ⌃ or ⌥") : t("第一组请包含 Ctrl 或 Alt", "Start with Ctrl or Alt"); }

const norm = (k: string) => { const p = k.replace(/--$/, "-minus").split("-"); const key = p.pop(); return [...p.map((m) => (!mac && m === "ctrl" ? "cmd" : m)).sort(), key].join("-"); };
/** The keys an action answers to now: the user's (empty: none) or its default. */
export function effective(p: Prefs, s: Shortcut): string { return p.keys[s.id] ?? s.keys; }
/** The other actions `keys` is already one of (shortcuts.rs conflicts): unbound when it is saved. */
export function conflicts(p: Prefs, id: Action, keys: string): Shortcut[] {
  if (!keys) return [];
  const n = norm(keys);
  return SHORTCUTS().flatMap((g) => g.rows).filter((s) => s.id !== id && [effective(p, s), ...(p.keys[s.id] === undefined ? s.also ?? [] : [])].some((k) => k && norm(k) === n));
}
/** Keep `keys` for `id` (its default: no entry), the ones it was taken from left with none. */
export function rebind(p: Prefs, id: Action, keys: string) {
  const s = SHORTCUTS().flatMap((g) => g.rows).find((r) => r.id === id);
  if (!s) return;
  for (const o of conflicts(p, id, keys)) p.keys[o.id] = "";
  if (keys === s.keys) delete p.keys[id]; else p.keys[id] = keys;
}
