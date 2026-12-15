// Where floating things may go (`crate::design::hang`): 4 off what they hang on (GAP), never closer
// than 8 to the edge of what is left of the window (EDGE). On a phone "what is left" is the visual
// viewport above the keyboard and above the editor's keyboard bar (`[data-keybar]`), so a menu or a
// popover opened while typing stays in sight, and moves as the keyboard comes and goes. Base UI's
// Positioner takes the result as `collisionPadding`; its flip, shift and size share it, and
// `--available-height` (mirrored as `--q-avail-h` for the editor's own CSS) is the room it leaves.
import * as React from "react";

export const GAP = 4;
export const EDGE = 8;
type Padding = { top: number; right: number; bottom: number; left: number };
const plain: Padding = { top: EDGE, right: EDGE, bottom: EDGE, left: EDGE };

/** The padding from the layout viewport's edges to the room a popup has (EDGE inside it). */
export function room(): Padding {
  if (typeof window === "undefined") return plain;
  const vv = window.visualViewport;
  if (!vv) return plain;
  let bottom = vv.offsetTop + vv.height;
  const bar = document.querySelector<HTMLElement>("[data-keybar]");
  if (bar) { const r = bar.getBoundingClientRect(); if (r.height > 0 && r.top < bottom) bottom = r.top; }
  return { top: vv.offsetTop + EDGE, left: vv.offsetLeft + EDGE, right: Math.max(EDGE, window.innerWidth - vv.offsetLeft - vv.width + EDGE), bottom: Math.max(EDGE, window.innerHeight - bottom + EDGE) };
}

const same = (a: Padding, b: Padding) => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;

/** `room()`, kept current while `on` (the popup is open): the visual viewport resizing or scrolling (a
 *  phone's keyboard rising, the page pinched) gives a new padding, and the Positioner places again. */
export function useRoom(on = true): Padding {
  const [pad, setPad] = React.useState<Padding>(plain);
  React.useLayoutEffect(() => {
    if (!on) return;
    const vv = window.visualViewport;
    const update = () => setPad((p) => { const n = room(); return same(p, n) ? p : n; });
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => { vv?.removeEventListener("resize", update); vv?.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, [on]);
  return pad;
}

/** Keeps the keys where they are (the editor's caret, a field): a press on the popup's face, outside
 *  its own fields, doesn't take focus. Spread on a Popup: `onMouseDown={keepFocus}`. */
export function keepFocus(e: React.MouseEvent) {
  if (!(e.target as HTMLElement).closest("input, textarea, select, [contenteditable=true]")) e.preventDefault();
}
