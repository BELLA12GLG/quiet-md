// A folder's page (folder_page.rs, folder_card.rs, folder_header.rs): its header, then one level of
// the tree as cards or a list, in the order 显示 picks. Cards are 5:6 at their column's width; the
// columns: 4 or more at 240+ each once 4 of 200 fit, else 1–3 at 160+; 24 gutters when folders are
// among them (they spill past their cell), 16 otherwise; 24 in from the sides, 16 under the header.
// There is no separate home: a top-level folder's page is its home.
import { loc } from "./text";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, ContextMenu, ContextMenuTrigger, DropdownMenu, DropdownMenuTrigger, cn } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import type { Path } from "@quiet/backend";
import { Glyph } from "./glyph";
import { useCtx } from "./ctx";
import { useShell } from "./store";
import { ThumbPage } from "./thumb";
import { Act, ActMenu, TopBar, crumbsFor } from "./topbar";
import { createRows, MenuRows, rowRows, type MenuRow } from "./menus";
import { KIND_GLYPH, make, routeFor } from "./actions";
import { aimAt, pressToCarry, useCarry } from "./drag";
import { land } from "./sidebar";
import { rootOf } from "./routes";
import type { ShellEntry } from "./backend";
import type { SortKey } from "./prefs";

export function sortEntries(list: ShellEntry[], sort: SortKey, desc: boolean, foldersFirst: boolean) {
  const out = [...list];
  const by: Record<SortKey, (a: ShellEntry, b: ShellEntry) => number> = {
    manual: () => 0,
    modified: (a, b) => b.modified - a.modified,
    created: (a, b) => b.created - a.created,
    title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
  };
  if (sort !== "manual") out.sort(by[sort]);
  if (desc && sort !== "manual") out.reverse();
  if (foldersFirst) out.sort((a, b) => Number(b.kind === "folder" && !b.note) - Number(a.kind === "folder" && !a.note));
  return out;
}

export function FolderPage({ path, paneFirst }: { path: Path; paneFirst: boolean }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const fp = s.folderPrefs(path);
  const kids = useMemo(() => sortEntries(s.children(path), fp.sort, fp.desc, fp.sort !== "manual" && fp.foldersFirst), [s.snapshot(), path, fp.sort, fp.desc, fp.foldersFirst]);
  const e = s.entry(path);
  const setFp = (f: Partial<typeof fp>) => s.setPrefs((p) => { p.folders[path] = { ...fp, ...f }; });
  const sortLabel: Record<SortKey, string> = { manual: t("手动排序", "Manual"), modified: t("修改时间", "Date Modified"), created: t("创建时间", "Date Created"), title: t("名称", "Name") };
  const viewRows: MenuRow[] = [
    { label: t("卡片", "Cards"), icon: "view-grid", checked: fp.view === "card", run: () => setFp({ view: "card" }) },
    { label: t("列表", "List"), icon: "view-list", checked: fp.view === "list", run: () => setFp({ view: "list" }) },
    "sep",
    { label: t("排序", "Sort"), icon: "sort-down", sub: [
      ...(Object.keys(sortLabel) as SortKey[]).map((k) => ({ label: sortLabel[k], checked: fp.sort === k, run: () => setFp({ sort: k }) })),
      "sep" as const,
      { label: t("倒序", "Reverse"), checked: fp.desc, disabled: fp.sort === "manual", run: () => setFp({ desc: !fp.desc }) },
      { label: t("文件夹在前", "Folders First"), checked: fp.foldersFirst, disabled: fp.sort === "manual", run: () => setFp({ foldersFirst: !fp.foldersFirst }) },
    ] },
  ];
  const actions = <>
    <ActMenu icon="plus" label={t("新建", "New")} rows={createRows(c, path)} testid="folder-new" />
    {!c.ui.narrow && <ActMenu icon={fp.view === "list" ? "view-list" : "view-grid"} label={t("显示", "View")} rows={viewRows} testid="folder-view" />}
    <Act icon="search" label={t("搜索", "Search")} shortcut="⌘ J" onClick={() => c.ui.search(true)} testid="open-search" />
    <ActMenu icon="ellipsis" label={t("更多", "More")} testid="folder-more" rows={e ? rowRows(c, path) : [
      ...viewRows.slice(0, 2), "sep",
      { label: t("评论", "Comments"), icon: "comment", run: () => s.open({ t: "comments", root: path }) },
      { label: t("资源", "Assets"), icon: "image", run: () => s.open({ t: "assets", root: path }) },
      { label: t("模板", "Templates"), icon: "template", run: () => s.open({ t: "templates" }) },
      { label: t("回收站", "Trash"), icon: "bin", run: () => s.open({ t: "trash", root: path }) },
    ]} />
  </>;
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="folder-page">
      <TopBar crumbs={crumbsFor(c, path)} actions={actions} paneFirst={paneFirst} />
      {kids.length === 0 ? <EmptyFolder path={path} /> : fp.view === "list" && !c.ui.narrow ? <List items={kids} /> : <Grid items={kids} />}
      {c.ui.narrow && <PhoneNew path={path} />}
    </div>
  );
}

