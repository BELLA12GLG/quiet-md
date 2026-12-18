// The sidebar (src/sidebar.rs, tree.rs, sidebar_drag.rs): straight on the window's background, no
// panel, border or shadow. 30px rows 1px apart, the selection pill 14 in with radius 9, glyphs in a
// 20px box after 6, labels 9 after it; each top-level folder a group heading (its name semibold, a
// chevron that only folds), its tree under it, 14 a level. Folders open only when the person opens
// them. 置顶 above; at the foot who is signed in (NavUser, 设置 in its menu) or 登录, on a phone 设置 over it;
// in 设置 the list is 设置's pages.
import { useEffect, useRef, useState } from "react";
import { Avatar, Button, Checkbox, Popover, PopoverContent, PopoverTrigger, ContextMenu, toast, Notice, ContextMenuTrigger, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Spinner, StatusDot, Tip, cn } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import type { Path } from "@quiet/backend";
import { Glyph } from "./glyph";
import { canKeep } from "./storage";
import { useCtx } from "./ctx";
import { useShell } from "./store";
import { askDelete, askNewFolder, BATCH_LIMIT, batchScope, batchToEnd, duplicate, KIND_GLYPH, make, move, outermost, rename, routeFor } from "./actions";
import { createRows, MenuRows, rowRows, type MenuRow } from "./menus";
import { ownSortRow } from "./viewmenu";
import { aimAt, aimPin, aimTop, placeIn, pressToCarry, useCarry, type Carry } from "./drag";
import { rootOf, type SettingsPage } from "./routes";
import type { ShellEntry } from "./backend";
import { SETTINGS_PAGES } from "./settings-pages";

export const ROW = "h-[30px] rounded-[9px]";

export function Sidebar({ drawer = false }: { drawer?: boolean }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const cur = s.current();
  const keys = useTreeKeys();
  if ((cur?.t === "settings" || cur?.t === "trash") && !c.ui.narrow) return <SettingsNav page={cur.t === "trash" ? "trash" : cur.page} drawer={drawer} />;
  const pinned = s.pinned();
  return (
    <nav ref={keys.ref} tabIndex={-1} onKeyDown={keys.down} onMouseDown={keys.mouse} className="flex h-full min-h-0 flex-col outline-none select-none" aria-label={t("侧栏", "Sidebar")} data-testid="sidebar">
      <Header drawer={drawer} />
      {c.ui.batch && <BatchHead />}
      {pinned.length > 0 && (
        <div className="flex flex-none flex-col px-[14px]">
          <Section id="pinned" title={t("置顶", "Pinned")} />
          {!s.prefs.folded.includes("pinned") && <div className="flex max-h-[33vh] flex-col gap-px overflow-y-auto">{pinned.map((e) => <TreeRow key={`pin-${e.path}`} e={e} depth={0} pinnedRow />)}</div>}
          <div className="h-[10px]" />
        </div>
      )}
      <div className="q-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-[14px] pb-2" data-testid="tree">
        {!s.loaded ? <Skeleton /> : s.roots.length === 0 ? <Empty /> : s.roots.map((r, i) => <RootGroup key={r.path} path={r.path} first={i === 0 && pinned.length === 0} />)}
      </div>
      <Footer />
    </nav>
  );
}

/** 批量操作's head over the tree (sidebar.rs `section` in batch): 全选 (partly, when some are), 已选 N 项, and
 *  退出批量操作; Esc leaves it too. */
