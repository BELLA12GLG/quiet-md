// 表格 (src/editor/table.rs): the cell grid with its row and column bars, the insert pins on their
// boundaries, column resizing, moving lines by their grip, the 填充柄, and the selection of cells
// (a drag across cells, a press in a cell's left padding, a bar) that the toolbar (toolbar.tsx) and the
// cell menu (menus.tsx) act on. The view keeps no table state of its own beyond a gesture: every edit
// is an op, and the cell selection is the engine's (`select` with `extra.cells`, read back from `extra`).
import { useHang } from "../ui/hang";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPE, type ReactNode } from "react";
import type { BlockId } from "@quiet/core";
import { tr, type BlockHost, type BlockProps, type BlocksOp } from "../host";
import { Menu, MenuContent, MenuItem, MenuTrigger, Tooltip } from "../ui";
import { createPortal } from "react-dom";
import { useKatex } from "../math/katex";
import { CAPTION_EVENT } from "./menus";
import { Icon } from "../ui/icon";
import { CAPTION, canDrop, contains, docBg, expand, fillRegion, fillTarget, LONG, MIN_WIDTH, nowrapAt, OVERSCAN, REACH, REACH_R, ROW_GUESS, origin, span, widthsIn, type Range, type TableKind } from "./geom";
import { CellMenu, TableCorner } from "./menus";
import { TableToolbar } from "./toolbar";

/** A length the theme gives (`--table-bar` …), in px; `fallback` before there is an element to ask. */
const cssPx = (el: Element | null, name: string, fallback: number) => (el && parseFloat(getComputedStyle(el).getPropertyValue(name))) || fallback;

/** What the page scrolls in: the nearest ancestor that scrolls vertically, else the window. */
function scrollRoot(el: Element | null): Element | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll" || o === "overlay") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}
/** The rows merged cells hold together (`groups`): each row's first and last of its group. */
function groupsOf(t: TableKind): [number[], number[]] {
  const reach = t.rows.map((row, r) => row.reduce((m, c) => (c.colspan === 0 ? m : Math.max(m, r + Math.max(c.rowspan, 1) - 1)), r));
  const first: number[] = [], last: number[] = [];
  for (let r = 0; r < reach.length;) {
    let e = reach[r]!;
    for (let i = r + 1; i <= e && i < reach.length; i++) e = Math.max(e, reach[i]!);
    e = Math.min(e, reach.length - 1);
    for (let i = r; i <= e; i++) { first[i] = r; last[i] = e }
    r = e + 1;
  }
  return [first, last];
}
const rowKey = (t: TableKind, r: number) => t.rows[r]!.map(c => c.blocks.join(",")).join("|");

export type SelKind = "range" | "rows" | "cols";
/** The engine's cell selection, as `select` takes it: anchor and head slots. */
export interface Sel { anchor: [number, number]; head: [number, number]; kind: SelKind }

type Drag =
  | { t: "resize"; col: number; x0: number; w0: number; live: number }
  | { t: "bars"; cols: boolean; anchor: [number, number]; head: [number, number] }
  | { t: "range"; anchor: [number, number]; head: [number, number] | null; x0: number; y0: number }
  | { t: "move"; cols: boolean; line: number; a: number; b: number; from: number; at: number; started: boolean; drop: { to: number; off: number } | null }
  | { t: "fill"; to: [number, number] | null };

/** The cell selection as the engine keeps it (`extra().cells`, a bar's kind included). */
export function selFrom(extra: unknown, table: BlockId): Sel | null {
  const c = (extra as { cells?: { table: number; rows: [number, number]; cols: [number, number]; kind?: SelKind } } | null)?.cells;
  if (!c || c.table !== table) return null;
  return { anchor: [c.rows[0], c.cols[0]], head: [c.rows[1], c.cols[1]], kind: c.kind ?? "range" };
}
const engineExtra = (e: BlockHost): unknown => (e.session as unknown as { extra?: () => unknown }).extra?.() ?? null;

/** The raw rectangle of a selection (`CellSel::raw`): a bar's runs the whole way across. */
export function rawRange(t: TableKind, s: Sel): Range {
  const nr = Math.max(t.rows.length, 1), nc = Math.max(t.colWidths.length, 1);
  const cl = ([r, c]: [number, number]): [number, number] => [Math.min(r, nr - 1), Math.min(c, nc - 1)];
  const g = span(cl(s.anchor), cl(s.head));
  if (s.kind === "rows") { g.left = 0; g.right = nc - 1 }
  if (s.kind === "cols") { g.top = 0; g.bottom = nr - 1 }
  return g;
}

/** The table's controller: its selection and the ops, shared with the toolbar and menus. */
export interface TableCtl {
  id: BlockId;
  t: TableKind;
  editor: BlockHost;
  sel: Sel | null;
  range: Range | null;
  /** Select cells (null clears to the text selection). */
  select(s: Sel | null): void;
  /** Run a table op. */
  run(op: BlocksOp): void;
  danger: boolean;
  setDanger(d: boolean): void;
}

const isTouch = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

/** Every block id in the cells, nested ones too: whether the caret is in this table. */
function cellBlockIds(e: BlockHost, t: TableKind): Set<number> {
  const out = new Set<number>();
  const walk = (ids: number[]) => ids.forEach(id => {
    out.add(id);
    try {
      const b = e.session.block(id);
      walk(b.children);
      if (b.kind.t === "table") (b.kind as unknown as TableKind).rows.forEach(r => r.forEach(c => walk(c.blocks)));
    } catch { /* gone */ }
  });
  t.rows.forEach(r => r.forEach(c => walk(c.blocks)));
  return out;
}

