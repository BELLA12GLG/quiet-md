// What the editor hands to block / inline slots (L3), overlays and the input layer (L12).
import type { BlockId, Change, DocSession, Op, Pos, Selection, Typing } from "@quiet/core";
import type { Backend } from "@quiet/backend";
import type { EditorStore } from "./store";
import type { OutlineHooks } from "./outline";

export interface EditorApi extends EditorHooks {
  /** readOnly on the editable page: 阅读模式, which keeps the comments (a page only shown doesn't). */
  readonly reading?: boolean;
  readonly store: EditorStore;
  readonly session: DocSession;
  readonly backend: Backend | null;
  /** The open document's path, for `backend.assetUrl` / `putAsset`. */
  readonly docPath: string | null;
  root(): HTMLElement | null;
  /** Run an Op, redraw what it changed and put the DOM selection where the core says. */
  exec(op: Op): Change;
  /** Several Ops as one undo step. */
  group(f: () => void): void;
  selectBlocks(ids: BlockId[]): void;
  caretTo(p: Pos): void;
  focus(): void;
  readonly dark: boolean;
  readonly look: "feishu" | "craft" | "notion" | "obsidian";
  /** `docPath` as L3's BlockHost names it ("" for none). */
  readonly path: string;
  /** Redraws of one block (store.subscribeBlock). */
  subscribe(id: BlockId, l: () => void): () => void;
  /** A block's parent, null at the top. */
  parentOf(id: BlockId): BlockId | null;
  /** Draw blocks again from the core (all when no ids): what a registered mark class says changed. */
  redraw(ids?: BlockId[]): void;
  /** The emoji picker on `el`: the page's icon (null) or a callout's emoji (its id). */
  openEmoji(target: BlockId | null, el: Element): void;
  /** 查找 (⌘F) or 查找和替换 (⌘⇧H): the box at the page's top right (find.rs `open_find`); the 文档 menu's items too. */
  openFind(replace: boolean): void;
  /** Run a command the blocks registered (`registerCommand`): false when there is none. */
  command(name: string): boolean;
  /** Interface strings, keyed by the Chinese source. */
  t(zh: string): string;
  /** The interface language (BCP 47, "zh-CN" by default): for third-party UI such as Excalidraw's. */
  readonly lang: string;
}

/** What only the app shell knows, handed through the editor to the blocks (L3's BlockHost): all optional. */
/** A document @ can link to (links.rs DocRef). */
export interface MentionDoc {
  /** What the link keeps (`InlineObject` docLink's id), given back to `openDoc` / `docTitle`. */
  id: string;
  title: string;
  icon: string | null;
  /** A folder rather than a document. */
  folder?: boolean;
  /** A top-level folder: listed after the rest, seldom what is mentioned. */
  top?: boolean;
  modified: number;
  /** When it was last opened here: the empty query lists the most recent first. */
  opened?: number;
  /** Its 属性 aliases: @ finds it by them too. */
  aliases?: string[];
  /** The folders it is in, as one line (「工作 › 招商」). */
  path?: string;
}

/** A document linking to this one, with the paragraphs that do (links.rs Backlink). */
export interface Backlink {
  id: string;
  /** Its title when the backlinks were read (`docTitle` gives the live one). */
  title?: string;
  /** Each paragraph that links here: its block in that document (for `openDocAt`) and its text as runs,
   *  a run that is a link carrying the document it names (shown by that document's live title). */
  lines: { block: number; line: [text: string, link: string | null][] }[];
}

