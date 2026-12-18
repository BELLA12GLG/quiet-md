// The whole app around the editor (L5): the sidebar straight on the window's background (280 wide,
// dragged 240–800, ⌥⌘B hides it), the note beside it — the panes and their tabs — and what opens over
// them (搜索, 移动到, 文档信息, 版本历史, the confirmations, the toasts). Under 768 wide it is a phone's:
// the sidebar a drawer from the left, the page the whole screen. Every page has an address and the
// browser's back walks the app's own history (store.ts). The app mounts `<Shell backend={…} />`;
// `Editor` is L2's editor in a wrapper (EditorSlotProps), `syncPanel` L6's 同步 settings.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Toaster, TooltipProvider, cn, setLook, watchScrollbars } from "@quiet/ui";
import { getLang, setLang, preferredLang, strings, t, useT, type Lang } from "@quiet/ui/i18n";
import { stack } from "./fonts";
import type { Engine } from "@quiet/core";
import type { Path } from "@quiet/backend";
import { Ctx, useCtx, type EditorSlotProps, type FileViewProps, type ShellCtx, type ShellUi } from "./ctx";
import { ShellStore, useShell } from "./store";
import { Docs } from "./docs";
import type { ShellBackend } from "./backend";
import { FOCUS_TREE, Sidebar } from "./sidebar";
import { PaneTree } from "./pane";
import { Search } from "./search";
import { ExportMdDialog } from "./transfer";
import { ConfirmDialog, HistoryView, InfoDialog, MoveToDialog, type Confirm } from "./overlays";
import { ShortcutsPanel, overlayOpen } from "./shortcuts-panel";
import { SHORTCUTS, macKeys as isMacKeys, match, recording, type Action } from "./keys";
import { askNewFolder, copyMarkdown, make, routeFor, switchReading } from "./actions";
import { fileHistory } from "./file-history";
import { docZoom } from "@quiet/editor";
import { toast } from "@quiet/ui";
import { useCarry } from "./drag";
import { Glyph } from "./glyph";
import { SIDEBAR_MAX, SIDEBAR_MIN, SIDEBAR_MIN_CONTENT } from "./prefs";
import { isDarkNow } from "./theme";
import "./shell.css";

export interface ShellProps {
  backend: ShellBackend;
  /** The document engine (`loadEngine()` from @quiet/core/engine); loaded here when not given. */
  engine?: Engine | null;
  Editor?: React.ComponentType<EditorSlotProps>;
  /** Boards and 数据库 files (FileViewProps). */
  FileView?: React.ComponentType<FileViewProps>;
  syncPanel?: React.ReactNode;
  /** In another app's frame (the agent panel, an `about:srcdoc` page): the shell keeps its history to
   *  itself, never the address bar's, and is always the narrow layout (the sidebar a drawer). */
  embedded?: boolean;
  /** The shell's store once made: for a host that opens a page itself, or follows the one shown. */
  onStore?: (s: ShellStore) => void;
  /** The host's light or dark (an agent app's theme): what 外观 › 跟随系统 follows in its frame. */
  hostLook?: "light" | "dark" | null;
}

const NARROW = 768;

export function Shell({ backend, engine: given, Editor, FileView, syncPanel, embedded, onStore, hostLook }: ShellProps) {
  // The shell shows at once; the engine (its wasm) loads beside it, for the pages that read documents.
  const loading = useMemo(() => given ? Promise.resolve(given) : import("@quiet/core/engine").then((m) => m.loadEngine({ l10n: strings })), [given]);
  const [engine, setEngine] = useState<Engine | null>(given ?? null);
  useEffect(() => {
    let live = true;
    loading.then((e) => live && setEngine(e), (e) => console.error("engine", e));
    return () => { live = false; };
  }, [loading]);
  return <Ready backend={backend} engine={engine} loading={loading} Editor={Editor} FileView={FileView} syncPanel={syncPanel} embedded={embedded} onStore={onStore} hostLook={hostLook} />;
}

