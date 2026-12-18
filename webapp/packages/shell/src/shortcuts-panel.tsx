// 快捷键 (⌘/, the 「…」 menu's last row): modes.rs `render_shortcuts`, the drawer to the right of the page,
// beside the panes, which narrow for it — shadcn's Sheet (side right): `background`, a `border` on its open side, the title in
// `font-semibold` beside a ghost ✕, then the keys in labelled groups split by a Separator: the keyboard's
// (the shell's and the editor's, as 设置 › 快捷键 lists them), the standard ones, Markdown, and Vim's while on.
import { useEffect } from "react";
import { Button, KbdGroup, Separator } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import { useCtx } from "./ctx";
import { useShell } from "./store";
import { Glyph } from "./glyph";
import { allShortcuts } from "./keys";

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const k = (s: string) => (mac ? s : s.replace(/⌘/g, "Ctrl ").replace(/⇧/g, "Shift ").replace(/⌥/g, "Alt ").replace(/⌃/g, "Ctrl "));

/** modes.rs STANDARD: 复制, 剪切, 粘贴, 全选 are in the keyboard's rows above. */
const STANDARD = (): [string, string][] => [
  [t("阅读模式切回编辑", "Back to editing from reading mode"), "E"],
  [t("逐字扩选", "Extend by character"), "⇧← / ⇧→"],
  [t("逐行扩选", "Extend by line"), "⇧↑ / ⇧↓"],
  [t("选到行首 / 行尾", "Select to line start / end"), k("⌘⇧← / ⌘⇧→")],
  [t("选到文档开头 / 结尾", "Select to document start / end"), k("⌘⇧↑ / ⌘⇧↓")],
];
/** modes.rs MARKDOWN: glyph, what, what to type; null between groups. */
const MARKDOWN = (): ([string, string, string] | null)[] => [
  ["heading-1", t("一级标题", "Heading 1"), t("# 空格", "# Space")],
  ["heading-2", t("二级标题", "Heading 2"), t("## 空格", "## Space")],
  ["heading-3", t("三级标题", "Heading 3"), t("### 空格", "### Space")],
  ["list-ordered", t("有序列表", "Numbered list"), t("1. 空格", "1. Space")],
  ["list", t("无序列表", "Bulleted list"), t("- 空格 或 * 空格", "- Space or * Space")],
  ["list-todo", t("任务列表", "To-do list"), t("[] 空格", "[] Space")],
  ["indent-increase", t("增加缩进", "Indent"), "Tab"],
  ["indent-decrease", t("减少缩进", "Outdent"), "Shift + Tab"],
  ["quote", t("引用", "Quote"), t("> 空格", "> Space")],
  ["code", t("代码", "Code"), t("`代码`", "`code`")],
  ["braces", t("代码块", "Code block"), t("``` 空格 或 ``` 代码语言 空格", "``` Space or ``` language Space")],
  null,
  ["bold", t("加粗", "Bold"), t("**文字** 空格", "**text** Space")],
  ["italic", t("斜体", "Italic"), t("*文字* 空格", "*text* Space")],
  ["underline", t("下划线", "Underline"), t("~文字~ 空格", "~text~ Space")],
  ["strikethrough", t("删除线", "Strikethrough"), t("~~文字~~ 空格", "~~text~~ Space")],
  ["sigma", t("公式", "Equation"), "$$…$$"],
  ["divider", t("分隔线", "Divider"), t("--- 或 ***", "--- or ***")],
];
/** modes.rs VIM, shown while Vim is on. */
const VIM = (): ([string, string] | null)[] => [
  [t("回到普通模式", "Back to Normal mode"), "Esc / ⌃["], [t("在光标前 / 行首插入", "Insert before caret / at line start"), "i / I"],
  [t("在光标后 / 行尾插入", "Append after caret / at line end"), "a / A"], [t("在下方 / 上方新起一行", "Open a line below / above"), "o / O"],
  [t("可视 / 整行可视", "Visual / Visual line"), "v / V"], null,
  [t("左 / 下 / 上 / 右", "Left / down / up / right"), "h / j / k / l"], [t("下一词 / 词尾 / 上一词", "Next word / word end / previous word"), "w / e / b"],
  [t("行首 / 第一个字 / 行尾", "Line start / first character / line end"), "0 / ^ / $"], [t("文档开头 / 结尾", "Document start / end"), "gg / G"],
  [t("上一个 / 下一个标题", "Previous / next heading"), "[h / ]h"], [t("上一段 / 下一段", "Previous / next paragraph"), "{ / }"],
  [t("向下 / 向上半页", "Half a page down / up"), "⌃D / ⌃U"], [t("在行内找字符", "Find a character in the line"), "f / F / t / T"],
  [t("Flash 跳转", "Flash jump"), "s"], [t("查找 / 下一个 / 上一个", "Find / next / previous"), "/ / n / N"], null,
  [t("删除 / 整行 / 到行尾", "Delete / line / to line end"), "d / dd / D"], [t("修改 / 整行 / 到行尾", "Change / line / to line end"), "c / cc / C"],
  [t("复制 / 整行 / 粘贴", "Yank / line / paste"), "y / yy / p / P"], [t("缩进 / 减少缩进", "Indent / outdent"), ">> / <<"],
  [t("撤销 / 重做 / 重复", "Undo / redo / repeat"), "u / ⌃R / ."], [t("切换大小写 / 合并行", "Toggle case / join lines"), "~ / J"],
  [t("文本对象", "Text objects"), "iw / aw / i\" / i("], null,
  [t("后退 / 前进", "Back / forward"), "⌃O / ⌃I"], [t("搜索文档", "Search documents"), "Space b"],
  [t("目录 / 侧栏 / 快捷键", "Outline / sidebar / shortcuts"), "Space o / Space e / Space ?"],
];

