// 文档目录 (catalogue.rs): the heading outline at the top left of the page (or the top right:
// 外观 › 文档大纲), its 展开目录 / 收起目录 button, the margins that make room for it, scroll-spy,
// jumping to a heading, folding rows of the outline, and dragging a heading's section to another
// place (#582). On a phone (the editor narrower than 600) it is a drawer from the right, opened by
// the shell's top bar (hooks.outlineOpen / onOutlineOpen; onOutlineAvailable says when to show it).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { BlockId, InlineObject, Span } from "@quiet/core";
import { TITLE } from "@quiet/core";
import type { EditorApi } from "./api";
import { layoutList } from "./blocks";
import { Icon } from "./ui";

/** PAGE_MAIN_PADDING: the page's least side margin. */
const PAD = 66;
/** Kept between an outline in the margin and the text (`start = w + GAP - PAD = w`). */
const GAP = PAD;
const COMPACT = 600;
/** CATALOGUE_MAX_UNFOLD_WIDTH, the narrowest outline, and the step widths round up to. */
const UNFOLD = 236.5, CAT_MIN = 88, CAT_STEP = 20;
/** EDITOR_MIN_EXTRUDING_WIDTH: the narrowest text column beside a pinned outline. */
const EDITOR_MIN = 520;
const RESPONSE_MAX = 265;
/** The outline's top, its pin row's height. */
const CAT_TOP = 54, PIN_H = 40;
const touch = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
/** A 22 line plus 8 below; 36 on touch. */
const rowH = () => (touch() ? 36 : 30);
const INDENT = 14;
/** A heading this close below the viewport top already counts as current. */
const ACTIVE_LINE = 90;
/** The floating outline's inset from the editor's edge. */
const FLOAT_X = 8;
const WIDTH = 820;

export type CatMode = { t: "none" } | { t: "pinned"; w: number } | { t: "unpinned" } | { t: "forced" } | { t: "drawer" };
export interface PageLayout { ml: number; mr: number; content: number; cat: CatMode; right: boolean }

/** catalogue.rs `page_layout`: an open outline takes its side and the column is centred in what is
 *  left, narrowing to no less than `EDITOR_MIN`; with too little room the outline floats over the
 *  text. `o` is the editor's width, `cat` the outline's (null: none to show). */
export function pageLayout(o: number, max: number, cat: number | null, pinned: boolean, right: boolean, open: boolean): PageLayout {
  if (o < COMPACT) return { ml: 20, mr: 20, content: o - 40, cat: cat != null && open ? { t: "drawer" } : { t: "none" }, right };
  const centred = (c: CatMode): PageLayout => { const m = Math.max((o - max) / 2, PAD); return { ml: m, mr: m, content: o - 2 * m, cat: c, right } };
  if (cat == null) return centred({ t: "none" });
  if (!pinned) return centred({ t: "unpinned" });
  const w = cat;
  if (o - (w + GAP - PAD) - 2 * PAD >= Math.min(max, EDITOR_MIN)) {
    const start = w + GAP - PAD, room = o - start;
    const content = Math.min(max, room - 2 * PAD);
    const near = start + (room - content) / 2;
    return right ? { ml: o - near - content, mr: near, content, cat: { t: "pinned", w }, right } : { ml: near, mr: o - near - content, content, cat: { t: "pinned", w }, right };
  }
  return centred({ t: "forced" });
}

export interface Entry { id: BlockId; text: string; level: number; h1: boolean }

