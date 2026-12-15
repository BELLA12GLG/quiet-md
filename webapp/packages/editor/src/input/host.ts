// The seam between the editor view (L2: rendering, DOM ↔ Pos mapping) and the input layer (L12:
// turning what the person types, dictates, corrects or pastes into `Op`s). The view implements
// `InputHost`; `attachInput(host)` hangs the listeners on `host.root` and returns the controller.
import type { BlockId, Change, DocSession, Pos } from "@quiet/core";

export interface DomPoint { node: Node; offset: number }

export interface ApplyOptions {
  /** These blocks' DOM already shows the text the core now holds (the browser typed it, or an IME
   *  composed it): leave their text nodes alone, patch only what differs (marks, inline objects),
   *  so the IME, autocorrect and spellcheck keep their state. A view that cannot tell redraws. */
  domCurrent?: BlockId[];
  /** These blocks' DOM was written by the browser and is not what the core now holds (a bracket
   *  paired, a sum answered): mount their text afresh rather than patch what React no longer drew. */
  domStale?: BlockId[];
  /** Do not move the DOM selection (the browser already put it where the core has it). */
  keepSelection?: boolean;
}

export interface InputHost {
  /** The contenteditable root every block renders under. */
  root: HTMLElement;
  session: DocSession;
  /** The element that renders block `id` (`data-block`), if it is on the page. */
  blockEl(id: BlockId): HTMLElement | null;
  /** A DOM point to a position in the model (UTF-16), or null outside editable text. */
  posFromDom(node: Node, offset: number): Pos | null;
  /** A position in the model to a DOM point. */
  domFromPos(pos: Pos): DomPoint | null;
  /** The block's text as the model counts it, read from the DOM (an inline object is one U+FFFC). */
  readText(id: BlockId): string;
  /** Redraw what `change` names and put the DOM selection at `change.selection`. */
  apply(change: Change, opts?: ApplyOptions): void;
  /** Optional: is the block plain editable text the browser may type into (not code with its own
   *  input, not a table cell the view handles)? Defaults to "has a `data-text` element". */
  editable?(id: BlockId): boolean;
  /** Optional: the core's caret is on a block the browser can't put its own in (a picture, a file, just
   *  pressed): the DOM's selection is where the press left it, stale, and isn't read back meanwhile. */
  holdsCaret?(): boolean;
}

export interface InputOptions {
  /** Take `paste` (and `insertFromPaste`). Off when the view's clipboard code handles it. Default on. */
  paste?: boolean;
  /** Log every event the pipeline sees, for the test bench. */
  trace?: (line: string) => void;
}

export interface InputController {
  /** An IME composition is in progress: the browser owns the DOM of `composingBlock`. The view
   *  must not redraw that block or set the DOM selection until it ends. */
  readonly composing: boolean;
  readonly composingBlock: BlockId | null;
  /** Commit what the browser has typed into the DOM but the core has not seen yet. */
  flush(): void;
  /** Run an op from a button (the keyboard bar, a menu): flushes first, keeps the keyboard up. */
  exec(op: import("@quiet/core").Op): Change | null;
  /** Subscribe to every change the input layer made (the keyboard bar's pressed states). */
  onChange(fn: (c: Change) => void): () => void;
  destroy(): void;
}
