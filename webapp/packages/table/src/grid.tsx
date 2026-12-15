// The grid (src/table/grid.rs, keys.rs): a header of fields over the view's rows, grouped when the
// view groups; a gutter of row numbers; frozen fields to the left; the stats line at the bottom.
// Only the rows in sight are drawn. One cell is the cursor (a 2px ring), a drag or ⇧ makes a range,
// the handle at its corner fills down; keys move as in any spreadsheet; typing edits the cell.
import * as React from "react";
import { Checkbox, ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger, Badge } from "@quiet/ui";
import { ExpandIcon, GripVerticalIcon, PlusIcon, TriangleRightIcon, TriangleDownIcon, ChevronDownIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import { CellContent, FieldGlyph, optionOf } from "./cells";
import { CellEditor, editKind, editText } from "./editors";
import type { TableSession } from "./engine";
import { FieldMenu } from "./menus";
import type { Action, Cell, ExecResult, Field, Id, Meta, Rec, Row, Shown, Stat, TableInfo, Value, View } from "./types";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuCheckboxItem, DropdownMenuSeparator } from "@quiet/ui";
import { CopyIcon, ListIcon } from "@quiet/ui/icons";
import { RowInsertAboveIcon as RowAbove, RowInsertBelowIcon as RowBelow, CopyIcon as DupIcon, BinIcon, PaperclipIcon as ClipIcon } from "@quiet/ui/icons";

export const GUTTER_W = 56, HEAD_H = 40, ADD_FIELD_W = 145, GROUP_H = 36, ADD_ROW_H = 36, FOOT_H = 40, INDENT = 16;

/** The view's fields in order (model.rs `ordered_fields`): the primary first, then the view's order, then the rest. */
export function orderedFields(tb: TableInfo, v: View): Field[] {
  const out: Field[] = [];
  const p = tb.fields[0];
  if (p) out.push(p);
  for (const id of v.opts.order) { const f = tb.fields.find(x => x.id === id); if (f && !out.includes(f)) out.push(f) }
  for (const f of tb.fields) if (!out.includes(f)) out.push(f);
  return out;
}
export const visibleFields = (tb: TableInfo, v: View) => orderedFields(tb, v).filter(f => !v.opts.hidden.includes(f.id));
export function widthOf(tb: TableInfo, v: View, f: Id, meta: Meta) {
  return v.opts.widths[String(f)] ?? (tb.fields[0]?.id === f ? meta.widths.primary : meta.widths.default);
}

/** A line of the body: a group's head, a record, a group's (or the table's) 添加记录. */
type Line = { k: "g"; row: Extract<Row, { g: unknown }>["g"]; y: number; h: number }
  | { k: "r"; r: Id; n: number; c: number | null; y: number; h: number; i: number; level: number }
  | { k: "add"; group: string | null; level: number; y: number; h: number };

export interface Found { cells: [Id, Id][]; current: number }
export interface GridProps {
  session: TableSession; table: TableInfo; view: View; shown: Shown; meta: Meta; version: number;
  readOnly: boolean;
  /** Grows with its rows (a block in a page) instead of filling and scrolling. */
  inline?: boolean; maxBodyHeight?: number;
  found: Found | null;
  exec: (a: Action) => ExecResult;
  setView: (v: View) => void;
  onOpenRecord: (r: Id) => void;
  /** A 笔记 cell opened (double click, F2): its note in 记录详情, or for an empty one the picker under `at`. */
  onNote?: (r: Id, f: Id, at: { left: number; top: number }) => void;
  onEditField: (f: Id | null, at?: number) => void;
  onFind?: () => void;
  /** Reports the selection (the 已选 bar, 记录详情 follow it). */
  onSelection?: (rows: Id[]) => void;
  /** A record added from outside (the bar's 添加记录): selected, in sight, the keys on it. */
  added?: { id: Id; n: number } | null;
}

interface Sel { ar: number; af: number; hr: number; hf: number }   // indices: records in the view, visible fields
type Editing = { r: Id; f: Id; initial: string | null };

const typed = (e: React.KeyboardEvent) => e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey;
const mod = (e: { metaKey: boolean; ctrlKey: boolean }) => navigator.platform.startsWith("Mac") ? e.metaKey : e.ctrlKey;