/** A cell's words on one line, for the tip of a column that doesn't wrap. */
function cellText(e: BlockHost, ids: number[]): string {
  const out: string[] = [];
  const walk = (ids: number[]) => ids.forEach(id => { try { const b = e.session.block(id); const s = b.spans.map(x => x.text).join("").replace(/\n/g, " "); if (s) out.push(s); walk(b.children) } catch { /* gone */ } });
  walk(ids);
  return out.join("\n");
}

export function Table({ block, editor, renderBlocks, selected }: BlockProps) {
  const t = block.kind as unknown as TableKind;
  const id = block.id;
  const n = t.colWidths.length, nrows = t.rows.length;
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const colSegs = useRef<(HTMLDivElement | null)[]>([]);
  const rowSegs = useRef<(HTMLDivElement | null)[]>([]);
  const [avail, setAvail] = useState(0);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [sel, setSel] = useState<Sel | null>(() => selFrom(engineExtra(editor), id));
  const [insert, setInsert] = useState<{ cols: boolean; k: number } | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (d: Drag | null) => { dragRef.current = d; setDragState(d) };
  const [danger, setDanger] = useState(false);
  // 表格菜单 › 添加标题 / 编辑标题 opens the 表注's field (the editor's handle menu says so with this event).
  const [captionOpen, setCaptionOpen] = useState(false);
  useEffect(() => {
    const open = (ev: Event) => { if ((ev as CustomEvent).detail === id) setCaptionOpen(true) };
    addEventListener(CAPTION_EVENT, open);
    return () => removeEventListener(CAPTION_EVENT, open);
  }, [id]);
  const [filled, setFilled] = useState<{ before: Sel; to: [number, number]; gen: number; copy: boolean } | null>(null);
  const [edges, setEdges] = useState({ l: false, r: false, top: 0, h: 0 });
  const selRef = useRef(sel); selRef.current = sel;
  const tRef = useRef(t); tRef.current = t;
  // The bars' width (`BAR`) and the cell's left edge that selects it (`CELL_EDGE`), from the theme.
  const [geo, setGeo] = useState({ bar: 10, edge: 8 });
  const BAR = geo.bar, CELL_EDGE = geo.edge;
  // A long table: the rows drawn ([first, last], whole merge groups), and how tall the others were.
  const [win, setWin] = useState<[number, number]>([0, 30]);
  const heights = useRef(new Map<string, number>());

  // The text column's width: an unsized table fills it (`widths_in`), a resize commits against it.
  useLayoutEffect(() => {
    const el = root.current; if (!el) return;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth));
    ro.observe(el); setAvail(el.clientWidth);
    const g = { bar: cssPx(el, "--table-bar", 10), edge: cssPx(el, "--table-cell-edge", 8) };
    setGeo(p => (p.bar === g.bar && p.edge === g.edge ? p : g));
    return () => ro.disconnect();
  }, []);

  const widths = useMemo(() => {
    const w = widthsIn(t.colWidths, avail || n * 100);
    if (drag?.t === "resize" && drag.col < w.length) w[drag.col] = drag.live;
    return w;
  }, [t.colWidths, avail, n, drag]);
  const total = widths.reduce((a, b) => a + b, 0);
  const xOf = (c: number) => widths.slice(0, c).reduce((a, b) => a + b, 0);

  const select = useCallback((s: Sel | null) => {
    const selection = editor.session.selection();
    if (!s) { editor.exec({ op: "select", selection }); setSel(null); return }
    const g = s;
    editor.exec({ op: "select", selection, extra: { cells: { table: id, rows: [g.anchor[0], g.head[0]], cols: [g.anchor[1], g.head[1]], kind: g.kind } } } as unknown as BlocksOp);
    // The engine clamps and keeps it; what it says back is the truth.
    setSel(selFrom(engineExtra(editor), id));
    window.getSelection()?.removeAllRanges();
  }, [editor, id]);
  const run = useCallback((op: BlocksOp) => {
    // The cells drawn as selected are the ones acted on, should something (an undo) have dropped them meanwhile.
    const s = selRef.current;
    if (s && !selFrom(engineExtra(editor), id))
      editor.exec({ op: "select", selection: editor.session.selection(), extra: { cells: { table: id, rows: [s.anchor[0], s.head[0]], cols: [s.anchor[1], s.head[1]], kind: s.kind } } } as unknown as BlocksOp);
    const c = editor.exec(op);
    setSel(selFrom(c.extra, id));
    setFilled(null);
  }, [editor, id]);

  // Another view may have moved the selection on (typing, a click elsewhere): read it again after
  // each gesture, and when the block is redrawn.
  useEffect(() => {
    const sync = () => { const s = selFrom(engineExtra(editor), id); setSel(p => (JSON.stringify(p) === JSON.stringify(s) ? p : s)) };
    sync();
    addEventListener("pointerup", sync); addEventListener("keyup", sync);
    return () => { removeEventListener("pointerup", sync); removeEventListener("keyup", sync) };
  }, [editor, id, block]);

  // A press outside the table (and outside its menus and toolbar) ends its being active and its cell
  // selection; Esc gives the selection up too.
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (root.current?.contains(el) || el?.closest?.(".qb-pop, .qb-table-toolbar, .qb-table-fillopts, .qb-tip")) return;
      setFocus(false);
      if (selRef.current) select(null);
    };
    // Esc: gives the cell selection up; with a caret in one of this table's cells, selects that cell
    // (view.rs on_escape, as 飞书: the cell outlined, its 填充柄 at the corner).
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || document.querySelector(".qb-pop, .q-slash, [data-base-ui-popup], [data-radix-popper-content-wrapper], [role=dialog]")) return;
      if (selRef.current) return select(null);
      const s = editor.session.selection();
      if (editor.readOnly || s.anchor.block !== s.head.block || s.anchor.offset !== s.head.offset) return;
      const cell = root.current?.querySelector(`[data-text="${s.head.block}"]`)?.closest<HTMLElement>(".qb-table-cell");
      if (!cell || cell.closest(".qb-table") !== root.current) return;
      const r = +cell.dataset.r!, c = +cell.dataset.c!;
      select({ anchor: [r, c], head: [r, c], kind: "range" } as Sel);
    };
    addEventListener("pointerdown", down, true); addEventListener("keydown", key, true);
    return () => { removeEventListener("pointerdown", down, true); removeEventListener("keydown", key, true) };
  }, [select]);

  // The grid slot under a point, from the bars' segments (`slot_at`); `clamp` maps points outside to the edge slot.
  const slotAt = (x: number, y: number, clamp: boolean): [number, number] | null => {
    const find = (segs: (HTMLDivElement | null)[], v: number, cols: boolean) => {
      const sp = segs.slice(0, cols ? n : nrows).map(s => { const b = s!.getBoundingClientRect(); return (cols ? [b.left, b.right] : [b.top, b.bottom]) as [number, number] });
      const i = sp.findIndex(([a, z]) => v >= a && v < z);
      if (i >= 0) return i;
      if (!clamp || !sp.length) return null;
      return v < sp[0]![0] ? 0 : sp.length - 1;
    };
    const r = find(rowSegs.current, y, false), c = find(colSegs.current, x, true);
    return r === null || c === null ? null : [r, c];
  };

  // ---- gestures: one pointer at a time, followed on the window
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current; if (!d) return;
      if (d.t === "resize") setDrag({ ...d, live: Math.max(d.w0 + e.clientX - d.x0, MIN_WIDTH) });
      else if (d.t === "bars") {
        // The drag keeps its own anchor and head: the engine sends the rectangle back sorted.
        const at = slotAt(e.clientX, e.clientY, true);
        if (!at) return;
        const head: [number, number] = d.cols ? [0, at[1]] : [at[0], 0];
        if (head[0] !== d.head[0] || head[1] !== d.head[1]) { setDrag({ ...d, head }); select({ anchor: d.anchor, head, kind: d.cols ? "cols" : "rows" }) }
      } else if (d.t === "range") {
        if (Math.abs(e.clientX - d.x0) < 3 && Math.abs(e.clientY - d.y0) < 3 && !selRef.current) return;
        const ours = !!selRef.current;
        const at = slotAt(e.clientX, e.clientY, ours); if (!at) return;
        const head = origin(tRef.current, at[0], at[1]);
        if (head[0] === d.anchor[0] && head[1] === d.anchor[1]) { if (d.head) { setDrag({ ...d, head: null }); select(null) } return }
        if (!d.head || d.head[0] !== head[0] || d.head[1] !== head[1]) { setDrag({ ...d, head }); select({ anchor: d.anchor, head, kind: "range" }) }
        e.preventDefault();
      } else if (d.t === "fill") {
        const s = selRef.current, at = slotAt(e.clientX, e.clientY, true);
        if (!s || !at) return;
        const to = fillTarget(expand(tRef.current, rawRange(tRef.current, s)), at[0], at[1]);
        if (JSON.stringify(to) !== JSON.stringify(d.to)) setDrag({ ...d, to });
      } else if (d.t === "move") {
        const at = d.cols ? e.clientX : e.clientY;
        const started = d.started || Math.abs(at - d.from) > 2;
        setDrag({ ...d, at, started, drop: started ? dropAt(d.cols, d.a, d.b, e.clientX, e.clientY) : null });
      }
    };
    const up = () => {
      const d = dragRef.current; setDrag(null);
      if (!d) return;
      if (d.t === "resize") {
        const w = Math.round(Math.max(d.live, MIN_WIDTH));
        if (w !== Math.round(d.w0)) run({ op: "tableWidth", table: id, col: d.col, width: w, avail: Math.floor(avail) });
      } else if (d.t === "move") {
        const kind: SelKind = d.cols ? "cols" : "rows";
        if (d.started && d.drop) run({ op: "tableMove", to: d.drop.to });
        else if (!d.started) select({ anchor: d.cols ? [0, d.line] : [d.line, 0], head: d.cols ? [0, d.line] : [d.line, 0], kind });
      } else if (d.t === "fill" && d.to) {
        const before = selRef.current!;
        run({ op: "tableFill", to: d.to });
        setFilled({ before, to: d.to, gen: editor.session.generation(), copy: false });
      }
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    return () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up) };
  }, [drag?.t, avail]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Where lines `a..=b` would go with the pointer at (x, y): the nearest line boundary they may go
   *  to, within 20 of the table (`table_drop_at`), with the 2px line's offset in the grid. */
  function dropAt(cols: boolean, a: number, b: number, x: number, y: number) {
    const segs = (cols ? colSegs.current.slice(0, n) : rowSegs.current.slice(0, nrows)).map(s => s!.getBoundingClientRect());
    const g = gridRef.current!.getBoundingClientRect();
    const first = segs[0]!, last = segs[segs.length - 1]!;
    const [cv, c0, c1] = cols ? [y, g.top, g.bottom] : [x, g.left, g.right];
    if (cv < c0 - 20 || cv > c1 + 20) return null;
    const pos = segs.map(s => (cols ? s.left : s.top)).concat(cols ? last.right : last.bottom);
    const v = cols ? x : y;
    if (v < (cols ? first.left : first.top) - 20 || v > (cols ? last.right : last.bottom) + 20) return null;
    let k = 0;
    pos.forEach((p, i) => { if (Math.abs(p - v) < Math.abs(pos[k]! - v)) k = i });
    if (!canDrop(tRef.current, cols, a, b, k)) return null;
    return { to: k, off: pos[k]! - (cols ? g.left : g.top) - 1 };
  }

  // ---- the selection as drawn
  const range = sel ? expand(t, rawRange(t, sel)) : null;
  const barSel = sel && sel.kind !== "range" ? sel.kind : null;
  const isDanger = danger && !!barSel;
  const whole = selected;
  const caretIn = useMemo(() => {
    try { return cellBlockIds(editor, t).has(editor.session.selection().head.block) } catch { return false }
  }, [editor, t, sel, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = !!drag;
  // 阅读 (a ReadView): the grid and its cells only: no bars, grips, insert pins, resizers, cell
  // selection, fill handle or menus.
  const ro = !!editor.readOnly;
  const active = !ro && (whole || focus || caretIn || !!sel || busy || !!insert || hover);
  const moving = drag?.t === "move" && drag.started ? drag : null;
  const filling = drag?.t === "fill" && drag.to && range ? fillRegion(range, drag.to) : null;
  const corner = range && sel?.kind === "range" && !isDanger && !moving && (!drag || drag.t === "fill") ? [range.bottom, range.right] : null;
  const fillOpts = filled && sel && !drag && filled.gen === editor.session.generation() ? filled : null;
  const touch = isTouch();
  const ctl: TableCtl = { id, t, editor, sel, range, select, run, danger, setDanger };
  const ctlRef = useRef(ctl); ctlRef.current = ctl;


  // Lines being moved ride the pointer, kept within the table (`table_lift`).
  let lift: { cols: boolean; a: number; b: number; off: number; lo: number; hi: number } | null = null;
  if (moving && gridRef.current) {
    const segs = moving.cols ? colSegs.current.slice(0, n) : rowSegs.current.slice(0, nrows);
    const r = (i: number) => segs[i]!.getBoundingClientRect();
    const g = gridRef.current.getBoundingClientRect();
    const [sa, sb, f, l] = [r(moving.a), r(moving.b), r(0), r(segs.length - 1)];
    const d = moving.at - moving.from;
    const [min, max] = moving.cols ? [f.left - sa.left, l.right - sb.right] : [f.top - sa.top, l.bottom - sb.bottom];
    const [lo, hi] = moving.cols ? [sa.left - g.left, sb.right - g.left] : [sa.top - g.top, sb.bottom - g.top];
    lift = { cols: moving.cols, a: moving.a, b: moving.b, off: Math.min(Math.max(d, min), max), lo, hi };
  }

  // The clip's edges: a side the scroll cuts gets a closing line and a shade inward (Feishu's).
  const measureEdges = () => {
    const s = scroller.current, g = gridRef.current, o = root.current?.firstElementChild as HTMLElement | null;
    if (!s || !g || !o) return;
    const ob = o.getBoundingClientRect(), gb = g.getBoundingClientRect();
    const e = { l: s.scrollLeft > 0.5, r: s.scrollLeft < s.scrollWidth - s.clientWidth - 0.5, top: gb.top - ob.top + BAR, h: gb.height - BAR };
    setEdges(p => (p.l === e.l && p.r === e.r && p.top === e.top && p.h === e.h ? p : e));
  };
  useLayoutEffect(measureEdges);

  // ---- a long table, and its pinned header row
  const long = nrows > LONG;
  const [gFirst, gLast] = useMemo(() => groupsOf(t), [t]);
  // A header row whose cells all end in it stays in view while the page scrolls under it (`sticky`).
  const sticky = t.headerRows > 0 && t.rows[0]!.every(c => c.colspan === 0 || c.rowspan <= 1);
  const caretRow = useMemo(() => {
    if (!long) return -1;
    try {
      const b = editor.session.selection().head.block;
      return t.rows.findIndex(row => cellBlockIds(editor, { ...t, rows: [row] }).has(b));
    } catch { return -1 }
  }, [editor, t, long, sel, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawn = useMemo(() => {
    if (!long) return null;
    const on = new Uint8Array(nrows);
    const mark = (a: number, b: number) => { if (a > b || a >= nrows || b < 0) return; for (let r = gFirst[Math.max(a, 0)]!; r <= gLast[Math.min(b, nrows - 1)]!; r++) on[r] = 1 };
    mark(0, Math.max(t.headerRows, 1) - 1);
    mark(win[0], win[1]);
    // (the rows typed in and the selection's ends are drawn wherever they are)
    if (caretRow >= 0) mark(caretRow, caretRow);
    if (range) { mark(range.top, range.top); mark(range.bottom, range.bottom) }
    return on;
  }, [long, nrows, gFirst, gLast, win, caretRow, range?.top, range?.bottom, t.headerRows]); // eslint-disable-line react-hooks/exhaustive-deps
  const isDrawn = (r: number) => !drawn || drawn[r] === 1;
  // (the median of the rows measured: a few tall ones don't stretch every row not drawn yet)
  const known = () => { const hs = [...heights.current.values()].sort((x, y) => x - y); return hs.length ? hs[hs.length >> 1]! : ROW_GUESS };
  const guess = long ? known() : ROW_GUESS;

  /** Follows the page: which rows are near it, and how far the header row has to come down. */
  const follow = useCallback(() => {
    const g = gridRef.current, el = root.current; if (!g || !el) return;
    const sr = scrollRoot(el);
    const vb = sr ? sr.getBoundingClientRect() : { top: 0, bottom: innerHeight };
    const rows = rowSegs.current, N = tRef.current.rows.length;
    if (N > LONG) {
      const lo = vb.top - OVERSCAN, hi = vb.bottom + OVERSCAN;
      const at = (i: number) => rows[i]?.getBoundingClientRect();
      // (binary searches over the row bar's segments, which every row keeps)
      let a = 0, b = N - 1;
      while (a < b) { const m = (a + b) >> 1; const r = at(m); if (r && r.bottom < lo) a = m + 1; else b = m }
      let c = a, d = N - 1;
      while (c < d) { const m = (c + d + 1) >> 1; const r = at(m); if (r && r.top > hi) d = m - 1; else c = m }
      const next: [number, number] = (at(a)?.top ?? 0) > hi || (at(N - 1)?.bottom ?? 0) < lo ? [0, -1] : [a, c];
      setWin(p => (p[0] === next[0] && p[1] === next[1] ? p : next));
    }
    const s0 = rows[0];
    const pin = sticky && s0 ? (() => {
      // (the host's own offset, then the theme's `STICKY_TOP` below it)
      const off = cssPx(el, "--qb-sticky-top", 0) + cssPx(el, "--table-sticky-top", 26);
      const h = s0.getBoundingClientRect(), gb = g.getBoundingClientRect();
      return Math.min(Math.max(vb.top + off - h.top, 0), Math.max(gb.bottom - h.bottom, 0));
    })() : 0;
    g.style.setProperty("--qb-pin", `${pin}px`);
    if (pin > 0) g.dataset.stuck = ""; else delete g.dataset.stuck;
  }, [sticky]);
  useLayoutEffect(() => {
    if (long && drawn) {
      const rows = rowSegs.current;
      for (let r = 0; r < nrows; r++) if (drawn[r]) {
        const h = rows[r]?.getBoundingClientRect().height;
        if (h) heights.current.set(rowKey(t, r), h);
      }
    }
    follow();
  });
  useEffect(() => {
    let raf = 0;
    const on = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; follow() }) };
    addEventListener("scroll", on, true); addEventListener("resize", on);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", on, true); removeEventListener("resize", on) };
  }, [follow]);

  // ---- pieces
  const bars = (cols: boolean, i: number, on: boolean) => {
    const bg = whole ? "var(--q-table-bar-selected)" : on && isDanger ? "var(--q-danger-bar)" : on ? "var(--q-primary)" : "var(--q-handle-active)";
    return { background: active ? bg : undefined };
  };
  const barDown = (cols: boolean, i: number) => (e: RPE) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    setFocus(true); setDanger(false);
    const kind: SelKind = cols ? "cols" : "rows";
    const head: [number, number] = cols ? [0, i] : [i, 0];
    if (!e.shiftKey && sel?.kind === kind && range) {
      const [a, b] = cols ? [range.left, range.right] : [range.top, range.bottom];
      if (i >= a && i <= b) { setDrag({ t: "move", cols, line: i, a, b, from: cols ? e.clientX : e.clientY, at: cols ? e.clientX : e.clientY, started: false, drop: null }); return }
    }
    const anchor = e.shiftKey && sel?.kind === kind ? sel.anchor : head;
    select({ anchor, head, kind });
    if (e.pointerType !== "touch") setDrag({ t: "bars", cols, anchor, head });
  };
  const gripDown = (cols: boolean, i: number) => (e: RPE) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    setFocus(true);
    const kind: SelKind = cols ? "cols" : "rows";
    let g = range;
    const held = sel?.kind === kind && range && (cols ? i >= range.left && i <= range.right : i >= range.top && i <= range.bottom);
    if (!held) { const h: [number, number] = cols ? [0, i] : [i, 0]; select({ anchor: h, head: h, kind }); g = expand(t, rawRange(t, { anchor: h, head: h, kind })) }
    const [a, b] = cols ? [g!.left, g!.right] : [g!.top, g!.bottom];
    setDrag({ t: "move", cols, line: i, a, b, from: cols ? e.clientX : e.clientY, at: cols ? e.clientX : e.clientY, started: false, drop: null });
  };
  const doInsert = (cols: boolean, k: number) => (e: RPE) => {
    e.stopPropagation(); e.preventDefault();
    setInsert(null);
    run({ op: "tableInsert", table: id, cols, at: k });
  };
  // Only where the pointer is: a round "+" growing from its centre (0.15 s), as 飞书's.
  const plus = (x: number, y: number) => <span className="qb-table-plus" style={{ left: x - 8, top: y - 8 }}><Icon name="plus" size={11} /></span>;
  // On a touch screen there is no hover: the pins beside the selected lines show for a tap.
  const pinShown = (cols: boolean, k: number) => (insert?.cols === cols && insert.k === k) || (touch && !!range && sel?.kind === (cols ? "cols" : "rows") && (cols ? k === range.left || k === range.right + 1 : k === range.top || k === range.bottom + 1));
  const zone = (cols: boolean, k: number, at: number, below: boolean) => {
    const on = pinShown(cols, k);
    const style: CSSProperties = cols
      ? (on ? { left: at - 11, top: -15.4, width: 22, height: 24 } : { left: (k === 0 ? 0.5 : at - 2.5) - 6, top: -14, width: 15, height: 16 })
      : { left: -15.5, width: on ? 24 : 19, ...(below ? { bottom: -((on ? -11.5 : -8) + (on ? 22 : 15)) } : { top: on ? -11.5 : -8 }), height: on ? 22 : 15 };
    return (
      <Tooltip key={`z${k}`} label={tr(editor, cols ? "插入列" : "插入行")}>
        <div className="qb-table-zone" style={style} data-insert={`${cols ? "c" : "r"}${k}`}
          onPointerEnter={() => setInsert({ cols, k })} onPointerLeave={() => setInsert(p => (p?.cols === cols && p.k === k ? null : p))}
          onPointerDown={doInsert(cols, k)}>
          {on && (cols ? plus(11, 9) : plus(9, 11.5))}
        </div>
      </Tooltip>
    );
  };
  const grip = (cols: boolean, i: number, on: boolean) => !moving && (
    <div className={`qb-table-grip-row ${cols ? "qb-c" : "qb-r"}`} data-on={on || undefined}>
      <div className="qb-table-grip" data-grip={`${cols ? "c" : "r"}${i}`} onPointerDown={gripDown(cols, i)}>
        <span /><span />
      </div>
    </div>
  );

  // Column bar.
  const colBar: ReactNode[] = [];
  for (let c = 0; c < n; c++) {
    const on = barSel === "cols" && !!range && c >= range.left && c <= range.right;
    colBar.push(
      <div key={`cb${c}`} ref={el => { colSegs.current[c] = el }} className={`qb-table-seg qb-table-cseg${sticky ? " qb-pin" : ""}`} data-active={active || undefined} data-on={on || undefined}
        data-first={c === 0 || undefined} data-last={c + 1 === n || undefined}
        style={{ gridRow: 1, gridColumn: c + 2, ...bars(true, c, on) }} onPointerDown={active ? barDown(true, c) : undefined} data-bar={`c${c}`}>
        {active && grip(true, c, on)}
        {active && zone(true, c, 0, false)}
        {active && c + 1 === n && zone(true, n, widths[c]!, false)}
      </div>,
    );
  }
  // Row bar.
  const rowBar: ReactNode[] = [];
  for (let r = 0; r < nrows; r++) {
    const on = barSel === "rows" && !!range && r >= range.top && r <= range.bottom;
    rowBar.push(
      <div key={`rb${r}`} ref={el => { rowSegs.current[r] = el }} className="qb-table-seg qb-table-rseg" data-active={active || undefined} data-on={on || undefined}
        data-first={r === 0 || undefined} data-last={r + 1 === nrows || undefined}
        style={{ gridColumn: 1, gridRow: r + 2, ...bars(false, r, on) }} onPointerDown={active ? barDown(false, r) : undefined} data-bar={`r${r}`}>
        {active && isDrawn(r) && grip(false, r, on)}
        {active && isDrawn(r) && zone(false, r, 0, false)}
        {active && isDrawn(r) && r + 1 === nrows && zone(false, nrows, 0, true)}
        {insert && !insert.cols && (insert.k === r || (r + 1 === nrows && insert.k === nrows)) && (
          <div className="qb-table-insline" style={{ left: BAR + 1, width: total - 1, height: 2, ...(insert.k > r ? { bottom: -1 } : { top: -1 }) }} />
        )}
      </div>,
    );
  }

  // Cells.
  const cells: ReactNode[] = [];
  const radius = "var(--doc-table-radius)";
  t.rows.forEach((row, r) => row.forEach((cell, c) => {
    if (cell.colspan === 0 || !isDrawn(r)) return;
    const rs = Math.max(cell.rowspan, 1), cs = Math.max(cell.colspan, 1);
    const header = r < t.headerRows || (t.headerCol && c === 0);
    const inSel = !!range && contains(range, r, c);
    const bg = inSel && isDanger ? "var(--q-danger-cell)" : cell.bg ? docBg(cell.bg) : header ? "var(--doc-th-bg)" : undefined;
    const nowrap = cs === 1 && nowrapAt(t, c);
    const carried = lift && (lift.cols ? c >= lift.a && c + cs - 1 <= lift.b : r >= lift.a && r + rs - 1 <= lift.b);
    const last = r + rs >= nrows, right = c + cs >= n;
    const style: CSSProperties = {
      gridRow: `${r + 2} / ${r + rs + 2}`, gridColumn: `${c + 2} / ${c + cs + 2}`,
      justifyContent: cell.valign === "middle" ? "center" : cell.valign === "bottom" ? "flex-end" : undefined,
      // (a pinned header cell is opaque: a translucent colour goes over the page's, as the rows pass under it)
      ...(sticky && r === 0 && bg && !carried ? { backgroundColor: "var(--q-bg-body)", backgroundImage: `linear-gradient(${bg}, ${bg})` } : { background: carried ? bg ?? "var(--q-bg-body)" : bg }),
      borderTopWidth: r === 0 ? 1 : 0, borderLeftWidth: c === 0 ? 1 : 0,
      borderTopLeftRadius: r === 0 && c === 0 ? radius : undefined, borderTopRightRadius: r === 0 && right ? radius : undefined,
      borderBottomLeftRadius: last && c === 0 ? radius : undefined, borderBottomRightRadius: last && right ? radius : undefined,
      opacity: inSel && moving && !carried ? 0.8 : undefined,
      transform: carried ? (lift!.cols ? `translateX(${lift!.off}px)` : `translateY(${lift!.off}px)`) : undefined,
      zIndex: carried ? 2 : undefined,
    };
    const fillHere = filling && contains(filling, r, c) ? filling : null;
    cells.push(
      <div key={`c${r}-${c}`} className={`qb-table-cell${sticky && r === 0 && !carried ? " qb-pin" : ""}`} data-r={r} data-c={c} data-rs={rs > 1 ? rs : undefined} data-cs={cs > 1 ? cs : undefined} data-header={header || undefined} style={style}
        title={nowrap ? cellText(editor, cell.blocks) || undefined : undefined}
        onPointerDown={e => cellDown(e, r, c)}>
        <div className="qb-table-body" data-nowrap={nowrap || undefined}>{renderBlocks(cell.blocks)}</div>
        {inSel && !isDanger && <div className="qb-table-selbg" />}
        {fillHere && <div className="qb-table-filling" style={{ borderTopWidth: r === fillHere.top ? 2 : 0, borderBottomWidth: r + rs - 1 === fillHere.bottom ? 2 : 0, borderLeftWidth: c === fillHere.left ? 2 : 0, borderRightWidth: c + cs - 1 === fillHere.right ? 2 : 0 }} />}
        {corner && corner[0] === r + rs - 1 && corner[1] === c + cs - 1 && (
          <>
            <div className="qb-table-knob" data-knob onPointerDown={e => { e.stopPropagation(); e.preventDefault(); setFilled(null); setDrag({ t: "fill", to: null }) }} />
            {fillOpts && <FillOptions ctl={ctlRef} filled={fillOpts} done={copy => setFilled({ ...fillOpts, copy, gen: editor.session.generation() })} />}
          </>
        )}
      </div>,
    );
  }));

  function cellDown(e: RPE, r: number, c: number) {
    if (ro) return;
    setFocus(true);
    if (e.button !== 0 || e.pointerType === "touch") return;
    const [or, oc] = origin(t, r, c);
    // In a cell's left padding: that one cell, as in Feishu (`cell_edge_at`).
    const seg = colSegs.current[oc]?.getBoundingClientRect();
    if (seg && e.clientX >= seg.left && e.clientX < seg.left + CELL_EDGE && !e.shiftKey) {
      e.preventDefault(); e.stopPropagation();
      select({ anchor: [or, oc], head: [or, oc], kind: "range" });
      return;
    }
    if (e.shiftKey && sel?.kind === "range") { e.preventDefault(); select({ ...sel, head: [or, oc] }); return }
    if (sel) select(null);
    setDrag({ t: "range", anchor: [or, oc], head: null, x0: e.clientX, y0: e.clientY });
  }

  // Column resizers: 10px zones whose right edge is 3px past each border.
  const resizers = widths.map((w0, c) => (
    <div key={`rz${c}`} className="qb-table-resizer" data-resizer={c} data-live={(drag?.t === "resize" && drag.col === c) || undefined}
      data-idle={!drag || undefined} style={{ left: BAR + xOf(c + 1) - 7 }}
      onPointerDown={e => { if (e.button !== 0) return; e.stopPropagation(); e.preventDefault(); setDrag({ t: "resize", col: c, x0: e.clientX, w0, live: w0 }) }}>
      <span />
    </div>
  ));

  const caption = (t.caption ?? "").trim();
  const setCaption = (text: string) => {
    setCaptionOpen(false);
    const v = text.trim();
    if (v === caption) return;
    editor.exec({ op: "setBlock", block: id, kind: { ...t, caption: v || null } } as unknown as BlocksOp);
  };
  return (
    <div ref={root} className="qb-table" data-table={id}>
      <div className="qb-table-outer" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
        <div ref={scroller} className="qb-table-scroll" onScroll={measureEdges} style={{ paddingLeft: REACH - BAR }}>
          <div className="qb-table-inner" style={{ width: BAR + total }}>
            {(caption || captionOpen) && <Caption text={caption} open={captionOpen} placeholder={tr(editor, "输入表格标题")} onOpen={() => { if (ro) return; if (sel) select(null); setCaptionOpen(true) }} onDone={setCaption} onCancel={() => setCaptionOpen(false)} />}
            <CellMenu ctl={ctl} off={ro}>
              <div ref={gridRef} className="qb-table-grid" data-long={long || undefined} data-cellsel={drag?.t === "range" || !!sel || undefined}
                style={{ gridTemplateColumns: `${BAR}px ${widths.map(w => `${w}px`).join(" ")}`, gridTemplateRows: drawn ? `${BAR}px ${t.rows.map((_, r) => (drawn[r] ? "auto" : `${heights.current.get(rowKey(t, r)) ?? guess}px`)).join(" ")}` : `${BAR}px repeat(${nrows}, auto)`, width: BAR + total }}>
                {sticky && <div className="qb-table-band" />}
                {active && <TableCorner ctl={ctl} />}
                {cells}
                {!ro && rowBar}
                {!ro && colBar}
                {lift && <>
                  <div className="qb-table-left" style={lift.cols ? { top: BAR, bottom: 0, left: lift.lo, width: lift.hi - lift.lo } : { left: BAR, width: total, top: lift.lo, height: lift.hi - lift.lo }} />
                  <div className="qb-table-lifted" style={lift.cols ? { top: BAR, bottom: 0, left: lift.lo + lift.off, width: lift.hi - lift.lo } : { left: BAR, width: total, top: lift.lo + lift.off, height: lift.hi - lift.lo }} />
                </>}
                {insert?.cols && <div className="qb-table-insline" style={{ left: BAR + xOf(Math.min(insert.k, n)) - 1, top: BAR + 1, bottom: 0, width: 2 }} />}
                {whole && <div className="qb-table-whole" />}
                {!touch && !ro && resizers}
                {moving?.drop && <div className="qb-table-insline" style={moving.cols ? { left: moving.drop.off, top: 0, bottom: 0, width: 2 } : { top: moving.drop.off, left: 0, right: 0, height: 2 }} />}
              </div>
            </CellMenu>
          </div>
        </div>
        {edges.l && <div className="qb-table-edge qb-l" style={{ top: edges.top, height: edges.h }} />}
        {edges.r && <div className="qb-table-edge qb-r" style={{ top: edges.top, height: edges.h }} />}
      </div>
      {sel && range && !drag && <TableToolbar ctl={ctl} colSegs={colSegs} rowSegs={rowSegs} />}
      {drag && drag.t !== "range" && drag.t !== "bars" && <div className="qb-table-dragcover" data-kind={drag.t} />}
    </div>
  );
}