function words(o: InlineObject): string {
  switch (o.t) {
    case "equation": return `$${o.latex}$`;
    case "file": return o.file.name;
    case "button": return o.text;
    case "docLink": return o.title;
    case "footnote": return `[^${o.id}]`;
    case "reminder": return new Date(o.expire * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    default: return "";
  }
}
function label(spans: Span[]): string { return spans.map(s => (s.marks.inline ? words(s.marks.inline) : s.text.replace(/\n/g, " "))).join("") }

/** catalogue.rs `entries`: the title, then every heading outside tables and callouts in page order,
 *  numbered as the page numbers them; levels are ranks among the levels present. */
export function entries(api: EditorApi, untitled: string): Entry[] {
  const s = api.session;
  const raw: { id: BlockId; text: string; level: number }[] = [];
  const walk = (ids: BlockId[], depth: number) => {
    const items = layoutList(api, ids, depth);
    for (const it of items) {
      const b = s.block(it.id);
      if (b.kind.t === "heading") raw.push({ id: b.id, text: (it.label ? it.label + " " : "") + label(b.spans), level: b.kind.level });
      if (b.kind.t !== "table" && b.kind.t !== "callout") walk(b.children, b.kind.t === "ordered" ? depth + 1 : depth);
    }
  };
  walk(s.roots(), 0);
  if (!raw.length) return [];
  const levels = [...new Set(raw.map(r => r.level))].sort((a, b) => a - b);
  const title = label(s.title()).trim() || untitled;
  const icon = s.icon();
  return [{ id: TITLE, text: icon ? `${icon} ${title}` : title, level: 1, h1: false },
    ...raw.map(r => ({ id: r.id, text: r.text, level: levels.indexOf(r.level) + 1, h1: r.level === 1 }))];
}

/** A heading's section in its list (core.rs `section_ids`): it and the blocks after it up to the
 *  next heading as high or higher. */
export function sectionIds(api: EditorApi, id: BlockId): BlockId[] {
  const s = api.session, b = s.block(id);
  if (b.kind.t !== "heading") return [];
  const level = b.kind.level;
  const p = api.parentOf(id);
  const list = p == null ? s.roots() : s.block(p).children;
  const i = list.indexOf(id);
  if (i < 0) return [];
  const out = [id];
  for (const n of list.slice(i + 1)) { const k = s.block(n).kind; if (k.t === "heading" && k.level <= level) break; out.push(n) }
  return out;
}
const within = (api: EditorApi, id: BlockId, of: BlockId[]) => { for (let at: BlockId | null = id; at != null; at = api.parentOf(at)) if (of.includes(at)) return true; return false };

export type Place = "before" | "after" | "inside";
/** core.rs `move_section` from the ops there are: `id`'s section goes before `target` (or after
 *  `target`'s section) at `target`'s level, or inside it as its last subsection a level deeper, the
 *  headings in it shifting by as many levels; one undo step. False when nothing would move. */
export function moveSection(api: EditorApi, id: BlockId, target: BlockId, place: Place): boolean {
  const s = api.session, ids = sectionIds(api, id);
  const k = s.block(id).kind, tk = s.block(target).kind;
  if (k.t !== "heading" || tk.t !== "heading" || within(api, target, ids)) return false;
  const delta = (place === "inside" ? Math.min(tk.level + 1, 9) : tk.level) - k.level;
  const anchor = place === "before" ? null : [...sectionIds(api, target)].reverse().find(t => !ids.includes(t)) ?? null;
  if (place === "before" ? ids.includes(target) : anchor == null) return false;
  const before = place === "before" ? target : null;
  // nothing to do: already there, at that level
  const p = api.parentOf(id), tp = api.parentOf(before ?? anchor!);
  const list = p == null ? s.roots() : s.block(p).children;
  const at = list.indexOf(id), end = at + ids.length;
  if (delta === 0 && p === tp && (before != null ? list[end] === before : list[at - 1] === anchor)) return false;
  api.group(() => {
    if (delta) {
      const shift = (bid: BlockId) => { const b = s.block(bid); if (b.kind.t === "heading") api.exec({ op: "setBlock", block: bid, kind: { ...b.kind, level: Math.max(1, Math.min(9, b.kind.level + delta)) } }); b.children.forEach(shift) };
      ids.forEach(shift);
    }
    api.exec(before != null ? { op: "moveBlocks", ids, target: before, place: "before" } : { op: "moveBlocks", ids, target: anchor!, place: "after" });
  });
  return true;
}

/** Folded ancestors and folded headings above `id` in its lists open, so it shows. */
function unfoldTo(api: EditorApi, id: BlockId) {
  const s = api.session;
  for (let at: BlockId | null = id; at != null; at = api.parentOf(at)) {
    const p = api.parentOf(at);
    if (p != null && s.block(p).folded) api.exec({ op: "toggleFold", block: p });
    const list = p == null ? s.roots() : s.block(p).children;
    const k = s.block(at).kind;
    let level = k.t === "heading" ? k.level : 10;
    for (let i = list.indexOf(at) - 1; i >= 0; i--) {
      const b = s.block(list[i]!);
      if (b.kind.t !== "heading" || b.kind.level >= level) continue;
      level = b.kind.level;
      if (b.folded) api.exec({ op: "toggleFold", block: b.id });
    }
  }
}

/** The top of what shows of the page, in client coordinates: the nearest scrolling ancestor's top (the
 *  window's 0), below the shell's sticky bar (`--qb-sticky-top`). */
function viewTop(el: HTMLElement) {
  let top = 0;
  for (let n = el.parentElement; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) { top = n.getBoundingClientRect().top; break }
  }
  return Math.max(top, 0) + (parseFloat(getComputedStyle(el).getPropertyValue("--qb-sticky-top")) || 0);
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string) {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 8;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}
/** Every row whole, semibold, plus the 4 inset, the 16 fold arrow, 11 trailing and 2 to spare; clamped and rounded up. */
function catWidth(list: Entry[], family: string) {
  const widest = list.reduce((m, e) => Math.max(m, INDENT * (e.level - 1) + textWidth(e.text, `600 ${e.id === TITLE ? 14 : 13}px ${family}`)), 0);
  return Math.min(Math.max(Math.ceil((widest + 33) / CAT_STEP) * CAT_STEP, CAT_MIN), UNFOLD);
}

