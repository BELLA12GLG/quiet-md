// A folder's page (folder_page.rs, folder_card.rs, folder_header.rs): its header, then one level of
// the tree as cards or a list, in the order 显示 picks. Cards are 5:6 at their column's width; the
// columns: 4 or more at 240+ each once 4 of 200 fit, else 1–3 at 160+; 24 gutters when folders are
// among them (they spill past their cell), 16 otherwise; 24 in from the sides, 16 under the header.
// There is no separate home: a top-level folder's page is its home.
import { loc } from "./text";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, Checkbox, ContextMenu, ContextMenuTrigger, DropdownMenu, DropdownMenuTrigger, cn } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import type { Path } from "@quiet/backend";
import { Glyph } from "./glyph";
import { useCtx } from "./ctx";
import { useShell } from "./store";
import { ThumbPage } from "./thumb";
import { Act, ActMenu, TopBar, crumbsFor } from "./topbar";
import { createRows, MenuRows, rowRows, type MenuRow } from "./menus";
import { askDelete, duplicate, KIND_GLYPH, make, routeFor } from "./actions";
import { colLabel, COLS, viewRows } from "./viewmenu";
import { aimAt, pressToCarry, useCarry } from "./drag";
import { land, rootRows } from "./sidebar";
import { rootOf } from "./routes";
import type { ShellEntry } from "./backend";
import { defaultDesc, type FolderView, type ListCol, type SortKey } from "./prefs";
import { Masonry } from "./masonry";
import { autoMasonry } from "./masonry-layout";

export function FolderPage({ path, paneFirst }: { path: Path; paneFirst: boolean }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const view = useView(path);
  const kids = useMemo(() => s.sorted(path), [s.snapshot(), path, s.prefs.pageSort, s.prefs.folders, s.prefs.visited]);
  const e = s.entry(path);
  const batch = c.ui.batch;
  const startBatch: MenuRow = { label: t("批量管理", "Select documents"), icon: "batch", run: () => c.ui.setBatch([]), testid: "batch-start" };
  const actions = <>
    <ActMenu icon="plus" label={t("新建", "New")} rows={createRows(c, path)} testid="folder-new" />
    <ActMenu icon={view === "list" ? "view-list" : view === "table" ? "table" : view === "masonry" ? "view-masonry" : "view-grid"} label={t("显示", "View")}
      rows={viewRows(c, path, view ?? undefined)} width={view === "masonry" ? "lg" : "sm"} testid="folder-view" />
    <Act icon="search" label={t("搜索", "Search")} shortcut="⌘ J" onClick={() => c.ui.search(true)} testid="open-search" />
    {/* a top-level folder's page: its menu's page version (folder_header.rs 43-52, local_folders.rs top_row_menu) */}
    <ActMenu icon="ellipsis" label={t("更多", "More")} testid="folder-more" rows={e ? [startBatch, ...rowRows(c, path, { page: true })] : rootRows(c, path, { page: true })} />
  </>;
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="folder-page">
      {batch ? <BatchBar items={kids} /> : <TopBar crumbs={crumbsFor(c, path)} actions={actions} paneFirst={paneFirst} />}
      {view === null ? <div className="flex-1" />
        : view === "masonry" ? <Masonry path={path} items={kids} Tile={Tile} empty={<EmptyFolder path={path} />} />
        : kids.length === 0 ? <EmptyFolder path={path} /> : <Keys items={kids} view={view}>{view === "list" ? <List items={kids} /> : view === "table" ? <Table items={kids} /> : <Grid items={kids} />}</Keys>}
      {c.ui.narrow && !batch && <PhoneNew path={path} />}
    </div>
  );
}

/** The view a folder's page shows (masonry/mod.rs page_view): the one picked for it; unset, 瀑布流 when it
 *  holds mostly pictures (AUTO), else 宫格; null while its pictures are first counted. A phone shows 瀑布流
 *  as 宫格 and 表格 as 列表 (phone_list). */