function EmptyFolder({ path }: { path: Path }) {
  const c = useCtx();
  // An end-to-end encrypted folder this browser hasn't been let in to: nothing to show or make here yet.
  if (c.store.root(path)?.locked) return <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 pb-24 text-center text-[14px] text-[var(--q-text-caption)]" data-testid="folder-locked">
    <Glyph name="lock" size={40} className="text-[var(--q-icon-muted)]" />
    <span>{t("这个文件夹是端到端加密的，要先在另一台设备上允许这个浏览器", "This folder is end-to-end encrypted: let this browser in from another device first")}</span>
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
  return <DropdownMenu><DropdownMenuTrigger asChild>
    <button aria-label={t("新建", "New")} data-testid="phone-new" className="fixed right-5 bottom-[calc(20px+env(safe-area-inset-bottom))] z-20 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[var(--shadow-toast)]"><Glyph name="plus" size={24} /></button>
  </DropdownMenuTrigger><MenuRows kind="dropdown" rows={createRows(c, path)} side="top" align="end" /></DropdownMenu>;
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
  return {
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
      <ContextMenuTrigger asChild>
        <div className="q-card group cursor-pointer" style={{ height: h }} data-menu={menu || undefined} data-testid="doc-card" data-title={e.title} {...useCardPress(e)}>
          <div className="q-card-shadow" />
          <div className="q-card-face"><ThumbPage e={e} /></div>
          <div className="q-card-ring" />
          {!c.ui.narrow && <div className={cn("absolute top-2 right-2 transition-opacity", menu ? "opacity-100" : "opacity-0 group-hover:opacity-100")} onClick={(x) => x.stopPropagation()} onPointerDown={(x) => x.stopPropagation()}>
            <DropdownMenu onOpenChange={setMenu}><DropdownMenuTrigger asChild>
              <button aria-label={t("更多", "More")} className="flex size-7 items-center justify-center rounded-full bg-[var(--q-bg-overlay)] text-[var(--q-icon)] hover:bg-[var(--q-fill-hover-strong)]"><Glyph name="ellipsis" size={16} /></button>
            </DropdownMenuTrigger><MenuRows kind="dropdown" rows={rowRows(c, e.path)} /></DropdownMenu>
          </div>}
        </div>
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
      <ContextMenuTrigger asChild>
        <div className="q-folder cursor-pointer" style={{ height: h }} data-row-path={e.path} data-row-folder="1" data-menu={menu || undefined} data-testid="folder-card" data-title={e.title}
          onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)} {...useCardPress(e)}>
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
          <div className="q-label absolute right-[14px] left-4 flex items-end gap-2" style={{ bottom: 14 - lift }}>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] leading-[22px] font-semibold text-[var(--q-text)]">{e.title || t("未命名", "Untitled")}</span>
              <span className="text-[12px] leading-[18px] text-[var(--q-text-caption)]">{t("{n|one:# 项|other:# 项}", "{n|one:# item|other:# items}", { n: all.length })}</span>
            </div>
            {!c.ui.narrow && <div className="q-folder-btns flex items-end gap-2" onClick={(x) => x.stopPropagation()} onPointerDown={(x) => x.stopPropagation()}>
              <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon-tool" className="rounded-full" aria-label={t("新建文档", "New document")}><Glyph name="plus" /></Button></DropdownMenuTrigger><MenuRows kind="dropdown" rows={createRows(c, e.path)} /></DropdownMenu>
              <DropdownMenu onOpenChange={setMenu}><DropdownMenuTrigger asChild><Button variant="outline" size="icon-tool" className="rounded-full" aria-label={t("更多", "More")}><Glyph name="ellipsis" /></Button></DropdownMenuTrigger><MenuRows kind="dropdown" rows={rowRows(c, e.path)} /></DropdownMenu>
            </div>}
          </div>
        </div>
      </ContextMenuTrigger>
      <MenuRows kind="context" rows={rowRows(c, e.path)} />
    </ContextMenu>
  );
}

