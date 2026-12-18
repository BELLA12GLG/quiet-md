// What the blocks need from the editor (L2) and the engine (L1). The editor's slot props
// (`BlockSlotProps` / `InlineSlotProps` in @quiet/editor's registry) are structurally these, so the
// package builds and its gallery runs without the editor package; `install` takes the editor's
// register functions.
import type { ComponentType, ReactNode } from "react";
import type { BlockId, Change, DocSession, InlineObject, Op, RenderBlock, Span } from "@quiet/core";
import type { Backend } from "@quiet/backend";

/** The ops the blocks send: all in the contract now (table, comment and inline-object ops, L1 c1f11966). */
export type BlocksOp = Op;
export type { CellSelection, Reply, Thread } from "@quiet/core";
/** The session as the blocks use it. */
export type BlocksSession = DocSession;

/** The editor as a block sees it: L2's `EditorApi` covers this. */
export interface BlockHost {
  readonly session: BlocksSession;
  readonly backend: Backend | null;
  /** The open document's path (for `assetUrl`, `putAsset`). */
  readonly path: string;
  /** 设置 › 外观 › 文档 as the editor has it (EditorHooks.doc): 评论栏 "demand" opens the pane when needed. */
  readonly doc?: { readonly commentPane?: "" | "demand" };
  /** Run an op through the editor's store (redraws what it changed). */
  exec(op: BlocksOp): Change;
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
  toast?(message: string, kind?: "success" | "error" | "info", action?: { label: string; run(): void }, description?: string): void;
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

/** A component the editor puts in one of its slots: a function of its props, so one written against
 *  `BlockHost` takes the editor's fuller API (a class's `defaultProps` would have to match it exactly). */
export type Slot<P> = (props: P) => ReactNode;

export interface Registry {
  registerBlock(t: string, C: ComponentType<any>): void;
  registerInline(t: string, C: ComponentType<any>): void;
  registerHighlighter?(h: Highlighter): void;
  /** A button in the format bar after the editor's own (L2 `registerFormatTool`). */
  registerFormatTool?(C: Slot<{ editor: BlockHost }>): void;
  /** The class of commented words (L2 `registerMarkClass`); call `redraw` when it changes. */
  registerMarkClass?(f: (editor: BlockHost, comments: string[]) => string | null): void;
  /** A key handler run before the editor's own shortcuts (L2 `registerKeyHandler`); true = handled. */
  registerKeyHandler?(f: (editor: BlockHost, e: KeyboardEvent) => boolean): void;
  /** 评论 from the block menu (on blocks) or the editor's own button (L2 `registerCommenter`). */
  registerCommenter?(f: (editor: BlockHost, at: { blocks?: BlockId[] }) => boolean): void;
  /** What follows the last block (L2 `registerPageEnd`): 评论's 全文评论. */
  registerPageEnd?(C: Slot<{ editor: BlockHost }>): void;
  /** A command the page's menus run by name (L2 `registerCommand`): 评论's "pageComment", "commentHistory". */
  registerCommand?(name: string, f: (editor: BlockHost) => void): void;
  /** The column beside the page (L2 `registerAside`): 评论's pane. */
  registerAside?(C: Slot<{ editor: BlockHost; tops: Map<string, number>; setRoom(px: number): void }>): void;
}

/** A UI string in the interface language (Chinese is the key). */
export const tr = (editor: BlockHost | null | undefined, zh: string) => editor?.t?.(zh) ?? zh;
