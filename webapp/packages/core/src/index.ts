// The contract between the wasm engine (crates/web-core, line L1) and the views (L2 editor, L3 blocks,
// L5 shell). fdl_core is the single source of truth: a view never edits a block itself, it sends an
// Op and redraws the blocks the returned Change names. Offsets here are UTF-16 code units (what the
// DOM uses); the binding converts to fdl_core's UTF-8 byte offsets. Changing this file goes through
// the lead session (L0): every line builds against it.

export type BlockId = number;
/** The document title's pseudo-block (`editor::core::TITLE`). */
export const TITLE: BlockId = 0;

export interface Pos { block: BlockId; offset: number }
export interface Selection { anchor: Pos; head: Pos }
/** Table cells selected (`CellSel`): `kind` says a row or column bar chose them; `range` when left out. */
export interface CellSelection { table: BlockId; rows: [number, number]; cols: [number, number]; kind?: "range" | "rows" | "cols" }
/** Whole blocks selected (Esc / drag handle), or table cells. */
export type Extra = { blocks: BlockId[] } | { cells: CellSelection } | null;

/** A palette colour as DocxXML names it (`red`, `light-blue`, `medium-gray`…); CSS comes from @quiet/ui tokens. */
export type ColorName = string;

export interface Marks {
  bold?: true; italic?: true; underline?: true; strike?: true; code?: true;
  link?: string; color?: ColorName; bg?: ColorName;
  /** Comment thread ids anchored on this text. */
  comments?: string[];
  /** An inline object: the span's text is one U+FFFC. */
  inline?: InlineObject;
}

export type InlineObject =
  | { t: "equation"; latex: string }
  | { t: "file"; file: FileInfo }
  | { t: "button"; text: string; action: "OpenLink" | "DuplicatePage" | "FollowPage"; src: string; color: string }
  | { t: "reminder"; expire: number; notify: number; shouldNotify: boolean; wholeDay: boolean }
  | { t: "docLink"; id: string; title: string }
  | { t: "footnote"; id: string }
  | { t: "other"; tag: string };

/** `srcKind`: `path` (beside the document, in its .assets), `url` or `data`, as DocxXML writes it. */
export interface FileInfo { src: string; srcKind?: string; name: string; size?: number; mime?: string; view?: "card" | "preview" | "inline" }

export interface Span { text: string; marks: Marks }

export type BlockKind =
  | { t: "text" }
  | { t: "heading"; level: number; seqAuto: boolean }
  | { t: "bullet" }
  | { t: "ordered"; seq: number | null }
  | { t: "todo"; done: boolean }
  | { t: "code"; lang: string; caption: string | null; wrap: boolean; showCode: boolean; raw: boolean; lines: boolean }
  | { t: "quote" }
  | { t: "callout"; emoji: string; bg: ColorName | null; border: ColorName | null; textColor: ColorName | null; /** a Markdown admonition's type (`note`, `warning`…), null for Quiet's own */ md: string | null }
  | { t: "divider" }
  | { t: "image"; src: string; srcKind: string; width: number | null; height: number | null; caption: string | null; crop: [number, number, number, number] | null; share: number | null }
  | { t: "table"; colWidths: number[]; headerRows: number; headerCol: boolean; caption: string | null; /** per column */ nowrap: boolean[]; rows: TableCell[][] }
  | { t: "grid" }
  | { t: "column"; ratio: number }
  | { t: "subPageList" }
  | { t: "countdown"; duration: number; start: number | null; notify: boolean; color: string; byDate: boolean; dhms: boolean; date: string | null; time: string | null }
  | { t: "file"; file: FileInfo }
  | { t: "board"; height: number; /** compact Excalidraw scene JSON, as `whiteboard` writes it */ scene: string }
  | { t: "dataTable"; src: string; view: string | null; table: string | null; docId: string | null; height: number | null; width: number | null }
  /** A block this version doesn't know, kept as written; `summary` is what to show for it. */
  | { t: "raw"; tag: string; summary: string };

/** A cell holds blocks; `colspan == 0` marks a cell covered by a merge. */
export interface TableCell { blocks: BlockId[]; bg: ColorName | null; valign: string | null; colspan: number; rowspan: number }

export interface RenderBlock {
  id: BlockId;
  kind: BlockKind;
  spans: Span[];
  align: "left" | "center" | "right" | "justify";
  bg: ColorName | null;
  folded: boolean;
  /** Whole-block comment anchors (images, code, boards). */
  comments: string[];
  children: BlockId[];
}