export function Grid(p: GridProps) {
  const { session, table: tb, view: v, shown, meta, exec } = p;
  const fields = React.useMemo(() => visibleFields(tb, v), [tb, v]);
  const typeMeta = React.useCallback((f: Field) => meta.types.find(x => x.ty === f.ty), [meta]);
  const [, setTick] = React.useState(0);
  const [live, setLive] = React.useState<{ f: Id; w: number } | null>(null);
  const widths = fields.map(f => live?.f === f.id ? live.w : widthOf(tb, v, f.id, meta));
  const lefts: number[] = []; { let x = GUTTER_W; for (const w of widths) { lefts.push(x); x += w } }
  const fieldsW = widths.reduce((a, b) => a + b, 0);
  const totalW = GUTTER_W + fieldsW + (p.readOnly ? 0 : ADD_FIELD_W);
  const frozen = Math.min(v.opts.frozen, fields.length);
  const rh = v.opts.row_height;
  const fitting = rh === "fit";
  const baseH = meta.rowHeights.find(x => x.h === rh)?.px ?? 36;
  const nowrap = new Set(v.opts.nowrap ?? []);
  const wrapped = (f: Field) => !nowrap.has(f.id) && (rh !== "short" || fitting);
  const manual = v.opts.sorts.length === 0;

  // ---- the lines
  const recIndex = React.useMemo(() => new Map(shown.records.map((r, i) => [r, i])), [shown]);
  const allRecs = React.useMemo(() => fitting ? session.records(tb.id, shown.records, fields.filter(wrapped).map(f => f.id)) : [], [session, p.version, shown, fitting, fields]);
  const lines = React.useMemo(() => {
    const out: Line[] = []; let y = 0;
    const grouped = shown.rows.some(r => "g" in r);
    let level = 0, lastKey: string | null = null, lastLevel = 0;
    const flushAdd = (key: string | null, lv: number) => { if (!p.readOnly) { out.push({ k: "add", group: key, level: lv, y, h: ADD_ROW_H }); y += ADD_ROW_H } };
    const fitH = (i: number) => {
      const r = allRecs[i]; if (!r) return 36;
      let lines = 1;
      fields.forEach((f, j) => { if (!wrapped(f)) return; const d = r.cells[String(f.id)]?.d ?? ""; if (!d) return; const per = Math.max(4, (widths[j]! - 16) / 7.2); lines = Math.max(lines, d.split("\n").reduce((a, s) => a + Math.max(1, Math.ceil(wide(s) / per)), 0)) });
      return Math.min(Math.max(36, 16 + lines * 20), 400);
    };
    for (const row of shown.rows) {
      if ("g" in row) {
        // a group closes: its 添加记录 when it was the innermost
        if (lastKey !== null && row.g.level <= lastLevel) flushAdd(lastKey, lastLevel + 1);
        lastKey = null;
        out.push({ k: "g", row: row.g, y, h: GROUP_H }); y += GROUP_H;
        level = row.g.level + 1;
        if (!row.g.folded) { lastKey = row.g.key; lastLevel = row.g.level }
      } else {
        const i = recIndex.get(row.r) ?? 0;
        const h = fitting ? fitH(i) : baseH;
        out.push({ k: "r", r: row.r, n: row.n, c: row.c, y, h, i, level: grouped ? level : 0 }); y += h;
      }
    }
    if (grouped) { if (lastKey !== null) flushAdd(lastKey, lastLevel + 1) } else flushAdd(null, 0);
    return { list: out, height: y };
  }, [shown, recIndex, baseH, fitting, allRecs, widths.join(","), p.readOnly]);

  // ---- scrolling and what is in sight
  const scroller = React.useRef<HTMLDivElement>(null);
  const [port, setPort] = React.useState({ top: 0, h: 800, left: 0, w: 1200 });
  React.useLayoutEffect(() => {
    const el = scroller.current!; const on = () => setPort({ top: el.scrollTop, h: el.clientHeight, left: el.scrollLeft, w: el.clientWidth });
    on(); el.addEventListener("scroll", on, { passive: true });
    const ro = new ResizeObserver(on); ro.observe(el);
    return () => { el.removeEventListener("scroll", on); ro.disconnect() };
  }, []);
  const top = port.top - HEAD_H - 400, bottom = port.top + port.h + 400;
  const first = lowerBound(lines.list, top), inSight = [] as Line[];
  for (let i = first; i < lines.list.length && lines.list[i]!.y < bottom; i++) inSight.push(lines.list[i]!);
  const recsInSight = inSight.filter((l): l is Extract<Line, { k: "r" }> => l.k === "r").map(l => l.r);
  const recs = React.useMemo(() => new Map(session.records(tb.id, recsInSight, fields.map(f => f.id)).map(r => [r.id, r])), [session, p.version, recsInSight.join(","), fields]);
  // fields in sight (the frozen always)
  const colFirst = Math.max(frozen, lowerBoundX(lefts, widths, port.left - 200));
  const colsInSight = fields.map((_, j) => j).filter(j => j < frozen || (j >= colFirst && lefts[j]! < port.left + port.w + 200));
  // the fields scrolled past (not drawn) keep their room
  const skipFrom = colsInSight.find(j => j >= frozen) ?? -1;
  const skipW = skipFrom >= 0 ? lefts[skipFrom]! - (frozen > 0 ? lefts[frozen - 1]! + widths[frozen - 1]! : GUTTER_W) : 0;

  // ---- selection
  const [sel, setSel] = React.useState<Sel | null>(null);
  const [checked, setChecked] = React.useState<Set<Id>>(new Set());
  const [colSel, setColSel] = React.useState<Id[]>([]);
  const [editing, setEditing] = React.useState<Editing | null>(null);
  const catcher = React.useRef<HTMLTextAreaElement>(null);
  const recAt = (i: number) => shown.records[i];
  const clampSel = (s: Sel): Sel => ({ ar: clamp(s.ar, shown.records.length), af: clamp(s.af, fields.length), hr: clamp(s.hr, shown.records.length), hf: clamp(s.hf, fields.length) });
  React.useEffect(() => { if (sel && (sel.hr >= shown.records.length || sel.hf >= fields.length)) setSel(shown.records.length && fields.length ? clampSel(sel) : null) }, [shown, fields]);
  React.useEffect(() => { p.onSelection?.([...checked]) }, [checked]);
  const range = sel ? { r0: Math.min(sel.ar, sel.hr), r1: Math.max(sel.ar, sel.hr), f0: Math.min(sel.af, sel.hf), f1: Math.max(sel.af, sel.hf) } : null;
  const focus = () => catcher.current?.focus({ preventScroll: true });

  const lineOf = (r: Id) => lines.list.find(l => l.k === "r" && l.r === r) as Extract<Line, { k: "r" }> | undefined;
  const reveal = (ri: number, fj: number) => {
    const el = scroller.current; if (!el) return;
    const l = lineOf(recAt(ri)!); if (l) { const y = HEAD_H + l.y; if (y < el.scrollTop + HEAD_H) el.scrollTop = y - HEAD_H; else if (y + l.h > el.scrollTop + el.clientHeight - FOOT_H) el.scrollTop = y + l.h - el.clientHeight + FOOT_H }
    if (fj >= frozen) { const fl = lefts.slice(0, frozen).reduce((a, _, j) => a + widths[j]!, GUTTER_W); const x = lefts[fj]!, w = widths[fj]!; if (x < el.scrollLeft + fl) el.scrollLeft = x - fl; else if (x + w > el.scrollLeft + el.clientWidth) el.scrollLeft = x + w - el.clientWidth }
  };
  const select = (ri: number, fj: number, extend = false) => {
    if (!shown.records.length || !fields.length) return;
    const n = clampSel(extend && sel ? { ...sel, hr: ri, hf: fj } : { ar: ri, af: fj, hr: ri, hf: fj });
    setSel(n); setColSel([]); reveal(n.hr, n.hf); focus();
  };
  const step = (dr: number, df: number, extend: boolean) => {
    if (!sel) { select(0, 0); return }
    select(sel.hr + dr, sel.hf + df, extend);
  };
  // the found cell is the cursor (查找's ↑↓)
  React.useEffect(() => {
    const c = p.found?.cells[p.found.current]; if (!c) return;
    const ri = shown.records.indexOf(c[0]), fj = fields.findIndex(f => f.id === c[1]);
    if (ri >= 0 && fj >= 0) { setSel({ ar: ri, af: fj, hr: ri, hf: fj }); reveal(ri, fj) }
  }, [p.found?.current, p.found?.cells]);
  const foundSet = React.useMemo(() => new Set(p.found?.cells.map(([r, f]) => `${r}:${f}`) ?? []), [p.found?.cells]);
  const currentFound = p.found?.cells[p.found.current];

  // ---- edits
  const computed = (f: Field) => !!typeMeta(f)?.computed;
  const setText = (r: Id, f: Id, text: string) => exec({ op: "setText", t: tb.id, r, f, text });
  const setValue = (r: Id, f: Id, value: Value) => exec({ op: "setCells", t: tb.id, cells: [[r, f, value]] });
  const beginEdit = (ri: number, fj: number, initial: string | null) => {
    const f = fields[fj], r = recAt(ri); if (!f || r === undefined || p.readOnly) return;
    const kind = editKind(f, computed(f));
    if (kind === "none") { if (f.ty === "checkbox" && initial === null) toggleCheck(r, f); else if (computed(f)) p.onOpenRecord(r); return }
    // the note opens beside the table (picked or made first for an empty cell); typing over the cell doesn't
    if (kind === "note") {
      if (initial !== null) return;
      const b = scroller.current?.querySelector(`.qt-c[data-ri="${ri}"][data-fj="${fj}"]`)?.getBoundingClientRect();
      p.onNote?.(r, f.id, b ? { left: b.left, top: b.bottom + 2 } : { left: 100, top: 100 });
      return;
    }
    setEditing({ r, f: f.id, initial });
  };
  const toggleCheck = (r: Id, f: Field) => { const v = recs.get(r)?.cells[String(f.id)]?.v ?? "Empty"; setValue(r, f.id, typeof v === "object" && "Bool" in v && v.Bool ? "Empty" : { Bool: true }) };
  const endEdit = (move?: "down" | "right" | "left" | "up") => {
    setEditing(null);
    if (move === "down") step(1, 0, false); else if (move === "up") step(-1, 0, false); else if (move === "right") step(0, 1, false); else if (move === "left") step(0, -1, false);
    requestAnimationFrame(focus);
  };
  const rangeIds = () => range ? { rows: shown.records.slice(range.r0, range.r1 + 1), fields: fields.slice(range.f0, range.f1 + 1).map(f => f.id) } : null;
  const clearCells = () => {
    const ids = rangeIds(); if (!ids || p.readOnly) return;
    const fs = ids.fields.filter(f => { const fl = fields.find(x => x.id === f)!; return !computed(fl) });
    const cells = ids.rows.flatMap(r => fs.map(f => [r, f, "Empty"] as [Id, Id, Value]));
    if (cells.length) exec({ op: "setCells", t: tb.id, cells });
  };
  // grid.rs add_record: the new record's first cell selected and brought in sight; typing edits it
  const pending = React.useRef<Id | null>(null);
  const selectNew = (id: Id) => { pending.current = id; setTick(n => n + 1) };
  React.useLayoutEffect(() => {
    const id = pending.current; if (id === null) return;
    const ri = shown.records.indexOf(id); if (ri < 0) return;
    pending.current = null;
    setSel({ ar: ri, af: 0, hr: ri, hf: 0 }); setColSel([]); reveal(ri, 0); focus();
  });
  const addRecord = (group: string | null, at?: number) => {
    const r = exec({ op: "addRecords", t: tb.id, v: v.id, n: 1, ...(group !== null ? { group } : {}), ...(at !== undefined ? { at } : {}) });
    const id = r.ids?.[0];
    if (id !== undefined) selectNew(id);
  };
  React.useEffect(() => { if (p.added) selectNew(p.added.id) }, [p.added?.n]);

  // ---- clipboard (tab-separated, to and from spreadsheets)
  const onCopy = (e: React.ClipboardEvent, cut = false) => {
    const ids = rangeIds(); if (!ids) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", session.csv(tb.id, v.id, "\t", ids.rows, ids.fields));
    if (cut) clearCells();
  };
  const onPaste = (e: React.ClipboardEvent) => {
    if (!sel || p.readOnly) return;
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain"); if (!text) return;
    const r0 = range!.r0, f0 = range!.f0;
    exec({ op: "paste", t: tb.id, rows: shown.records.slice(r0), fields: fields.slice(f0).map(f => f.id), text });
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || editing) return;
    const m = mod(e), k = e.key;
    let used = true;
    if (m && k.toLowerCase() === "z") exec({ op: e.shiftKey ? "redo" : "undo" });
    else if (m && k.toLowerCase() === "y") exec({ op: "redo" });
    else if (m && k.toLowerCase() === "f") p.onFind?.();
    else if (m && k.toLowerCase() === "a") { if (shown.records.length && fields.length) setSel({ ar: 0, af: 0, hr: shown.records.length - 1, hf: fields.length - 1 }) }
    else if (m) used = false;
    // nothing to clear: it goes on (a full view's Dialog closes on it)
    else if (k === "Escape") { if (sel || checked.size || colSel.length) { setSel(null); setChecked(new Set()); setColSel([]) } else used = false }
    else if (k === "ArrowUp") step(-1, 0, e.shiftKey);
    else if (k === "ArrowDown") step(1, 0, e.shiftKey);
    else if (k === "ArrowLeft") step(0, -1, e.shiftKey);
    else if (k === "ArrowRight") step(0, 1, e.shiftKey);
    else if (k === "Tab") step(0, e.shiftKey ? -1 : 1, false);
    else if (k === "Enter") step(e.shiftKey ? -1 : 1, 0, false);
    else if (k === "Home") step(0, -(sel?.hf ?? 0), e.shiftKey);
    else if (k === "End") step(0, fields.length, e.shiftKey);
    else if (k === "PageDown") step(Math.max(1, Math.floor(port.h / baseH) - 2), 0, e.shiftKey);
    else if (k === "PageUp") step(-Math.max(1, Math.floor(port.h / baseH) - 2), 0, e.shiftKey);
    else if (k === "Backspace" || k === "Delete") clearCells();
    else if (k === "F2") { if (sel) beginEdit(sel.hr, sel.hf, null) }
    else if (k === " ") { if (sel) { const f = fields[sel.hf]!; if (f.ty === "checkbox") toggleCheck(recAt(sel.hr)!, f); else p.onOpenRecord(recAt(sel.hr)!) } }
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation() }
  };
  // typed text (an input method's too) starts editing the cell with it in place of what is there
  const onInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget; if ((e.nativeEvent as InputEvent).isComposing) return;
    const s = el.value; el.value = "";
    if (s && sel && !editing) beginEdit(sel.hr, sel.hf, s);
  };
  const onCompositionEnd = (e: React.CompositionEvent<HTMLTextAreaElement>) => {
    const s = e.data; e.currentTarget.value = "";
    if (s && sel && !editing) beginEdit(sel.hr, sel.hf, s);
  };

  // ---- pointer: ranges, the fill handle, widths, dragging fields and rows
  const drag = React.useRef<null | { kind: "range" } | { kind: "fill"; to: number } | { kind: "width"; f: Id; x: number; w: number } | { kind: "field"; f: Id; x0: number; to: number | null } | { kind: "rows"; ids: Id[]; y0: number; to: number | null }>(null);
  const [dragShow, setDragShow] = React.useState<{ fill?: number; fieldTo?: number; rowTo?: number; ghost?: { x: number; y: number; text: string } } | null>(null);
  const cellAt = (x: number, y: number) => {
    const el = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-ri]");
    if (!el) return null;
    return { ri: Number(el.dataset.ri), fj: Number(el.dataset.fj ?? -1) };
  };
  React.useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current; if (!d) return;
      if (d.kind === "range") { const c = cellAt(e.clientX, e.clientY); if (c && c.fj >= 0 && sel) setSel(s => s && { ...s, hr: c.ri, hf: c.fj }) }
      else if (d.kind === "fill") { const c = cellAt(e.clientX, e.clientY); if (c && range) { d.to = c.ri; setDragShow({ fill: c.ri }) } }
      else if (d.kind === "width") setLive({ f: d.f, w: Math.max(meta.widths.min, Math.round(d.w + e.clientX - d.x)) });
      else if (d.kind === "field") {
        if (d.to === null && Math.abs(e.clientX - d.x0) < 4) return;
        const r = scroller.current!.getBoundingClientRect(); const x = e.clientX - r.left + scroller.current!.scrollLeft;
        let to = fields.length; for (let j = 0; j < fields.length; j++) if (x < lefts[j]! + widths[j]! / 2) { to = j; break }
        d.to = Math.max(1, to); setDragShow({ fieldTo: d.to, ghost: { x: e.clientX + 8, y: e.clientY + 8, text: fields.find(f => f.id === d.f)?.name ?? "" } });
      } else if (d.kind === "rows") {
        if (d.to === null && Math.abs(e.clientY - d.y0) < 4) return;
        const r = scroller.current!.getBoundingClientRect(); const y = e.clientY - r.top + scroller.current!.scrollTop - HEAD_H;
        const recLines = lines.list.filter((l): l is Extract<Line, { k: "r" }> => l.k === "r");
        let to = recLines.length; for (let i = 0; i < recLines.length; i++) if (y < recLines[i]!.y + recLines[i]!.h / 2) { to = i; break }
        d.to = to; setDragShow({ rowTo: to, ghost: { x: e.clientX + 8, y: e.clientY + 8, text: d.ids.length > 1 ? t("{n} 条记录", "{n|one:# record|other:# records}", { n: d.ids.length }) : t("1 条记录", "1 record") } });
      }
    };
    const up = () => {
      const d = drag.current; drag.current = null; if (!d) return;
      if (d.kind === "fill" && range && d.to > range.r1) {
        const src = shown.records.slice(range.r0, range.r1 + 1), dst = shown.records.slice(range.r1 + 1, d.to + 1);
        exec({ op: "fillSeries", t: tb.id, src, dst, fields: fields.slice(range.f0, range.f1 + 1).map(f => f.id) });
        setSel(s => s && { ...s, ar: range.r0, hr: d.to });
        setFillMenu({ src, dst, fields: fields.slice(range.f0, range.f1 + 1).map(f => f.id) });
      } else if (d.kind === "fill" && range && d.to < range.r0) {
        const src = shown.records.slice(range.r0, range.r1 + 1), dst = shown.records.slice(d.to, range.r0).reverse();
        exec({ op: "fillSeries", t: tb.id, src, dst, fields: fields.slice(range.f0, range.f1 + 1).map(f => f.id), up: true });
        setSel(s => s && { ...s, ar: range.r1, hr: d.to });
      } else if (d.kind === "width" && live) {
        setView({ ...v, opts: { ...v.opts, widths: { ...v.opts.widths, [String(d.f)]: live.w } } }); setLive(null);
      } else if (d.kind === "field" && d.to !== null) {
        const ids = orderedFields(tb, v).map(f => f.id);
        const target = fields[d.to]?.id; const moving = ids.filter(x => x !== d.f);
        const at = target === undefined ? moving.length : moving.indexOf(target);
        moving.splice(at < 0 ? moving.length : at, 0, d.f);
        setView({ ...v, opts: { ...v.opts, order: moving.slice(1) } });
      } else if (d.kind === "rows" && d.to !== null) {
        // in the view's order: before the record shown at `to` (its index in the table's records)
        const recLines = lines.list.filter((l): l is Extract<Line, { k: "r" }> => l.k === "r");
        const before = recLines[d.to]?.r;
        const all = session.view(tb.id, tb.views[0]!.id); void all;
        const order = tableOrder();
        const to = before === undefined ? order.length : order.indexOf(before);
        exec({ op: "moveRecords", t: tb.id, ids: d.ids, to: Math.max(0, to) });
      }
      setDragShow(null);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up) };
  });
  const setView = p.setView;
  // the table's own record order (move_records counts in it): every record, unfiltered, unsorted
  const tableOrder = () => {
    const vw = tb.views.find(x => x.opts.sorts.length === 0 && x.opts.filter.conds.length === 0 && x.opts.groups.length === 0);
    if (vw) return session.view(tb.id, vw.id).records;
    return shown.records;
  };
  const [fillMenu, setFillMenu] = React.useState<null | { src: Id[]; dst: Id[]; fields: Id[] }>(null);

  // ---- menus
  // from the ▾: hung by its right edge, the menu's right with it (the desktop's Align::End); right-click: at the pointer
  const [fieldMenu, setFieldMenu] = React.useState<null | { f: Id; x: number; y: number; end?: boolean }>(null);

  // ---- drawing
  const inlineH = p.inline ? HEAD_H + Math.min(lines.height, p.maxBodyHeight ?? 1120) + (hasStats(v) || true ? FOOT_H : 0) + (scrollbarX(totalW, port.w) ? 12 : 0) : undefined;
  const stickyLeft = (j: number) => j < frozen ? lefts[j]! - 0 : undefined;
  const frozenEdge = frozen > 0 ? frozen - 1 : -1;
  const editingLine = editing ? lineOf(editing.r) : undefined;
  const editingF = editing ? fields.findIndex(f => f.id === editing.f) : -1;
  const editRect = editing && editingLine && editingF >= 0 ? {
    left: editingF < frozen ? port.left + lefts[editingF]! : lefts[editingF]!, top: HEAD_H + editingLine.y, width: widths[editingF]!, height: editingLine.h,
  } : null;
  const cursorLine = sel ? lineOf(recAt(sel.hr)!) : undefined;
  const catcherAt = sel && cursorLine ? { left: (sel.hf < frozen ? port.left : 0) + lefts[sel.hf]!, top: HEAD_H + cursorLine.y } : { left: port.left, top: port.top };

  return (
    <div className="qt-gridbox" style={{ height: inlineH ?? "100%", maxHeight: inlineH }}>
    <div ref={scroller} className="qt-scroll qt-grid" style={{ height: "100%" }} data-testid="table-grid"
      onPointerDown={e => { if (e.target === scroller.current) { setSel(null); focus() } }}>
      <div style={{ position: "relative", width: totalW, minWidth: "100%" }}>
        {/* the header */}
        <div className="qt-headrow" style={{ width: totalW }}>
          <div className="qt-gut" style={{ height: HEAD_H }}>
            {!p.readOnly && <Checkbox aria-label={t("全选", "Select all")} checked={checked.size > 0 && checked.size === shown.records.length ? true : checked.size > 0 ? "indeterminate" : false}
              onCheckedChange={c => setChecked(c === true ? new Set(shown.records) : new Set())} />}
          </div>
          {fields.map((f, j) => (
            <div key={f.id} className={"qt-hc" + (j < frozen ? " qt-frozen" : "") + (j === frozenEdge ? " qt-frozen-edge" : "")} data-sel={colSel.includes(f.id) || undefined}
              data-testid={`th-${f.name}`}
              style={{ width: widths[j], left: stickyLeft(j), position: j < frozen ? "sticky" : undefined, zIndex: j < frozen ? 4 : undefined }}
              onPointerDown={e => { if (e.button !== 0 || (e.target as HTMLElement).classList.contains("qt-resize")) return; if (!p.readOnly && j > 0) drag.current = { kind: "field", f: f.id, x0: e.clientX, to: null } }}
              onClick={e => {
                if (drag.current || dragShow?.fieldTo !== undefined) return;
                setColSel(s => e.shiftKey && s.length ? fields.slice(Math.min(fields.findIndex(x => x.id === s[0]), j), Math.max(fields.findIndex(x => x.id === s[0]), j) + 1).map(x => x.id) : [f.id]);
                if (shown.records.length) setSel({ ar: 0, af: j, hr: shown.records.length - 1, hf: j });
                focus();
              }}
              onDoubleClick={() => !p.readOnly && p.onEditField(f.id)}
              onContextMenu={e => { e.preventDefault(); if (!p.readOnly) setFieldMenu({ f: f.id, x: e.clientX, y: e.clientY }) }}>
              <FieldGlyph ty={f.ty} />
              <span className="truncate">{f.name}</span>
              {f.desc && <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/40" title={f.desc} />}
              {!p.readOnly && <button className="qt-hc-menu ml-auto rounded-sm text-muted-foreground hover:bg-accent" aria-label={t("字段菜单", "Field menu")}
                onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setFieldMenu({ f: f.id, x: r.right, y: r.bottom, end: true }) }}>
                <ChevronDownIcon className="size-4" />
              </button>}
              {!p.readOnly && <div className="qt-resize" data-on={live?.f === f.id || undefined} onPointerDown={e => { e.stopPropagation(); e.preventDefault(); drag.current = { kind: "width", f: f.id, x: e.clientX, w: widths[j]! } }}
                onDoubleClick={e => { e.stopPropagation(); setView({ ...v, opts: { ...v.opts, widths: Object.fromEntries(Object.entries(v.opts.widths).filter(([k]) => k !== String(f.id))) } }) }} />}
            </div>
          ))}
          {!p.readOnly && <div className="qt-hc" style={{ width: ADD_FIELD_W, borderRight: 0, color: "var(--muted-foreground)", cursor: "pointer" }} data-testid="add-field"
            onClick={() => p.onEditField(null)}><PlusIcon className="size-4" /><span>{t("添加字段", "Add field")}</span></div>}
        </div>

        {/* the body */}
        <div style={{ position: "relative", height: lines.height }}>
          {inSight.map(l => {
            if (l.k === "g") return <GroupHead key={`g${l.row.key}`} g={l.row} y={l.y} w={totalW} table={tb} left={port.left} onFold={() => {
              const folded = v.opts.folded.includes(l.row.key) ? v.opts.folded.filter(k => k !== l.row.key) : [...v.opts.folded, l.row.key];
              setView({ ...v, opts: { ...v.opts, folded } });
            }} />;
            if (l.k === "add") return (
              <div key={`a${l.group}`} className="qt-addrow" style={{ top: l.y, width: totalW }} data-testid="add-record-row" onClick={() => addRecord(l.group)}>
                <div style={{ position: "sticky", left: 0, paddingLeft: 20 + l.level * INDENT, display: "flex", alignItems: "center", gap: 6 }} aria-label={t("添加记录", "Add record")}><PlusIcon className="size-4" /></div>
              </div>
            );
            const rec = recs.get(l.r);
            const isChecked = checked.has(l.r);
            return (
              <ContextMenu key={l.r} disabled={p.readOnly} onOpenChange={o => { if (o && !(range && l.i >= range.r0 && l.i <= range.r1)) setSel(s => s ?? { ar: l.i, af: 0, hr: l.i, hf: 0 }) }}>
                <ContextMenuTrigger render={<div className="qt-row" data-checked={isChecked || undefined} style={{ top: l.y, height: l.h, width: totalW }} />}>
                    <div className="qt-gut group/gut" data-ri={l.i} style={{ height: l.h, background: l.c !== null ? tint(l.c) : undefined, paddingLeft: l.level * 0 }}>
                      {!p.readOnly && <span className="absolute left-0.5 hidden cursor-grab text-muted-foreground group-hover/gut:block" style={{ display: manual ? undefined : "none" }}
                        onPointerDown={e => { e.preventDefault(); drag.current = { kind: "rows", ids: isChecked ? [...checked] : [l.r], y0: e.clientY, to: null } }}><GripVerticalIcon className="size-3.5" /></span>}
                      {!p.readOnly && (isChecked ? <Checkbox checked onCheckedChange={() => setChecked(s => { const n = new Set(s); n.delete(l.r); return n })} aria-label={t("选择记录", "Select record")} />
                        : <><span className="group-hover/gut:hidden">{l.n}</span><span className="hidden group-hover/gut:inline-flex"><Checkbox checked={false} onCheckedChange={() => setChecked(s => new Set(s).add(l.r))} aria-label={t("选择记录", "Select record")} /></span></>)}
                      {p.readOnly && <span>{l.n}</span>}
                    </div>
                    {colsInSight.map(j => [j === skipFrom && skipW > 0 ? <div key="skip" style={{ width: skipW, flex: "none" }} /> : null, (() => {
                      const f = fields[j]!; const cell = rec?.cells[String(f.id)];
                      const inR = range && l.i >= range.r0 && l.i <= range.r1 && j >= range.f0 && j <= range.f1;
                      const head = sel && sel.hr === l.i && sel.hf === j;
                      const fk = `${l.r}:${f.id}`;
                      const isFound = foundSet.has(fk) ? (currentFound && currentFound[0] === l.r && currentFound[1] === f.id ? "current" : "true") : undefined;
                      const corner = range && l.i === range.r1 && j === range.f1 && !editing && !p.readOnly;
                      const tm = typeMeta(f);
                      return (
                        <div key={f.id} className={"qt-c" + (j < frozen ? " qt-frozen" : "") + (j === frozenEdge ? " qt-frozen-edge" : "")}
                          data-ri={l.i} data-fj={j} data-in={(inR && !(head && range!.r0 === range!.r1 && range!.f0 === range!.f1)) || undefined} data-head={head || undefined} data-found={isFound}
                          data-num={(tm?.numeric && f.ty !== "rating" && f.ty !== "progress") || (f.ty === "formula" && typeof cell?.v === "object" && "Number" in cell.v) || undefined}
                          data-wrap={wrapped(f) || undefined} data-tall={l.h > 44 || undefined}
                          style={{ width: widths[j], height: l.h, position: j < frozen ? "sticky" : "relative", left: stickyLeft(j), zIndex: j < frozen ? 2 : undefined, background: l.c !== null ? tint(l.c) : undefined, ["--qt-lines" as string]: Math.max(1, Math.floor((l.h - 12) / 20)) }}
                          onPointerDown={e => {
                            if (e.button !== 0) return;
                            if ((e.target as HTMLElement).closest("button, a, [role=checkbox]")) return;
                            // a finger may be starting a scroll: it selects on the tap (click), which a scroll never gives
                            if (e.pointerType === "touch") return;
                            e.preventDefault();
                            if (editing) setEditing(null);
                            if (e.shiftKey && sel) setSel({ ...sel, hr: l.i, hf: j }); else { setSel({ ar: l.i, af: j, hr: l.i, hf: j }); drag.current = { kind: "range" } }
                            setColSel([]); focus();
                          }}
                          onClick={e => {
                            if ((e.nativeEvent as PointerEvent).pointerType !== "touch" || (e.target as HTMLElement).closest("button, a, [role=checkbox]")) return;
                            if (editing) setEditing(null);
                            setSel({ ar: l.i, af: j, hr: l.i, hf: j }); setColSel([]); focus();
                          }}
                          onDoubleClick={() => beginEdit(l.i, j, null)}>
                          <CellContent field={f} cell={cell} wrap={wrapped(f)}
                            onToggle={p.readOnly || tm?.computed ? undefined : on => { setValue(l.r, f.id, on ? { Bool: true } : "Empty"); setSel({ ar: l.i, af: j, hr: l.i, hf: j }); focus() }}
                            onRate={p.readOnly || tm?.computed ? undefined : n => { setValue(l.r, f.id, n ? { Number: n } : "Empty"); setSel({ ar: l.i, af: j, hr: l.i, hf: j }); focus() }}
                            onOpenLink={undefined} />
                          {j === 0 && <button className="qt-open ml-auto hidden shrink-0 rounded-sm p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={t("展开记录", "Expand record")} data-testid="open-record"
                            onClick={() => p.onOpenRecord(l.r)}><ExpandIcon className="size-4" /></button>}
                          {corner && <span className="qt-fill" style={{ right: 0, bottom: 0 }} onPointerDown={e => { e.stopPropagation(); e.preventDefault(); drag.current = { kind: "fill", to: range!.r1 } }} />}
                        </div>
                      );
                    })()])}
                  </ContextMenuTrigger>
                <CellMenu n={range && l.i >= range.r0 && l.i <= range.r1 ? range.r1 - range.r0 + 1 : 1} manual={manual}
                  onInsert={d => addRecord(null, tableOrder().indexOf(l.r) + (d > 0 ? 1 : 0))}
                  onOpen={() => p.onOpenRecord(l.r)}
                  onCopy={() => { const ids = rangeIds(); if (ids) void navigator.clipboard.writeText(session.csv(tb.id, v.id, "\t", ids.rows, ids.fields)) }}
                  onPaste={() => void navigator.clipboard.readText().then(text => { if (range) exec({ op: "paste", t: tb.id, rows: shown.records.slice(range.r0), fields: fields.slice(range.f0).map(f => f.id), text }) })}
                  onDuplicate={() => exec({ op: "duplicateRecords", t: tb.id, ids: rowsOf(l) })}
                  onDelete={() => { exec({ op: "removeRecords", t: tb.id, ids: rowsOf(l) }); setSel(null); setChecked(new Set()) }}
                  onClosed={() => { const a = document.activeElement; if (!a || a === document.body || a.closest(".qt-c")) focus() }} />
              </ContextMenu>
            );
          })}
          {dragShow?.rowTo !== undefined && <div className="qt-drop-line" style={{ left: 0, width: totalW, height: 2, top: (lines.list.filter(l => l.k === "r")[dragShow.rowTo]?.y ?? lines.height) - 1 }} />}
          {dragShow?.fill !== undefined && range && (() => { const a = lineOf(recAt(Math.min(range.r0, dragShow.fill))!), b = lineOf(recAt(Math.max(range.r1, dragShow.fill))!); return a && b ? <div className="qt-range" style={{ left: lefts[range.f0], top: a.y, width: lefts[range.f1]! + widths[range.f1]! - lefts[range.f0]!, height: b.y + b.h - a.y, borderStyle: "dashed" }} /> : null })()}
        </div>
        {dragShow?.fieldTo !== undefined && <div className="qt-drop-line" style={{ top: 0, height: HEAD_H + lines.height, width: 2, left: (lefts[dragShow.fieldTo] ?? GUTTER_W + fieldsW) - 1 }} />}

        {/* the stats */}
        <Footer fields={fields} widths={widths} lefts={lefts} frozen={frozen} totalW={totalW} view={v} shown={shown} meta={meta} readOnly={p.readOnly}
          onStat={(f, s) => { const stats = { ...v.opts.stats }; if (s) stats[String(f)] = s; else delete stats[String(f)]; setView({ ...v, opts: { ...v.opts, stats } }) }} />

        <textarea ref={catcher} aria-label={t("表格", "Table")} className="qt-catch" data-testid="grid-keys"
          style={{ position: "absolute", left: catcherAt.left, top: catcherAt.top, width: 1, height: 1, opacity: 0, padding: 0, border: 0, resize: "none", overflow: "hidden", zIndex: -1 }}
          onKeyDown={onKey} onInput={onInput} onCompositionStart={() => { if (sel && !editing) { const f = fields[sel.hf]; if (f && editKind(f, computed(f)) === "text") { /* the composition goes on in the cell editor */ } } }}
          onCompositionEnd={onCompositionEnd} onCopy={e => onCopy(e)} onCut={e => onCopy(e, true)} onPaste={onPaste} />

        {editing && editRect && (() => {
          const f = fields[editingF]!;
          return <CellEditor key={`${editing.r}:${editing.f}`} field={f} cell={recs.get(editing.r)?.cells[String(f.id)] ?? session.records(tb.id, [editing.r], [f.id])[0]?.cells[String(f.id)]}
            rect={editRect} initial={editing.initial} session={session} table={tb.id}
            onText={text => setText(editing.r, f.id, text)} onValue={val => setValue(editing.r, f.id, val)} onClose={endEdit} />;
        })()}
      </div>
      {fieldMenu && (() => {
        const f = tb.fields.find(x => x.id === fieldMenu.f); if (!f) return null;
        return <FieldMenu field={f} table={tb} view={v} at={fieldMenu} primary={tb.fields[0]?.id === f.id} index={fields.findIndex(x => x.id === f.id)}
          onClose={() => setFieldMenu(null)} exec={exec} setView={setView} onEditField={p.onEditField} />;
      })()}
      {fillMenu && <FillChoice onPick={copy => { exec({ op: "undo" }); exec({ op: "fillSeries", t: tb.id, ...fillMenu, copy }); setFillMenu(null) }} onClose={() => setFillMenu(null)} />}
      {dragShow?.ghost && <div className="qt-ghost" style={{ left: dragShow.ghost.x, top: dragShow.ghost.y }}>{dragShow.ghost.text}</div>}
    </div>
    <Thumbs scroller={scroller} port={port} width={totalW} height={HEAD_H + lines.height + FOOT_H}
      frozenW={lefts.slice(0, frozen).reduce((a, _, j) => a + widths[j]!, GUTTER_W)} />
    </div>
  );
  function rowsOf(l: Extract<Line, { k: "r" }>) {
    if (checked.size && checked.has(l.r)) return [...checked];
    if (range && l.i >= range.r0 && l.i <= range.r1) return shown.records.slice(range.r0, range.r1 + 1);
    return [l.r];
  }
}