function useView(path: Path): FolderView | null {
  const c = useCtx();
  const s = useShell(c.store);
  const set = s.folderPrefs(path).view;
  const rev = s.snapshot();
  const [auto, setAuto] = useState<{ path: Path; view: FolderView } | null>(null);
  const ask = !set && !c.ui.narrow && !!c.backend.pictures;
  useEffect(() => {
    if (!ask) return;
    let live = true;
    const docs = s.children(path).filter((e) => !(e.kind === "folder" && !e.note)).length;
    c.backend.pictures!(path, false).then((p) => { if (live) setAuto({ path, view: autoMasonry(p.length, docs) ? "masonry" : "card" }); }, () => { if (live) setAuto({ path, view: "card" }); });
    return () => { live = false; };
  }, [ask, path, rev]);
  if (c.ui.narrow) return set === "list" || set === "table" ? "list" : "card";
  if (set) return set;
  if (!ask) return "card";
  return auto?.path === path ? auto.view : null;
}

/** A 瀑布流's tile (the row above its pictures): the 宫格's folder or page card, a size down. */
function Tile({ e, w, h }: { e: ShellEntry; w: number; h: number }) {
  return e.kind === "folder" && !e.note ? <FolderCard e={e} w={w} h={h} /> : <DocCard e={e} h={h} />;
}

/** 批量管理's bar in the header's place (folder_header.rs `batch_bar`): 全选 and 已选 n 项, then 创建副本,
 *  移动到, 删除 and 完成; Esc leaves it too. */
function BatchBar({ items }: { items: ShellEntry[] }) {
  const c = useCtx();
  const sel = c.ui.batch ?? [];
  const all = items.length > 0 && items.every((e) => sel.includes(e.path));
  const n = sel.length;
  const compact = c.ui.narrow;
  useEffect(() => {
    const f = (ev: KeyboardEvent) => { if (ev.key === "Escape" && !document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")) c.ui.setBatch(null); };
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  }, [c.ui]);
  const act = (icon: string, label: string, run: () => void, testid: string) =>
    <Button variant="ghost" size={compact ? "icon-sm" : "sm"} disabled={n === 0} onClick={run} aria-label={label} data-testid={testid}><Glyph name={icon} size={16} />{!compact && label}</Button>;
  return (
    <header className="flex h-12 flex-none items-center gap-2 pr-2 pl-[22px]" data-testid="batch-bar">
      <Checkbox checked={all ? true : n > 0 ? "indeterminate" : false} aria-label={t("全选", "Select all")} data-testid="batch-all"
        onCheckedChange={() => c.ui.setBatch(all ? [] : items.map((e) => e.path))} />
      <span className="min-w-0 flex-1 truncate text-[15px] leading-6 font-semibold text-[var(--q-text)]" data-testid="batch-count">{t("已选 {0} 项", "Selected: {0}", [n])}</span>
      {act("copy", t("创建副本", "Duplicate"), () => { for (const p of sel) void duplicate(c, p); c.ui.setBatch([]); }, "batch-copy")}
      {act("folder-input", t("移动到", "Move To"), () => c.ui.moveTo(sel), "batch-move")}
      {act("bin", t("删除", "Delete"), () => { askDelete(c, sel); }, "batch-delete")}
      <Button variant="secondary" size="sm" className="ml-1.5" onClick={() => c.ui.setBatch(null)} data-testid="batch-done">{t("完成", "Done")}</Button>
    </header>
  );
}

/** In 批量管理 a press checks the card or row instead of opening it. */
function useBatchPick(e: ShellEntry) {
  const c = useCtx();
  const sel = c.ui.batch;
  if (!sel) return null;
  const on = sel.includes(e.path);
  return { on, toggle: () => c.ui.setBatch(on ? sel.filter((p) => p !== e.path) : [...sel, e.path]) };
}

/** The page's keys (page_keys.rs): the arrows move a ring over the cards (by row and column on the
 *  grid), Enter opens the one it is on, Esc takes it away. */
function Keys({ items, view, children }: { items: ShellEntry[]; view: string; children: React.ReactNode }) {
  const c = useCtx();
  const [at, setAt] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { setAt(null); }, [items, view]);
  // the page takes the keys when it opens, unless something else has them
  useEffect(() => { if (document.activeElement === document.body) ref.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    el.querySelectorAll("[data-key-ring]").forEach((x) => x.removeAttribute("data-key-ring"));
    if (at === null) return;
    const card = el.querySelectorAll<HTMLElement>("[data-page-item]")[at];
    card?.setAttribute("data-key-ring", "1");
    card?.scrollIntoView({ block: "nearest" });
  });
  const cols = () => {
    const xs = [...(ref.current?.querySelectorAll<HTMLElement>("[data-page-item]") ?? [])];
    const top = xs[0]?.getBoundingClientRect().top;
    return Math.max(1, xs.filter((x) => Math.abs(x.getBoundingClientRect().top - (top ?? 0)) < 2).length);
  };
  const key = (ev: React.KeyboardEvent) => {
    if ((ev.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
    const n = items.length, w = view === "card" ? cols() : 1;
    const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: w, ArrowUp: -w };
    if (ev.key in step) {
      ev.preventDefault();
      setAt((x) => x === null ? 0 : Math.min(n - 1, Math.max(0, x + step[ev.key]!)));
    } else if (ev.key === "Enter" && at !== null && items[at]) {
      ev.preventDefault();
      const e = items[at]!; const pick = c.ui.batch;
      if (pick) c.ui.setBatch(pick.includes(e.path) ? pick.filter((p) => p !== e.path) : [...pick, e.path]);
      else c.store.open(routeFor(e), { newTab: ev.metaKey || ev.ctrlKey });
    } else if (ev.key === "Escape" && at !== null) { setAt(null); }
  };
  return <div ref={ref} tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none" onKeyDown={key} data-testid="page-keys"
    onPointerDown={(ev) => { if (!(ev.target as HTMLElement).closest("input, button, [contenteditable]")) ref.current?.focus({ preventScroll: true }); }}>{children}</div>;
}

function EmptyFolder({ path }: { path: Path }) {
  const c = useCtx();
  // An end-to-end encrypted folder this browser hasn't been let in to: nothing to show or make here yet.
  if (c.store.root(path)?.locked) return <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-24 text-center text-[14px] text-[var(--q-text-caption)]" data-testid="folder-locked">
    <Glyph name="lock" size={40} className="text-[var(--q-icon-muted)]" />
    <span>{t("这个文件夹是旧版本加密的。把其他设备上的 Quiet 更新到最新版，或输入恢复码，就能继续同步。", "This folder was encrypted by an older version. Update Quiet on your other devices, or enter the recovery code, to keep syncing.")}</span>
    <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => c.store.open({ t: "settings", page: "sync" })}>{t("打开同步设置", "Open Sync Settings")}</Button></div>
  </div>;
  return <div className="flex flex-1 flex-col items-center justify-center gap-3 pb-24 text-[14px] text-[var(--q-text-caption)]" data-testid="folder-empty">
    <Glyph name="folder-open" size={40} className="text-[var(--q-icon-muted)]" />
    <span>{t("这个文件夹是空的", "This folder is empty")}</span>
    <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => void make(c, "doc", path)}><Glyph name="doc" />{t("新建文档", "New Document")}</Button></div>
  </div>;
}