export interface EditorHooks extends OutlineHooks {
  openDoc?(id: string): void;
  docTitle?(id: string): string | null;
  docIcon?(id: string): string | null;
  duplicatePage?(): void;
  openLink?(href: string): void;
  revealBlock?(id: BlockId): void;
  subPages?(): { id: string; title: string; icon: string | null }[];
  /** The documents 「@」 offers, this page left out (links.rs `set_links`). Without it @ is plain text. */
  mentionDocs?(): MentionDoc[];
  /** 反向引用: the documents linking to this page (the engine's link index). Not given: none. */
  backlinks?(): Backlink[] | Promise<Backlink[]>;
  /** 数据库 from the slash menu (view.rs new_table_file): a blank table file made for this page, its `src`
   *  as the desktop writes it in `<datatable src>` (`portable_in` the library); null when it couldn't.
   *  Not given: the slash menu has no 数据库. */
  newDataTable?(): Promise<string | null>;
  /** Open a document at one of its blocks (反向引用's paragraphs); without it, `openDoc`. */
  openDocAt?(id: string, block: number): void;
  /** 设置 › 编辑 › 显示引用列表 off: the list at the page's end isn't drawn. */
  readonly refsHidden?: boolean;
  /** The list's ×: turns 显示引用列表 off. */
  hideRefs?(): void;
  /** 文档信息's row (reading.rs info_parts), drawn while `doc.info` is on: when the page was made (its
   *  front matter's date, else the library's record: doc_stats::created) and last changed, in seconds,
   *  and what this page shows (store::InfoRow, its meta's `info`). Null: no row. */
  docInfo?(): { created: number; modified: number; row: InfoRow } | null;
  /** 选择要展示的文档信息 / 隐藏文档信息 / the header's 展示文档信息: this page's row, saved in its meta. */
  setInfoRow?(row: InfoRow): void;
  /** The engine's props:: functions (文档属性 edited in place); left out, the panel is read-only. */
  engine?(): import("./props").PropsEngine | null;
  /** Vim's keys for the window (vim.rs: Ctrl+O / Ctrl+I 后退 / 前进, Space b 搜索文档, Space e 侧栏, Space ? 快捷键). */
  vimView?(view: import("@quiet/core").VimView): void;
  readonly user?: string;
  focusComment?(id: string | null): void;
  readonly readOnly?: boolean;
  /** 阅读模式 is `readOnly` in the editable page (the shell's, ⌃⌥V / ⌃⌥E, meta.reading): read, selected, copied
   *  and commented, not typed into. Its E (modes.rs STANDARD 阅读模式切回编辑): the shell turns it off for this page. */
  leaveReading?(): void;
  /** 阅读模式 kept by the shell (meta.reading) and switched by the editor (⌃⌥V / ⌃⌥E and E with the page's focus,
   *  its toasts): `setReading` tells it. With `leaveReading` instead, the shell switches and the editor only reads. */
  readonly reading?: boolean;
  setReading?(on: boolean): void;
  toast?(message: string, kind?: "success" | "error" | "info", action?: { label: string; run(): void }, description?: string): void;
  /** The page is a Markdown file: what Markdown can't keep isn't offered (menus.rs markdown_ok) — colours,
   *  alignment, 高亮块, objects without a Markdown form. */
  readonly markdown?: boolean;
  /** DocxXML (a copied selection, or the page) as Markdown, through the engine's export (复制为 Markdown). */
  toMarkdown?(docxml: string, title: string): string | null;
  /** 设置 › 编辑's typing helpers (Markdown 快捷输入, 自动配对, 智能标点, 中英文间空格, 计算, 代码缩进,
   *  退格回到标题): the engine does them (`editor::core::Typing`), given them for this page's session as
   *  they change. Left out, the engine's defaults. */
  readonly typing?: Typing;
  /** The page's commands for the shell's menus and keys (docmenu.rs: 全文评论 `start_page_comment`, 历史评论
   *  `toggle_history`; 文档内查找 ⌘F, 查找和替换 ⌘⇧H), given once the editor is up and null as it goes. */
  onCommands?(cmds: EditorCommands | null): void;
  /** 设置 › 外观 › 文档 and 设置 › 编辑, as the desktop's Preferences keeps them (settings.rs): every page
   *  alike, given as they change. Left out, the theme's and the desktop's defaults. */
  readonly doc?: DocPrefs;
  /** 我的配色 (设置 › 编辑): ⌃⌥1–8 apply them in order; none set, the keys do nothing. */
  colorPresets?(): { text: string | null; bg: string | null }[];
  /** The colours last applied, kept with the preferences (⌘⌥H); without it this browser keeps them. */
  readonly lastColors?: { get(): { text: string | null; bg: string | null } | null; set(c: { text: string | null; bg: string | null }): void };
  /** 我的配色 changed in the colour panel (overlays.rs: kept, removed, 8 at most), written to the preferences. */
  setColorPresets?(list: { text: string | null; bg: string | null }[]): void;
  /** 最近使用 (custom_colors, this device's): `remember` puts a colour typed in first (remember_color, 8 at most). */
  readonly recentColors?: { get(): readonly string[]; remember(hex: string): void };
}