export interface OutlineProps {
  api: EditorApi;
  wrap: RefObject<HTMLDivElement | null>;
  root: RefObject<HTMLDivElement | null>;
  /** Called after every redraw (the Editor's `changed`). */
  changed: Set<() => void>;
  /** Room the comment column takes at the right. */
  room: number;
  t(s: string): string;
}

/** The outline's state and the page's margins: `layout` for the root's style, `node` to render. */
export function useOutline({ api, wrap, root, changed, room, t }: OutlineProps) {
  const h = api as EditorApi & OutlineHooks;
  const side = h.outline ?? "left";
  const [list, setList] = useState<Entry[]>(() => side === "off" ? [] : entries(api, t("未命名文档")));
  const [width, setWidth] = useState(0);
  const [pinnedOwn, setPinnedOwn] = useState(false);
  const pinned = h.outlinePinned ?? pinnedOwn;
  const setPinned = (p: boolean) => { setPinnedOwn(p); h.onOutlinePinned?.(p) };
  const [openOwn, setOpenOwn] = useState(false);
  const open = h.outlineOpen ?? openOwn;
  const setOpen = (o: boolean) => { setOpenOwn(o); h.onOutlineOpen?.(o) };
  // entries after every redraw (headings typed, moved, folded, renumbered)
  useEffect(() => {
    if (side === "off") { setList([]); return }
    let raf = 0;
    const again = () => { raf = 0; const n = entries(api, t("未命名文档")); setList(prev => prev.length === n.length && prev.every((e, i) => e.id === n[i]!.id && e.text === n[i]!.text && e.level === n[i]!.level) ? prev : n) };
    const later = () => { if (!raf) raf = requestAnimationFrame(again) };
    changed.add(later);
    again();
    return () => { changed.delete(later); if (raf) cancelAnimationFrame(raf) };
  }, [api, changed, side, t]);
  useLayoutEffect(() => {
    const w = wrap.current;
    if (!w) return;
    const ro = new ResizeObserver(() => setWidth(w.clientWidth));
    ro.observe(w);
    setWidth(w.clientWidth);
    return () => ro.disconnect();
  }, [wrap]);
  const has = list.length > 0;
  useEffect(() => { h.onOutlineAvailable?.(has) }, [has, h]);
  const family = useMemo(() => (wrap.current ? getComputedStyle(wrap.current).getPropertyValue("--q-ui-font").trim() : "") || "system-ui, sans-serif", [wrap, width > 0]);
  const cw = useMemo(() => (has ? catWidth(list, family) : 0), [list, family, has]);
  const o = width - room;
  const layout = width ? pageLayout(o, WIDTH, has ? cw : null, pinned, side === "right" && room === 0, open) : null;
  const node = layout && layout.cat.t !== "none"
    ? <OutlinePanel api={api} root={root} list={list} layout={layout} width={o} catW={cw} pinned={pinned} setPinned={setPinned} close={() => setOpen(false)} t={t} />
    : null;
  return { layout, node };
}