function Ready({ backend, engine, loading, Editor, FileView, syncPanel, embedded, onStore, hostLook }: Required<Pick<ShellProps, "backend">> & { engine: Engine | null; loading: Promise<Engine> } & Pick<ShellProps, "Editor" | "FileView" | "syncPanel" | "embedded" | "onStore" | "hostLook">) {
  useT();
  const store = useMemo(() => new ShellStore(backend, !embedded && typeof globalThis.history !== "undefined"), [backend, embedded]);
  useEffect(() => onStore?.(store), [store, onStore]);
  useEffect(() => watchScrollbars(), []);
  const docs = useMemo(() => new Docs(backend, loading), [backend, loading]);
  const s = useShell(store);
  // the sidebar, tabs and breadcrumbs follow the title as it is typed
  // (after the key's handling: the editor reports a change before it has put the caret back, and a
  // render then would take the caret to the line's start)
  useEffect(() => { store.liveTitle = (p) => docs.pendingTitle(p); return () => { store.liveTitle = undefined; }; }, [docs, store]);
  useEffect(() => {
    const due = new Set<Path>(); let frame = 0;
    const off = docs.onEdit((p) => {
      due.add(p);
      frame ||= requestAnimationFrame(() => { frame = 0; for (const q of due) { const t = docs.titleOf(q); if (t !== null) store.retitle(q, t); } due.clear(); });
    });
    return () => { off(); cancelAnimationFrame(frame); };
  }, [docs, store]);
  const [narrow, setNarrow] = useState(() => embedded || innerWidth < NARROW);
  const [search, setSearch] = useState<{ open: boolean; q?: string }>({ open: false });
  const [drawer, setDrawer] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [moving, setMoving] = useState<Path[] | null>(null);
  const [info, setInfo] = useState<Path | null>(null);
  const [history, setHistory] = useState<Path | null>(null);
  const [exporting, setExporting] = useState<Path | null>(null);
  const [shortcuts, setShortcuts] = useState(false);
  const [batch, setBatch] = useState<Path[] | null>(null);
  const [batchTop, setBatchTop] = useState<Path | null>(null);

  useEffect(() => { void store.start(); return () => store.dispose(); }, [store]);
  useEffect(() => { if (embedded) return; const f = () => setNarrow(innerWidth < NARROW); addEventListener("resize", f); return () => removeEventListener("resize", f); }, [embedded]);
  // the look and language the person picked (设置), the system's until then
  useEffect(() => { setLook(s.prefs.look === "system" && hostLook ? hostLook : s.prefs.look); }, [s.prefs.look, hostLook]);
  useEffect(() => { const want = (s.prefs.lang as Lang | null) ?? preferredLang(); if (want !== getLang()) void setLang(want); }, [s.prefs.lang]);
  // the picture blocks read it where they fetch (blocks/image/asset.ts)
  useEffect(() => { document.documentElement.dataset.remoteImages = s.prefs.remoteImages === false ? "off" : "on"; }, [s.prefs.remoteImages]);
  useEffect(() => { document.documentElement.style.setProperty("--ui-font", { small: "12px", standard: "13px", large: "14px" }[s.prefs.uiSize]); }, [s.prefs.uiSize]);
  // 外观 › 界面字体: the family put before @quiet/ui's sans stack, for the shell and its popups alike
  useEffect(() => {
    const root = document.documentElement.style;
    root.removeProperty("--font-sans");
    if (s.prefs.uiFont) root.setProperty("--font-sans", stack(s.prefs.uiFont, getComputedStyle(document.documentElement).getPropertyValue("--font-sans")));
  }, [s.prefs.uiFont]);
  // whatever a tab shows, the drawer closes once it opens
  const cur = s.current();
  useEffect(() => { setDrawer(false); setBatch(null); }, [cur && store.key(cur)]);
  // the page's unsaved edits go out before the tab closes
  useEffect(() => { const f = () => void docs.saveAll(); addEventListener("pagehide", f); return () => removeEventListener("pagehide", f); }, [docs]);

  const ui: ShellUi = {
    search: (open, q) => setSearch({ open, q }), drawer: setDrawer, rename: setRenaming, renaming,
    confirm: setConfirm, moveTo: setMoving, info: setInfo, history: setHistory, exportMd: setExporting, batch, narrow,
    setBatch: (b) => { setBatch(b); if (!b) setBatchTop(null); },
    batchTop, startBatch: (top, first = []) => { setBatchTop(top); setBatch(first); },
    shortcuts: setShortcuts,
  };
  const ctx: ShellCtx = { store, docs, engine, backend, ui, syncPanel, Editor, FileView };

  useKeys(ctx);
  const width = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.min(s.prefs.sidebarWidth, innerWidth - SIDEBAR_MIN_CONTENT)));
  // 专注模式 (focus.rs): the sidebar folds away and the bars go; a strip along the top brings 退出
  const focus = s.view.focus && !narrow;
  const open = s.prefs.sidebarOpen && !narrow && !focus;
  return (
    <Ctx.Provider value={ctx}>
      <TooltipProvider>
        <div className="q-shell relative flex h-dvh w-full overflow-hidden select-none" data-narrow={narrow || undefined} data-focus={focus || undefined} data-testid="shell">
          {focus && <FocusStrip />}
          {open && <>
            <aside className="relative flex h-full flex-none flex-col" style={{ width }}><Sidebar /></aside>
            <Resizer width={width} />
          </>}
          <main className="q-note relative flex h-full min-w-0 flex-1 select-text" data-testid="note">
            {s.loaded ? <PaneTree /> : <div className="flex-1" />}
            {history && <HistoryView path={history} close={() => setHistory(null)} />}
            <ShortcutsPanel open={shortcuts && !narrow} close={() => setShortcuts(false)} />
          </main>
          {narrow && <Drawer open={drawer} close={() => setDrawer(false)} />}
          <CarryGhost />
        </div>
        <Search open={search.open} initial={search.q} />
        <ConfirmDialog ask={confirm} close={() => setConfirm(null)} />
        <MoveToDialog paths={moving} close={() => setMoving(null)} />
        <InfoDialog path={info} close={() => setInfo(null)} />
        <ExportMdDialog c={ctx} path={exporting} close={() => setExporting(null)} />
        <Toaster position={narrow ? "top-center" : "bottom-right"} theme={isDarkNow() ? "dark" : "light"} />
      </TooltipProvider>
    </Ctx.Provider>
  );
}

