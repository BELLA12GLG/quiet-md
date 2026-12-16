// 画板 block (src/editor/board.rs): the scene's static picture in the page (fdl_core's drawing,
// fitted as the desktop's thumbnail), 编辑 at the top right on hover, a double click or 编辑 opening
// the board over the window (the desktop puts it in the document's place under the header; the
// web's header belongs to the shell, so the overlay carries its own way back: the document's
// title › 画板, and Esc). Edits go back into the block as the board is drawn (`setBlock` →
// `Core::set_board`, one undo step per opening, as the desktop). The foot can be dragged to make
// the block taller or shorter (its `height`). Read-only pages show the picture and open the board
// in Excalidraw's view mode.
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@quiet/ui";
import type { BlockId, Op, RenderBlock, Span } from "@quiet/core";
import type { Backend } from "@quiet/backend";
import { BoardEditor, preloadBoard } from "./editor";
import { BoardPicture, isEmptyScene, usePicture } from "./preview";
import { ICON } from "./icons";
import { t as tr } from "./strings";

/** What a board block needs from the editor (L2's EditorApi has all of it; structural so this
 *  package doesn't depend on @quiet/editor). */
export interface BoardHost {
  readonly backend: Backend | null;
  readonly docPath: string | null;
  readonly dark: boolean;
  exec(op: Op): unknown;
  readonly session?: { title(): Span[] };
  t?(zh: string): string;
  /** The page can't be changed (a version, a shared read-only page). */
  readonly readOnly?: boolean;
  readonly lang?: string;
  readonly hooks?: { readonly readOnly?: boolean };
}
export interface BoardSlotProps { block: RenderBlock; editor: BoardHost; selected?: boolean }

const MIN_H = 120, MAX_H = 2400;
/** Boards open by document and block: kept if the editor draws the block afresh while it is open. */
const OPEN = new Set<string>();

function label(e: BoardHost, zh: string, en: string) { return e.t ? e.t(zh) : tr(e.lang, zh, en) }

export function BoardBlock({ block, editor }: BoardSlotProps) {
  const k = block.kind as Extract<RenderBlock["kind"], { t: "board" }>;
  const host = { backend: editor.backend, docPath: editor.docPath };
  const key = `${editor.docPath ?? ""}#${block.id}`;
  const [open, setOpenState] = useState(() => OPEN.has(key));
  const setOpen = (o: boolean) => { if (o) OPEN.add(key); else OPEN.delete(key); setOpenState(o) };
  const [drag, setDrag] = useState<number | null>(null);
  const ro = !!(editor.readOnly ?? editor.hooks?.readOnly);
  // (under the open board the picture isn't seen: drawn again when it closes)
  const pic = usePicture(open ? null : k.scene, editor.dark, host);
  const empty = isEmptyScene(k.scene);
  const height = drag ?? k.height;
  const box = useRef<HTMLDivElement>(null);

  const write = useCallback((scene: string, h = k.height) => { editor.exec({ op: "setBlock", block: block.id, kind: { t: "board", height: h, scene } }) }, [editor, block.id, k.height]);

  // the foot: drag to resize (pointer capture, so it follows outside the block)
  const startResize = (e: React.PointerEvent) => {
    if (ro) return;
    e.preventDefault(); e.stopPropagation();
    const y0 = e.clientY, h0 = k.height;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    let h = h0;
    const move = (ev: PointerEvent) => { h = Math.round(Math.min(MAX_H, Math.max(MIN_H, h0 + ev.clientY - y0))); setDrag(h) };
    const up = () => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      setDrag(null);
      if (h !== h0) write(k.scene, h);
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  };

  return (
    <div ref={box} className="qb-block" data-board-block={block.id} style={{ height, background: pic?.background }}
      onPointerEnter={preloadBoard} onDoubleClick={e => { e.preventDefault(); setOpen(true) }}>
      {pic && !empty && !open && <BoardPicture pic={pic} />}
      {empty && <div className="qb-empty">{label(editor, "空画板", "Empty board")}</div>}
      <button type="button" className="qb-edit" tabIndex={-1} onMouseDown={e => e.stopPropagation()} onClick={() => setOpen(true)}>
        <span className="qb-board-icon" style={{ ["--qb-i" as string]: ICON.whiteboard }} />{label(editor, ro ? "查看" : "编辑", ro ? "View" : "Edit")}
      </button>
      {!ro && <div className="qb-resize" onPointerDown={startResize} title={label(editor, "拖动调整高度", "Drag to resize")} />}
      {open && <BoardOverlay scene={k.scene} editor={editor} readOnly={ro} onScene={s => write(s)} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** The board over the window: a header with the way back, Excalidraw under it. @quiet/ui's Dialog
 *  (the page under it inert and kept from scrolling, focus inside) without its card; Esc is
 *  Excalidraw's first (a selection, a menu) and the board's own after (BoardEditor, which saves first). */
export function BoardOverlay({ scene, editor, readOnly, onScene, onClose }: { scene: string; editor: BoardHost; readOnly?: boolean; onScene(s: string): void; onClose(): void }) {
  const title = editor.session?.title().map(s => s.text).join("").trim() || label(editor, "无标题文档", "Untitled");
  return (
    <Dialog open onOpenChange={(o, d) => { if (!o && d.reason !== "escape-key") onClose() }}>
    <DialogContent closable={false} initialFocus={false} finalFocus={false} className="qb-overlay" data-theme={editor.dark ? "dark" : "light"} aria-label={label(editor, "画板", "Board")}>
      <DialogTitle className="sr-only">{label(editor, "画板", "Board")}</DialogTitle>
      <header className="qb-header">
        <button type="button" className="qb-back" onClick={onClose} aria-label={label(editor, "返回", "Back")}><span className="qb-board-icon" style={{ ["--qb-i" as string]: ICON["arrow-left"] }} /></button>
        <nav className="qb-crumbs"><button type="button" onClick={onClose}>{title}</button><span className="qb-board-icon qb-sep" style={{ ["--qb-i" as string]: ICON["chevron-right"] }} /><span>{label(editor, "画板", "Board")}</span></nav>
      </header>
      <BoardEditor scene={scene} standin={scene} host={{ backend: editor.backend, docPath: editor.docPath }} dark={editor.dark} lang={editor.lang} readOnly={readOnly} onScene={onScene} onClose={onClose} />
    </DialogContent>
    </Dialog>
  );
}

/** For L2's slot registry (`install` / `registerBlock("board", …)`). */
export type { BlockId };
