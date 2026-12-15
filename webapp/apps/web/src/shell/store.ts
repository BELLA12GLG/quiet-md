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

let seq = 0;
const uid = (p: string) => `${p}${++seq}${Math.random().toString(36).slice(2, 6)}`;

/** One entry of the browser's history: which tab, at which step of its own. */
interface Step { tab: string; at: number; idx: number }

export interface OpenHow { newTab?: boolean; background?: boolean; side?: "right" | "down"; pane?: string; replace?: boolean }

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
  emit() { this.version++; for (const l of this.listeners) l(); }

  // ---- the library

  async start() {
    await this.backend.ready();
    await this.refresh();
    this.loaded = true;
    const url = this.browser ? location.pathname + location.search : "/";
    const first = fromUrl(url, this.roots) ?? (this.roots[0] ? { t: "folder" as const, path: this.roots[0].path } : { t: "settings" as const, page: "general" as const });
    const tab: Tab = { id: uid("t"), history: [first], at: 0, pinned: false };
    const pane = this.layout as Pane;
    pane.tabs = [tab]; pane.active = tab.id;
    if (this.browser) {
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

  async refresh() {
    this.roots = await this.backend.roots();
    const byPath = new Map<Path, ShellEntry>();
    await Promise.all(this.roots.map(async (r) => {
      const list = (await this.backend.list(r.path).catch(() => [])) as ShellEntry[];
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
        tab.history = [{ t: "folder", path: e?.parent && !under(e.parent) ? e.parent : rootOf(r.path) }]; tab.at = 0;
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
  pinned(): ShellEntry[] { return [...this.byPath.values()].filter((e) => e.pinned && !this.isNote(e)); }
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

  dispose() { if (this.browser) removeEventListener("popstate", this.onPop); }
  key(r: Route) { return routeKey(r); }
}

export function useShell(s: ShellStore) { useSyncExternalStore(s.subscribe, s.snapshot); return s; }
