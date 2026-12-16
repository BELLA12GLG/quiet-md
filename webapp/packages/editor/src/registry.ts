// Slots for the blocks and inline objects other lines draw (L3 rich blocks: images, tables, boards,
// equations, files, buttons…). The editor draws text, headings, lists, to-dos, quotes, callouts,
// columns, dividers and code text itself; anything else goes to a registered component, or to a
// placeholder when none is registered.
import type { ComponentType } from "react";
import type { BlockId, InlineObject, RenderBlock } from "@quiet/core";
import type { EditorApi } from "./api";

export interface BlockSlotProps {
  block: RenderBlock;
  editor: EditorApi;
  /** Draw child blocks (a table's cells, a container's children) with the editor's own views. */
  renderBlocks: (ids: BlockId[]) => React.ReactNode;
  selected: boolean;
}
export interface InlineSlotProps {
  object: InlineObject;
  block: BlockId;
  /** The object's offset (UTF-16) in its block. */
  offset: number;
  editor: EditorApi;
  selected: boolean;
}
/** The code block's frame when L3 registers "code": the editor's editable code text comes as `content`. */
/** `editing`: the caret is in the block (a Mermaid block shows its code above the diagram meanwhile). */
export interface CodeSlotProps extends BlockSlotProps { content: React.ReactNode; editing?: boolean }
/** A button in the format bar (L3's 评论), after the editor's own. */
export interface FormatToolProps { editor: EditorApi }
/** A column beside the page (L3's 评论 pane, comments.rs `comment_layer`). The editor measures where
 *  each comment's words are (`tops`: thread id → px from the column's top; `draft`: a new comment's
 *  place, the selection's line) and gives the page's right `room` px when the column calls `setRoom`
 *  (0: no column, the page as wide as it was). */
export interface AsideProps { editor: EditorApi; tops: Map<string, number>; setRoom(px: number): void }
/** Token ranges for a code block's text (UTF-16, within the block): L3's highlighter. */
export type Highlighter = (code: string, lang: string) => { from: number; to: number; cls: string }[];

const blocks = new Map<string, ComponentType<BlockSlotProps>>();
const inlines = new Map<string, ComponentType<InlineSlotProps>>();
let highlighter: Highlighter | null = null;
const tools: ComponentType<FormatToolProps>[] = [];
const keyHandlers: ((editor: EditorApi, e: KeyboardEvent) => boolean)[] = [];
let aside: ComponentType<AsideProps> | null = null;
let commenter: ((editor: EditorApi, at: { blocks?: BlockId[] }) => boolean) | null = null;
let markClass: ((editor: EditorApi, comments: string[]) => string | null) | null = null;
const commands = new Map<string, (editor: EditorApi) => void>();
let pageEnd: ComponentType<{ editor: EditorApi }> | null = null;
const listeners = new Set<() => void>();

/** Draw blocks of kind `t` (RenderBlock.kind.t) with `C`. The editor wraps it in a non-editable
 *  frame with the block handle, selection and comments; `C` draws only the content. */
export function registerBlock(t: string, C: ComponentType<BlockSlotProps>) { blocks.set(t, C); for (const l of listeners) l() }
/** Draw inline objects of kind `t` (InlineObject.t) with `C`, inside a contenteditable=false slot
 *  that counts as one character (U+FFFC). */
export function registerInline(t: string, C: ComponentType<InlineSlotProps>) { inlines.set(t, C); for (const l of listeners) l() }
export function registerHighlighter(h: Highlighter) { highlighter = h; for (const l of listeners) l() }
/** Add a button to the format bar (L3: CommentButton); the editor's own 评论 button gives way to it. */
/** The class of commented words (L3's commentMarkClass: open, hovered, active); null leaves them plain.
 *  When what it returns changes, call `editor.redraw()`. */
export function registerMarkClass(f: (editor: EditorApi, comments: string[]) => string | null) { markClass = f; for (const l of listeners) l() }
/** A key the blocks handle (L3's ⌘⌥M 评论): run before the editor's own; true = handled (it calls
 *  preventDefault itself; the editor stops the event there). */
export function registerKeyHandler(f: (editor: EditorApi, e: KeyboardEvent) => boolean) { if (!keyHandlers.includes(f)) keyHandlers.push(f) }
/** The column beside the page (L3's CommentsAside). */
export function registerAside(C: ComponentType<AsideProps>) { aside = C; for (const l of listeners) l() }
/** Start a comment (the block menu's 评论: on `blocks`; else on the selection): L3's startComment.
 *  False: nothing to comment on. Without one the editor sends a "q-comment" event from its root. */
export function registerCommenter(f: (editor: EditorApi, at: { blocks?: BlockId[] }) => boolean) { commenter = f; for (const l of listeners) l() }
/** What follows the last block, before 子文档 / 反向引用 (render.rs: L3's 全文评论, `page_comments`). */
export function registerPageEnd(C: ComponentType<{ editor: EditorApi }>) { pageEnd = C; for (const l of listeners) l() }
/** A command a menu outside the page runs by name (`EditorApi.command`): L3's "pageComment", "commentHistory". */
export function registerCommand(name: string, f: (editor: EditorApi) => void) { commands.set(name, f) }
export function registerFormatTool(C: ComponentType<FormatToolProps>) { if (!tools.includes(C)) tools.push(C); for (const l of listeners) l() }

export const registry = {
  block: (t: string) => blocks.get(t),
  inline: (t: string) => inlines.get(t),
  highlighter: () => highlighter,
  markClass: () => markClass,
  aside: () => aside,
  commenter: () => commenter,
  command: (name: string) => commands.get(name),
  pageEnd: () => pageEnd,
  keyHandlers: () => keyHandlers as readonly ((editor: EditorApi, e: KeyboardEvent) => boolean)[],
  formatTools: () => tools as readonly ComponentType<FormatToolProps>[],
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
};

/** What L3's `install` takes. */
export const slots = { registerBlock, registerInline, registerHighlighter, registerFormatTool, registerMarkClass, registerKeyHandler, registerAside, registerCommenter, registerCommand, registerPageEnd };
