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