/** What an Op changed: redraw `blocks` (new or changed, in any order), drop `removed`, and when
 *  `structure` is set re-read the tree from `roots()` / `children`. */
export interface Change {
  blocks: BlockId[];
  removed: BlockId[];
  structure: boolean;
  title: boolean;
  /** The front matter changed (`props()`): the 文档属性 panel reads it again. */
  props?: boolean;
  /** A vim op's outcome. */
  vim?: VimOutcome;
  /** After `indentAll`: the paragraphs it indented, and how many are indented now. */
  indented?: number;
  paraIndents?: number;
  selection: Selection;
  extra: Extra;
  /** Bumped on every change; the view and the save loop compare it. */
  generation: number;
  /** A short message from the core to show (当前位置不支持粘贴表格…), in Chinese: look it up in `strings`. */
  notice?: string;
  /** formatJson's outcome. Errors as the desktop's toasts: selection 「请选中正文或同一代码块中的纯文本 JSON」;
   *  syntax 「JSON 格式有误（第 {line} 行，第 {column} 列）」, 「（选区内第 … 列）」 when not `whole`; tooLarge
   *  「格式化后的 JSON 缩进过多」. `changed` false: it was already so. */
  json?: { ok: true; changed: boolean } | { ok: false; error: "selection" | "tooLarge" } | { ok: false; error: "syntax"; line: number; column: number; whole: boolean };
  /** addComment / addPageComment / replyComment: the new thread's (or reply's) id. */
  comment?: string;
}

export type Mark = "bold" | "italic" | "underline" | "strike" | "code";

/** Everything a view can ask the core to do. New structural operations get a variant here and in
 *  crates/web-core, and go through `editor::Core` (and its fuzzer) as on the desktop. */
export type Op =
  | { op: "select"; selection: Selection; extra?: Extra }
  | { op: "insertText"; text: string }
  | { op: "replaceInBlock"; block: BlockId; from: number; to: number; text: string }
  | { op: "enter" } | { op: "softBreak" }
  | { op: "backspace" } | { op: "deleteForward" } | { op: "deleteWordBack" } | { op: "deleteToStart" }
  | { op: "indent" } | { op: "outdent" }
  | { op: "toggleMark"; mark: Mark }
  | { op: "setLink"; href: string | null }
  /** A key left out keeps that colour; null clears it. */
  | { op: "setColor"; color?: ColorName | null; bg?: ColorName | null }
  | { op: "setBlockBg"; bg: ColorName | null }
  | { op: "turnInto"; kind: BlockKind["t"]; level?: number }
  | { op: "setAlign"; align: RenderBlock["align"] }
  | { op: "toggleTodo"; block: BlockId } | { op: "toggleFold"; block: BlockId }
  | { op: "moveBlocks"; ids: BlockId[]; target: BlockId; place: "before" | "after" | "inside" | "left" | "right" }
  /** `docxml`: Quiet's own clipboard (wins over the rest); `plain`: ⌘⇧V, the text as it is. */
  | { op: "paste"; html?: string; text?: string; markdown?: string; docxml?: string; plain?: boolean }
  | { op: "insertBlocks"; docxml: string }
  | { op: "insertInline"; object: InlineObject }
  | { op: "setBlock"; block: BlockId; kind: BlockKind }
  | { op: "deleteBlock"; block: BlockId }
  | { op: "setTitle"; text: string } | { op: "setIcon"; icon: string | null }
  /** 封面: set or changed (x, y: its position, 0…1 as the desktop's `Cover`), or removed (null); one undo step. */
  | { op: "setCover"; cover: { src: string; x?: number; y?: number } | null }
  /** Vim 编辑模式 (the desktop's src/editor/vim.rs): one key to its state machine; the outcome in
   *  `Change.vim` (`consumed` false: not Vim's, or Vim off in `setTyping`). `named`: escape, enter,
   *  backspace, tab, left, right, up, down. In Flash the key goes to its labels (`vim.flash`). */
  | { op: "vim"; key: { ch?: string; named?: string; ctrl?: boolean } }
  /** Vim: Normal (`normal`), start again (`reset`), Insert's caret moved by a click (`insertMoved`),
   *  after the page moved the caret by rows (`postVertical`), after undo (`afterUndo`; undo and redo do it
   *  themselves), the caret back on a character (`clamp`). */
  | { op: "vimMode"; to: "normal" | "reset" | "insertMoved" | "postVertical" | "afterUndo" | "clamp" }
  /** Vim: what Insert typed the page's own way, for `.` and counts (`3ia<Esc>`). */
  | { op: "vimNote"; text?: string; key?: "enter" | "backspace" }
  /** 页面设置 › 全文首行缩进: every plain paragraph indented, one undo step; `Change.indented` and
   *  `paraIndents` say which toast (view.rs: 「已为 {n} 段正文添加首行缩进」, n 0 and paraIndents > 0
   *  「所有正文段落已有首行缩进」, both 0 「文档中没有可缩进的正文段落」). */
  | { op: "indentAll" }
  /** Vim's Flash: the text in view (UTF-16 ranges); `Change.vim.targets` back. */
  | { op: "vimFlash"; visible: { block: BlockId; from: number; to: number }[] }
  /** 文档属性: the front matter becomes `yaml` (made with `Engine.propsSet` and kin), one undo step. */
  | { op: "setProps"; yaml: string }
  /** 格式化 JSON / 压缩 JSON (editor::Core `format_json_selection`): the selection, across paragraphs or table
   *  cells or in one code block; with only the caret in a code block, the whole block. The outcome: `Change.json`. */
  | { op: "formatJson"; format: "pretty" | "compact" }
  | { op: "selectAll" }
  | { op: "undo" } | { op: "redo" }
  | { op: "beginGroup" } | { op: "endGroup" } | { op: "breakCoalescing" }
  /** An equation, button or reminder replaced in place, its marks kept (one undo step). */
  | { op: "setInline"; block: BlockId; offset: number; object: InlineObject }
  | { op: "fileToInline"; block: BlockId }
  | { op: "inlineToFile"; at: Pos; view: "card" | "preview" }
  | TableOp | CommentOp;