/** A phone's 新建: a round button at the bottom right, its menu rising from it (Feishu's). */
function PhoneNew({ path }: { path: Path }) {
  const c = useCtx();
  return <DropdownMenu><DropdownMenuTrigger render={<button aria-label={t("新建", "New")} data-testid="phone-new" className="fixed right-5 bottom-[calc(20px+env(safe-area-inset-bottom))] z-20 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[var(--shadow-toast)]" />}><Glyph name="plus" size={24} /></DropdownMenuTrigger><MenuRows kind="dropdown" rows={createRows(c, path)} side="top" align="end" /></DropdownMenu>;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function Grid({ items }: { items: ShellEntry[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const mixed = items.some((e) => e.kind === "folder" && !e.note);
  const gap = mixed ? 24 : 16;
  const avail = Math.max(1, w - 48);
  const wide = Math.max(1, Math.floor((avail + gap) / (200 + gap)));
  const n = wide >= 4 ? Math.max(4, Math.floor((avail + gap) / (240 + gap))) : Math.min(3, Math.max(1, Math.floor((avail + gap) / (160 + gap))));
  const col = (avail - gap * (n - 1)) / n;
  const h = col * 6 / 5;
  return (
    <div ref={ref} className="q-scroll min-h-0 flex-1 overflow-y-auto px-6 pt-4 pb-12" data-testid="folder-grid">
      {w > 0 && <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gap }}>
        {items.map((e) => e.kind === "folder" && !e.note ? <FolderCard key={e.path} e={e} w={col} h={h} /> : <DocCard key={e.path} e={e} h={h} />)}
      </div>}
    </div>
  );
}

function useCardPress(e: ShellEntry) {
  const c = useCtx();
  const folder = e.kind === "folder" && !e.note;
  const pick = useBatchPick(e);
  if (pick) return { onClick: pick.toggle, "data-picked": pick.on || undefined, "data-page-item": "1" };
  return {
    "data-page-item": "1",
    onClick: (ev: React.MouseEvent) => { c.store.open(routeFor(e), { newTab: ev.metaKey || ev.ctrlKey, background: ev.metaKey || ev.ctrlKey }); },
    onAuxClick: (ev: React.MouseEvent) => { if (ev.button === 1) c.store.open(routeFor(e), { newTab: true, background: true }); },
    onPointerDown: (ev: React.PointerEvent) => pressToCarry(ev, () => ({ paths: [e.path], label: e.title, icon: folder ? "folder" : KIND_GLYPH[e.kind] }), (x, y) => aimAt(x, y, [e.path]), (cr) => void land(c, cr)),
  };
}

function DocCard({ e, h }: { e: ShellEntry; h: number }) {
  const c = useCtx();
  const [menu, setMenu] = useState(false);
  return (
    <ContextMenu onOpenChange={setMenu}>
      <ContextMenuTrigger render={<div className="q-card group cursor-pointer" style={{ height: h }} data-menu={menu || undefined} data-testid="doc-card" data-title={e.title} {...useCardPress(e)} />}>
          <div className="q-card-shadow" />
          <div className="q-card-face"><ThumbPage e={e} indent={!!c.ui.batch} /></div>
          <div className="q-card-ring" />
          <Pick e={e} card />
          {!c.ui.narrow && !c.ui.batch && <div className={cn("absolute top-2 right-2 transition-opacity", menu ? "opacity-100" : "opacity-0 group-hover:opacity-100")} onClick={(x) => x.stopPropagation()} onPointerDown={(x) => x.stopPropagation()}>
            <DropdownMenu onOpenChange={setMenu}><DropdownMenuTrigger render={<button aria-label={t("更多", "More")} className="flex size-7 items-center justify-center rounded-full bg-[var(--q-bg-overlay)] text-[var(--q-icon)] hover:bg-[var(--q-fill-hover-strong)]" />}><Glyph name="ellipsis" size={16} /></DropdownMenuTrigger><MenuRows kind="dropdown" rows={rowRows(c, e.path, { dots: true })} /></DropdownMenu>
          </div>}
        </ContextMenuTrigger>
      <MenuRows kind="context" rows={rowRows(c, e.path)} />
    </ContextMenu>
  );
}

const TAB = 0.06;
function platePath(w: number, h: number) {
  const r = 18, top = TAB * h, tab = 0.40 * w;
  return `M0 ${h - r}L0 ${r}Q0 0 ${r} 0L${tab - 22} 0C${tab - 6} 0 ${tab - 2} ${top} ${tab + 14} ${top}L${w - r} ${top}Q${w} ${top} ${w} ${top + r}L${w} ${h - r}Q${w} ${h} ${w - r} ${h}L${r} ${h}Q0 ${h} 0 ${h - r}Z`;
}
function glassEdge(w: number, yl: number, yr: number, i: number) {
  const r = 18, step = 0.44 * w;
  return `M${i} ${yl + r}Q${i} ${yl} ${i + r} ${yl}L${step - 16} ${yl}C${step + 6} ${yl} ${step + 6} ${yr} ${step + 26} ${yr}L${w - i - r} ${yr}Q${w - i} ${yr} ${w - i} ${yr + r}`;
}
function glassPath(w: number, h: number, yl: number, yr: number, i: number) {
  const r = 18;
  return `${glassEdge(w, yl, yr, i)}L${w} ${h - r}Q${w} ${h} ${w - r} ${h}L${r} ${h}Q0 ${h} 0 ${h - r}Z`;
}

/** A paper's sketched lines (folder_card.rs `Paper::paint`, Face::Sketch): seeded by the page. */
function Sketch({ seed, w, h, titled }: { seed: string; w: number; h: number; titled: string | null }) {
  let rng = [...seed].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) || 1;
  const next = () => { rng ^= rng << 13; rng >>>= 0; rng ^= rng >>> 7; rng ^= rng << 17; rng >>>= 0; return (rng % 1000) / 1000; };
  const pad = 12, lines: React.ReactNode[] = [];
  let y = titled ? 36 : 30;
  if (!titled) { const len = (w - 2 * pad) * (0.42 + 0.3 * next()); lines.push(<span key="h" className="absolute rounded-sm" style={{ left: pad, top: 14, width: len, height: 4, background: "rgb(var(--l5-ink) / 0.5)" }} />); }
  for (let i = 0; y < h - 14; i++, y += 8.5) {
    const full = w - 2 * pad;
    const len = next() < 0.2 ? full * (0.3 + 0.3 * next()) : full * (0.72 + 0.28 * next());
    lines.push(<span key={i} className="absolute rounded-full" style={{ left: pad, top: y - 1.5, width: len, height: 3, background: "rgb(var(--l5-ink) / 0.10)" }} />);
  }
  return <>{titled && <span className="absolute top-[10px] right-3 left-3 truncate text-[11px] leading-4 font-semibold text-[var(--q-text)]">{titled}</span>}{lines}</>;
}