function BatchHead() {
  const c = useCtx();
  // what is checked and still here (a delete or a move leaves the rest checked)
  const sel = (c.ui.batch ?? []).filter((p) => c.store.entry(p));
  const scope = batchScope(c, c.ui.batchTop).slice(0, BATCH_LIMIT);
  const n = sel.length;
  const all = n > 0 && n >= scope.length;
  useEffect(() => {
    const f = (ev: KeyboardEvent) => { if (ev.key === "Escape" && !document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")) c.ui.setBatch(null); };
    addEventListener("keydown", f); return () => removeEventListener("keydown", f);
  }, [c.ui]);
  return (
    <div className="flex h-[34px] flex-none items-center pt-1.5 pr-[18px] pl-[18px]" data-testid="sb-batch">
      <span className="ml-1.5 flex size-5 items-center justify-center">
        <Checkbox checked={all ? true : n > 0 ? "indeterminate" : false} aria-label={t("全选", "Select all")} data-testid="sb-batch-all"
          onCheckedChange={() => c.ui.setBatch(all ? [] : scope)} />
      </span>
      <span className="ml-2 min-w-0 flex-1 truncate text-[length:var(--ui-font)] leading-5 text-[var(--q-text)]" data-testid="sb-batch-count">{t("已选 {0} 项", "Selected: {0}", [n])}</span>
      <Tip label={t("退出批量操作", "Exit batch mode")}>
        <Button variant="ghost" size="icon-xs" className="mr-1 ml-2" aria-label={t("退出批量操作", "Exit batch mode")} data-testid="sb-batch-exit" onClick={() => c.ui.setBatch(null)}>
          <Glyph name="x" size={14} />
        </Button>
      </Tip>
    </div>
  );
}

/** 批量操作's menu on a row (sidebar.rs `render_row_menu` with `m.batch`): 已选 N 项 over 创建副本, 移动到, 移到最前,
 *  移到最后 and 删除. */
function batchRows(c: ReturnType<typeof useCtx>): MenuRow[] {
  const sel = () => outermost(c, c.ui.batch ?? []);
  return [
    { heading: t("已选 {0} 项", "Selected: {0}", [(c.ui.batch ?? []).length]) },
    { label: t("创建副本", "Duplicate"), icon: "copy", testid: "bm-copy", run: () => { for (const p of sel()) void duplicate(c, p); c.ui.setBatch([]); } },
    { label: t("移动到", "Move To"), icon: "folder-input", testid: "bm-move", run: () => c.ui.moveTo(sel()) },
    { label: t("移到最前", "Move to Top"), icon: "move-top", testid: "bm-top", run: () => batchToEnd(c, sel(), false) },
    { label: t("移到最后", "Move to Bottom"), icon: "move-bottom", testid: "bm-bottom", run: () => batchToEnd(c, sel(), true) },
    { label: t("删除", "Delete"), icon: "bin", testid: "bm-delete", run: () => askDelete(c, sel()) },
  ];
}

/** Check `path` in 批量操作 (sidebar.rs `toggle_check`), or uncheck it; false when 50 are checked already. */
function toggleCheck(c: ReturnType<typeof useCtx>, path: Path): boolean {
  const sel = c.ui.batch ?? [];
  if (sel.includes(path)) { c.ui.setBatch(sel.filter((p) => p !== path)); return true; }
  if (sel.length >= BATCH_LIMIT) return false;
  c.ui.setBatch([...sel, path]);
  return true;
}

function Header({ drawer }: { drawer: boolean }) {
  const c = useCtx();
  const toggle = <Tip label={t("收起侧栏", "Hide sidebar")} shortcut="⌘ ⌥ B"><Button variant="ghost" size="icon-sm" aria-label={t("收起侧栏", "Hide sidebar")} onClick={() => drawer ? c.ui.drawer(false) : c.store.setPrefs((p) => { p.sidebarOpen = false; })}><Glyph name={drawer ? "menu" : "sidebar"} size={18} /></Button></Tip>;
  return (
    <div className="-mb-1 flex h-12 flex-none items-center justify-end gap-0.5 pr-[18px] pl-3">
      {!drawer && <Tip label={t("新建文件夹", "New Folder")} shortcut="⌘ ⇧ O"><Button variant="ghost" size="icon-sm" aria-label={t("新建文件夹", "New Folder")} data-testid="new-folder"
        onClick={() => askNewFolder(c)}><Glyph name="folder-plus" size={18} /></Button></Tip>}
      {c.backend.addFolder && <Tip label={t("打开文件夹…", "Open Folder…")}><Button variant="ghost" size="icon-sm" aria-label={t("打开文件夹…", "Open Folder…")} data-testid="open-folder"
        onClick={() => void c.backend.addFolder!().then((p) => { void c.store.refresh(); if (p) c.store.open({ t: "folder", path: p }); })}><Glyph name="folder-open" size={18} /></Button></Tip>}
      {toggle}
    </div>
  );
}

/** 置顶's heading: the title folds the list, an arrow showing on hover. */
function Section({ id, title }: { id: string; title: string }) {
  const c = useCtx();
  const folded = c.store.prefs.folded.includes(id);
  return (
    <div className="group flex h-[34px] items-center pt-1.5 pl-1">
      <button className="flex h-[22px] items-center rounded-md px-1 hover:bg-sidebar-hover" title={folded ? t("点击展开", "Click to expand") : t("点击折叠", "Click to collapse")}
        onClick={() => c.store.setPrefs((p) => { p.folded = folded ? p.folded.filter((x) => x !== id) : [...p.folded, id]; })}>
        <span className="pr-1 text-[length:var(--ui-font)] leading-5 font-semibold text-[var(--q-sidebar-section)]">{title}</span>
        <Glyph name={folded ? "chevron-right" : "chevron-down"} size={10} className={cn("text-[var(--q-icon)]", !folded && "opacity-0 group-hover:opacity-100")} />
      </button>
    </div>
  );
}

function RootGroup({ path, first }: { path: Path; first: boolean }) {
  const c = useCtx();
  const s = c.store;
  const root = s.root(path)!;
  const open = !s.prefs.folded.includes(path);
  const cur = s.current();
  const selected = cur?.t === "folder" && cur.path === path;
  const carry = useCarry();
  const lit = carry?.drop?.t === "row" && carry.drop.path === path;
  const line = carry?.drop?.t === "top" && carry.drop.path === path ? carry.drop.place : null;
  const [menu, setMenu] = useState(false);
  return (
    <div className={cn("relative flex flex-col gap-px", !first && "mt-3")} data-root-group={path}>
      {line === "before" && <span className="pointer-events-none absolute right-1 -top-[7px] left-1 h-0.5 rounded bg-[var(--q-primary)]" />}
      {line === "after" && <span className="pointer-events-none absolute right-1 -bottom-[7px] left-1 h-0.5 rounded bg-[var(--q-primary)]" />}
      <ContextMenu>
        <ContextMenuTrigger render={<div data-row-path={path} data-row-heading="1" data-row-folder="1" data-row-open={open ? "1" : "0"} data-depth={0} data-testid="root-heading"
            className={cn("group relative flex cursor-default items-center pl-1.5", ROW, selected || lit ? "bg-[var(--q-sidebar-selected)]" : "hover:bg-[var(--q-sidebar-hover)]")}
            onClick={(e) => {
              // sidebar_drag.rs folder_click: the page opens when another is shown; every click flips the fold,
              // unless 点击文件夹名时展开 is off (then only the arrow does)
              if (e.metaKey || e.ctrlKey) { s.open({ t: "folder", path }, { newTab: true }); return; }
              if (!selected) s.open({ t: "folder", path });
              if (s.prefs.folderNameUnfolds !== false) s.setPrefs((p) => { p.folded = open ? [...p.folded, path] : p.folded.filter((x) => x !== path); });
            }} onAuxClick={(e) => e.button === 1 && s.open({ t: "folder", path }, { newTab: true, background: true })}
            // a heading carries among the others (sidebar_drag.rs 515-523): the order of the top-level folders
            onPointerDown={(ev) => c.ui.renaming !== path && pressToCarry(ev, () => ({ paths: [path], label: root.name, icon: "folder" }), (x, y) => aimTop(x, y, path), (cr) => landTop(c, cr))} />}>
            {c.ui.renaming === path ? <RenameField path={path} title={root.name} heading /> : <>
              <SyncName path={path} name={root.name} />
              {s.pendingRows().has(path) && <ConflictDot className="ml-1.5" />}
              {root.locked && <Glyph name="lock" size={12} className="ml-1 text-[var(--q-icon)]" />}
              <SyncMark path={path} />
              <button aria-label={open ? t("点击折叠", "Click to collapse") : t("点击展开", "Click to expand")} data-testid="root-fold"
                className="ml-0.5 flex size-[18px] flex-none items-center justify-center rounded-[5px] hover:bg-[var(--q-sidebar-hover)]"
                onClick={(e) => { e.stopPropagation(); s.setPrefs((p) => { p.folded = open ? [...p.folded, path] : p.folded.filter((x) => x !== path); }); }}>
                <Glyph name={open ? "chevron-down" : "chevron-right"} size={12} className="text-[var(--q-sidebar-chevron)]" />
              </button>
              <div className="flex-1" />
              <SyncCloud path={path} menu={menu} />
              <RowButtons path={path} folder menuOpen={menu} setMenu={setMenu} root />
            </>}
          </ContextMenuTrigger>
        <MenuRows kind="context" rows={rootRows(c, path)} />
      </ContextMenu>
      {open && s.sorted(path).map((e) => <Branch key={e.path} e={e} depth={0} />)}
    </div>
  );
}

/** 有改动待确认's amber dot (sidebar.rs 949-956: the sync status's warning dot). */
function ConflictDot({ className }: { className?: string }) {
  return <Tip label={t("有改动待确认", "Edits to review")}><span data-testid="conflict-dot" className={cn("flex flex-none items-center", className)}><StatusDot /></span></Tip>;
}

/** A long sync's age before the row shows it: shorter ones would only flicker (sidebar.rs `SETTLE`). */
const SETTLE = 2000;
const since = new Map<Path, number>();

/** The 12pt mark right of a synced top-level folder's name, only when it wants a look (cloud/ui/sidebar.rs
 *  `mark`): a ring turning while it syncs (once that has gone on for SETTLE; a cloud with an arrow down on a
 *  first download), a cloud with a slash offline, an amber dot when it needs the person. Up to date,
 *  nothing. A click opens 设置 › 同步. */
function SyncMark({ path }: { path: Path }) {
  const c = useCtx();
  const r = c.store.sync.roots?.[path];
  const [, tick] = useState(0);
  const syncing = r?.state === "syncing";
  if (!syncing) since.delete(path); else if (!since.has(path)) since.set(path, Date.now());
  const young = syncing && Date.now() - since.get(path)! < SETTLE;
  useEffect(() => { if (!young) return; const h = setTimeout(() => tick((n) => n + 1), SETTLE + 50 - (Date.now() - since.get(path)!)); return () => clearTimeout(h); }, [young, path]);
  if (!r || young) return null;
  const mark = r.state === "syncing" ? <Spinner size={12} /> : r.state === "attention" ? <StatusDot className="size-[7px]" />
    : <Glyph name={r.state === "downloading" ? "cloud-download" : r.state === "offline" ? "cloud-slash" : "sync-ring"} size={12} className="text-[var(--q-icon)]" />;
  // the amber dot opens what it is about under itself (cloud/ui/sidebar.rs `explain`: the folder, the sentence, what to do)
  if (r.state === "attention") return <SyncExplain path={path} line={r.line}>{mark}</SyncExplain>;
  return (
    <Tip label={r.line}>
      <button type="button" data-testid="sync-mark" data-state={r.state} aria-label={r.line} className="ml-1 flex size-[18px] flex-none items-center justify-center rounded-[5px] hover:bg-[var(--q-sidebar-hover)]"
        onClick={(e) => { e.stopPropagation(); c.store.open({ t: "settings", page: "sync" }); }}>{mark}</button>
    </Tip>
  );
}

/** A top-level folder's name, its tooltip where its sync stands (cloud/ui/sidebar.rs `tip`): the mark's line, or
 *  已同步到云端 up to date. */
function SyncName({ path, name }: { path: Path; name: string }) {
  const c = useCtx();
  const sy = c.store.sync, line = sy.roots?.[path]?.line ?? (sy.synced?.[path] ? cloudTip(sy.synced[path]!.encrypted) : null);
  const span = <span data-testid="root-name" className="min-w-0 shrink truncate pl-0.5 text-[length:var(--ui-font)] leading-[30px] font-semibold text-[var(--q-sidebar-section)]">{name}</span>;
  return line ? <Tip label={line}>{span}</Tip> : span;
}

// cloud/ui/sidebar.rs cloud_tip: one tip, Quiet no longer encrypts (cloud-e2ee-removal.md)
const cloudTip = (_encrypted?: boolean) => t("已同步到云端", "Synced to the cloud");

/** A synced top-level folder up to date, its heading hovered: a small cloud beside its "…" (cloud/ui/sidebar.rs `cloud`,
 *  as wide as the row's buttons). Not on touch, as there. */
function SyncCloud({ path, menu }: { path: Path; menu: boolean }) {
  const c = useCtx();
  const f = c.store.sync.synced?.[path];
  if (!f) return null;
  return (
    <Tip label={cloudTip(f.encrypted)}>
      <span data-testid="sync-cloud" className={cn("size-6 flex-none items-center justify-center pointer-coarse:hidden", menu ? "flex" : "hidden group-hover:flex")}>
        <Glyph name="cloud" size={14} className="text-muted-foreground" />
      </span>
    </Tip>
  );
}

/** The amber dot's explanation (cloud/ui/sidebar.rs `explain`): the folder's name over the sentence, what to do under it;
 *  hung on the dot (bottom, start, 4 off), as wide as a large menu and 32. The fixes are 设置 › 同步's, where it goes. */
function SyncExplain({ path, line, children }: { path: Path; line: string; children: React.ReactNode }) {
  const c = useCtx();
  const [open, setOpen] = useState(false);
  const go = () => { setOpen(false); c.store.open({ t: "settings", page: "sync" }); };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tip label={line}>
        <PopoverTrigger render={<button type="button" data-testid="sync-mark" data-state="attention" aria-label={line}
          className="ml-1 flex size-[18px] flex-none items-center justify-center rounded-[5px] hover:bg-[var(--q-sidebar-hover)]" onClick={(e) => e.stopPropagation()} />}>{children}</PopoverTrigger>
      </Tip>
      <PopoverContent align="start" className="w-[calc(var(--menu-w-lg)+32px)]" data-testid="sync-explain" onClick={(e) => e.stopPropagation()}>
        <Notice plain title={c.store.root(path)?.name} actions={<Button size="sm" onClick={go} data-testid="sync-fix">{t("去处理", "Fix")}</Button>}>{line}</Notice>
      </PopoverContent>
    </Popover>
  );
}

/** A top-level folder's menu (local_folders.rs `root_row_menu`): 新建 (a right-click's), 批量管理 (its page's),
 *  查看评论, 图片与附件, 重命名, 排序; then the web's own: its 回收站, a tab or the side. */
export function rootRows(c: ReturnType<typeof useCtx>, path: Path, how: { dots?: boolean; page?: boolean } = {}): MenuRow[] {
  const name = c.store.root(path)?.name ?? "";
  // 全部折叠 (#760): when anything inside it is open; the folder itself stays open
  const inside = c.store.prefs.expanded.filter((p) => p !== path && rootOf(p) === path);
  return [
    // a right-click makes things straight from the menu; its "…" (the row's, its page's) only manages it,
    // 新建 being its "+" (local_folders.rs `create`)
    ...(how.dots || how.page ? [] : [
      { label: t("新建文档", "New Document"), icon: "doc", run: () => void make(c, c.store.prefs.quickNew === "md" ? "md" : "doc", path) },
      { label: t("新建文件夹", "New Folder"), icon: "folder", run: () => void make(c, "folder", path) },
    ]),
    // 批量管理 here, on this top-level folder's rows alone, the folder open (local_folders.rs rr-batch); from
    // its page's "…", over that page
    how.page ? { label: t("批量管理", "Select documents"), icon: "batch", testid: "batch-start", run: () => c.ui.setBatch([]) }
      : { label: t("批量管理", "Select documents"), icon: "batch", testid: "rr-batch", run: () => { c.ui.startBatch(path); c.store.setPrefs((p) => { p.folded = p.folded.filter((x) => x !== path); }); } },
    ...(inside.length ? [{ label: t("全部折叠", "Collapse all"), icon: "chevrons-down-up", testid: "rr-collapse", run: () => c.store.setPrefs((p) => { p.expanded = p.expanded.filter((x) => !inside.includes(x)); }) }] : []),
    { label: t("查看评论", "View Comments"), icon: "comment", run: () => c.store.open({ t: "comments", root: path }) },
    { label: t("图片与附件", "Pictures & files"), icon: "image", run: () => c.store.open({ t: "assets", root: path }) },
    // a top-level folder is the folder itself, not a name for it (#561); one that keeps its name, greyed, saying why
    c.backend.renameRoot ? { label: t("重命名", "Rename"), description: t("改的是磁盘上的文件夹", "Renames the folder on disk"), icon: "pen-line", testid: "rr-rename", run: () => c.ui.rename(path) }
      : { label: t("重命名", "Rename"), description: t("这个文件夹保持原名", "This folder keeps its name"), icon: "pen-line", testid: "rr-rename", disabled: true },
    // 文件夹级排序; not in its page's "…", where 显示 › 仅此文件夹 is the same thing
    ...(how.page ? [] : [ownSortRow(c, path, t("排序", "Sort"))]),
    "sep",
    // the web's own: a tab or the side, its 回收站 (and from its page, the templates)
    ...(how.page ? [] : [
      { label: t("在新标签页中打开", "Open in New Tab"), icon: "plus", run: () => c.store.open({ t: "folder", path }, { newTab: true }) },
      { label: t("在右侧打开", "Open to the Side"), icon: "page-width", run: () => c.store.open({ t: "folder", path }, { side: "right" }) },
    ]),
    ...(how.page ? [{ label: t("模板", "Templates"), icon: "template", run: () => c.store.open({ t: "templates" }) }] : []),
    { label: t("回收站", "Trash"), icon: "bin", run: () => c.store.open({ t: "trash", root: path }) },
    // 从侧栏移除, asked first (trash.rs Confirm::RemoveFolder): the files stay where they are
    ...(c.store.root(path)?.kind === "device" && c.backend.forgetFolder ? ["sep" as const,
      { label: t("从侧栏移除", "Remove from sidebar"), icon: "x", testid: "rr-remove", run: () => c.ui.confirm({
        title: t("从侧栏移除「{0}」？", "Remove “{0}” from the sidebar?", [name]),
        body: t("只是从侧栏去掉，文件夹里的文件不会删除。以后重新打开这个文件夹，置顶、历史版本和回收站都还在。", "It only leaves the sidebar; nothing in the folder is deleted. Open the folder again later and its pins, history and Trash are still there."),
        action: t("移除", "Remove"),
        run: () => void c.backend.forgetFolder!(path).then(() => c.store.refresh()),
      }) }] : []),
  ];
}

/** The tree from the keyboard (tree_keys.rs, WAI-ARIA's tree view): with the keys on the sidebar
 *  (a click in it, or F6) ↑ ↓ Home End Page Up / Down move a cursor row, → opens a folder or goes
 *  to its first row, ← shuts it or goes to its parent, ↩ opens the row (the page then has the keys),
 *  Space opens it and keeps them here, F2 renames. The cursor row shows the focus ring. */
function useTreeKeys() {
  const c = useCtx();
  const ref = useRef<HTMLElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const rows = () => [...(ref.current?.querySelectorAll<HTMLElement>("[data-testid=tree] [data-row-path]") ?? [])];
  useEffect(() => {
    for (const r of rows()) if (r.dataset.rowPath === at && ref.current?.contains(document.activeElement)) { r.setAttribute("data-key-ring", "1"); r.scrollIntoView({ block: "nearest" }); } else r.removeAttribute("data-key-ring");
  });
  // F6 (the shell's regions.rs cycle) bringing the keys here: the cursor on the open page's row
  useEffect(() => {
    const f = () => { ref.current?.focus(); setAt((x) => x ?? (rows().find((r) => r.dataset.selected) ?? rows()[0])?.dataset.rowPath ?? null); };
    addEventListener(FOCUS_TREE, f); return () => removeEventListener(FOCUS_TREE, f);
  }, []);
  const down = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input") || c.ui.renaming || e.metaKey || e.ctrlKey || e.altKey) return;
    const list = rows();
    if (!list.length) return;
    let i = list.findIndex((r) => r.dataset.rowPath === at);
    if (i < 0) i = list.findIndex((r) => r.dataset.selected);
    const id = (j: number) => list[j]!.dataset.rowPath!;
    const depth = (j: number) => Number(list[j]!.dataset.depth ?? 0);
    const opens = (j: number) => list[j]!.dataset.rowFolder === "1", isOpen = (j: number) => list[j]!.dataset.rowOpen === "1";
    const toggle = (j: number, open: boolean) => { const p = id(j); if (list[j]!.dataset.rowHeading) c.store.setPrefs((x) => { x.folded = open ? x.folded.filter((y) => y !== p) : [...x.folded, p]; }); else c.store.toggleExpanded(p, open); };
    const go = (j: number) => { e.preventDefault(); setAt(id(Math.max(0, Math.min(list.length - 1, j)))); };
    const n = list.length;
    switch (e.key) {
      case "ArrowDown": return go(i < 0 ? 0 : i + 1);
      case "ArrowUp": return go(i < 0 ? n - 1 : i - 1);
      case "Home": return go(0);
      case "End": return go(n - 1);
      case "PageDown": return go(i + 10);
      case "PageUp": return go(i - 10);
      case "ArrowRight": if (i < 0) return go(0); e.preventDefault();
        if (opens(i) && !isOpen(i)) toggle(i, true); else if (opens(i) && i + 1 < n && depth(i + 1) > depth(i)) setAt(id(i + 1)); return;
      case "ArrowLeft": if (i < 0) return go(0); e.preventDefault();
        if (opens(i) && isOpen(i)) { toggle(i, false); return; }
        for (let j = i - 1; j >= 0; j--) if (depth(j) < depth(i)) { setAt(id(j)); return; }
        return;
      // tree_keys.rs: ⇧F10 or the menu key, the row's menu below its start
      case "F10": case "ContextMenu": {
        if (i < 0 || (e.key === "F10" && !e.shiftKey)) return;
        e.preventDefault();
        const b = list[i]!.getBoundingClientRect();
        list[i]!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: b.left + 24, clientY: b.bottom, button: 2 }));
        return;
      }
      case "Enter": case " ": case "F2": {
        if (i < 0) return; e.preventDefault();
        const p = id(i), heading = list[i]!.dataset.rowHeading;
        if (e.key === "F2") { if (!heading || c.backend.renameRoot) c.ui.rename(p); return; }
        const en = c.store.entry(p);
        c.store.open(heading || !en ? { t: "folder", path: p } : routeFor(en));
        if (e.key === " ") requestAnimationFrame(() => ref.current?.focus({ preventScroll: true }));
        return;
      }
    }
  };
  // a click leaves the keys where they were (a row it opens gives them to its page): only F6 brings them here
  const mouse = (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest("input, textarea, button, [role=menuitem]") && document.activeElement !== ref.current) e.preventDefault(); };
  return { ref, down, mouse };
}