/** 表注: one centred line above the table, as wide as the grid (`caption_view`, CaptionKind::Table);
 *  inline formulas `$…$` render unless it is being typed in. Empty, it takes no room till opened; Enter
 *  keeps what was typed, Esc puts it back. */
function Caption({ text, open, placeholder, onOpen, onDone, onCancel }: { text: string; open: boolean; placeholder: string; onOpen(): void; onDone(v: string): void; onCancel(): void }) {
  const katex = useKatex(/\$[^$]+\$/.test(text));
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => { if (open) { done.current = false; input.current?.focus(); input.current?.select() } }, [open]);
  if (open) return (
    <div className="qb-table-caption" style={capStyle} onPointerDown={e => e.stopPropagation()}>
      <input ref={input} className="qb-table-capfield" defaultValue={text} placeholder={placeholder} data-caption
        onKeyDown={e => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) { done.current = true; onDone(e.currentTarget.value) }
          else if (e.key === "Escape") { done.current = true; onCancel() }
        }}
        onBlur={e => { if (!done.current) onDone(e.currentTarget.value) }} />
    </div>
  );
  const parts = text.split(/\$([^$]+)\$/);
  const tex = (src: string) => { if (!katex) return "$" + escape(src) + "$"; try { return katex.renderToString(src, { throwOnError: true }) } catch { return "$" + escape(src) + "$" } };
  return (
    <div className="qb-table-caption" style={capStyle} data-caption-text onClick={onOpen}>
      {parts.map((p, i) => i % 2 ? <span key={i} className="qb-table-capmath" dangerouslySetInnerHTML={{ __html: tex(p) }} /> : p)}
    </div>
  );
}
const capStyle = { fontSize: CAPTION.size, lineHeight: `${CAPTION.lineHeight}px`, fontWeight: CAPTION.weight, marginBottom: CAPTION.gap };
const escape = (x: string) => x.replace(/[&<>]/g, c => `&#${c.charCodeAt(0)};`);