/** What the shell tells the outline (EditorHooks). */
export interface OutlineHooks {
  /** 外观 › 文档大纲: its side, or none (专注模式 too). */
  readonly outline?: "left" | "right" | "off";
  /** The document's own (meta `catalogue_closed`): open beside the page; uncontrolled when absent (open). */
  readonly outlinePinned?: boolean;
  onOutlinePinned?(pinned: boolean): void;
  /** A phone's drawer, opened from the shell's top bar. */
  readonly outlineOpen?: boolean;
  onOutlineOpen?(open: boolean): void;
  /** Whether the document has an outline (the top bar's button shows on a phone). */
  onOutlineAvailable?(has: boolean): void;
}

function OutlinePanel({ api, root, list, layout, width, catW, pinned, setPinned, close, t }: { api: EditorApi; root: RefObject<HTMLDivElement | null>; list: Entry[]; layout: PageLayout; width: number; catW: number; pinned: boolean; setPinned(p: boolean): void; close(): void; t(s: string): string }) {
  const mode = layout.cat, right = layout.right;
  const [active, setActive] = useState<BlockId | null>(null);
  const [collapsed, setCollapsed] = useState<Set<BlockId>>(() => new Set());
  const jump = useRef<{ id: BlockId; at: number } | null>(null);
  const listEl = useRef<HTMLDivElement>(null);
  const RH = rowH();

  // —— scroll-spy: the last heading at most 90 below the top; a caret move without scrolling picks
  // the heading above the caret ——
  const spy = useCallback((byCaret: boolean) => {
    const r = root.current;
    if (!r || !list.length) return;
    const j = jump.current;
    if (j && !byCaret && performance.now() - j.at < 400) return;
    jump.current = null;
    const el = (id: BlockId) => (id === TITLE ? null : r.querySelector<HTMLElement>(`[data-block="${id}"]`));
    if (byCaret) {
      const head = api.session.selection().head.block;
      const c = head === TITLE ? null : r.querySelector(`[data-block="${head}"]`);
      let pick: BlockId = TITLE;
      if (c) for (const e of list) { const x = el(e.id); if (x && (x === c || x.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING || x.contains(c))) pick = e.id }
      setActive(pick);
      return;
    }
    const top = viewTop(r);
    let pick: BlockId = TITLE, last = -Infinity;
    for (const e of list) {
      const x = el(e.id);
      // a heading folded away is where the row before it is
      const y = x && x.offsetParent ? x.getBoundingClientRect().top : last;
      last = y;
      if (e.id === TITLE || y - top <= ACTIVE_LINE) pick = e.id;
    }
    setActive(pick);
  }, [api, list, root]);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; spy(false) }) };
    let lastHead = api.session.selection().head.block;
    const onSel = () => { const h = api.session.selection().head.block; if (h !== lastHead) { lastHead = h; spy(true) } };
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("selectionchange", onSel);
    spy(false);
    return () => { document.removeEventListener("scroll", onScroll, true); document.removeEventListener("selectionchange", onSel); if (raf) cancelAnimationFrame(raf) };
  }, [spy, api]);

  // rows: folding the outline hides deeper rows below a folded one
  const rows: { e: Entry; parent: boolean }[] = [];
  let hideBelow = 0;
  list.forEach((e, i) => {
    if (hideBelow && e.level > hideBelow) return;
    hideBelow = 0;
    const parent = e.id !== TITLE && (list[i + 1]?.level ?? 0) > e.level;
    if (parent && collapsed.has(e.id)) hideBelow = e.level;
    rows.push({ e, parent });
  });
  // the current row scrolled into the list's view
  useEffect(() => {
    const l = listEl.current, i = rows.findIndex(r => r.e.id === active);
    if (!l || i < 0) return;
    if (i * RH < l.scrollTop || (i + 1) * RH > l.scrollTop + l.clientHeight) l.scrollTop = i * RH;
  }, [active]);

  const go = (id: BlockId) => {
    if (mode.t === "drawer") close();
    setActive(id);
    jump.current = { id, at: performance.now() };
    if (id === TITLE) { root.current?.closest(".q-editor")?.scrollIntoView({ block: "start" }); return }
    unfoldTo(api, id);
    requestAnimationFrame(() => {
      const x = root.current?.querySelector<HTMLElement>(`[data-block="${id}"]`);
      if (x) { x.style.scrollMarginTop = "calc(var(--qb-sticky-top, 0px) + 24px)"; x.scrollIntoView({ block: "start" }); jump.current = { id, at: performance.now() } }
    });
  };

  // —— drag a heading's section (#582) ——
  const [drag, setDrag] = useState<{ id: BlockId; x: number; y: number; started: boolean; drop: { target: BlockId; place: Place } | null } | null>(null);
  const dropAt = (id: BlockId, clientY: number) => {
    const l = listEl.current;
    if (!l) return null;
    const y = clientY - l.getBoundingClientRect().top + l.scrollTop;
    if (y < 0) return null;
    const ix = Math.floor(y / RH), f = y / RH - ix;
    const row = rows[ix]?.e.id;
    if (row == null) return null;
    const [target, place]: [BlockId, Place] = f < 0.3 ? [row, "before"] : f > 0.7 ? (rows[ix + 1] ? [rows[ix + 1]!.e.id, "before"] : [row, "after"]) : [row, "inside"];
    return target !== TITLE && !sectionIds(api, id).includes(target) ? { target, place } : null;
  };
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => setDrag(d => {
      if (!d) return d;
      const started = d.started || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4;
      if (!started) return d;
      const drop = dropAt(d.id, e.clientY);
      return d.started && d.drop?.target === drop?.target && d.drop?.place === drop?.place ? d : { ...d, started, drop };
    });
    const up = () => setDrag(d => { if (d?.started && d.drop) { const { target, place } = d.drop; queueMicrotask(() => moveSection(api, d.id, target, place)) } return null });
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    return () => { document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up) };
  }, [drag != null]);

  const floating = mode.t === "forced";
  const drawer = mode.t === "drawer";
  const listW = mode.t === "pinned" ? Math.min(mode.w, RESPONSE_MAX) - 4 : floating ? Math.min(catW, width - 2 * FLOAT_X) - 4 : drawer ? Math.min(width * 0.8, 300) - 16 : null;
  const maxH = (typeof innerHeight === "number" ? innerHeight : 800) - (drawer ? 24 + 44 : CAT_TOP + PIN_H + 40);
  const n = rows.length, full = n * RH + 22, hgt = Math.min(full, Math.max(maxH, RH)), scrolls = full > hgt;
  const textW = listW == null ? 0 : scrolls ? listW - 8 : listW - 11;
  const mark = drag?.started && drag.drop ? (() => {
    const ix = rows.findIndex(r => r.e.id === drag.drop!.target);
    if (ix < 0 || listW == null) return null;
    const left = INDENT * (rows[ix]!.e.level - 1) + 16, top = ix * RH - (listEl.current?.scrollTop ?? 0);
    return drag.drop.place === "inside"
      ? <div className="q-cat-drop-in" style={{ left: left - 4, width: listW - left - 8, top: top - 4, height: 30 }} />
      : <div className="q-cat-drop" style={{ left, width: listW - left - 8, top: (drag.drop.place === "before" ? top : top + RH) - 5 }} />;
  })() : null;

  const body = listW == null ? null : (
    <div className="q-cat-box" style={{ width: listW }}>
      <div ref={listEl} className={`q-cat-list${scrolls ? " q-cat-scrolls" : ""}`} style={{ width: scrolls ? listW : listW - 11, height: hgt }} role="tree" aria-label={t("目录")}>
        {rows.map(({ e, parent }) => {
          const on = e.id === active, title = e.id === TITLE, folded = collapsed.has(e.id);
          const tc = touch();
          const indent = (tc ? 16 : INDENT) * (e.level - 1);
          return (
            <div key={e.id} className={`q-cat-row${on ? " q-on" : ""}${title || e.h1 || on ? " q-strong" : ""}${title ? " q-cat-title" : ""}`} role="treeitem" aria-level={e.level} aria-expanded={parent ? !folded : undefined} aria-current={on || undefined}
              style={{ width: textW, height: RH, paddingLeft: indent }} title={textWidth(e.text, `${title || e.h1 || on ? 600 : 400} ${title ? 14 : 13}px system-ui`) > textW - indent - 16 ? e.text : undefined}
              onPointerDown={ev => { if (ev.button !== 0 || title || tc || api.readOnly || (ev.target as Element).closest(".q-cat-fold")) return; setDrag({ id: e.id, x: ev.clientX, y: ev.clientY, started: false, drop: null }) }}
              onClick={() => { if (!drag?.started) go(e.id) }}>
              <span className={`q-cat-fold${folded ? " q-folded" : ""}`} onClick={ev => { ev.stopPropagation(); if (!parent) return; setCollapsed(c => { const x = new Set(c); if (!x.delete(e.id)) x.add(e.id); return x }) }}>
                {parent && <Icon name={folded ? "triangle-right" : "triangle-down"} size={tc ? 12 : 10} />}
              </span>
              <span className="q-cat-label">{e.text}</span>
            </div>
          );
        })}
      </div>
      {mark}
    </div>
  );

  if (drawer) return (
    <div className="q-cat-drawer" contentEditable={false}>
      <div className="q-cat-scrim" onPointerDown={e => { e.preventDefault(); close() }} />
      <div className="q-cat-panel" style={{ width: Math.min(width * 0.8, 300) }} role="dialog" aria-label={t("目录")}>
        <div className="q-cat-head">{t("目录")}</div>
        <div className="q-cat-clip">{body}</div>
      </div>
    </div>
  );
  const pinX = floating ? 14 - FLOAT_X : 14;
  const edge = floating ? FLOAT_X : 0;
  const style: CSSProperties = { [right ? "right" : "left"]: edge, ...(listW == null ? { width: 42, height: PIN_H, paddingTop: 0 } : {}) };
  return (
    <div className={`q-cat-lane${right ? " q-cat-right" : ""}`} contentEditable={false} style={{ top: root.current?.offsetTop ?? 0 }}>
      <div className={`q-cat${floating ? " q-cat-float" : ""}${drag?.started ? " q-cat-dragging" : ""}`} style={style} onMouseDown={e => e.preventDefault()}>
        <button type="button" className="q-cat-pin" style={{ [right ? "right" : "left"]: pinX }} aria-label={pinned ? t("收起目录") : t("展开目录")} title={pinned ? t("收起目录") : t("展开目录")} aria-expanded={pinned}
          onClick={() => setPinned(!pinned)}>
          <Icon name={pinned ? "catalogue-collapse" : "catalogue-list"} size={16} />
        </button>
        {body}
      </div>
    </div>
  );
}