function Branch({ e, depth }: { e: ShellEntry; depth: number }) {
  const c = useCtx();
  const open = c.store.prefs.expanded.includes(e.path);
  const kids = (e.kind === "folder") && open ? c.store.sorted(e.path) : [];
  return <>
    <TreeRow e={e} depth={depth} />
    {kids.map((k) => <Branch key={k.path} e={k} depth={depth + 1} />)}
  </>;
}

export function TreeRow({ e, depth, pinnedRow = false }: { e: ShellEntry; depth: number; pinnedRow?: boolean }) {
  const c = useCtx();
  const s = c.store;
  const [menu, setMenu] = useState(false);
  const folder = e.kind === "folder" && !e.note;
  const nests = e.kind === "folder";
  const hasKids = nests && s.children(e.path).length > 0;
  const open = s.prefs.expanded.includes(e.path);
  const cur = s.current();
  const target = routeFor(e);
  const selected = !!cur && (cur.t === "doc" || cur.t === "folder") && (cur.path === e.path || (e.note != null && cur.path === e.note));
  const carry = useCarry();
  const drop = pinnedRow ? (carry?.drop?.t === "pin" && carry.drop.path === e.path ? carry.drop.place : null)
    : carry?.drop?.t === "row" && carry.drop.path === e.path ? carry.drop.place : null;
  const renaming = c.ui.renaming === e.path && !pinnedRow;
  // 有改动待确认 here or under it (pinned rows: none, as 置顶's own list in sidebar.rs)
  const pending = !pinnedRow && s.pendingRows().has(e.path);
  const pinIn = !pinnedRow && !folder && !!e.folderPinned;
  // 批量操作 (sidebar.rs 645-654, 892-904): a checkbox before each row of its scope; a click checks the row,
  // Shift-click starts it; 50 at most
  const batch = c.ui.batch;
  const inScope = !pinnedRow && (!c.ui.batchTop || rootOf(e.path) === c.ui.batchTop);
  const checked = !!batch && inScope && batch.includes(e.path);
  const blocked = !!batch && inScope && !checked && batch.length >= BATCH_LIMIT;
  const go = (ev: React.MouseEvent) => {
    if (renaming) return;
    if (!pinnedRow && (batch ? inScope : ev.shiftKey)) {
      if (!batch) c.ui.startBatch(null, [e.path]); else toggleCheck(c, e.path);
      return;
    }
    if (ev.metaKey || ev.ctrlKey) { s.open(target, { newTab: true, background: true }); return; }
    // a folder (sidebar_drag.rs folder_click): its page opens when another is shown, and every click flips
    // its fold, as Obsidian's (#470), unless 点击文件夹名时展开 is off; a page (one with children too) opens
    if (folder && !pinnedRow) {
      const shown = cur?.t === "folder" && cur.path === e.path;
      if (!shown) s.open(target);
      if (s.prefs.folderNameUnfolds !== false) s.toggleExpanded(e.path, !open);
      if (!shown && c.ui.narrow) c.ui.drawer(false);
      return;
    }
    s.open(target);
    if (c.ui.narrow) c.ui.drawer(false);
  };
  const glyph = e.icon && e.kind !== "md" && !folder
    ? <span className="text-[length:var(--ui-font)] leading-5">{e.icon}</span>
    : <Glyph name={folder ? (drop === "into" ? "folder-input" : "folder") : KIND_GLYPH[e.kind]} size={18} className="text-[var(--q-icon)]" />;
  return (
    // in 批量操作 a right-click checks the row first, then the batch's menu (sidebar.rs on_mouse_down Right)
    <ContextMenu onOpenChange={(o) => { setMenu(o); if (o && batch && inScope && !checked) toggleCheck(c, e.path); }}>
      <ContextMenuTrigger render={<div data-row-path={pinnedRow ? undefined : e.path} data-pin-path={pinnedRow ? e.path : undefined} data-checked={checked || undefined} data-row-folder={hasKids ? "1" : "0"} data-row-open={open ? "1" : "0"} data-depth={depth + 1} data-testid="tree-row" data-title={e.title} data-selected={selected || undefined}
          className={cn("group relative flex w-full cursor-default items-center pr-1", ROW,
            selected || checked || drop === "into" || menu ? "bg-[var(--q-sidebar-selected)]" : "hover:bg-[var(--q-sidebar-hover)]")}
          style={{ paddingLeft: 6 + 14 * depth }}
          onClick={go} onAuxClick={(ev) => { if (ev.button === 1) s.open(target, { newTab: true, background: true }); }}
          onPointerDown={(ev) => {
            if (renaming) return;
            // a 置顶 row carries in its list alone: 置顶's own order (sidebar.rs `pin_drag`)
            if (pinnedRow) { pressToCarry(ev, () => ({ paths: [e.path], label: e.title || t("未命名", "Untitled"), icon: folder ? "folder" : KIND_GLYPH[e.kind] }), (x, y) => aimPin(x, y, e.path), (cr) => landPin(c, cr)); return; }
            // a checked row carries the other checked ones with it (sidebar.rs `batch_press`)
            const paths = checked ? outermost(c, batch!) : [e.path];
            pressToCarry(ev, () => ({ paths, label: paths.length > 1 ? t("{0} 项", "{0} items", [paths.length]) : e.title || t("未命名", "Untitled"), icon: folder ? "folder" : KIND_GLYPH[e.kind] }), (x, y) => aimAt(x, y, paths), (cr) => void land(c, cr));
          }} />}>
          {drop === "before" && <span className="pointer-events-none absolute -top-px right-1 left-1 h-0.5 rounded bg-[var(--q-primary)]" />}
          {drop === "after" && <span className="pointer-events-none absolute right-1 -bottom-px left-1 h-0.5 rounded bg-[var(--q-primary)]" />}
          {batch && inScope && (
            <span className="mr-1 flex size-5 flex-none items-center justify-center" data-testid="row-check"
              title={blocked ? t("无法选中，选择的页面数已到达上限", "Can't select more: the limit is reached") : undefined}>
              <Checkbox checked={checked} disabled={blocked} tabIndex={-1} className="pointer-events-none" aria-label={e.title || t("未命名", "Untitled")} />
            </span>
          )}
          <span className={cn("relative flex size-5 flex-none items-center justify-center", hasKids && !pinnedRow && "rounded-[5px] hover:bg-[var(--q-sidebar-hover)]")}
            onClick={hasKids && !pinnedRow ? (ev) => { ev.stopPropagation(); s.toggleExpanded(e.path); } : undefined} data-testid={hasKids ? "row-fold" : undefined}>
            <span className={cn("flex items-center justify-center transition-opacity", hasKids && !pinnedRow && "group-hover:opacity-0")}>{glyph}</span>
            {hasKids && !pinnedRow && <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
              <Glyph name="disclosure" size={18} className={cn("text-[var(--q-icon)] transition-transform", open && "rotate-90")} /></span>}
          </span>
          {renaming ? <RenameField path={e.path} title={e.title} /> :
            <span className={cn("min-w-0 flex-1 truncate pl-[9px] text-[length:var(--ui-font)] leading-[30px] transition-[margin]", selected ? "text-[var(--q-sidebar-text-on)]" : "text-[var(--q-sidebar-text)]",
              !pending && (menu ? (folder ? "mr-[52px]" : "mr-7") : folder ? "group-hover:mr-[52px]" : "group-hover:mr-7"), !pending && selected && !folder && "mr-7", pinIn && "flex items-center gap-1")}>
              {/* 在文件夹内置顶 (sidebar.rs 825, #735): a small pin after the name, in the tree (置顶's own list has none) */}
              {pinIn ? <><span className="min-w-0 truncate">{e.title || t("未命名", "Untitled")}</span><span className="flex flex-none" data-testid="folder-pin"><Glyph name="pin" size={12} className="text-icon-muted" /></span></> : e.title || t("未命名", "Untitled")}</span>}
          {/* edits from another device wait for a pick (设置 › 同步 › 待确认的改动): 10 in, past the row's buttons when they show */}
          {!renaming && pending && <ConflictDot className={cn("mr-2.5 transition-[margin]", menu ? (folder ? "mr-[62px]" : "mr-[38px]") : folder ? "group-hover:mr-[62px]" : "group-hover:mr-[38px]", selected && !folder && "mr-[38px]")} />}
          {!renaming && !(batch && inScope) && <RowButtons path={e.path} folder={folder} menuOpen={menu} setMenu={setMenu} />}
        </ContextMenuTrigger>
      <MenuRows kind="context" rows={batch && inScope ? batchRows(c) : rowRows(c, e.path)} />
    </ContextMenu>
  );
}