/** 表格 (src/editor/table.rs): on the cells `select` chose with `extra.cells`, or the caret's cell. */
export type TableOp =
  | { op: "tableInsert"; table: BlockId; cols: boolean; at: number }
  | { op: "tableDelete" } | { op: "tableMerge" } | { op: "tableUnmerge" } | { op: "tableClear" } | { op: "tableToEquations" }
  | { op: "tableCellBg"; bg: ColorName | null }
  | { op: "tableValign"; valign: "top" | "middle" | "bottom" }
  | { op: "tableAlignColumns"; align: "left" | "center" | "right" }
  | { op: "tableWidth"; table: BlockId; col: number; width: number; avail: number }
  | { op: "tableNowrap"; table: BlockId; cols: [number, number]; nowrap: boolean }
  | { op: "tableDistribute"; table: BlockId }
  | { op: "tableHeaderRow"; table: BlockId } | { op: "tableHeaderCol"; table: BlockId }
  | { op: "tableMove"; to: number }
  | { op: "tableFill"; to: [number, number]; copy?: boolean };

/** 评论: `addComment` anchors on the selection (or the selected blocks). */
export type CommentOp =
  | { op: "addComment"; author: string; spans: Span[] }
  | { op: "addPageComment"; author: string; spans: Span[] }
  | { op: "replyComment"; id: string; author: string; spans: Span[] }
  | { op: "editReply"; id: string; reply: string; spans: Span[] }
  | { op: "deleteReply"; id: string; reply: string }
  | { op: "reactComment"; id: string; reply: string; who: string; emoji: string }
  | { op: "solveComment"; id: string; by: string | null }
  | { op: "deleteComment"; id: string };

export interface Reply { id: string; author: string; at: number; edited: number | null; spans: Span[]; reactions: [who: string, emoji: string][] }
export interface Thread {
  id: string;
  /** The words it is about, as last seen. */
  quote: string;
  /** 全文评论. */
  whole: boolean;
  solved: { by: string; at: number } | null;
  /** False: its anchor is gone (原文已删除). */
  anchored: boolean;
  replies: Reply[];
}