function GroupHead({ g, y, w, table, left, onFold }: { g: Extract<Row, { g: unknown }>["g"]; y: number; w: number; table: TableInfo; left: number; onFold: () => void }) {
  const f = table.fields.find(x => x.id === g.field);
  const ids = typeof g.value === "object" && "Select" in g.value ? g.value.Select : [];
  void left;
  return (
    <div className="qt-group" style={{ top: y, width: w }} data-testid="group-head">
      <div style={{ position: "sticky", left: 0, display: "flex", alignItems: "center", gap: 8, paddingLeft: 12 + g.level * INDENT }}>
        <button className="rounded-sm p-0.5 text-muted-foreground hover:bg-accent" onClick={onFold} aria-label={g.folded ? t("展开分组", "Expand group") : t("收起分组", "Collapse group")}>
          {g.folded ? <TriangleRightIcon size={10} /> : <TriangleDownIcon size={10} />}
        </button>
        {f && <span className="text-xs font-normal text-muted-foreground">{f.name}</span>}
        {f && ids.length > 0 ? ids.map(id => { const o = optionOf(f, id); return o ? <Badge key={id} chip={o.color}>{o.name}</Badge> : null }) : <span>{g.label || t("空", "Empty")}</span>}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">{g.count}</span>
      </div>
    </div>
  );
}