/** "…" (and a folder's "+"), floating over the row's end on hover; the name gives way to them. */
function RowButtons({ path, folder, menuOpen, setMenu, visible = false, root = false }: { path: Path; folder: boolean; menuOpen: boolean; setMenu(o: boolean): void; visible?: boolean; root?: boolean }) {
  const c = useCtx();
  const [add, setAdd] = useState(false);
  const show = menuOpen || add || visible;
  const btn = "flex size-6 items-center justify-center rounded-[7px] text-[var(--q-icon)] hover:bg-[var(--q-sidebar-hover)] data-popup-open:bg-[var(--q-sidebar-hover)]";
  return (
    <div className={cn("absolute inset-y-0 right-1 flex items-center gap-0.5", show ? "opacity-100" : "opacity-0 group-hover:opacity-100")} onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <DropdownMenu onOpenChange={setMenu}>
        <DropdownMenuTrigger render={<button className={btn} aria-label={t("更多", "More")} data-testid="row-more" />}><Glyph name="ellipsis" size={16} /></DropdownMenuTrigger>
        <MenuRows kind="dropdown" rows={root ? rootRows(c, path, { dots: true }) : rowRows(c, path, { dots: true })} />
      </DropdownMenu>
      {folder && <DropdownMenu onOpenChange={setAdd}>
        <DropdownMenuTrigger render={<button className={btn} aria-label={t("新建", "New")} data-testid="row-add" />}><Glyph name="plus" size={16} /></DropdownMenuTrigger>
        <MenuRows kind="dropdown" rows={createRows(c, path)} />
      </DropdownMenu>}
    </div>
  );
}