/** 设置 › 编辑: how typing behaves (`editor::core::Typing`); a key left out keeps its value. */
export interface Typing {
  mdShortcuts?: boolean; autoPair?: boolean; smartPunct?: boolean; calc?: boolean;
  /** 2 or 4 spaces, or 0 for a tab, in code blocks. */
  codeIndent?: 0 | 2 | 4;
  backspaceToTitle?: boolean;
  /** 中英文之间自动加空格. */
  cjkSpacing?: boolean;
  /** Vim 编辑模式 on (Normal at once) or off (what was pending dropped, an Insert ended as one step). */
  vim?: boolean;
  /** 代码块自动换行: new and pasted code blocks wrap (model.rs `set_code_wrap`; every page at once). */
  codeWrap?: boolean;
}

/** What Vim made of an op (`Change.vim`). `view`: what only the page does (rows by layout, half a page,
 *  the find bar, `n`/`N`, Flash's targets, history, the switcher, 目录, sidebar, 快捷键); `badge` the
 *  mode as the desktop shows it (`NORMAL · 2d`), `pending` the keys waiting. */
export interface VimOutcome {
  consumed: boolean;
  changed?: boolean;
  view: VimView | null;
  mode: "normal" | "insert" | "visual" | "visualLine";
  badge: string;
  pending: string;
  flashActive: boolean;
  /** In Flash: ignored (not taken), stay, cancelled, refresh (send `vimFlash` again), jumped. */
  flash?: "ignored" | "stay" | "cancelled" | "refresh" | "jumped";
  /** After `vimFlash`: each match in view and its label. */
  targets?: { block: BlockId; offset: number; to: number; label: string }[];
}
export type VimView =
  | { t: "moveVertical"; count: number; down: boolean; extend: boolean }
  | { t: "halfPage"; down: boolean }
  | { t: "openFind" }
  | { t: "findNext"; forward: boolean }
  | { t: "startFlash" }
  | { t: "jumpHistory"; forward: boolean }
  | { t: "openBufferSwitcher" } | { t: "toggleCatalogue" } | { t: "toggleSidebar" } | { t: "toggleShortcuts" };

export interface Copied { text: string; html: string; docxml: string }

/** One open document: an `editor::Core` living in wasm on the page's main thread (typing is synchronous). */
export interface DocSession {
  title(): Span[];
  icon(): string | null;
  cover(): string | null;
  /** The cover with its position (`setCover`'s shape). */
  coverAt?(): { src: string; x: number; y: number } | null;
  roots(): BlockId[];
  block(id: BlockId): RenderBlock;
  selection(): Selection;
  /** Blocks or table cells selected as a whole, beside `selection()`. */
  extra(): Extra;
  exec(op: Op): Change;
  copy(): Copied | null;
  /** 评论: the threads, oldest first. */
  threads(): Thread[];
  /** The front matter's YAML (属性), null when the page has none. */
  props(): string | null;
  setTyping(t: Typing): void;
  /** The word round `offset` (double-click), UAX #29: a run of 汉字 is a word a character, so use
   *  `wordAt` from @quiet/core/segment (Intl.Segmenter) for Chinese and Japanese. */
  wordAt(block: BlockId, offset: number): [number, number] | null;
  /** Vim's Visual selection in `block` (vim.rs `visual_range_in`: inclusive of the character under the
   *  caret, whole lines in `V`), UTF-16; null outside Visual or with Vim off. */
  vimVisualRange?(block: BlockId): [number, number] | null;
  /** Blocks in document order that a caret can stop in (`editor::core::units`). */
  units(): BlockId[];
  generation(): number;
  /** The document as saved: DocxXML for `.xml`, Markdown for `.md`; also the base the next `receive` merges against. */
  serialize(): Uint8Array;
  /** The document as DocxXML whatever its file is: what `Library.saveDoc` takes. */
  docxml(): string;
  /** `xml`, a `docxml()` of it, is now the file: the base the next `receive` merges against (as `serialize` makes it). */
  saved?(xml: string): void;
  /** 文档信息's counts as the page stands, unsaved edits too: 字数 / 字符数 (the title counted, as the
   *  desktop's), and the creation time its front matter gives (seconds; null: the library's record). */
  stats?(): { words: number; chars: number; created: number | null };
  /** A 搜索 hit opened (the desktop's `reveal_body_hit`): where `term` is in the body — the `nth` on the lines
   *  reading `line` (a hit's `anchor` from the library's search), else the first — to select and scroll
   *  to (UTF-16 offsets in the block's text). null: not in the text. */
  bodyHit?(term: string, line?: string | null, nth?: number): { block: number; start: number; end: number } | null;
  /** Another device's (or the sync's) version arrived: three-way merged in by the core. */
  receive(bytes: Uint8Array): Change;
  dispose(): void;
}