/** EditorHooks.doc: what the shell's 设置 holds for the editor to draw and do (themes.rs, settings.rs). */
/** store::InfoRow: what a page's 文档信息 row shows; 修改时间 alone by default. */
export interface InfoRow { readonly hidden: boolean; readonly created: boolean; readonly modified: boolean }

export interface DocPrefs {
  /** 正文字号: "" the theme's body, "small" / "large" / "xlarge" that −1 / +2 / +4 pt (themes::doc_step),
   *  or a size in pt ("17", 12–28); headings, code and tables scale with it (themes::doc_len). */
  readonly size: string;
  /** 行高: "" the theme's, "compact" 1.4, "loose" 1.85, or a multiple ("1.7", 1.2–2.5) of the body size
   *  (themes::line_factor, body_line_for); headings, code and tables keep the theme's. */
  readonly line: string;
  /** 段间距: "" the theme's gap, "compact" two fifths of it, "loose" it plus 0.6 body, or pt ("12", 0–40)
   *  (themes::gap_for); between text blocks. */
  readonly gap: string;
  /** 默认页宽 (a page's own from its 「…」 aside): standard 820, wide, full. */
  readonly width: "standard" | "wide" | "full";
  /** 文档字体 / 代码字体: a family put before the theme's, "" the theme's alone. */
  readonly font: string;
  readonly codeFont: string;
  /** 第二字体 (fallback_family): what the two above lack is drawn in, right after them and ahead of the
   *  platform's faces (html.rs stack_with); "" leaves it to the platform. */
  readonly fallbackFont: string;
  /** 标题: "" the theme's, "small", "hidden" (shown only with the caret in it). */
  readonly title: "" | "small" | "hidden";
  /** 文档信息 (created, modified under the title) / 文档属性 (the properties panel), both off by default. */
  readonly info: boolean;
  readonly props: boolean;
  /** 编辑: 代码块自动换行 for new and pasted blocks, 粘贴 as text alone, 平滑光标, 打字机模式, 段落聚焦, Vim (⌘⇧J). */
  readonly codeWrap: boolean;
  readonly pastePlain: boolean;
  readonly smoothCaret: boolean;
  readonly typewriter: boolean;
  readonly paraFocus: boolean;
  readonly vim: boolean;
  /** Pictures put in: their width ("" as they are, "25", "half", "75", "fit" — of the page) and place ("" centred, "left"). */
  readonly imageWidth: "" | "25" | "half" | "75" | "fit";
  readonly imageAlign: "" | "left";
  /** 评论栏: "" always shown beside a page with comments, "demand" opened from the top bar's button. */
  readonly commentPane: "" | "demand";
  /** Turned on or off by the editor (Vim's ⌘⇧J): written back to 设置. */
  set?(change: Partial<Pick<DocPrefs, "vim" | "typewriter" | "paraFocus">>): void;
}

/** EditorHooks.onCommands: what the shell asks of the page in front. */
export interface EditorCommands {
  /** 全文评论: the box for a comment on the whole page, focused. */
  pageComment(): void;
  /** 历史评论: the page's solved comments, shown or hidden. */
  commentHistory(): void;
  /** 文档内查找 / 查找和替换. */
  find(replace?: boolean): void;
  /** Scroll to a block and put the caret there: a number is its place in the page (for_each_block order, as
   *  反向引用's lines and search hits give it), a string its id. The shell calls it for a route's `?block=`. */
  reveal(block: number | string): void;
  /** A 搜索 hit opened (search.rs pick_search, the editor's reveal_body_hit): the hit's term selected where its
   *  anchor says (`DocSession.bodyHit`: the `nth` on the lines reading `line`, else the first in the body)
   *  and scrolled to the middle; nothing when it isn't in the text. The shell calls it for a route's `?hit=`. */
  revealHit?(anchor: { term: string; line: string; nth: number }): void;
  /** 页面设置 › 全文首行缩进 (docmenu.rs IndentAll, the editor's indent_all_paragraphs). */
  indentAll?(): void;
  /** 视图 › 标记阅读位置 (editor::place mark_place): the page's own button goes back to it. */
  markPlace?(): void;
}