function FolderCard({ e, w, h }: { e: ShellEntry; w: number; h: number }) {
  const c = useCtx();
  const [hot, setHot] = useState(false);
  const [menu, setMenu] = useState(false);
  const carry = useCarry();
  const over = carry?.drop?.t === "row" && carry.drop.path === e.path;
  const all = c.store.children(e.path);
  const kids = all.slice(0, 3);
  const o = hot || over ? 1 : 0;
  const m = over ? 1 : 0;
  const lift = -5 * o - 2 * m;
  const lean = 0.03 * h * o + 0.045 * h * m;
  const yl = 0.49 * h + lean + lift, yr = 0.54 * h + lean + lift, inset = -(3 * o + 7 * m);
  const pw = 0.8 * w, ph = 0.64 * h;
  const poses = [[0, 0.16, 0, 0, -0.07, 0], [0.03, 0.135, 2.5, 0.03, -0.055, 2], [-0.035, 0.115, -3, -0.03, -0.05, -2.5]] as const;
  const paper = (i: number) => { const p = poses[i]!; const dx = (p[0] + p[3] * o) * w, top = (p[1] + p[4] * o) * h + lift, rot = p[2] + p[5] * o; return { left: w / 2 + dx - pw / 2, top, transform: `rotate(${rot}deg)` }; };
  const dark = document.documentElement.dataset.theme === "dark" || (document.documentElement.dataset.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const id = `g-${e.path.replace(/[^a-z0-9]/gi, "")}`;
  const front = kids[0];
  return (
    <ContextMenu onOpenChange={setMenu}>
      <ContextMenuTrigger render={<div className="q-folder cursor-pointer" style={{ height: h }} data-row-path={e.path} data-row-folder="1" data-menu={menu || undefined} data-testid="folder-card" data-title={e.title}
          onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)} {...useCardPress(e)} />}>
          <svg className="q-plate pointer-events-none absolute inset-0 overflow-visible" width={w} height={h} style={{ transform: `translateY(${lift}px)` }} aria-hidden>
            <defs><linearGradient id={`${id}-b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="rgb(var(--l5-ink))" stopOpacity="0.11" /><stop offset="1" stopColor="rgb(var(--l5-ink))" stopOpacity="0.07" /></linearGradient></defs>
            <path d={platePath(w, h)} fill={`url(#${id}-b)`} />
          </svg>
          {/* the glass's shadow, behind the papers so they show through the frosted front */}
          <svg className="pointer-events-none absolute inset-0 overflow-visible" width={w} height={h} aria-hidden>
            <defs><filter id={`${id}-s`} x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="11" floodColor="#000" floodOpacity={dark ? 0.35 : 0.06} /></filter></defs>
            <rect x={6} y={yr + 10} width={w - 12} height={Math.max(0, h - yr - 10)} rx={18} fill="var(--q-bg-body)" filter={`url(#${id}-s)`} />
          </svg>
          {[2, 1, 0].map((i) => {
            const k = kids[i];
            if (!k && !(i === 0 && kids.length === 0)) return null;
            return <div key={i} className="q-paper pointer-events-none" style={{ width: pw, height: ph, ...paper(i) }}>
              {i === 0 && front && front.kind !== "folder" ? <ThumbPage e={front} pad={12} /> : <Sketch seed={k?.path ?? e.path} w={pw} h={ph} titled={k ? k.title || t("未命名", "Untitled") : null} />}
            </div>;
          })}
          {/* the frosted front (folder_card.rs `glass`): what is behind it blurred, the page's colour over it */}
          <div className="q-glass pointer-events-none absolute inset-0" style={{ clipPath: `path('${glassPath(w, h, yl, yr, inset)}')`, backdropFilter: "blur(3px) saturate(1.1)", WebkitBackdropFilter: "blur(3px) saturate(1.1)",
            background: `linear-gradient(to bottom, color-mix(in srgb, var(--q-bg-body) ${dark ? 62 : 55}%, transparent), color-mix(in srgb, var(--q-bg-body) ${dark ? 80 : 72}%, transparent) 45%, color-mix(in srgb, var(--q-bg-body) ${dark ? 86 : 80}%, transparent))` }} />
          <svg className="q-glass pointer-events-none absolute inset-0 overflow-visible" width={w} height={h} aria-hidden>
            <defs>
              <linearGradient id={`${id}-f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--q-bg-body)" stopOpacity="0.78" /><stop offset="0.42" stopColor="var(--q-bg-body)" stopOpacity="0.97" /><stop offset="1" stopColor="var(--q-bg-body)" stopOpacity="0.97" /></linearGradient>
              <linearGradient id={`${id}-t`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="rgb(var(--l5-ink))" stopOpacity="0.012" /><stop offset="1" stopColor="rgb(var(--l5-ink))" stopOpacity="0.035" /></linearGradient>
            </defs>
            <path d={glassPath(w, h, yl, yr, inset)} fill={`url(#${id}-t)`} style={{ transition: "d 260ms cubic-bezier(.2,.9,.3,1.1)" }} />
            <path d={glassPath(w, h, yl, yr, inset)} fill="none" stroke="rgb(var(--l5-ink) / 0.07)" strokeWidth="1" style={{ transition: "d 260ms cubic-bezier(.2,.9,.3,1.1)" }} />
            <path d={glassEdge(w, yl, yr, inset)} fill="none" stroke={dark ? "rgb(255 255 255 / 0.18)" : `rgb(255 255 255 / ${0.85 + 0.15 * o})`} strokeWidth="1.5" style={{ transition: "d 260ms cubic-bezier(.2,.9,.3,1.1)" }} />
          </svg>
          <Pick e={e} folder top={yr + 12} />
          <div className="q-label absolute right-[14px] left-4 flex items-end gap-2" style={{ bottom: 14 - lift }}>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] leading-[22px] font-semibold text-[var(--q-text)]">{e.title || t("未命名", "Untitled")}</span>
              <span className="text-[12px] leading-[18px] text-[var(--q-text-caption)]">{t("{n|one:# 项|other:# 项}", "{n|one:# item|other:# items}", { n: all.length })}</span>
            </div>
            {!c.ui.narrow && !c.ui.batch && <div className="q-folder-btns flex items-end gap-2" onClick={(x) => x.stopPropagation()} onPointerDown={(x) => x.stopPropagation()}>
              <DropdownMenu><DropdownMenuTrigger render={<Button variant="outline" size="icon-tool" className="rounded-full" aria-label={t("新建文档", "New document")} />}><Glyph name="plus" /></DropdownMenuTrigger><MenuRows kind="dropdown" rows={createRows(c, e.path)} /></DropdownMenu>
              <DropdownMenu onOpenChange={setMenu}><DropdownMenuTrigger render={<Button variant="outline" size="icon-tool" className="rounded-full" aria-label={t("更多", "More")} />}><Glyph name="ellipsis" /></DropdownMenuTrigger><MenuRows kind="dropdown" rows={rowRows(c, e.path, { dots: true })} /></DropdownMenu>
            </div>}
          </div>
        </ContextMenuTrigger>
      <MenuRows kind="context" rows={rowRows(c, e.path)} />
    </ContextMenu>
  );
}

const fmt = (at: number) => { const d = new Date(at), now = new Date(); const same = d.toDateString() === now.toDateString(); return same ? d.toLocaleTimeString(loc(), { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString(loc(), { year: d.getFullYear() === now.getFullYear() ? undefined : "numeric", month: "short", day: "numeric" }); };

/** 批量管理's box on a page's card, on its title's first line (folder_page.rs: 18 in, the title stepping
 *  CHECK_ROOM aside), or on a folder's body (folder_card.rs: 12 in); a row's at its start. */
function Pick({ e, folder = false, card = false, top = 12 }: { e: ShellEntry; folder?: boolean; card?: boolean; top?: number }) {
  const pick = useBatchPick(e);
  if (!pick) return null;
  return <span className={cn("pointer-events-none absolute z-10 flex", folder ? "left-3" : card ? "top-[18px] left-[18px] h-5 items-center" : "top-3 left-3")} style={folder ? { top } : undefined}>
    <Checkbox checked={pick.on} tabIndex={-1} aria-label={e.title} className="bg-[var(--q-bg-body)]" data-testid="pick" /></span>;
}

const COL_W = "w-40";

/** 列表 (folder_page.rs `render_page_list`): 标题, then the time columns 列 leaves showing. */
function List({ items }: { items: ShellEntry[] }) {
  const c = useCtx();
  const hidden = c.store.prefs.pageSort.hiddenCols;
  const cols = c.ui.narrow ? [] : COLS.filter((k) => !hidden.includes(k));
  const at = (e: ShellEntry, k: ListCol) => { const v = k === "visited" ? c.store.prefs.visited[e.path] : e[k]; return v ? fmt(v) : "—"; };
  return (
    <div className="q-scroll min-h-0 flex-1 overflow-y-auto px-6 pb-12" data-testid="folder-list">
      <div className="sticky top-0 z-10 flex h-9 items-center border-b border-[var(--q-line-divider)] bg-[var(--q-bg-body)] px-3 text-[12px] text-[var(--q-text-caption)]">
        <span className="flex-1">{t("标题", "Title")}</span>{cols.map((k) => <span key={k} className={COL_W} data-testid={`list-col-${k}`}>{colLabel(k)}</span>)}
      </div>
      {items.map((e) => <ListRow key={e.path} e={e}>{cols.map((k) => <span key={k} className={cn(COL_W, "text-[13px] text-[var(--q-text-caption)]")}>{at(e, k)}</span>)}</ListRow>)}
    </div>
  );
}

function ListRow({ e, children }: { e: ShellEntry; children: React.ReactNode }) {
  const c = useCtx();
  const folder = e.kind === "folder" && !e.note;
  const press = useCardPress(e);
  const pick = useBatchPick(e);
  return <ContextMenu><ContextMenuTrigger render={<div data-row-path={folder ? e.path : undefined} data-row-folder={folder ? "1" : "0"} data-testid="list-row" data-title={e.title} {...press}
      className="group flex h-11 cursor-pointer items-center rounded-md border-b border-[var(--q-line-divider)] px-3 text-[14px] hover:bg-[var(--q-sidebar-hover)] data-[key-ring]:ring-2 data-[key-ring]:ring-[var(--q-primary)]" />}>
      {pick && <Checkbox checked={pick.on} tabIndex={-1} aria-label={e.title} className="pointer-events-none mr-3" data-testid="pick" />}
      <span className="mr-2.5 flex size-5 items-center justify-center">{e.icon && !folder ? e.icon : <Glyph name={folder ? "folder" : KIND_GLYPH[e.kind]} size={18} className="text-[var(--q-icon)]" />}</span>
      <span className="min-w-0 flex-1 truncate text-[var(--q-text)]">{e.title || t("未命名", "Untitled")}{folder && <span className="ml-2 text-[12px] text-[var(--q-text-caption)]">{c.store.children(e.path).length}</span>}</span>
      {children}
    </ContextMenuTrigger><MenuRows kind="context" rows={rowRows(c, e.path)} /></ContextMenu>;
}

/** 表格 (folder_header.rs `tb-table`): the pages as a table's records — 标题, 类型, 标签, 创建时间, 最近修改时间;
 *  a heading sorts by its column (the global 排序, as 显示's rows set it; again: the other way). */
function Table({ items }: { items: ShellEntry[] }) {
  const c = useCtx();
  const g = c.store.prefs.pageSort;
  const kind = (e: ShellEntry) => e.kind === "folder" && !e.note ? t("文件夹", "Folder") : { doc: t("文档", "Document"), md: "Markdown", board: t("画板", "Board"), table: t("数据库", "Database"), folder: t("文档", "Document"), file: t("文件", "File") }[e.kind];
  const head = (k: SortKey | null, label: string, cls: string) => <button key={label} disabled={!k} data-testid={k ? `table-head-${k}` : undefined}
    className={cn("flex h-9 items-center gap-1 border-r border-[var(--q-line-divider)] px-2.5 text-left last:border-r-0", cls, k && "hover:bg-[var(--q-sidebar-hover)]")}
    onClick={() => k && c.store.setPrefs((x) => { x.pageSort.desc = x.pageSort.sort === k ? !x.pageSort.desc : defaultDesc(k); x.pageSort.sort = k; })}>
    <span className="truncate">{label}</span>{k && g.sort === k && <Glyph name="sort-down" size={12} className={cn("flex-none", !g.desc && "rotate-180")} />}
  </button>;
  return (
    <div className="q-scroll min-h-0 flex-1 overflow-auto px-6 pb-12" data-testid="folder-table">
      <div className="min-w-[760px] text-[13px]">
        <div className="sticky top-0 z-10 flex border-y border-[var(--q-line-divider)] bg-[var(--q-bg-body)] text-[12px] text-[var(--q-text-caption)]">
          {head("title", t("标题", "Title"), "min-w-0 flex-1")}{head("kind", t("类型", "Kind"), "w-28")}{head(null, t("标签", "Tags"), "w-44")}
          {head("created", t("创建时间", "Date Created"), "w-40")}{head("modified", t("最近修改时间", "Date Modified"), "w-40")}
        </div>
        {items.map((e) => <TableRow key={e.path} e={e} kind={kind(e)} />)}
      </div>
    </div>
  );
}

function TableRow({ e, kind }: { e: ShellEntry; kind: string }) {
  const c = useCtx();
  const folder = e.kind === "folder" && !e.note;
  const press = useCardPress(e);
  const pick = useBatchPick(e);
  const cell = "flex h-10 items-center border-r border-[var(--q-line-divider)] px-2.5 last:border-r-0";
  return <ContextMenu><ContextMenuTrigger render={<div data-row-path={folder ? e.path : undefined} data-row-folder={folder ? "1" : "0"} data-testid="table-row" data-title={e.title} {...press}
      className="flex cursor-pointer border-b border-[var(--q-line-divider)] hover:bg-[var(--q-sidebar-hover)] data-[key-ring]:ring-2 data-[key-ring]:ring-[var(--q-primary)] data-[key-ring]:ring-inset" />}>
      <span className={cn(cell, "min-w-0 flex-1 gap-2")}>
        {pick && <Checkbox checked={pick.on} tabIndex={-1} aria-label={e.title} className="pointer-events-none" data-testid="pick" />}
        <span className="flex size-5 flex-none items-center justify-center">{e.icon && !folder ? e.icon : <Glyph name={folder ? "folder" : KIND_GLYPH[e.kind]} size={16} className="text-[var(--q-icon)]" />}</span>
        <span className="truncate text-[var(--q-text)]">{e.title || t("未命名", "Untitled")}</span>
      </span>
      <span className={cn(cell, "w-28 text-[var(--q-text-caption)]")}>{kind}</span>
      <span className={cn(cell, "w-44 gap-1 overflow-hidden")}>{e.tags?.slice(0, 3).map((g) => <span key={g} className="max-w-[80px] flex-none truncate rounded bg-[var(--q-sidebar-hover)] px-1 text-[12px]">#{g}</span>)}</span>
      <span className={cn(cell, "w-40 text-[var(--q-text-caption)]")}>{e.created ? fmt(e.created) : "—"}</span>
      <span className={cn(cell, "w-40 text-[var(--q-text-caption)]")}>{e.modified ? fmt(e.modified) : "—"}</span>
    </ContextMenuTrigger><MenuRows kind="context" rows={rowRows(c, e.path)} /></ContextMenu>;
}

export { rootOf };