function Footer({ fields, widths, lefts, frozen, totalW, view, shown, meta, readOnly, onStat }: {
  fields: Field[]; widths: number[]; lefts: number[]; frozen: number; totalW: number; view: View; shown: Shown; meta: Meta; readOnly: boolean;
  onStat: (f: Id, s: Stat | null) => void;
}) {
  const [menu, setMenu] = React.useState<{ f: Field; x: number; y: number } | null>(null);
  return (
    <div className="qt-foot" style={{ width: totalW }} data-testid="stats">
      <div className="qt-gut" style={{ height: "100%", fontSize: 12 }}>{t("{n} 条", "{n}", { n: shown.records.length })}</div>
      {fields.map((f, j) => {
        const s = view.opts.stats[String(f.id)]; const value = shown.stats[String(f.id)];
        const label = s ? meta.types.find(x => x.ty === f.ty)?.stats.find(x => x.stat === s)?.label : undefined;
        return (
          <div key={f.id} className={"qt-fc" + (j < frozen ? " qt-frozen" : "")} style={{ width: widths[j], position: j < frozen ? "sticky" : undefined, left: j < frozen ? lefts[j] : undefined, background: j < frozen ? "var(--q-bg-body)" : undefined }}
            onClick={e => { if (readOnly) return; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ f, x: r.left, y: r.top }) }}>
            {s ? <><span>{label}</span><span className="text-foreground tabular-nums">{value}</span></> : !readOnly && <span className="qt-fc-hint">{t("统计", "Summarize")}</span>}
          </div>
        );
      })}
      {menu && <StatMenu f={menu.f} at={menu} meta={meta} current={view.opts.stats[String(menu.f.id)] ?? null} onPick={s => { onStat(menu.f.id, s); setMenu(null) }} onClose={() => setMenu(null)} />}
    </div>
  );
}


