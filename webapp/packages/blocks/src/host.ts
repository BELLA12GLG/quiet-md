// What the blocks need from the editor (L2) and the engine (L1). The editor's slot props
// (`BlockSlotProps` / `InlineSlotProps` in @quiet/editor's registry) are structurally these, so the
// package builds and its gallery runs without the editor package; `install` takes the editor's
// register functions. What the contract doesn't have yet (table ops, comment threads) is optional
// here: proposed to the lead (L0) for @quiet/core, and the gallery's session implements them.
import type { ComponentType, ReactNode } from "react";
import type { BlockId, Change, DocSession, InlineObject, Op, RenderBlock, Span } from "@quiet/core";
import type { Backend } from "@quiet/backend";

/** Ops the blocks send beyond `Op` (proposed for the contract; crates/web-core maps each onto
 *  fdl_core::editor::table_ops / Core's comment methods). */
export type BlocksOp =
  | Op
  | { op: "setBlockBg"; bg: string | null }
  | { op: "deleteBlock"; block: BlockId }
  | { op: "tableInsert"; table: BlockId; cols: boolean; at: number }
  | { op: "tableDelete" } | { op: "tableMerge" } | { op: "tableUnmerge" } | { op: "tableClear" } | { op: "tableToEquations" }
  | { op: "tableCellBg"; bg: string | null }
  | { op: "tableValign"; valign: "top" | "middle" | "bottom" }
  | { op: "tableAlignColumns"; align: "left" | "center" | "right" }
  | { op: "tableWidth"; table: BlockId; col: number; width: number; avail: number }
  | { op: "tableNowrap"; table: BlockId; cols: [number, number]; nowrap: boolean }
  | { op: "tableDistribute"; table: BlockId }
  | { op: "tableHeaderRow"; table: BlockId } | { op: "tableHeaderCol"; table: BlockId }
  | { op: "tableMove"; to: number }
  | { op: "tableFill"; to: [number, number]; copy?: boolean }
  | { op: "addComment"; author: string; spans: Span[] }
  | { op: "addPageComment"; author: string; spans: Span[] }
  | { op: "replyComment"; id: string; author: string; spans: Span[] }
  | { op: "reactComment"; id: string; reply: string; who: string; emoji: string }
  | { op: "solveComment"; id: string; by: string | null }
  | { op: "deleteComment"; id: string }
  | { op: "editReply"; id: string; reply: string; spans: Span[] }
  | { op: "deleteReply"; id: string; reply: string }
  | { op: "fileToInline"; block: BlockId }
  | { op: "inlineToFile"; at: { block: BlockId; offset: number }; view: "card" | "preview" }
  /** An equation, button or reminder replaced in place, its marks kept (one undo step). */
  | { op: "setInline"; block: BlockId; offset: number; object: InlineObject };

/** A cell selection as the engine keeps it (`CellSel`): `kind` says a row or column bar chose it. */
export interface CellSelection { table: BlockId; rows: [number, number]; cols: [number, number]; kind?: "range" | "rows" | "cols" }

export interface Reply { id: string; author: string; at: number; edited: number | null; spans: Span[]; reactions: [string, string][] }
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

/** The session as the blocks use it. */
export interface BlocksSession extends DocSession {
  threads?(): Thread[];
  /** The Change of an op beyond the contract; also carries `comment` (a new thread's id). */
  exec(op: Op): Change;
}

/** The editor as a block sees it: L2's `EditorApi` covers this. */
export interface BlockHost {
  readonly session: BlocksSession;
  readonly backend: Backend | null;
  /** The open document's path (for `assetUrl`, `putAsset`). */
  readonly path: string;
  /** Run an op through the editor's store (redraws what it changed). */
  exec(op: BlocksOp): Change & { comment?: string };
  /** Subscribe to a block's redraws (`store.subscribeBlock`). */
  subscribe?(id: BlockId, l: () => void): () => void;
  /** Open another document: a mention, a sub-page. */
  openDoc?(id: string): void;
  /** A document's title now (mentions show it live); null: the document is gone (此文档已被删除).
   *  Without this method a mention shows the title it was saved with. */
  docTitle?(id: string): string | null;
  /** A document's icon (emoji), null for none. */
  docIcon?(id: string): string | null;
  /** 按钮 › 复制页面: duplicate the open page. */
  duplicatePage?(): void;
  /** Open a web link (the app may confirm first); default: a new tab. */
  openLink?(href: string): void;
  /** Scroll a block into view and put the caret there (a footnote's definition). */
  revealBlock?(id: BlockId): void;
  /** The document's sub-pages for 子页面列表. */
  subPages?(): { id: string; title: string; icon: string | null }[];
  /** Who comments: the signed-in name, or the device's. */
  readonly user?: string;
  /** Ask the editor to show the comment panel at a thread (the panel itself is ours). */
  focusComment?(id: string | null): void;
  /** 阅读模式 / a read-only page: the blocks show no editing affordances. */
  readonly readOnly?: boolean;
  /** A short notice (复制成功, 已删除 with undo). */
  /** Redraw blocks (all when `ids` is left out): commented words after the comment state changes. */
  redraw?(ids?: BlockId[]): void;
  toast?(message: string, kind?: "success" | "error" | "info", action?: { label: string; run(): void }): void;
  /** A block's parent (store.parents), null at the top. */
  parentOf?(id: BlockId): BlockId | null;
  /** Interface language strings (src/l10n, keyed by the Chinese source). */
  t?(zh: string): string;
}

export interface BlockProps {
  block: RenderBlock;
  editor: BlockHost;
  renderBlocks: (ids: BlockId[]) => ReactNode;
  selected: boolean;
}
export interface InlineProps {
  object: InlineObject;
  block: BlockId;
  offset: number;
  editor: BlockHost;
  selected: boolean;
}
export type Highlighter = (code: string, lang: string) => { from: number; to: number; cls: string }[];

export interface Registry {
  registerBlock(t: string, C: ComponentType<any>): void;
  registerInline(t: string, C: ComponentType<any>): void;
  registerHighlighter?(h: Highlighter): void;
  /** A button in the format bar after the editor's own (L2 `registerFormatTool`). */
  registerFormatTool?(C: ComponentType<{ editor: any }>): void;
  /** The class of commented words (L2 `registerMarkClass`); call `redraw` when it changes. */
  registerMarkClass?(f: (editor: any, comments: string[]) => string | null): void;
  /** A key handler run before the editor's own shortcuts (L2 `registerKeyHandler`); true = handled. */
  registerKeyHandler?(f: (editor: any, e: KeyboardEvent) => boolean): void;
}

/** A UI string in the interface language (Chinese is the key). */
export const tr = (editor: BlockHost | null | undefined, zh: string) => editor?.t?.(zh) ?? zh;