/** The sidebar's edge: dragged, it sets the width (240–800, leaving the note 540); double-click: 280. */
function Resizer({ width }: { width: number }) {
  const c = useCtxStore();
  const [on, setOn] = useState(false);
  const down = (ev: React.PointerEvent) => {
    ev.preventDefault();
    const x0 = ev.clientX, w0 = width;
    setOn(true);
    const move = (e: PointerEvent) => c.setPrefs((p) => { p.sidebarWidth = Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, w0 + e.clientX - x0))); });
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); document.body.style.cursor = ""; setOn(false); };
    document.body.style.cursor = "col-resize";
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  return <div className={cn("absolute top-0 bottom-0 z-20 w-[7px] cursor-col-resize", on && "bg-transparent")} style={{ left: width - 3 }} onPointerDown={down}
    onDoubleClick={() => c.setPrefs((p) => { p.sidebarWidth = 280; })} data-testid="sidebar-resizer" />;
}

/** A phone's sidebar: a drawer over the page from the left (85% wide, 320 at most), a scrim behind it. */
function Drawer({ open, close }: { open: boolean; close(): void }) {
  const x0 = useRef<number | null>(null);
  return <>
    <div className={cn("fixed inset-0 z-40 bg-black/30 transition-opacity duration-200", open ? "opacity-100" : "pointer-events-none opacity-0")} onClick={close} data-testid="drawer-scrim" />
    <aside className={cn("fixed inset-y-0 left-0 z-50 flex w-[85vw] max-w-[320px] flex-col bg-[var(--q-window-opaque)] shadow-[var(--shadow-plane)] transition-transform duration-200 ease-out", open ? "translate-x-0" : "-translate-x-full")}
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }} data-testid="drawer" aria-hidden={!open}
      onTouchStart={(e) => { x0.current = e.touches[0]!.clientX; }} onTouchEnd={(e) => { if (x0.current !== null && e.changedTouches[0]!.clientX - x0.current < -60) close(); x0.current = null; }}>
      <Sidebar drawer />
    </aside>
  </>;
}

/** What's carried, under the pointer: the row's or tab's glyph and name. */
function CarryGhost() {
  const c = useCarry();
  if (!c) return null;
  return (
    <div className="pointer-events-none fixed z-[100] flex max-w-[240px] items-center gap-2 rounded-[9px] bg-[var(--q-bg-body)] px-2.5 py-1.5 text-[13px] text-[var(--q-text)] shadow-[0_0_0_0.5px_var(--q-line-sheet),0_6px_20px_rgb(0_0_0/0.12)]"
      style={{ left: c.x + 12, top: c.y + 8 }}>
      <Glyph name={c.icon} size={16} className="flex-none text-[var(--q-icon)]" /><span className="truncate">{c.label}</span>
    </div>
  );
}

function useCtxStore() { return useCtx().store; }

