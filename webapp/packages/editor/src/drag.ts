// Dragging blocks by their handle (src/editor/drag.rs): past 4px the blocks lift into a card that
// follows the pointer; above / below a block the page shows a slot where they will land (black at
// 8%, radius 9, 4px past the column); at a block's left or right edge a 2px blue line says "beside
// it, as a column"; over a quote or callout's padding, "inside". Drop runs `moveBlocks`.
import { BLOCK_SEL, inTableCell } from "./positions";
import type { BlockId } from "@quiet/core";
import type { EditorApi } from "./api";

export type Place = "before" | "after" | "inside" | "left" | "right";
export interface Drop { target: BlockId; place: Place }

const EDGE = 48; // px at a block's side that mean "make a column"

/** The innermost block frame under a point that isn't one being moved. */
function blockAt(root: HTMLElement, x: number, y: number, moving: Set<BlockId>): HTMLElement | null {
  const els = document.elementsFromPoint(x, y);
  for (const el of els) {
    const b = (el as HTMLElement).closest?.<HTMLElement>(BLOCK_SEL);
    if (!b || !root.contains(b)) continue;
    let ok: HTMLElement | null = b;
    // never drop into the moved blocks themselves
    for (let p: HTMLElement | null = b; p && root.contains(p); p = p.parentElement?.closest<HTMLElement>("[data-block]") ?? null) if (moving.has(+p.dataset.block!)) ok = null;
    if (ok && ok.dataset.kind !== "column" && ok.dataset.kind !== "grid") return ok;
    if (ok && ok.dataset.kind === "column") return ok;
  }
  // between blocks: the nearest top-level one by y
  const tops = Array.from(root.querySelectorAll<HTMLElement>(":scope > .q-blocks > [data-block]")).filter(e => !moving.has(+e.dataset.block!) && e.offsetParent);
  let best: HTMLElement | null = null, bd = Infinity;
  for (const t of tops) { const r = t.getBoundingClientRect(); const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (d < bd) { bd = d; best = t } }
  return best;
}

export function dropAt(root: HTMLElement, x: number, y: number, moving: Set<BlockId>): Drop | null {
  const el = blockAt(root, x, y, moving);
  if (!el) return null;
  const id = +el.dataset.block!, kind = el.dataset.kind!;
  const r = el.getBoundingClientRect();
  if (kind === "column") {
    // an empty part of a column: after its last block
    const last = el.querySelector<HTMLElement>(":scope > .q-blocks > [data-block]:last-child");
    if (x < r.left + 16) return { target: id, place: "left" };
    if (x > r.right - 16) return { target: id, place: "right" };
    return last ? { target: +last.dataset.block!, place: "after" } : { target: id, place: "inside" };
  }
  // beside a top-level or in-column block: a column
  const inTable = inTableCell(el);
  if (!inTable && r.width > 160) {
    if (x < r.left + Math.min(EDGE, r.width / 5) && x >= r.left - 60) return { target: columnOf(el) ?? id, place: "left" };
    if (x > r.right - Math.min(EDGE, r.width / 5)) return { target: columnOf(el) ?? id, place: "right" };
  }
  if ((kind === "quote" || kind === "callout") && y > r.top + 8 && y < r.bottom - 8) {
    // inside a container: before / after its child under the pointer
    const kids = Array.from(el.querySelectorAll<HTMLElement>(":scope > .q-blocks > [data-block]"));
    for (const k of kids) { const kr = k.getBoundingClientRect(); if (y < kr.top + kr.height / 2) return { target: +k.dataset.block!, place: "before" } }
    const last = kids[kids.length - 1];
    return last ? { target: +last.dataset.block!, place: "after" } : { target: id, place: "inside" };
  }
  // a block with children: the first half of its own line is "before", below its line "after"
  const line = el.querySelector<HTMLElement>(":scope > .q-line") ?? el;
  const lr = line.getBoundingClientRect();
  const kids = el.querySelector<HTMLElement>(":scope > .q-children");
  if (kids && y > lr.bottom) return { target: id, place: "after" };
  return { target: id, place: y < (lr.top + lr.bottom) / 2 ? "before" : "after" };
}

/** A block that is a column's only child drops beside the column, not inside it. */
function columnOf(el: HTMLElement): BlockId | null {
  const col = el.parentElement?.closest<HTMLElement>("[data-kind=column]");
  return col ? +col.dataset.block! : null;
}

export interface Indicator { kind: "slot" | "line"; left: number; top: number; width: number; height: number; tint?: { left: number; top: number; width: number; height: number } }

/** Where to draw a drop, in coordinates of `host` (the editor's positioned wrapper). */
export function indicatorFor(root: HTMLElement, host: HTMLElement, d: Drop, movingHeight: number): Indicator | null {
  const el = root.querySelector<HTMLElement>(`[data-block="${d.target}"]`);
  if (!el) return null;
  const h = host.getBoundingClientRect(), r = el.getBoundingClientRect();
  const ox = -h.left + host.scrollLeft, oy = -h.top + host.scrollTop;
  if (d.place === "left" || d.place === "right") {
    const x = d.place === "left" ? r.left - 4 : r.right + 2;
    return { kind: "line", left: x + ox, top: r.top + oy, width: 2, height: r.height, tint: { left: r.left + ox, top: r.top + oy, width: r.width, height: r.height } };
  }
  if (d.place === "inside") return { kind: "slot", left: r.left - 4 + ox, top: r.bottom - 8 + oy, width: r.width + 8, height: Math.min(movingHeight, 120) };
  // the desktop opens the page there; the web draws the slot in the gap without moving the page
  void movingHeight;
  const gap = 13, hgt = 6;
  const y = d.place === "before" ? r.top - gap / 2 - hgt / 2 : r.bottom + gap / 2 - hgt / 2;
  return { kind: "slot", left: r.left - 4 + ox, top: y + oy, width: r.width + 8, height: hgt };
}
