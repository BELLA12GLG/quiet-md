// Carrying rows: the sidebar's rows and the folder page's cards, picked up after a 4px move. Over
// the tree a row lands before, after or into a folder (sidebar_drop.rs); over a pane it opens
// there: its edge quarters split (tabs-and-splits.md §4), its middle a new tab.
import { useSyncExternalStore } from "react";
import type { Path } from "@quiet/backend";

export type Drop =
  | { t: "row"; path: Path; place: "before" | "after" | "into" }
  | { t: "pane"; pane: string; zone: "left" | "right" | "up" | "down" | "center" }
  | { t: "tab"; pane: string; index: number }
  | null;

export interface Carry { paths: Path[]; label: string; icon: string; x: number; y: number; drop: Drop; tab?: string }

let carry: Carry | null = null;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

export const dragging = () => carry;
export function setCarry(c: Carry | null) { carry = c; emit(); }
export function updateCarry(p: Partial<Carry>) { if (carry) { carry = { ...carry, ...p }; emit(); } }
export function useCarry() { return useSyncExternalStore((l) => { ls.add(l); return () => void ls.delete(l); }, () => carry); }

/** Press on `el` starts a carry once the pointer has moved 4px; `onDrop` gets where it was let go. */
export function pressToCarry(ev: React.PointerEvent, what: () => Omit<Carry, "x" | "y" | "drop">, aim: (x: number, y: number) => Drop, onDrop: (c: Carry) => void) {
  if (ev.button !== 0 || ev.pointerType === "touch") return;
  const x0 = ev.clientX, y0 = ev.clientY;
  let started = false;
  const move = (e: PointerEvent) => {
    if (!started) { if (Math.hypot(e.clientX - x0, e.clientY - y0) < 4) return; started = true; setCarry({ ...what(), x: e.clientX, y: e.clientY, drop: null }); document.body.dataset.carrying = ""; }
    updateCarry({ x: e.clientX, y: e.clientY, drop: aim(e.clientX, e.clientY) });
  };
  const up = () => {
    removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("keydown", esc);
    delete document.body.dataset.carrying;
    const c = carry; setCarry(null);
    if (started && c) {
      onDrop(c);
      // the click that follows the release is not a click on the row
      addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); }, { capture: true, once: true });
    }
  };
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { started = false; up(); } };
  addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("keydown", esc);
}

/** What lies under the pointer for a carry: a sidebar row, a tab strip or a pane. */
export function aimAt(x: number, y: number, carried: Path[]): Drop {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const row = el?.closest<HTMLElement>("[data-row-path]");
  if (row) {
    const path = row.dataset.rowPath!;
    if (carried.includes(path)) return null;
    const r = row.getBoundingClientRect();
    const f = (y - r.top) / r.height;
    const folder = row.dataset.rowFolder === "1";
    if (row.dataset.rowHeading === "1") return { t: "row", path, place: "into" };
    if (folder) return { t: "row", path, place: f < 0.25 ? "before" : f > 0.75 ? "after" : "into" };
    return { t: "row", path, place: f < 0.5 ? "before" : "after" };
  }
  const strip = el?.closest<HTMLElement>("[data-tab-strip]");
  if (strip) {
    const tabs = [...strip.querySelectorAll<HTMLElement>("[data-tab-id]")];
    let index = tabs.length;
    for (let i = 0; i < tabs.length; i++) { const r = tabs[i]!.getBoundingClientRect(); if (x < r.left + r.width / 2) { index = i; break; } }
    return { t: "tab", pane: strip.dataset.tabStrip!, index };
  }
  const pane = el?.closest<HTMLElement>("[data-pane]");
  if (pane) {
    const r = pane.getBoundingClientRect();
    const fx = (x - r.left) / r.width, fy = (y - r.top) / r.height;
    const zone = fx < 0.25 ? "left" : fx > 0.75 ? "right" : fy < 0.25 ? "up" : fy > 0.75 ? "down" : "center";
    return { t: "pane", pane: pane.dataset.pane!, zone };
  }
  return null;
}