/** 填充选项: after a 填充柄 drop, the button 8 right of and 6 below the corner cell (`fill_knob`'s
 *  right −30, bottom −28, 22 square), drawn over everything (the scroller's clip would cut it), whose
 *  menu fills the same cells the other way: the fill undone and done again. */
function FillOptions({ ctl, filled, done }: { ctl: { current: TableCtl }; filled: { before: Sel; to: [number, number]; copy: boolean }; done: (copy: boolean) => void }) {
  const anchor = useRef<HTMLSpanElement>(null);
  // off the corner cell's bottom-right (8 across, 6 down); on its left when the right has no room, so
  // it never covers the cells; kept 8 inside the window and following the page's scrolling
  const hang = useHang(() => {
    const r = anchor.current?.parentElement?.getBoundingClientRect();
    return r ? { left: r.left, right: r.right, top: r.bottom + 6, bottom: r.bottom + 6 } : null;
  }, { placement: "right-start", offset: 8, fallback: ["left-start"], context: anchor.current?.parentElement });
  useLayoutEffect(() => { hang.update() });
  const refill = (copy: boolean) => {
    const c = ctl.current;
    c.editor.exec({ op: "undo" });
    c.select(filled.before);
    c.run({ op: "tableFill", to: filled.to, copy });
    done(copy);
  };
  const e = ctl.current.editor;
  const copy = filled.copy;
  return (
    <span ref={anchor} className="qb-table-fillanchor">
      {createPortal(
        <div ref={hang.ref} className="qb-table-fillopts" style={hang.style} onPointerDown={ev => ev.stopPropagation()}>
          <Menu modal={false}>
            <Tooltip label={tr(e, "填充选项")}>
              <MenuTrigger asChild><button type="button" className="qb-table-fillbtn" data-fillopts><Icon name="copy" size={13} /></button></MenuTrigger>
            </Tooltip>
            <MenuContent>
              <MenuItem icon={<Icon name="copy" />} selected={copy} onSelect={() => { if (!copy) refill(true) }}>{tr(e, "复制单元格")}</MenuItem>
              <MenuItem icon={<Icon name="list-ordered" />} selected={!copy} onSelect={() => { if (copy) refill(false) }}>{tr(e, "填充序列")}</MenuItem>
            </MenuContent>
          </Menu>
        </div>, document.body)}
    </span>
  );
}
