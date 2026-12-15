// The shell's shortcuts (设置 › 快捷键, the desktop's keymap): where a browser keeps a key for itself
// (⌘N, ⌘T, ⌘W, ⌘⇧T, ⌘1…9) the web uses ⌥ in its place; ⌘J, ⌘[ ⌘], ⌘\ and ⌥⌘B are the desktop's.
// A binding is written the desktop's way, "alt-cmd-b"; `match` reads a KeyboardEvent against it.
import { t } from "@quiet/ui/i18n";
import type { Prefs } from "./prefs";

export type Action = "new" | "settings" | "sidebar" | "reveal" | "search" | "look" | "newTab" | "closeTab" | "reopen" | "nextTab" | "prevTab"
  | "back" | "forward" | "splitRight" | "splitDown" | "tab1" | "tabLast" | "fullWidth" | "copyMd" | "up";

export interface Shortcut { id: Action; label: string; keys: string }

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function SHORTCUTS(): { title: string; rows: Shortcut[] }[] {
  return [
    { title: t("应用与窗口", "App & Window"), rows: [
      { id: "new", label: t("新建文档", "New Document"), keys: "alt-n" },
      { id: "settings", label: t("打开设置", "Open Settings"), keys: "cmd-," },
      { id: "sidebar", label: t("展开 / 收起侧栏", "Show / Hide Sidebar"), keys: "alt-cmd-b" },
      { id: "reveal", label: t("在侧栏中显示", "Reveal in Sidebar"), keys: "shift-cmd-b" },
      { id: "search", label: t("搜索文档", "Search"), keys: "cmd-j" },
      { id: "look", label: t("切换深色 / 浅色", "Toggle Dark / Light"), keys: "ctrl-cmd-d" },
      // editor::CopyMarkdown (docmenu.rs 复制 › 复制为 Markdown)
      { id: "copyMd", label: t("复制为 Markdown", "Copy as Markdown"), keys: "shift-cmd-c" },
    ] },
    { title: t("标签页与分屏", "Tabs & Splits"), rows: [
      { id: "newTab", label: t("新标签页", "New Tab"), keys: "alt-t" },
      { id: "closeTab", label: t("关闭标签页", "Close Tab"), keys: "alt-w" },
      { id: "reopen", label: t("重新打开关闭的标签页", "Reopen Closed Tab"), keys: "shift-alt-t" },
      { id: "nextTab", label: t("下一个标签页", "Next Tab"), keys: "alt-cmd-right" },
      { id: "prevTab", label: t("上一个标签页", "Previous Tab"), keys: "alt-cmd-left" },
      { id: "tab1", label: t("第 1–8 个标签页", "Tab 1–8"), keys: "alt-1" },
      { id: "tabLast", label: t("最后一个标签页", "Last Tab"), keys: "alt-9" },
      { id: "back", label: t("后退", "Back"), keys: "cmd-[" },
      { id: "forward", label: t("前进", "Forward"), keys: "cmd-]" },
      // nav_history.rs GoUp: a page's folder, a folder's own folder
      { id: "up", label: t("上层文件夹", "Enclosing Folder"), keys: mac ? "cmd-up" : "alt-up" },
      { id: "splitRight", label: t("向右拆分", "Split Right"), keys: "cmd-\\" },
      { id: "splitDown", label: t("向下拆分", "Split Down"), keys: "shift-cmd-\\" },
    ] },
  ];
}

const CAP: Record<string, string> = { cmd: mac ? "⌘" : "Ctrl", alt: mac ? "⌥" : "Alt", shift: mac ? "⇧" : "Shift", ctrl: mac ? "⌃" : "Ctrl", left: "←", right: "→", up: "↑", down: "↓", space: "Space" };

/** A binding as key caps: "alt-cmd-b" → ["⌥", "⌘", "B"]. */
export function caps(keys: string): string[] {
  return keys.replace(/-$/, "-minus").split("-").map((k) => CAP[k] ?? (k === "minus" ? "-" : k.length === 1 ? k.toUpperCase() : k[0]!.toUpperCase() + k.slice(1)));
}
export function keysOf(p: Prefs, s: Shortcut) { return caps(p.keys[s.id] ?? s.keys); }

/** Whether `e` is `keys` (⌘ is Ctrl off a Mac). */
export function match(e: KeyboardEvent, keys: string): boolean {
  const parts = keys.split("-");
  const key = parts.pop()!;
  const want = new Set(parts);
  const cmd = mac ? e.metaKey : e.ctrlKey;
  if (want.has("cmd") !== cmd || want.has("alt") !== e.altKey || want.has("shift") !== e.shiftKey) return false;
  if (mac && want.has("ctrl") !== e.ctrlKey) return false;
  const code = e.code;
  const name = /^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase() : /^Digit\d$/.test(code) ? code.slice(5)
    : ({ Comma: ",", BracketLeft: "[", BracketRight: "]", Backslash: "\\", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", Space: "space", Slash: "/" } as Record<string, string>)[code];
  return name === key;
}