const fmt = (at: number) => { const d = new Date(at), now = new Date(); const same = d.toDateString() === now.toDateString(); return same ? d.toLocaleTimeString(loc(), { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString(loc(), { year: d.getFullYear() === now.getFullYear() ? undefined : "numeric", month: "short", day: "numeric" }); };

function List({ items }: { items: ShellEntry[] }) {
  const c = useCtx();
  return (
    <div className="q-scroll min-h-0 flex-1 overflow-y-auto px-6 pb-12" data-testid="folder-list">
      <div className="sticky top-0 z-10 flex h-9 items-center border-b border-[var(--q-line-divider)] bg-[var(--q-bg-body)] px-3 text-[12px] text-[var(--q-text-caption)]">
        <span className="flex-1">{t("标题", "Title")}</span><span className="w-40">{t("修改时间", "Date Modified")}</span><span className="w-40">{t("创建时间", "Date Created")}</span>
      </div>
      {items.map((e) => {
        const folder = e.kind === "folder" && !e.note;
        return <ContextMenu key={e.path}><ContextMenuTrigger asChild>
          <div data-row-path={folder ? e.path : undefined} data-row-folder={folder ? "1" : "0"} data-testid="list-row" className="group flex h-11 cursor-pointer items-center rounded-md border-b border-[var(--q-line-divider)] px-3 text-[14px] hover:bg-[var(--q-fill-hover)]" {...useCardPressNoHook(c, e)}>
            <span className="mr-2.5 flex size-5 items-center justify-center">{e.icon && !folder ? e.icon : <Glyph name={folder ? "folder" : KIND_GLYPH[e.kind]} size={18} className="text-[var(--q-icon)]" />}</span>
            <span className="min-w-0 flex-1 truncate">{e.title || t("未命名", "Untitled")}{folder && <span className="ml-2 text-[12px] text-[var(--q-text-caption)]">{c.store.children(e.path).length}</span>}</span>
            <span className="w-40 text-[13px] text-[var(--q-text-caption)]">{fmt(e.modified)}</span>
            <span className="w-40 text-[13px] text-[var(--q-text-caption)]">{fmt(e.created)}</span>
          </div>
        </ContextMenuTrigger><MenuRows kind="context" rows={rowRows(c, e.path)} /></ContextMenu>;
      })}
    </div>
  );
}

function useCardPressNoHook(c: ReturnType<typeof useCtx>, e: ShellEntry) {
  const folder = e.kind === "folder" && !e.note;
  return {
    onClick: (ev: React.MouseEvent) => c.store.open(routeFor(e), { newTab: ev.metaKey || ev.ctrlKey }),
    onPointerDown: (ev: React.PointerEvent) => pressToCarry(ev, () => ({ paths: [e.path], label: e.title, icon: folder ? "folder" : KIND_GLYPH[e.kind] }), (x, y) => aimAt(x, y, [e.path]), (cr) => void land(c, cr)),
  };
}

export { rootOf };
