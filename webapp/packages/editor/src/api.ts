// What the editor hands to block / inline slots (L3), overlays and the input layer (L12).
import type { BlockId, Change, DocSession, Op, Pos, Selection } from "@quiet/core";
import type { Backend } from "@quiet/backend";
import type { EditorStore } from "./store";

export interface EditorApi {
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
}

/** The input layer's view of the editor (L12 owns `src/input/`: beforeinput, composition,
 *  MutationObserver read-back, touch). The editor installs one `InputController` on its root;
 *  keyboard commands, clipboard and drag stay with the editor. */
export interface InputHost {
  readonly root: HTMLElement;
  readonly api: EditorApi;
  exec(op: Op): Change;
  /** The core's selection, and the DOM's mapped to positions (null when outside the text). */
  selection(): Selection;
  readDomSelection(): Selection | null;
  domToPos(node: Node, offset: number): Pos | null;
  posToDom(p: Pos): { node: Node; offset: number } | null;
  /** The text of a block as it stands in the DOM right now (U+FFFC per object slot). */
  readBlockText(id: BlockId): string | null;
  /** The block whose text holds a DOM node. */
  blockOf(node: Node): BlockId | null;
  /** While composing, the view neither redraws the composing block nor moves the DOM selection. */
  setComposing(on: boolean, block?: BlockId): void;
  /** Throw away the DOM the browser wrote into a block and draw it again from the core. */
  redraw(id: BlockId): void;
  /** Read the DOM selection into the core (after a native caret move). */
  syncSelection(): void;
}
/** Installs listeners on `host.root`; returns the uninstaller. */
export type InputController = (host: InputHost) => () => void;
