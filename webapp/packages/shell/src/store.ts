// The shell's state: the top-level folders and their entries (from the Backend), the tabs and
// splits (docs/design/tabs-and-splits.md), each tab's own back / forward, and the browser's
// history kept in step so its back button walks the app's and never leaves it. React reads it
// through `useShell` (useSyncExternalStore); everything else is a method here.
import { useSyncExternalStore } from "react";
import type { Path, Root, SyncState } from "@quiet/backend";
import type { ShellBackend, ShellEntry } from "./backend";
import { loadPrefs, savePrefs, type FolderPrefs, type Prefs } from "./prefs";
import { orderOf, sortBy, type Order } from "./sort";
import { fromUrl, rootOf, routeKey, sameRoute, toUrl, type Route } from "./routes";

export interface Tab { id: string; history: Route[]; at: number; pinned: boolean }
export interface Pane { t: "pane"; id: string; tabs: Tab[]; active: string }
export interface Split { t: "split"; id: string; dir: "row" | "col"; ratio: number; a: Layout; b: Layout }
export type Layout = Pane | Split;

export const routeOf = (tab: Tab) => tab.history[tab.at]!;

/** The tabs and panes as they are left (tabs.rs `SavedNode`): each tab's page and pin, each pane's
 *  tab in front, the pane in focus, the splits' direction and ratio. Kept in this browser, as the
 *  desktop keeps them in the library's settings.json. */
type SavedNode =
  | { t: "pane"; tabs: { r: Route; pinned?: boolean }[]; active: number; focus?: boolean }
  | { t: "split"; dir: "row" | "col"; ratio: number; a: SavedNode; b: SavedNode };
const TABS_KEY = "quiet.shell.tabs";

let seq = 0;
const uid = (p: string) => `${p}${++seq}${Math.random().toString(36).slice(2, 6)}`;

/** One entry of the browser's history: which tab, at which step of its own. */
interface Step { tab: string; at: number; idx: number }

export interface OpenHow { newTab?: boolean; background?: boolean; side?: "right" | "down"; pane?: string; replace?: boolean }

/** `list` with the ones in `hand` first, in its order, then the rest as they were. */
function byHand<T>(list: T[], key: (x: T) => string, hand: string[] | undefined): T[] {
  if (!hand?.length) return list;
  const rank = new Map(hand.map((p, i) => [p, i]));
  return [...list.filter((x) => rank.has(key(x))).sort((a, b) => rank.get(key(a))! - rank.get(key(b))!), ...list.filter((x) => !rank.has(key(x)))];
}

export class ShellStore {
  roots: Root[] = [];
  entries = new Map<Path, ShellEntry[]>();
  byPath = new Map<Path, ShellEntry>();
  loaded = false;
  layout: Layout;
  activePane: string;
  prefs: Prefs;
  sync: SyncState;
  closed: { route: Route; pane: string }[] = [];
  private listeners = new Set<() => void>();
  private version = 0;
  private stack: Step[] = [];
  private pos = 0;
  private saveTimer = 0;
  private tabsTimer = 0;
  private savedTabs = "";
  private flushing = false;

  constructor(readonly backend: ShellBackend, readonly browser = typeof window !== "undefined" && typeof history !== "undefined") {
    this.prefs = loadPrefs();
    const pane: Pane = { t: "pane", id: uid("p"), tabs: [], active: "" };
    this.layout = pane;
    this.activePane = pane.id;
    this.sync = backend.sync();
    backend.onSync((s) => { this.sync = s; this.emit(); });
    backend.onChange(() => void this.refresh());
  }

  // ---- React

  subscribe = (l: () => void) => { this.listeners.add(l); return () => void this.listeners.delete(l); };
  snapshot = () => this.version;
  emit() { this.version++; for (const l of this.listeners) l(); this.saveTabsSoon(); }

  // ---- the library