/** A menu hung at a point the grid measured (a header's chevron, a stats cell): an invisible trigger there. */
export function MenuAt({ at, onClose, children, width = "sm", side = "bottom", align = "center" }: { at: { x: number; y: number }; onClose: () => void; children: React.ReactNode; width?: "sm" | "md" | "lg"; side?: "top" | "bottom"; align?: "start" | "center" | "end" }) {
  const [opened] = React.useState(() => performance.now());
  return (
    <DropdownMenu open onOpenChange={o => { if (!o) onClose() }} modal={false}>
      <DropdownMenuTrigger nativeButton={false} render={<span style={{ position: "fixed", left: at.x, top: at.y, width: 1, height: 1 }} />} />
      {/* the right button's release (a header right-clicked near the window's edge, the menu shifted under
          the pointer) and a release right after it opened pick nothing, as a context menu's */}
      <DropdownMenuContent width={width} side={side} align={align} finalFocus={false}
        onPointerUpCapture={e => { if (e.button === 2 || performance.now() - opened < 250) { e.preventDefault(); e.stopPropagation() } }}>{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function StatMenu({ f, at, meta, current, onPick, onClose }: { f: Field; at: { x: number; y: number }; meta: Meta; current: Stat | null; onPick: (s: Stat | null) => void; onClose: () => void }) {
  const stats = meta.types.find(x => x.ty === f.ty)?.stats ?? [];
  return (
    <MenuAt at={at} onClose={onClose} side="top">
      <DropdownMenuCheckboxItem checked={current === null} closeOnClick onClick={() => onPick(null)} label={t("不统计", "None")} />
      <DropdownMenuSeparator />
      {stats.map(s => <DropdownMenuCheckboxItem key={s.stat} checked={current === s.stat} closeOnClick onClick={() => onPick(s.stat)} label={s.label} />)}
    </MenuAt>
  );
}

function FillChoice({ onPick, onClose }: { onPick: (copy: boolean) => void; onClose: () => void }) {
  const [at] = React.useState(() => ({ x: lastPointer.x, y: lastPointer.y }));
  return (
    <MenuAt at={at} onClose={onClose}>
      <DropdownMenuItem icon={<CopyIcon />} label={t("复制单元格", "Copy cells")} onClick={() => onPick(true)} />
      <DropdownMenuItem icon={<ListIcon />} label={t("填充序列", "Fill series")} onClick={() => onPick(false)} />
    </MenuAt>
  );
}
const lastPointer = { x: 0, y: 0 };
if (typeof window !== "undefined") window.addEventListener("pointerup", e => { lastPointer.x = e.clientX; lastPointer.y = e.clientY }, true);

function CellMenu({ n, manual, onInsert, onOpen, onCopy, onPaste, onDuplicate, onDelete, onClosed }: {
  n: number; manual: boolean; onInsert: (d: -1 | 1) => void; onOpen: () => void; onCopy: () => void; onPaste: () => void; onDuplicate: () => void; onDelete: () => void;
  onClosed: () => void;
}) {
  // shut: the keys go back to the grid (as the desktop's, where ⌘Z undoes what the menu did), not to
  // the cell Base UI would focus (finalFocus: nothing returned, focus stays put); a cell being edited or a panel opened keeps its own focus
  return (
    <ContextMenuContent width="sm" finalFocus={() => { onClosed() }}>
      {manual && <><ContextMenuItem icon={<RowAbove />} label={t("向上插入 1 行", "Insert 1 row above")} onClick={() => onInsert(-1)} />
        <ContextMenuItem icon={<RowBelow />} label={t("向下插入 1 行", "Insert 1 row below")} onClick={() => onInsert(1)} />
        <ContextMenuSeparator /></>}
      <ContextMenuItem icon={<ExpandIcon />} label={t("查看详情", "View details")} onClick={onOpen} />
      <ContextMenuItem icon={<CopyIcon />} label={t("复制", "Copy")} shortcut="⌘C" onClick={onCopy} />
      <ContextMenuItem icon={<ClipIcon />} label={t("粘贴", "Paste")} shortcut="⌘V" onClick={onPaste} />
      <ContextMenuItem icon={<DupIcon />} label={t("创建副本", "Duplicate")} onClick={onDuplicate} />
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" icon={<BinIcon />} label={n > 1 ? t("删除 {n} 条记录", "{n|one:Delete # record|other:Delete # records}", { n }) : t("删除记录", "Delete record")} onClick={onDelete} />
    </ContextMenuContent>
  );
}

// ---- helpers
function clamp(i: number, n: number) { return Math.max(0, Math.min(n - 1, i)) }
function lowerBound(lines: Line[], y: number) { let lo = 0, hi = lines.length; while (lo < hi) { const m = (lo + hi) >> 1; if (lines[m]!.y + lines[m]!.h < y) lo = m + 1; else hi = m } return lo }
function lowerBoundX(lefts: number[], widths: number[], x: number) { let j = 0; while (j < lefts.length && lefts[j]! + widths[j]! < x) j++; return j }
function wide(s: string) { let n = 0; for (const c of s) n += c.charCodeAt(0) > 0x2e80 ? 2 : 1; return n }
function hasStats(v: View) { return Object.keys(v.opts.stats).length > 0 }
function scrollbarX(total: number, port: number) { return total > port }

/** The grid's scroll thumbs, as the desktop's (src/table/grid.rs `scrollbars`, drawn as the shared
 *  ScrollArea's): the native bars hidden, one across along the bottom from past the frozen columns,
 *  always there while the columns are wider than their room (a mouse wheel on Windows scrolls only
 *  down, and macOS hides its bars until a scroll, so a bar that waited was never found), and one down
 *  from under the header, shown while the pointer is over the grid. Both dragged to scroll. */
function Thumbs({ scroller, port, width, height, frozenW }: {
  scroller: React.RefObject<HTMLDivElement | null>; port: { top: number; h: number; left: number; w: number };
  width: number; height: number; frozenW: number;
}) {
  const PAD = 1, MIN = 24, BAR = 10;
  const maxX = Math.max(0, width - port.w), maxY = Math.max(0, height - port.h);
  const thumb = (across: boolean) => {
    const max = across ? maxX : maxY;
    if (max <= 0) return null;
    const from = (across ? frozenW : HEAD_H) + PAD, to = (across ? port.w : port.h) - (across ? (maxY > 0 ? BAR : PAD) : (maxX > 0 ? BAR : PAD));
    const track = Math.max(MIN, to - from), len = Math.min(track, Math.max(MIN, track * track / (track + max)));
    const at = from + (track - len) * Math.min(1, (across ? port.left : port.top) / max);
    const per = max / Math.max(1, track - len);
    const down = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const el = scroller.current!, p0 = across ? e.clientX : e.clientY, s0 = across ? el.scrollLeft : el.scrollTop;
      const bar = e.currentTarget; bar.setPointerCapture(e.pointerId); bar.dataset.held = "";
      const move = (m: PointerEvent) => { const d = ((across ? m.clientX : m.clientY) - p0) * per; if (across) el.scrollLeft = s0 + d; else el.scrollTop = s0 + d };
      const up = () => { bar.removeEventListener("pointermove", move); bar.removeEventListener("pointerup", up); bar.removeEventListener("pointercancel", up); delete bar.dataset.held };
      bar.addEventListener("pointermove", move); bar.addEventListener("pointerup", up); bar.addEventListener("pointercancel", up);
    };
    return <div className={"qt-thumb " + (across ? "qt-thumb-x" : "qt-thumb-y")} data-testid={across ? "thumb-x" : "thumb-y"} onPointerDown={down}
      style={across ? { left: at, width: len } : { top: at, height: len }}><i /></div>;
  };
  return <>{thumb(true)}{thumb(false)}</>;
}
/** 填色's row tint (style.rs `row_tint`): the option fill at 55%. */
export function tint(slot: number) { return `color-mix(in srgb, var(--p-chip-${slot % 10}) 55%, transparent)` }
export type { Cell, Rec };
void editText;