function RenameField({ path, title, heading = false }: { path: Path; title: string; heading?: boolean }) {
  const c = useCtx();
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  const finish = (save: boolean) => {
    if (done.current) return; done.current = true;
    const v = ref.current?.value ?? "";
    c.ui.rename(null);
    if (save && !heading) void rename(c, path, v);
    if (save && heading && c.backend.renameRoot) void c.backend.renameRoot(path, v).then(() => c.store.refresh());
  };
  return (
    <span className={cn("relative mr-1 h-[26px] min-w-0 flex-1", heading ? "-ml-1" : "ml-0.5")} onClick={(e) => e.stopPropagation()}>
      <span className="absolute -inset-[3px] rounded-[10px] bg-[var(--q-sidebar-field-ring)]" />
      <input ref={ref} defaultValue={title} data-testid="rename-field" aria-label={t("重命名", "Rename")}
        className="absolute inset-0 rounded-[7px] border border-[var(--q-sidebar-field-edge)] bg-[var(--q-bg-body)] px-1.5 text-[length:var(--ui-font)] text-[var(--q-text)] outline-none"
        onKeyDown={(e) => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); e.stopPropagation(); }} onBlur={() => finish(true)} />
    </span>
  );
}

/** A carried row let go: into a folder, before or after a row, or onto a pane. */
/** The tree takes the keys (F6 from the shell, regions.rs). */
export const FOCUS_TREE = "quiet:focus-tree";

