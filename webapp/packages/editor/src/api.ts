// What the editor hands to block / inline slots (L3), overlays and the input layer (L12).
import type { BlockId, Change, DocSession, Op, Pos, Selection, Typing } from "@quiet/core";
import type { Backend } from "@quiet/backend";
import type { EditorStore } from "./store";
import type { OutlineHooks } from "./outline";

export interface EditorApi extends EditorHooks {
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
  readonly look: "feishu" | "craft";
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
  readonly user?: string;
  focusComment?(id: string | null): void;
  readonly readOnly?: boolean;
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
  /** 我的配色 (设置 › 编辑): ⌃⌥1–8 apply them in order; none set, the keys do nothing. */
  colorPresets?(): { text: string | null; bg: string | null }[];
  /** The colours last applied, kept with the preferences (⌘⌥H); without it this browser keeps them. */
  readonly lastColors?: { get(): { text: string | null; bg: string | null } | null; set(c: { text: string | null; bg: string | null }): void };
}