/** The shortcuts (keys.ts), on the window: a field keeps its own keys except ⌘J and the tab ones. */
function useKeys(c: ShellCtx) {
  const ref = useRef(c);
  ref.current = c;
  useEffect(() => {
    const run: Record<Action, () => void> = {
      new: () => { const r = ref.current.store.current(); const parent = r && (r.t === "folder" || r.t === "doc") ? (r.t === "folder" ? r.path : ref.current.store.entry(r.path)?.parent ?? ref.current.store.root(r.path)?.path) : ref.current.store.roots[0]?.path; if (parent) void make(ref.current, ref.current.store.prefs.quickNew === "md" ? "md" : "doc", parent); },
      settings: () => ref.current.store.open({ t: "settings", page: ref.current.ui.narrow ? "index" : "general" }),
      sidebar: () => ref.current.ui.narrow ? ref.current.ui.drawer(true) : ref.current.store.setPrefs((p) => { p.sidebarOpen = !p.sidebarOpen; }),
      reveal: () => { const s = ref.current.store, r = s.current(); if (r && (r.t === "doc" || r.t === "folder")) { for (const a of s.ancestors(r.path)) s.toggleExpanded(a.path, true); s.setPrefs((p) => { p.sidebarOpen = true; p.folded = p.folded.filter((x) => x !== s.root(r.path)?.path); }); setTimeout(() => document.querySelector(`[data-row-path="${CSS.escape(r.path)}"]`)?.scrollIntoView({ block: "nearest" }), 50); } },
      // app.rs FocusSearch: ⌘J again closes it
      search: () => ref.current.ui.search(!document.querySelector("[data-testid=search-dialog], [data-testid=search-page]")),
      look: () => ref.current.store.setPrefs((p) => { p.look = isDarkNow() ? "light" : "dark"; }),
      newTab: () => ref.current.store.newTab(),
      closeTab: () => { const s = ref.current.store, tb = s.tab(); if (tb && !tb.pinned) s.closeTab(tb.id); else s.cycle(1); },
      reopen: () => ref.current.store.reopenClosed(),
      nextTab: () => ref.current.store.cycle(1),
      prevTab: () => ref.current.store.cycle(-1),
      tab1: () => {}, tabLast: () => ref.current.store.selectIndex(9),
      back: () => ref.current.store.back(),
      forward: () => ref.current.store.forward(),
      // no key on the web (the 窗口 menu's), kept for a binding set in 设置
      splitRight: () => ref.current.store.split("right"),
      splitDown: () => ref.current.store.split("down"),
      fullWidth: () => {},
      up: () => { const s = ref.current.store, r = s.current(); if (r?.t !== "doc" && r?.t !== "folder") return; const up = s.ancestors(r.path).at(-1); if (up) s.open(routeFor(up)); },
      copyMd: () => { const r = ref.current.store.current(); if (r?.t === "doc") void copyMarkdown(ref.current, r.path); },
      shortcuts: () => { if (!ref.current.ui.narrow) ref.current.ui.shortcuts(true); },
      // 阅读模式 / 编辑模式 (⌃⌥V / ⌃⌥E) while the page isn't focused (in it the editor takes them, with its toast)
      read: () => reading(true),
      edit: () => reading(false),
      focus: () => ref.current.store.setView((v) => { v.focus = !v.focus; }),
      newFolder: () => askNewFolder(ref.current),
      zoomIn: () => zoom(true), zoomOut: () => zoom(false), zoomReset: () => zoom(null),
    };
    // zoom.rs: 正文字号 a stop up or down (外观 follows), its percent shown
    const zoom = (up: boolean | null) => {
      const s = ref.current.store, z = docZoom(s.prefs.docSize, s.prefs.docLook, up);
      if (z.pref !== s.prefs.docSize) s.setPrefs((p) => { p.docSize = z.pref; });
      toast(`${z.pct}%`, { id: "doc-zoom", duration: 1200 });
    };
    const reading = (on: boolean) => { const r = ref.current.store.current(); if (r?.t === "doc") switchReading(ref.current, r.path, on); };
    const down = (e: KeyboardEvent) => {
      const c = ref.current;
      // 设置 › 快捷键 is recording one: every key is its
      if (recording.on) return;
      // regions.rs: F6 / ⇧F6 the next or previous part of the window, the page's too
      if (e.key === "F6" && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); focusPart(c, !e.shiftKey); return; }
      // ⌃⌥V / ⌃⌥E in the page: the editor's
      if ((e.target as HTMLElement | null)?.closest?.(".q-editor") && SHORTCUTS().some((g) => g.rows.some((sc) => (sc.id === "read" || sc.id === "edit") && match(e, c.store.prefs.keys[sc.id] ?? sc.keys)))) return;
      // focus.rs: Esc leaves 专注模式 too, when nothing over the page (a menu, a dialog, the editor's own) took it
      if (e.key === "Escape" && c.store.view.focus && !e.defaultPrevented && !overlayOpen()) {
        e.preventDefault(); c.store.setView((v) => { v.focus = false; }); return;
      }
      const target = e.target as HTMLElement | null;
      const field = target?.closest?.("input, textarea, [contenteditable=true], [contenteditable='']");
      // file_history.rs: ⌘Z / ⇧⌘Z / ⌘Y on the files while no page, field, table or dialog has the keys
      const mod = isMacKeys ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (mod && !e.altKey && (e.code === "KeyZ" || (e.code === "KeyY" && !e.shiftKey))) {
        if (field || e.defaultPrevented || overlayOpen() || target?.closest?.(".q-editor, [role=dialog], [role=alertdialog], [data-testid=table-grid]")) return;
        e.preventDefault();
        void fileHistory(c, e.shiftKey || e.code === "KeyY");
        return;
      }
      // ⌥1–8: that tab
      if (e.altKey && !e.metaKey && !e.ctrlKey && /^Digit[1-8]$/.test(e.code)) { e.preventDefault(); c.store.selectIndex(Number(e.code.slice(5))); return; }
      for (const g of SHORTCUTS()) for (const sc of g.rows) {
        if (sc.id === "tab1") continue;
        const own = c.store.prefs.keys[sc.id];
        if (!match(e, own ?? sc.keys) && (own !== undefined || !sc.also?.some((k) => match(e, k)))) continue;
        // in a field (the page too) every one of them but 上层文件夹, whose ⌘↑ / ⌥↑ moves the caret (the
        // desktop binds them with no context: the editor binds none of the rest)
        if (field && sc.id === "up") return;
        // the editor took it (⇧Ctrl C marks code off a Mac)
        if (e.defaultPrevented) return;
        e.preventDefault();
        run[sc.id]();
        return;
      }
    };
    // capture: the editor stops the keys it handles, the tab and window ones must still reach here
    addEventListener("keydown", down, true);
    return () => removeEventListener("keydown", down, true);
  }, []);
}


