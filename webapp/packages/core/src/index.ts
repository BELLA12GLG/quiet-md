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
/** Whole blocks selected (Esc / drag handle), or table cells. */
export type Extra = { blocks: BlockId[] } | { cells: { table: BlockId; rows: [number, number]; cols: [number, number] } } | null;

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

export interface FileInfo { src: string; name: string; size?: number; mime?: string; view?: "card" | "preview" | "inline" }

export interface Span { text: string; marks: Marks }

export type BlockKind =
  | { t: "text" }
  | { t: "heading"; level: number; seqAuto: boolean }
  | { t: "bullet" }
  | { t: "ordered"; seq: number | null }
  | { t: "todo"; done: boolean }
  | { t: "code"; lang: string; caption: string | null; wrap: boolean; showCode: boolean; raw: boolean; lines: boolean }
  | { t: "quote" }
  | { t: "callout"; emoji: string; bg: ColorName | null; border: ColorName | null; textColor: ColorName | null }
  | { t: "divider" }
  | { t: "image"; src: string; width: number | null; height: number | null; caption: string | null; crop: [number, number, number, number] | null; share: number | null }
  | { t: "table"; colWidths: number[]; headerRows: number; headerCol: boolean; caption: string | null; nowrap: boolean; rows: TableCell[][] }
  | { t: "grid" }
  | { t: "column"; ratio: number }
  | { t: "subPageList" }
  | { t: "countdown"; [k: string]: unknown }
  | { t: "file"; file: FileInfo }
  | { t: "board"; height: number; /** compact Excalidraw scene JSON, as `whiteboard` writes it */ scene: string }
  | { t: "dataTable"; src: string; view: string | null }
  | { t: "raw"; tag: string };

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
  selection: Selection;
  extra: Extra;
  /** Bumped on every change; the view and the save loop compare it. */
  generation: number;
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
  | { op: "setColor"; color: ColorName | null; bg: ColorName | null }
  | { op: "turnInto"; kind: BlockKind["t"]; level?: number }
  | { op: "setAlign"; align: RenderBlock["align"] }
  | { op: "toggleTodo"; block: BlockId } | { op: "toggleFold"; block: BlockId }
  | { op: "moveBlocks"; ids: BlockId[]; target: BlockId; place: "before" | "after" | "inside" | "left" | "right" }
  | { op: "paste"; html?: string; text?: string; markdown?: string }
  | { op: "insertBlocks"; docxml: string }
  | { op: "insertInline"; object: InlineObject }
  | { op: "setBlock"; block: BlockId; kind: BlockKind }
  | { op: "undo" } | { op: "redo" }
  | { op: "beginGroup" } | { op: "endGroup" } | { op: "breakCoalescing" };

export interface Copied { text: string; html: string; docxml: string }

/** One open document: an `editor::Core` living in wasm on the page's main thread (typing is synchronous). */
export interface DocSession {
  title(): Span[];
  icon(): string | null;
  cover(): string | null;
  roots(): BlockId[];
  block(id: BlockId): RenderBlock;
  selection(): Selection;
  exec(op: Op): Change;
  copy(): Copied | null;
  /** Blocks in document order that a caret can stop in (`editor::core::units`). */
  units(): BlockId[];
  generation(): number;
  /** The document as saved: DocxXML for `.xml`, Markdown for `.md`. */
  serialize(): Uint8Array;
  /** Another device's (or the sync's) version arrived: three-way merged in by the core. */
  receive(bytes: Uint8Array): Change;
  dispose(): void;
}

export interface Engine {
  open(bytes: Uint8Array, kind: "xml" | "md", name: string): DocSession;
  /** UI strings for a language, keyed by the Chinese source string (src/l10n). */
  strings(lang: string): Record<string, string>;
}