  async start() {
    // the latest start alone takes part in the history: React's StrictMode starts, lets go and starts the
    // same store again in development, and a start let go of meanwhile (dispose) leaves it alone
    const run = ++this.runs;
    this.disposed = false;
    await this.backend.ready();
    await this.refresh();
    const url = this.browser ? location.pathname + location.search : "/";
    // a reload can find the library's list not there yet (the last page's worker still letting go of the
    // files): an address naming a page or folder waits for it a little, not sent to 设置 for want of a root
    for (let i = 0; i < 20 && !this.roots.length && /^\/(d|f)\//.test(url); i++) {
      await new Promise((r) => setTimeout(r, 150));
      await this.refresh();
    }
    if (this.browser && !this.roots.length && /^\/(d|f)\//.test(url)) console.warn("quiet: no folders at start", url);
    this.loaded = true;
    let asked = fromUrl(url, this.roots);
    // a page the address names that the library no longer has (gone from this browser, or from another
    // device): its top-level folder's page instead of 「无法打开这篇文档」, as the restored tabs drop theirs
    if (asked && (asked.t === "doc" || asked.t === "folder") && asked.path !== rootOf(asked.path) && !this.byPath.has(asked.path)) {
      const top = rootOf(asked.path);
      asked = this.roots.some((r) => r.path === top) ? { t: "folder", path: top } : null; // null: home
    }
    // no top-level folder: the start page, centred (local_folders.rs `empty_main`), not 设置
    const home = this.roots[0] ? { t: "folder" as const, path: this.roots[0].path } : { t: "start" as const };
    // 启动时打开 › 上次文档 (app.rs `open_start`): the tabs and panes as they were left; a page the
    // address names comes forward in them, or opens beside them in a new tab
    // A phone starts on the top-level folder's page, as iOS does (`start_top`): it shows one page, no tabs.
    const phone = this.browser && innerWidth < 768;
    const restored = this.prefs.start === "last" && !phone ? this.restoreTabs() : false;
    let tab: Tab;
    if (restored) {
      const there = asked && this.findTab(asked);
      if (there) { there.pane.active = there.tab.id; this.activePane = there.pane.id; }
      else if (asked) { const pane = this.pane(); const t: Tab = { id: uid("t"), history: [asked], at: 0, pinned: false }; pane.tabs.push(t); pane.active = t.id; }
      tab = this.tab()!;
    } else {
      tab = { id: uid("t"), history: [asked ?? home], at: 0, pinned: false };
      const pane = this.layout as Pane;
      pane.tabs = [tab]; pane.active = tab.id;
    }
    const first = routeOf(tab);
    if (this.browser && !this.disposed && run === this.runs) {
      // A guard entry under the app's first page: going back onto it comes forward again, so the
      // browser's back button never leaves the app.
      history.replaceState({ quiet: "guard", idx: 0 }, "", url);
      this.stack = [{ tab: "", at: 0, idx: 0 }, { tab: tab.id, at: 0, idx: 1 }];
      this.pos = 1;
      history.pushState({ quiet: "step", idx: 1 }, "", toUrl(first, this.roots));
      addEventListener("popstate", this.onPop);
    }
    this.touchRecent(first);
    this.emit();
  }

  /** This window's 视图 (docmenu.rs, focus.rs), not kept over a reload: a page width picked for it from 页面设置
   *  (else 设置's 默认页宽), 专注模式 (the page alone, the sidebar and the bars away); 阅读模式 as switched here,
   *  over the page's own (its meta's `reading`, Entry.reading) until the list brings the saved one. */
  view: { width: "standard" | "wide" | "full" | null; reading: Map<Path, boolean>; focus: boolean } = { width: null, reading: new Map(), focus: false };
  setView(f: (v: ShellStore["view"]) => void) { f(this.view); this.view = { ...this.view, reading: new Map(this.view.reading) }; this.emit(); }
  reading(p: Path) { return this.view.reading.get(p) ?? !!this.entry(p)?.reading; }
  /** 阅读模式 for a page: kept in its meta where the backend can (store::Meta.reading), this window's meanwhile. */
  setReading(p: Path, on: boolean) {
    this.setView((v) => { v.reading.set(p, on); });
    void this.backend.setReading?.(p, on).catch(() => {});
  }

  /** The title of a page with unsaved edits (Shell: docs.pendingTitle). */
  liveTitle?: (p: Path) => string | null;

  async refresh() {
    this.roots = byHand(await this.backend.roots(), (r) => r.path, this.prefs.topOrder);
    const byPath = new Map<Path, ShellEntry>();
    await Promise.all(this.roots.map(async (r) => {
      // a page being typed in keeps the title it has now: its save may come after this list (the sidebar,
      // the tab and the cards would go back to the saved one, 未命名)
      const list = ((await this.backend.list(r.path).catch(() => [])) as ShellEntry[])
        .map((e) => { const t = this.liveTitle?.(e.path); return t != null && t !== e.title ? { ...e, title: t } : e; });
      this.entries.set(r.path, list);
      for (const e of list) byPath.set(e.path, e);
    }));
    for (const k of [...this.entries.keys()]) if (!this.roots.some((r) => r.path === k)) this.entries.delete(k);
    this.byPath = byPath;
    this.emit();
  }

  entry(p: Path | null | undefined) { return p ? this.byPath.get(p) ?? null : null; }
  /** A page's title as typed (the desktop's sidebar follows the title line as it is edited, before the save): the row, the tab and the breadcrumbs show it at once. */
  retitle(p: Path, title: string) {
    const e = this.byPath.get(p);
    if (!e || e.title === title) return;
    const now = { ...e, title };
    this.byPath.set(p, now);
    const list = this.entries.get(rootOf(p));
    if (list) this.entries.set(rootOf(p), list.map((x) => (x.path === p ? now : x)));
    this.emit();
  }
  root(p: Path) { return this.roots.find((r) => r.path === rootOf(p)) ?? null; }
  /** A folder's or a page's children, in its manual order (the host's list order where it keeps none). */
  children(parent: Path): ShellEntry[] {
    const r = rootOf(parent);
    const at = parent === r ? null : parent;
    const list = (this.entries.get(r) ?? []).filter((e) => e.parent === at && !this.isNote(e));
    // the library's places (Entry.order, fdl_core `Meta::place`): 1 first; 0 or none never placed by
    // hand, before the placed ones, most recently changed first
    const placed = (e: ShellEntry) => typeof e.order === "number" && e.order > 0;
    const base = list.map((e, i) => [e, i] as const).sort(([a, i], [b, j]) =>
      placed(a) !== placed(b) ? (placed(a) ? 1 : -1)
      : placed(a) ? (a.order as number) - (b.order as number) || i - j
      : b.modified - a.modified || i - j).map(([e]) => e);
    const hand = this.prefs.order[parent];
    if (!hand) return base;
    const rank = new Map(hand.map((p, i) => [p, i]));
    // the ones placed by hand where they were put, the rest after them in the host's order
    return [...base.filter((e) => rank.has(e.path)).sort((a, b) => rank.get(a.path)! - rank.get(b.path)!), ...base.filter((e) => !rank.has(e.path))];
  }
  /** A drag put `paths` in `parent` before `before` (at the end without): kept as the hand order. */
  place(paths: Path[], parent: Path, before?: Path) {
    const now = this.children(parent).map((e) => e.path).filter((p) => !paths.includes(p));
    const i = before ? now.indexOf(before) : -1;
    now.splice(i < 0 ? now.length : i, 0, ...paths);
    this.setPrefs((s) => { s.order[parent] = now; });
  }
  /** A page took a new path (renamed where its id is its file): the tabs showing it follow. */
  renamed(from: Path, to: Path) {
    for (const pane of this.panes()) for (const tab of pane.tabs) tab.history = tab.history.map((r) => (r.t === "doc" || r.t === "folder") && r.path === from ? { ...r, path: to } : r);
    this.setPrefs((s) => { s.expanded = s.expanded.map((p) => (p === from ? to : p)); s.recent = s.recent.map((p) => (p === from ? to : p)); });
  }
  /** Pages gone to the trash: tabs showing them go to the folder they were in. */
  gone(paths: Path[]) {
    const under = (p: Path) => paths.some((g) => p === g || this.isUnder(p, g));
    for (const pane of this.panes()) for (const tab of pane.tabs) {
      const r = routeOf(tab);
      if ((r.t === "doc" || r.t === "folder") && under(r.path)) {
        const e = this.entry(paths[0]);
        const to = e?.parent && !under(e.parent) ? e.parent : rootOf(r.path);
        // its top-level folder not here either: the first one's page (home)
        const home = this.roots.some((x) => x.path === rootOf(to)) ? to : this.roots[0]?.path;
        tab.history = [home ? { t: "folder", path: home } : { t: "settings", page: "general" }]; tab.at = 0;
      }
    }
    this.setPrefs((s) => { s.recent = s.recent.filter((p) => !under(p)); });
  }
  isUnder(p: Path, folder: Path): boolean { let e = this.entry(p); while (e?.parent) { if (e.parent === folder) return true; e = this.entry(e.parent); } return false; }
  /** A folder's 正文: shown as the folder itself, not as a child of it. */
  isNote(e: ShellEntry) { const p = this.entry(e.parent); return !!p && p.note === e.path; }
  /** The pages above `p`, from its top-level folder down (not including the folder itself or `p`). */
  ancestors(p: Path): ShellEntry[] {
    const out: ShellEntry[] = [];
    let e = this.entry(this.entry(p)?.parent);
    while (e) { out.unshift(e); e = this.entry(e.parent); }
    return out;
  }
  /** 置顶, in its order: the library's (pins.rs `cmp`: placed by key, the rest newest first) where the backend
   *  gives it, else the one dragged here (prefs). */
  pinned(): ShellEntry[] {
    const pins = [...this.byPath.values()].filter((e) => e.pinned && !this.isNote(e));
    if (!pins.some((e) => e.pinOrder !== undefined)) return byHand(pins, (e) => e.path, this.prefs.pinOrder);
    return pins.sort((a, b) => {
      const x = a.pinOrder ?? null, y = b.pinOrder ?? null;
      const id = a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
      if (x !== null && y !== null) return x < y ? -1 : x > y ? 1 : id;
      if ((x === null) !== (y === null)) return x === null ? 1 : -1;
      return (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0) || b.modified - a.modified || id;
    });
  }
  private pendingFor: [Map<Path, ShellEntry>, string[] | undefined, Set<Path>] | null = null;
  /** The rows with edits to review (sidebar.rs 949-956): the page whose file has them (a folder's 正文: the
   *  folder), the folders on the way and the top-level folder's heading, so one deep in a folded folder shows. */
  pendingRows(): Set<Path> {
    // worked out once for the list and the sync state as they are (every row asks)
    if (this.pendingFor?.[0] === this.byPath && this.pendingFor[1] === this.sync.pending) return this.pendingFor[2];
    const out = new Set<Path>(), files = this.sync.pending ?? [];
    this.pendingFor = [this.byPath, this.sync.pending, out];
    if (!files.length) return out;
    for (const e of this.byPath.values()) {
      const top = rootOf(e.path);
      if (!e.file || !files.includes(`${top}/${e.file}`)) continue;
      let p: Path | null = this.isNote(e) ? e.parent : e.path;
      while (p) { out.add(p); p = this.entry(p)?.parent ?? null; }
      out.add(top);
    }
    return out;
  }
  /** The top-level folders in the order `now` (a heading dragged among the others). */
  arrangeTops(now: Path[]) { this.setPrefs((p) => { p.topOrder = now; }); this.roots = byHand(this.roots, (r) => r.path, now); this.emit(); }
  folderPrefs(p: Path): FolderPrefs { return this.prefs.folders[p] ?? {}; }
  /** The order `parent`'s children show in (sort.ts): its own 仅此文件夹, its nearest folder's, or the global 排序. */
  orderOf(parent: Path): Order { return orderOf(this.prefs, parent, (p) => (p === rootOf(p) ? null : this.entry(p)?.parent ?? rootOf(p))); }
  /** `parent`'s children in that order: the sidebar's tree and the folder's page. */
  sorted(parent: Path): ShellEntry[] { return sortBy(this.children(parent), this.orderOf(parent), this.prefs.visited); }

  // ---- prefs

  setPrefs(f: (p: Prefs) => void) {
    f(this.prefs);
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => { this.saveTimer = 0; savePrefs(this.prefs); }, 200) as unknown as number;
    // a setting changed just before the page goes (reloaded, closed) still lands
    if (!this.flushing && typeof addEventListener === "function") { this.flushing = true; addEventListener("pagehide", () => { if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = 0; savePrefs(this.prefs); } }); }
    this.emit();
  }
  toggleExpanded(p: Path, open?: boolean) {
    this.setPrefs((s) => {
      const has = s.expanded.includes(p);
      const want = open ?? !has;
      if (want && !has) s.expanded.push(p);
      if (!want && has) s.expanded = s.expanded.filter((x) => x !== p);
    });
  }
  private touchRecent(r: Route) {
    if (r.t !== "doc" && r.t !== "folder") return;
    this.setPrefs((s) => {
      if (r.t === "doc") s.recent = [r.path, ...s.recent.filter((x) => x !== r.path)].slice(0, 30);
      // 最近访问 (sort.ts): the newest 1000 kept
      s.visited[r.path] = Date.now();
      const all = Object.entries(s.visited);
      if (all.length > 1000) s.visited = Object.fromEntries(all.sort((x, y) => y[1] - x[1]).slice(0, 1000));
    });
  }

  // ---- the tabs as they are left (tabs.rs `save_tabs` / `restore_tabs`)

  private saveTabsSoon() {
    if (!this.loaded || typeof localStorage === "undefined") return;
    clearTimeout(this.tabsTimer);
    this.tabsTimer = setTimeout(() => {
      const save = (l: Layout): SavedNode => l.t === "split" ? { t: "split", dir: l.dir, ratio: l.ratio, a: save(l.a), b: save(l.b) }
        // 设置 isn't one to come back to (tabs.rs `non_settings`)
        : { t: "pane", tabs: l.tabs.filter((x) => routeOf(x).t !== "settings").map((x) => ({ r: routeOf(x), ...(x.pinned && { pinned: true }) })),
            active: Math.max(0, l.tabs.filter((x) => routeOf(x).t !== "settings").findIndex((x) => x.id === l.active)), ...(l.id === this.activePane && { focus: true }) };
      const json = JSON.stringify(save(this.layout));
      if (json === this.savedTabs) return;
      this.savedTabs = json;
      try { localStorage.setItem(TABS_KEY, json); } catch { /* full or private: not kept */ }
    }, 300) as unknown as number;
  }

  /** The layout saved last, back, keeping the pages still there. False when there was none or
   *  nothing of it is left. */
  private restoreTabs(): boolean {
    let saved: SavedNode;
    try { const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(TABS_KEY); if (!raw) return false; saved = JSON.parse(raw); } catch { return false; }
    const hasRoot = (p: Path) => this.roots.some((r) => r.path === p);
    const known = (r: Route) => r.t === "doc" || r.t === "folder" ? hasRoot(r.path) || this.byPath.has(r.path)
      : r.t === "trash" || r.t === "comments" || r.t === "assets" ? hasRoot(r.root) : r.t === "templates" || (r.t === "start" && !this.roots.length);
    let focus: string | null = null;
    const back = (n: SavedNode): Layout | null => {
      if (n?.t === "split") {
        const a = back(n.a), b = back(n.b);
        return a && b ? { t: "split", id: uid("s"), dir: n.dir === "col" ? "col" : "row", ratio: Math.min(0.9, Math.max(0.1, Number(n.ratio) || 0.5)), a, b } : a ?? b;
      }
      if (n?.t !== "pane" || !Array.isArray(n.tabs)) return null;
      const front = n.tabs[n.active];
      const tabs = n.tabs.filter((x) => x?.r && known(x.r)).map((x): Tab => ({ id: uid("t"), history: [x.r], at: 0, pinned: !!x.pinned }));
      if (!tabs.length) return null;
      const i = front ? n.tabs.filter((x) => x?.r && known(x.r)).indexOf(front) : -1;
      const pane: Pane = { t: "pane", id: uid("p"), tabs, active: tabs[Math.max(0, i)]!.id };
      if (n.focus) focus = pane.id;
      return pane;
    };
    const layout = back(saved);
    if (!layout) return false;
    this.layout = layout;
    this.activePane = focus ?? this.panes()[0]!.id;
    return true;
  }

  // ---- panes and tabs

  panes(l: Layout = this.layout): Pane[] { return l.t === "pane" ? [l] : [...this.panes(l.a), ...this.panes(l.b)]; }
  pane(id = this.activePane): Pane { return this.panes().find((p) => p.id === id) ?? this.panes()[0]!; }
  tab(pane = this.pane()): Tab | null { return pane.tabs.find((t) => t.id === pane.active) ?? pane.tabs[0] ?? null; }
  current(): Route | null { const t = this.tab(); return t ? routeOf(t) : null; }
  tabCount() { return this.panes().reduce((n, p) => n + p.tabs.length, 0); }
  findTab(r: Route): { pane: Pane; tab: Tab } | null {
    for (const pane of this.panes()) for (const tab of pane.tabs) if (sameRoute(routeOf(tab), r)) return { pane, tab };
    return null;
  }

  /** Open a page: in the current tab (a pinned one opens a new tab beside itself), a new tab (⌘-click,
   *  middle click, 在新标签页中打开: the tab already showing it if any), or a new pane beside. */
  open(r: Route, how: OpenHow = {}) {
    if (how.side) { this.split(how.side, r); return; }
    let pane = this.pane(how.pane);
    let tab = this.tab(pane);
    if (how.newTab || !tab || (tab.pinned && !sameRoute(routeOf(tab), r))) {
      const there = this.findTab(r);
      if (there && how.newTab) { if (!how.background) this.activate(there.pane.id, there.tab.id); return; }
      const t: Tab = { id: uid("t"), history: [r], at: 0, pinned: false };
      const i = tab ? pane.tabs.indexOf(tab) + 1 : pane.tabs.length;
      pane.tabs.splice(i, 0, t);
      if (!how.background) { pane.active = t.id; this.activePane = pane.id; this.push(t); }
      this.touchRecent(r);
      this.emit();
      return;
    }
    if (sameRoute(routeOf(tab), r) && !(r.t === "doc" && r.block)) { this.activePane = pane.id; this.emit(); return; }
    if (how.replace) tab.history[tab.at] = r;
    else { tab.history = tab.history.slice(0, tab.at + 1); tab.history.push(r); tab.at++; }
    this.activePane = pane.id;
    if (how.replace) this.replace(tab); else this.push(tab);
    this.touchRecent(r);
    this.emit();
  }

  canBack(tab = this.tab()) { return !!tab && tab.at > 0; }
  canForward(tab = this.tab()) { return !!tab && tab.at < tab.history.length - 1; }
  back() { this.walk(-1); }
  forward() { this.walk(1); }
  private walk(d: -1 | 1) {
    const tab = this.tab();
    if (!tab || (d < 0 ? !this.canBack(tab) : !this.canForward(tab))) return;
    // The browser's own step when it is this tab's: the two stay one history.
    const next = this.stack[this.pos + d];
    if (this.browser && next && next.tab === tab.id && next.at === tab.at + d) { d < 0 ? history.back() : history.forward(); return; }
    tab.at += d;
    this.push(tab);
    this.emit();
  }

  activate(paneId: string, tabId: string) {
    const pane = this.pane(paneId);
    if (!pane.tabs.some((t) => t.id === tabId)) return;
    pane.active = tabId; this.activePane = pane.id;
    this.replace(this.tab(pane)!);
    this.emit();
  }
  focusPane(paneId: string) { if (this.activePane !== paneId) { this.activePane = paneId; const t = this.tab(); if (t) this.replace(t); this.emit(); } }

  newTab(paneId = this.activePane) {
    const r = this.roots[0] ? { t: "folder" as const, path: this.roots[0].path } : { t: "templates" as const };
    const pane = this.pane(paneId);
    const t: Tab = { id: uid("t"), history: [r], at: 0, pinned: false };
    pane.tabs.push(t); pane.active = t.id; this.activePane = pane.id;
    this.push(t); this.emit();
  }

  closeTab(tabId: string, paneId = this.activePane) {
    const pane = this.pane(paneId);
    const i = pane.tabs.findIndex((t) => t.id === tabId);
    if (i < 0) return;
    const [gone] = pane.tabs.splice(i, 1);
    this.closed.unshift({ route: routeOf(gone!), pane: pane.id });
    this.closed = this.closed.slice(0, 20);
    if (pane.tabs.length === 0) {
      if (this.panes().length > 1) { this.removePane(pane.id); this.emit(); return; }
      this.newTab(pane.id);
      return;
    }
    if (pane.active === tabId) pane.active = (pane.tabs[i] ?? pane.tabs[i - 1])!.id;
    this.replace(this.tab(pane)!);
    this.emit();
  }
  closeOthers(tabId: string, paneId = this.activePane) { const pane = this.pane(paneId); for (const t of [...pane.tabs]) if (t.id !== tabId && !t.pinned) this.closeTab(t.id, pane.id); }
  closeRight(tabId: string, paneId = this.activePane) { const pane = this.pane(paneId); const i = pane.tabs.findIndex((t) => t.id === tabId); for (const t of pane.tabs.slice(i + 1)) if (!t.pinned) this.closeTab(t.id, pane.id); }
  reopenClosed() {
    const c = this.closed.shift();
    if (!c) return;
    const pane = this.panes().find((p) => p.id === c.pane) ?? this.pane();
    this.open(c.route, { newTab: true, pane: pane.id });
  }
  pinTab(tabId: string, on: boolean, paneId = this.activePane) {
    const pane = this.pane(paneId);
    const t = pane.tabs.find((x) => x.id === tabId);
    if (!t) return;
    t.pinned = on;
    // the pinned stand first, in the order they were pinned
    pane.tabs = [...pane.tabs.filter((x) => x.pinned && x !== t), ...(on ? [t] : []), ...pane.tabs.filter((x) => !x.pinned && x !== t), ...(on ? [] : [t])];
    if (!on) { const pinned = pane.tabs.filter((x) => x.pinned); const rest = pane.tabs.filter((x) => !x.pinned && x !== t); pane.tabs = [...pinned, t, ...rest]; }
    this.emit();
  }
  moveTab(tabId: string, toPane: string, index: number) {
    const from = this.panes().find((p) => p.tabs.some((t) => t.id === tabId));
    if (!from) return;
    const t = from.tabs.find((x) => x.id === tabId)!;
    const to = this.pane(toPane);
    const was = from.tabs.indexOf(t);
    from.tabs.splice(was, 1);
    if (from === to && was < index) index--;
    to.tabs.splice(Math.max(0, Math.min(index, to.tabs.length)), 0, t);
    to.active = t.id; this.activePane = to.id;
    if (from !== to) { if (from.tabs.length === 0) this.removePane(from.id); else if (from.active === t.id) from.active = from.tabs[Math.min(was, from.tabs.length - 1)]!.id; }
    this.emit();
  }
  selectIndex(n: number) {
    const pane = this.pane();
    const t = n >= 9 ? pane.tabs[pane.tabs.length - 1] : pane.tabs[n - 1];
    if (t) this.activate(pane.id, t.id);
  }
  cycle(d: 1 | -1) {
    const pane = this.pane();
    const i = pane.tabs.findIndex((t) => t.id === pane.active);
    const t = pane.tabs[(i + d + pane.tabs.length) % pane.tabs.length];
    if (t) this.activate(pane.id, t.id);
  }

  // ---- splits

  /** A new pane beside the current one (`side`), showing `r` (the current page when none). */
  split(side: "right" | "down" | "left" | "up", r?: Route, paneId = this.activePane, tabId?: string) {
    const pane = this.pane(paneId);
    let tab: Tab;
    if (tabId) {
      const from = this.panes().find((p) => p.tabs.some((t) => t.id === tabId))!;
      tab = from.tabs.find((t) => t.id === tabId)!;
      if (from === pane && from.tabs.length === 1) return;
      from.tabs = from.tabs.filter((t) => t !== tab);
      if (from.tabs.length === 0) this.removePane(from.id);
      else if (from.active === tab.id) from.active = from.tabs[0]!.id;
    } else {
      const route = r ?? (this.tab(pane) ? routeOf(this.tab(pane)!) : null);
      if (!route) return;
      tab = { id: uid("t"), history: [route], at: 0, pinned: false };
      this.touchRecent(route);
    }
    const fresh: Pane = { t: "pane", id: uid("p"), tabs: [tab], active: tab.id };
    const first = side === "left" || side === "up";
    const node: Split = { t: "split", id: uid("s"), dir: side === "right" || side === "left" ? "row" : "col", ratio: 0.5, a: first ? fresh : pane, b: first ? pane : fresh };
    this.layout = this.replaceNode(this.layout, pane.id, node);
    this.activePane = fresh.id;
    this.push(tab);
    this.emit();
  }
  setRatio(splitId: string, ratio: number) {
    const walk = (l: Layout): void => { if (l.t === "split") { if (l.id === splitId) l.ratio = Math.min(0.85, Math.max(0.15, ratio)); walk(l.a); walk(l.b); } };
    walk(this.layout); this.emit();
  }
  private replaceNode(l: Layout, id: string, by: Layout): Layout {
    if (l.id === id) return by;
    if (l.t === "split") return { ...l, a: this.replaceNode(l.a, id, by), b: this.replaceNode(l.b, id, by) };
    return l;
  }
  private removePane(id: string) {
    const walk = (l: Layout): Layout | null => {
      if (l.t === "pane") return l.id === id ? null : l;
      const a = walk(l.a), b = walk(l.b);
      if (!a) return b; if (!b) return a;
      return { ...l, a, b };
    };
    this.layout = walk(this.layout) ?? { t: "pane", id: uid("p"), tabs: [], active: "" };
    if (!this.panes().some((p) => p.id === this.activePane)) this.activePane = this.panes()[0]!.id;
  }

  // ---- the browser's history

  private push(tab: Tab) {
    if (!this.browser) return;
    this.stack = this.stack.slice(0, this.pos + 1);
    this.pos = this.stack.length;
    this.stack.push({ tab: tab.id, at: tab.at, idx: this.pos });
    history.pushState({ quiet: "step", idx: this.pos }, "", toUrl(routeOf(tab), this.roots));
    this.title(tab);
  }
  private replace(tab: Tab) {
    if (!this.browser) return;
    this.stack[this.pos] = { tab: tab.id, at: tab.at, idx: this.pos };
    history.replaceState({ quiet: "step", idx: this.pos }, "", toUrl(routeOf(tab), this.roots));
    this.title(tab);
  }
  private title(tab: Tab) {
    const r = routeOf(tab);
    const e = r.t === "doc" || r.t === "folder" ? this.entry(r.path) : null;
    document.title = e ? `${e.title || "Untitled"} – Quiet` : "Quiet";
  }
  private onPop = (ev: PopStateEvent) => {
    const s = ev.state as { quiet?: string; idx?: number } | null;
    if (s?.quiet === "guard") { history.forward(); return; }
    const idx = s?.idx ?? -1;
    const step = this.stack[idx];
    if (!step) {
      // an address typed or pasted: open it here
      const r = fromUrl(location.pathname + location.search, this.roots);
      if (r) this.open(r);
      return;
    }
    this.pos = idx;
    const pane = this.panes().find((p) => p.tabs.some((t) => t.id === step.tab));
    const tab = pane?.tabs.find((t) => t.id === step.tab);
    if (!pane || !tab) return;
    tab.at = Math.min(step.at, tab.history.length - 1);
    pane.active = tab.id; this.activePane = pane.id;
    this.title(tab);
    this.emit();
  };

  /** Let go of while it started (the shell mounted again): it takes no part in the browser's history, else
   *  its listener, with a stack of two steps, reads every later step as an address typed and opens it again. */
  private disposed = false;
  private runs = 0;
  dispose() { this.disposed = true; if (this.browser) removeEventListener("popstate", this.onPop); }
  key(r: Route) { return routeKey(r); }
}

export function useShell(s: ShellStore) { useSyncExternalStore(s.subscribe, s.snapshot); return s; }