/** regions.rs focus_part: the sidebar (its tree's cursor), the open page's bar (its first control), the page
 *  (its caret), round the end; the ones shown (专注模式 hides the first two). */
function focusPart(c: ShellCtx, forward: boolean) {
  const focus = c.store.view.focus;
  const pane = document.querySelector<HTMLElement>("[data-testid=pane]:not(.q-pane-idle)") ?? document.querySelector<HTMLElement>("[data-testid=pane]");
  const side = document.querySelector<HTMLElement>("[data-testid=sidebar]");
  const bar = pane?.querySelector<HTMLElement>("[data-testid=top-bar]");
  const parts: { el: HTMLElement; go(): void }[] = [];
  if (side && !focus && !c.ui.narrow && side.offsetParent) parts.push({ el: side, go: () => dispatchEvent(new Event(FOCUS_TREE)) });
  if (bar && !focus && bar.offsetParent) parts.push({ el: bar, go: () => bar.querySelector<HTMLElement>("button:not([disabled]), [href], input, [tabindex]:not([tabindex='-1'])")?.focus() });
  if (pane) parts.push({ el: pane, go: () => { const ed = pane.querySelector<HTMLElement>("[contenteditable=true]"); if (ed) ed.focus(); else pane.querySelector<HTMLElement>("button, [href], input, [tabindex]:not([tabindex='-1'])")?.focus(); } });
  if (!parts.length) return;
  const at = parts.findIndex((p) => p.el.contains(document.activeElement));
  const next = at < 0 ? (forward ? 0 : parts.length - 1) : (at + (forward ? 1 : parts.length - 1)) % parts.length;
  parts[next]!.go();
}

/** 专注模式's strip along the top (focus.rs): the pointer on it shows 退出 where the bar's buttons were. */
function FocusStrip() {
  const c = useCtxStore();
  const [on, setOn] = useState(false);
  return (
    <div className="absolute inset-x-0 top-0 z-40 flex h-12 items-center justify-end px-3" data-testid="focus-strip"
      onPointerEnter={() => setOn(true)} onPointerLeave={() => setOn(false)}>
      <Button variant="outline" size="sm" className={cn("transition-opacity duration-150", on ? "opacity-100" : "pointer-events-none opacity-0")}
        onClick={() => c.setView((v) => { v.focus = false; })} data-testid="focus-exit">{t("退出专注模式", "Exit Focus Mode")}</Button>
    </div>
  );
}