/** file_history.rs's word for a drop */
const DRAG: [string, string] = ["拖拽移动", "Drag move"];

/** 当前按自动顺序排列: a reorder 自动排序 decides (sidebar_drag.rs 568-569). */
function autoSorted() {
  toast(t("当前按自动顺序排列", "Pages are sorted automatically"), { description: t("在文件夹页的「显示」里选「手动排序」后可以拖动", "Choose Manual order in a folder's View menu to drag them") });
}

/** A heading let go before or after another: the top-level folders' new order, under 手动排序 only. */
function landTop(c: ReturnType<typeof useCtx>, cr: Carry) {
  const d = cr.drop;
  if (d?.t !== "top") return;
  if (c.store.prefs.pageSort.sort !== "manual") { autoSorted(); return; }
  c.store.arrangeTops(placeIn(c.store.roots.map((r) => r.path), cr.paths[0]!, d.path, d.place));
}

/** A 置顶 row let go before or after another: 置顶's new order. */
function landPin(c: ReturnType<typeof useCtx>, cr: Carry) {
  const d = cr.drop;
  if (d?.t !== "pin") return;
  const now = placeIn(c.store.pinned().map((e) => e.path), cr.paths[0]!, d.path, d.place);
  // in the library, synced as the desktop's (pins.rs); where it can't keep it, here
  c.store.setPrefs((p) => { p.pinOrder = now; });
  void c.backend.setPinOrder?.(now).then((ok) => { if (ok) void c.store.refresh(); }).catch(() => {});
}