export interface Engine {
  open(bytes: Uint8Array, kind: "xml" | "md", name: string): DocSession;
  /** UI strings for a language, keyed by the Chinese source string (src/l10n); `loadStrings` it first. */
  strings(lang: string): Record<string, string>;
  /** Fetch a language's strings for `strings` (zh needs none: the keys are its text). */
  loadStrings(lang: string): Promise<Record<string, string>>;
  /** 代码块: highlight.rs's tokens, UTF-16 ranges; `cls` is comment, keyword, literal, string, number,
   *  builtin, type, title, tag or attr (colours from --doc-syntax-*). */
  highlight(code: string, lang: string): { from: number; to: number; cls: string }[];
  // 文档属性 (the desktop's editor/props.rs over fdl_core::props): read the front matter (`props()`) as
  // properties, write it back with these, then `{op:"setProps", yaml}`. Optional: an engine without them
  // (the playground's mock) shows the panel read-only
  /** The properties in order; a YAML the panel doesn't edit has `kind` null and its lines as `value`. */
  /** The colour panels' swatches in order (fdl_core::palette, the desktop's overlays.rs), and how many
   *  colours of one's own 最近使用 keeps and 我的配色 holds. Those two lists, like the colours last applied,
   *  are the desktop's preferences (per device, not the library): the shell keeps them with its own. */
  colorPalette?(): ColorPalette;
  /** A colour typed in a panel's hex field (`#3370FF`, `3370ff`, `#37f`) as written (`#3370ff`), or null. */
  customColor?(input: string): string | null;
  propsParse?(yaml: string): Prop[];
  /** `key` set to `value`, in its place or added last. Throws on an unknown kind. */
  propsSet?(yaml: string, key: string, value: PropValue): string;
  propsRemove?(yaml: string, key: string): string;
  propsRename?(yaml: string, from: string, to: string): string;
  /** `key` to position `to` (0 first). */
  propsMove?(yaml: string, key: string, to: number): string;
  /** A key not in `yaml` yet: `base`, else `base 1`, `base 2`… */
  propsFreeKey?(yaml: string, base: string): string;
  // Markdown (fdl_core markdown.rs). Optional: the playground's mock has no export
  /** A page (DocxXML or Markdown bytes) as Markdown, its pictures as links. */
  toMarkdown?(bytes: Uint8Array, kind: "xml" | "md", name: string): string;
  /** 导出 › Markdown (markdown.rs `export_to`): the text, the files to copy beside it into `assets`
   *  (`src` in `library`, `rel` in the export) and those it writes (a board's picture, a table's CSV). */
  exportMarkdown?(bytes: Uint8Array, kind: "xml" | "md", name: string, assets: string | null, library: string | null): MarkdownExport;
  /** 导入 Markdown: the text as DocxXML. */
  markdownToDocxml?(md: string): string;
}

export interface MarkdownExport { text: string; files: { src: string; rel: string }[]; generated: { rel: string; text: string }[] }

/** A property's value by kind (props::Value); a number as written (`4.50`), a date `YYYY-MM-DD`, a
 *  date and time `YYYY-MM-DDTHH:MM[:SS]`. */
export type PropValue =
  | { kind: "text"; value: string }
  | { kind: "list"; value: string[] }
  | { kind: "number"; value: string }
  | { kind: "checkbox"; value: boolean }
  | { kind: "date"; value: string }
  | { kind: "datetime"; value: string }
  | { kind: null; value: string };
export type Prop = { key: string } & PropValue;

/** Engine.colorPalette: DocxXML colour names, null for the default (row one's first swatch). */
export interface ColorPalette {
  /** 字体颜色, each with its light-look hex. */
  text: { name: string | null; hex: string }[];
  /** 背景颜色 (text highlights), 高亮块 fills, cell and block fills: two rows of eight. */
  highlight: (string | null)[]; callout: (string | null)[]; block: (string | null)[];
  hues: string[];
  recentMax: number; presetMax: number;
}

/** 最近使用 after picking a colour of one's own (settings.rs `remember_color`): first, once, at most `max`. */
export function rememberColor(recent: readonly string[], hex: string, max = 8): string[] {
  return [hex, ...recent.filter((c) => c !== hex)].slice(0, max);
}