/** A dialog, menu or list open over the page, which takes Esc first (one closing, Base UI's exit, or closed and kept hidden doesn't). */
export const overlayOpen = () => [...document.querySelectorAll("[role=dialog], [role=alertdialog], [role=menu], [role=listbox]")]
  .some((el) => !el.hasAttribute("data-closed") && !el.hasAttribute("data-ending-style") && ((el as HTMLElement).checkVisibility?.() ?? true));

const Section = ({ children }: { children: React.ReactNode }) => <div className="pb-1 text-xs font-semibold text-muted-foreground">{children}</div>;
function Row({ label, glyph, keys }: { label: string; glyph?: string; keys: React.ReactNode }) {
  return (
    <div className="flex min-h-8 items-center gap-2 py-1 text-sm text-foreground">
      {glyph && <Glyph name={glyph} size={16} className="flex-none text-muted-foreground" />}
      <span className="min-w-0 flex-1">{label}</span>
      <span className="flex-none text-right text-xs text-muted-foreground">{keys}</span>
    </div>
  );
}

export function ShortcutsPanel({ open, close }: { open: boolean; close(): void }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  // Esc closes it, when nothing over it took the key
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !overlayOpen()) { e.preventDefault(); close(); } };
    // capture: a focused trigger's tooltip stops Esc on its way up
    addEventListener("keydown", esc, true);
    return () => removeEventListener("keydown", esc, true);
  }, [open, close]);
  if (!open) return null;
  const rows = allShortcuts(s.prefs).flatMap((g) => g.rows);
  return (
    <aside className="flex h-full w-[314px] flex-none flex-col border-l bg-background" aria-label={t("快捷键", "Shortcuts")} data-testid="shortcuts-panel">
      <div className="flex h-[52px] flex-none items-center pr-2.5 pl-4">
        <div className="flex-1 text-base font-semibold text-foreground">{t("快捷键", "Shortcuts")}</div>
        <Button variant="ghost" size="icon-sm" aria-label={t("关闭", "Close")} onClick={close} data-testid="shortcuts-close"><Glyph name="x" size={16} /></Button>
      </div>
      <div className="q-scroll min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-6">
        <Section>{t("键盘快捷键", "Keyboard shortcuts")}</Section>
        {rows.map((r) => <Row key={r.label} label={r.label} keys={<KbdGroup strokes={[r.caps]} />} />)}
        {STANDARD().map(([l, keys]) => <Row key={l} label={l} glyph="keyboard" keys={keys} />)}
        <Separator className="my-4" />
        <Section>Markdown</Section>
        <div className="pb-2 text-xs leading-5 text-muted-foreground">{t("Markdown 是一种快速输入带格式文本的方式，让你书写文档时行云流水，一气呵成，例如输入#空格，即可输入一级标题。", "Markdown is a quick way to type formatted text as you write: type # and a space, for one, and the line becomes a heading.")}</div>
        {MARKDOWN().map((r, i) => r ? <Row key={r[1]} glyph={r[0]} label={r[1]} keys={r[2]} /> : <div key={i} className="h-3" />)}
        {s.prefs.vim && <>
          <Separator className="my-4" />
          <Section>{t("Vim 编辑模式", "Vim mode")}</Section>
          {VIM().map((r, i) => r ? <Row key={r[0]} label={r[0]} keys={mac ? r[1] : r[1].replace(/⌃/g, "Ctrl+")} /> : <div key={i} className="h-3" />)}
        </>}
      </div>
    </aside>
  );
}