export async function land(c: ReturnType<typeof useCtx>, cr: Carry) {
  const d = cr.drop;
  if (!d) return;
  const s = c.store;
  if (d.t === "row") {
    const target = s.entry(d.path);
    if (d.place === "into") { await move(c, cr.paths, d.path, undefined, DRAG); return; }
    const parent = target?.parent ?? rootOf(d.path);
    // 自动排序 decides the order among siblings: a drop that only reorders them springs back (sidebar_drag.rs 504-513)
    if (s.orderOf(parent).sort !== "manual" && cr.paths.every((p) => (s.entry(p)?.parent ?? rootOf(p)) === parent)) { autoSorted(); return; }
    const sibs = s.children(parent).map((x) => x.path).filter((p) => !cr.paths.includes(p));
    const i = sibs.indexOf(d.path);
    const before = d.place === "before" ? d.path : sibs[i + 1];
    await move(c, cr.paths, parent, before, DRAG);
    return;
  }
  const e = s.entry(cr.paths[0]);
  if (!e) return;
  const r = routeFor(e);
  if (d.t === "top" || d.t === "pin") return;
  if (d.t === "tab") { s.open(r, { newTab: true, pane: d.pane }); const p = s.pane(d.pane); const tab = p.tabs.find((x) => x.id === p.active); if (tab) s.moveTab(tab.id, d.pane, d.index); return; }
  if (d.zone === "center") s.open(r, { newTab: true, pane: d.pane });
  else s.split(d.zone, r, d.pane);
}

/** 批量操作's toolbar in the footer's place (sidebar.rs 404-411): 创建副本 | 移动到 | 删除, ghost icons, off
 *  while nothing is checked. */
function BatchTools() {
  const c = useCtx();
  const sel = outermost(c, c.ui.batch ?? []);
  const none = sel.length === 0;
  const tool = (icon: string, label: string, run: () => void, testid: string) => (
    <Tip label={label}><Button variant="ghost" className="h-8 w-9" disabled={none} aria-label={label} data-testid={testid} onClick={run}><Glyph name={icon} size={18} /></Button></Tip>
  );
  return (
    <div className="flex h-[46px] items-center gap-1 pl-[3px]" data-testid="sb-batch-tools">
      {tool("copy", t("创建副本", "Duplicate"), () => { for (const p of sel) void duplicate(c, p); c.ui.setBatch([]); }, "bt-copy")}
      {tool("folder-input", t("移动到", "Move To"), () => c.ui.moveTo(sel), "bt-move")}
      {tool("bin", t("删除", "Delete"), () => askDelete(c, sel), "bt-delete")}
    </div>
  );
}

function Footer() {
  const c = useCtx();
  const sync = c.store.sync;
  // a browser that can't keep anything here (no OPFS: some private windows): said once, where it stays in
  // sight without covering a page; signing in keeps the edits in the cloud instead
  // Backend.persistent says it (the sync worker's own probe, a write handle where it keeps the files); until
  // it has, and where the backend doesn't say, the page's own probe (canKeep)
  const [memory, setMemory] = useState(false);
  useEffect(() => {
    let live = true;
    const b = c.backend as typeof c.backend & { onState?(cb: (s: { persistent?: boolean }) => void): () => void };
    const off = b.onState?.((st) => { if (live && typeof st.persistent === "boolean") setMemory(!st.persistent); });
    if (typeof c.backend.persistent === "boolean") setMemory(!c.backend.persistent);
    else void canKeep().then((ok) => { if (live && typeof c.backend.persistent !== "boolean") setMemory(!ok); });
    return () => { live = false; off?.(); };
  }, [c.backend]);
  return (
    // 6 over, 10 under; on a phone the rows rest just above the gesture bar, not 10 more (footer_pad)
    <div className="flex flex-none flex-col gap-px px-[14px] pt-1.5 pb-[max(2px,calc(10px-env(safe-area-inset-bottom)))]">
      {memory && !sync.signedIn && <Notice className="mb-2 bg-background px-3 py-2.5 text-[length:var(--ui-font)]" data-testid="memory-only"
        title={t("这个浏览器不能在本地保存", "This browser can't keep your notes")}
        actions={<Button variant="outline" size="sm" onClick={() => c.store.open({ t: "settings", page: "sync" })}>{t("登录", "Sign In")}</Button>}>
        {t("刷新或关闭页面后，改动会丢失。登录后可同步到云端。", "Reloading or closing the page loses your changes. Sign in to keep them in the cloud.")}
      </Notice>}
      {/* a phone's drawer: 设置 over who is signed in, two rows of one list (one tap rather than two through
          the menu, #624); a wider window only the account, 设置 in its menu (sidebar.rs footer) */}
      {c.ui.batch ? <BatchTools /> : <>
        {c.ui.narrow && <FooterRow icon="settings-gear" label={t("设置", "Settings")} onClick={() => c.store.open({ t: "settings", page: "index" })} testid="open-settings" />}
        <AccountRow />
      </>}
    </div>
  );
}

/** Who is signed in, shadcn's NavUser (sidebar-07; sidebar.rs `account_row`): 44 high, the avatar (the
 *  picture, else the initial) 28, the name over the email, ChevronsUpDown; it opens 设置, 账号 and 退出登录
 *  hung over the row (`account_menu`: side top, sideOffset 4, as wide as the row and no narrower than
 *  min-w-56). Signed out, one action, as ChatGPT's or Linear's sidebars: the whole row is 登录, the person
 *  in the avatar's place so nothing moves when it turns into the account; it opens the ways to sign in
 *  (设置 › 同步: where accounts.google.com doesn't load, 用邮箱登录 is right there). On a phone the
 *  avatar is centred on the rows' icon column (16 in) and the name starts on their label column (35). */
