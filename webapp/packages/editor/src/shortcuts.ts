// The page's keys for the shell's 快捷键 drawer (⌘/): the desktop's groups and words (src/shortcuts.rs
// info), only those this editor answers (keymap.ts, Editor.tsx, modes.tsx); the app's own keys (tabs,
// the sidebar, 阅读模式) are the shell's to list. Keys as caps: ⌘ ⌥ ⇧ ⌃ on the Mac, Ctrl / Alt / Shift elsewhere.
import { isMac } from "./keymap";

export interface EditorShortcut { group: "文档" | "编辑" | "文字样式" | "段落与块"; label: string; keys: string[] }

/** "Mod-Shift-x" → its caps for this platform. */
function caps(k: string): string[] {
  const names: Record<string, [string, string]> = { Mod: ["⌘", "Ctrl"], Ctrl: ["⌃", "Ctrl"], Alt: ["⌥", "Alt"], Shift: ["⇧", "Shift"], ArrowUp: ["↑", "↑"], ArrowDown: ["↓", "↓"], Enter: ["↩", "Enter"] };
  return k.split("-").map(p => names[p]?.[isMac ? 0 : 1] ?? (p.length === 1 ? p.toUpperCase() : p));
}
const mac = (m: string, other: string) => (isMac ? m : other);

const ROWS: [EditorShortcut["group"], string, string][] = [
  ["文档", "文档内查找", "Mod-f"],
  ["文档", "查找和替换", mac("Mod-Shift-h", "Mod-h")],
  ["文档", "打字机模式", mac("Ctrl-Mod-t", "Alt-Shift-t")],
  ["文档", "段落聚焦", "Mod-Shift-f"],
  ["编辑", "撤销", "Mod-z"],
  ["编辑", "重做", "Mod-Shift-z"],
  // ⌘⇧C off the Mac is 行内代码 (keymap.ts), so 复制为 Markdown is the menu's alone there
  ...(isMac ? [["编辑", "复制为 Markdown", "Mod-Shift-c"] as [EditorShortcut["group"], string, string]] : []),
  ["编辑", "Vim 编辑模式", "Mod-Shift-j"],
  ["编辑", "粘贴为纯文本", "Mod-Shift-v"],
  ["编辑", "全选", "Mod-a"],
  ["编辑", "格式化 JSON", "Alt-Shift-m"],
  ["编辑", "压缩 JSON", "Alt-Shift-n"],
  ["编辑", "插入链接", "Mod-k"],
  ["编辑", "插入提醒", "Mod-Alt-w"],
  ["编辑", "上移当前块", "Ctrl-Shift-ArrowUp"],
  ["编辑", "下移当前块", "Ctrl-Shift-ArrowDown"],
  ["编辑", "切换任务完成状态", "Mod-Enter"],
  ["编辑", "评论", "Mod-Alt-m"],
  ["文字样式", "加粗", "Mod-b"],
  ["文字样式", "斜体", "Mod-i"],
  ["文字样式", "下划线", "Mod-u"],
  ["文字样式", "删除线", "Mod-Shift-x"],
  ["文字样式", "行内代码", mac("Ctrl-Mod-c", "Mod-Shift-c")],
  ["文字样式", "应用上次的文字色和背景色", "Mod-Alt-h"],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => ["文字样式", `我的配色 ${n}`, `Ctrl-Alt-${n}`] as [EditorShortcut["group"], string, string]),
  ["段落与块", "正文", "Mod-Alt-0"],
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ["段落与块", `${n} 级标题`, `Mod-Alt-${n}`] as [EditorShortcut["group"], string, string]),
  ["段落与块", "有序列表", "Mod-Shift-7"],
  ["段落与块", "无序列表", "Mod-Shift-8"],
  ["段落与块", "任务列表", "Mod-Alt-t"],
  ["段落与块", "代码块", "Mod-Alt-c"],
  ["段落与块", "引用", "Mod-Shift-."],
  ["段落与块", "分隔线", "Mod-Alt-s"],
  ["段落与块", "插入表格", "Mod-Alt-a"],
  ["段落与块", "左对齐", "Mod-Shift-l"],
  ["段落与块", "居中对齐", "Mod-Shift-e"],
  ["段落与块", "右对齐", "Mod-Shift-r"],
];

/** The page's shortcuts, in the desktop's groups and order; labels are the Chinese source (the shell's
 *  `t` turns them into the reader's language). */
export const EDITOR_SHORTCUTS: readonly EditorShortcut[] = ROWS.map(([group, label, k]) => ({ group, label, keys: caps(k) }));