function AccountRow() {
  const c = useCtx();
  const sync = c.store.sync;
  const a = sync.signedIn ? sync.account : null;
  // where the avatar starts and the room after it (ACCOUNT_LEFT, ACCOUNT_GAP)
  const gap = c.ui.narrow ? 5 : 8;
  const row = cn("flex h-11 w-full cursor-default items-center rounded-[9px] pr-1 text-left text-[length:var(--ui-font)] leading-[18px] text-[var(--q-sidebar-text)] hover:bg-[var(--q-sidebar-hover)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
    c.ui.narrow ? "pl-0.5" : "pl-1.5");
  if (!a) return (
    <button data-testid="sign-in" className={row} style={{ gap }} onClick={() => c.store.open({ t: "settings", page: "sync" })}>
      <span className="flex size-7 flex-none items-center justify-center"><Glyph name="ft-person" size={18} className="text-[var(--q-icon)]" /></span>
      <span className="min-w-0 flex-1 truncate font-medium">{t("登录", "Sign In")}</span>
    </button>
  );
  const close = () => { if (c.ui.narrow) c.ui.drawer(false); };
  const out = c.backend as typeof c.backend & { signOut?(everywhere: boolean): Promise<void> };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-testid="account" className={cn(row, "data-[popup-open]:bg-[var(--q-sidebar-hover)]")}>
        <Who account={a} size={28} gap={gap} />
        <Glyph name="chevrons-up-down" size={16} className="ml-2 flex-none text-[var(--q-icon)]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent data-testid="account-menu" side="top" align="start" sideOffset={4} width="auto" className="w-[max(var(--anchor-width),14rem)]">
        <div className="flex h-11 items-center px-1"><Who account={a} size={32} gap={8} /></div>
        <DropdownMenuSeparator />
        <DropdownMenuItem data-testid="am-settings" onClick={() => { c.store.open({ t: "settings", page: c.ui.narrow ? "index" : "general" }); close(); }}>{t("设置", "Settings")}</DropdownMenuItem>
        <DropdownMenuItem data-testid="am-account" onClick={() => { c.store.open({ t: "settings", page: "sync" }); close(); }}>{t("账号", "Account")}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem data-testid="am-sign-out" onClick={() => void out.signOut?.(false)}>{t("退出登录", "Sign Out")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The avatar and the name over the email (one line when they're the same, or there is no name):
 *  NavUser's `grid text-sm leading-tight`, the email in text-xs (sidebar.rs `account_who`). */
function Who({ account: a, size, gap }: { account: { name: string; email: string; picture?: string | null }; size: number; gap: number }) {
  const shown = a.name || a.email;
  return (
    <span className="flex min-w-0 flex-1 items-center" style={{ gap }}>
      <Avatar name={shown} src={a.picture ?? undefined} size={size} />
      <span className="flex min-w-0 flex-1 flex-col text-left leading-[18px]">
        <span className="truncate font-medium text-foreground">{shown}</span>
        {a.name && a.name !== a.email && <span className="truncate text-xs leading-4 text-muted-foreground">{a.email}</span>}
      </span>
    </span>
  );
}

export function FooterRow({ icon, label, onClick, testid, selected }: { icon: string; label: string; onClick(): void; testid?: string; selected?: boolean }) {
  return (
    <button data-testid={testid} onClick={onClick} className={cn("flex items-center pr-1 pl-1.5 text-left", ROW, selected ? "bg-[var(--q-sidebar-selected)] text-[var(--q-sidebar-text-on)]" : "text-[var(--q-sidebar-text)] hover:bg-[var(--q-sidebar-hover)]")}>
      <span className="mr-[9px] flex size-5 flex-none items-center justify-center"><Glyph name={icon} size={18} className="text-[var(--q-icon)]" /></span>
      <span className="min-w-0 flex-1 truncate text-[length:var(--ui-font)] leading-5">{label}</span>
    </button>
  );
}

function Skeleton() {
  return <div className="flex flex-col gap-px pt-1.5">{[70, 52, 60, 44, 66, 38].map((w, i) => <div key={i} className={cn("flex items-center gap-[9px] pl-1.5", ROW)}><span className="size-[18px] rounded bg-[var(--q-sidebar-hover)]" /><span className="h-3 animate-pulse rounded bg-[var(--q-sidebar-hover)]" style={{ width: `${w}%` }} /></div>)}</div>;
}

function Empty() {
  const c = useCtx();
  // local_folders.rs `empty_sidebar` (the web build's): what a note is, and 新建文件夹…, its name asked first
  return <div className="flex flex-col items-start gap-2 px-2 pt-4 text-[length:var(--ui-font)] text-[var(--q-text-caption)]" data-testid="sidebar-empty">
    {t("还没有打开任何文件夹。笔记就是文件夹里的文件。", "No folder is open yet. Your notes are the files in a folder.")}
    {c.backend.newRoot && <Button size="sm" variant="outline" data-testid="empty-open" onClick={() => askNewFolder(c)}>{t("新建文件夹…", "New Folder…")}</Button>}
  </div>;
}

/** 设置's own list, in the sidebar's place: 返回 at the top, the pages under 设置. */
function SettingsNav({ page, drawer }: { page: SettingsPage | "trash"; drawer: boolean }) {
  const c = useCtx();
  const back = () => { const tab = c.store.tab(); if (tab && c.store.canBack(tab)) c.store.back(); else if (c.store.roots[0]) c.store.open({ t: "folder", path: c.store.roots[0].path }); };
  return (
    <nav className="flex h-full min-h-0 flex-col select-none" data-testid="settings-nav">
      <div className="-mb-1 flex h-12 flex-none items-center justify-end gap-0.5 pr-[18px] pl-3">
        <Tip label={t("返回", "Back")}><Button variant="ghost" size="icon-sm" aria-label={t("返回", "Back")} data-testid="settings-back" onClick={back}><Glyph name="arrow-left" size={18} /></Button></Tip>
        <Tip label={t("收起侧栏", "Hide sidebar")}><Button variant="ghost" size="icon-sm" onClick={() => drawer ? c.ui.drawer(false) : c.store.setPrefs((p) => { p.sidebarOpen = false; })}><Glyph name={drawer ? "menu" : "sidebar"} size={18} /></Button></Tip>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-[14px]">
        <div className="flex h-[34px] items-center pt-1.5 pl-2 text-[length:var(--ui-font)] font-semibold text-[var(--q-sidebar-section)]">{t("设置", "Settings")}</div>
        {SETTINGS_PAGES(c).map((p) => <FooterRow key={p.id} icon={p.icon} label={p.title()} selected={page === p.id} testid={`settings-${p.id}`}
          onClick={() => { if (p.id === "trash") c.store.open({ t: "trash", root: c.store.roots[0]?.path ?? "" }, { replace: true }); else c.store.open({ t: "settings", page: p.id as SettingsPage }, { replace: true }); if (c.ui.narrow) c.ui.drawer(false); }} />)}
      </div>
    </nav>
  );
}
