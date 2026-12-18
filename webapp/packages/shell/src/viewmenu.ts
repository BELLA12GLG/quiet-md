// 显示's menu and the 排序 rows (folder_header.rs `view_menu`, `sort_rows`; folder_page.rs
// `folder_sort_sub`): 视图 (宫格, 列表, 表格), 列 under 列表, then 排序 — the global orders, 升序 / 降序,
// 文件夹优先 — and 仅此文件夹, the open folder's own sort, which the sidebar's folder rows offer as 排序.
import { createElement } from "react";
import { MasonryOptions } from "./masonry";
import { t } from "@quiet/ui/i18n";
import type { Path } from "@quiet/backend";
import type { ShellCtx } from "./ctx";
import type { MenuRow } from "./menus";
import { defaultDesc, SORT_KEYS, type FolderView, type ListCol, type SortKey } from "./prefs";
import { sortBy } from "./sort";
import { rootOf } from "./routes";

export function sortLabel(k: SortKey) {
  return { manual: t("手动排序", "Manual order"), title: t("标题", "Title"), created: t("创建时间", "Date Created"), modified: t("最近修改时间", "Date Modified"),
    visited: t("最近访问时间", "Last Opened"), kind: t("类型", "Kind") }[k];
}
export function colLabel(k: ListCol) { return { modified: t("修改时间", "Modified"), created: t("创建时间", "Created"), visited: t("最近访问", "Last Opened") }[k]; }
export const COLS: ListCol[] = ["modified", "created", "visited"];

/** Picking 手动排序 keeps the order showing now (`prepare_manual_order`): each folder's hand order is
 *  what the automatic one showed, so later edits don't reshuffle it. */
function toManual(c: ShellCtx) {
  const s = c.store;
  const parents = new Set<Path>(s.roots.map((r) => r.path));
  for (const e of s.byPath.values()) if (e.kind === "folder" || e.parent) parents.add(e.parent ?? e.path);
  const frozen: Record<string, string[]> = {};
  for (const p of parents) { const kids = s.sorted(p); if (kids.length > 1) frozen[p] = kids.map((e) => e.path); }
  s.setPrefs((x) => { Object.assign(x.order, frozen); x.pageSort.sort = "manual"; });
}

/** The global 排序: the orders (picking the one it has flips it), 升序 / 降序, 文件夹优先. */
export function globalSortRows(c: ShellCtx): MenuRow[] {
  const s = c.store, g = s.prefs.pageSort;
  const pick = (k: SortKey) => () => {
    if (k === "manual") { if (g.sort !== "manual") toManual(c); return; }
    s.setPrefs((x) => { x.pageSort.desc = x.pageSort.sort === k ? !x.pageSort.desc : defaultDesc(k); x.pageSort.sort = k; });
  };
  return [
    ...SORT_KEYS.map((k) => ({ label: sortLabel(k), checked: g.sort === k, run: pick(k), testid: `sort-${k}` })),
    ...(g.sort !== "manual" ? ["sep" as const,
      { label: t("升序", "Ascending"), checked: !g.desc, run: () => s.setPrefs((x) => { x.pageSort.desc = false; }), testid: "sort-asc" },
      { label: t("降序", "Descending"), checked: g.desc, run: () => s.setPrefs((x) => { x.pageSort.desc = true; }), testid: "sort-desc" }] : []),
    "sep",
    { label: t("文件夹优先", "Folders first"), checked: g.foldersFirst && g.sort !== "manual", disabled: g.sort === "manual", testid: "folders-first",
      run: () => s.setPrefs((x) => { x.pageSort.foldersFirst = !x.pageSort.foldersFirst; }) },
  ];
}

/** A folder's own sort: 跟随全局, the automatic orders, 升序 / 降序 once it has one. */
export function ownSortRows(c: ShellCtx, folder: Path): MenuRow[] {
  const s = c.store, own = s.folderPrefs(folder).own;
  const set = (o: typeof own) => s.setPrefs((x) => { x.folders[folder] = { ...x.folders[folder], own: o }; if (!o) delete x.folders[folder]!.own; });
  return [
    { label: t("跟随全局", "Follow global"), checked: !own, run: () => set(undefined), testid: "own-follow" },
    "sep",
    ...SORT_KEYS.filter((k): k is Exclude<SortKey, "manual"> => k !== "manual").map((k) => ({
      label: sortLabel(k), checked: own?.sort === k, testid: `own-${k}`,
      run: () => set({ sort: k, desc: own?.sort === k ? !own.desc : defaultDesc(k) }) })),
    ...(own ? ["sep" as const,
      { label: t("升序", "Ascending"), checked: !own.desc, run: () => set({ ...own, desc: false }), testid: "own-asc" },
      { label: t("降序", "Descending"), checked: own.desc, run: () => set({ ...own, desc: true }), testid: "own-desc" }] : []),
  ];
}

/** 排序 on a folder's page under a top-level folder (folder_header.rs `folder_sort_rows`, #732): the order its
 *  page shows checked (its own, else the nearest folder's above, else the global one); a pick gives it its
 *  own (the one it has flips it), 跟随上级排序 hands it back to the folder above; 手动排序 stays everyone's. */
export function folderSortRows(c: ShellCtx, folder: Path): MenuRow[] {
  const s = c.store, own = s.folderPrefs(folder).own, shown = s.orderOf(folder);
  const set = (o: typeof own) => s.setPrefs((x) => { x.folders[folder] = { ...x.folders[folder], own: o }; if (!o) delete x.folders[folder]!.own; });
  return [
    ...SORT_KEYS.map((k) => ({ label: sortLabel(k), checked: shown.sort === k, testid: `sort-${k}`,
      run: () => { if (k === "manual") return toManual(c); set({ sort: k, desc: shown.sort === k ? !shown.desc : defaultDesc(k) }); } })),
    "sep",
    { label: t("升序", "Ascending"), checked: !shown.desc, run: () => set({ sort: shown.sort as Exclude<SortKey, "manual">, desc: false }), testid: "sort-asc" },
    { label: t("降序", "Descending"), checked: shown.desc, run: () => set({ sort: shown.sort as Exclude<SortKey, "manual">, desc: true }), testid: "sort-desc" },
    "sep",
    { label: t("文件夹优先", "Folders first"), checked: s.prefs.pageSort.foldersFirst, testid: "folders-first", run: () => s.setPrefs((x) => { x.pageSort.foldersFirst = !x.pageSort.foldersFirst; }) },
    { label: t("跟随上级排序", "Same as the folder above"), checked: !own, testid: "sort-follow", run: () => set(undefined) },
  ];
}

/** 仅此文件夹 (显示) or 排序 (a folder row's menu): greyed under 手动排序, where no folder sorts on its own. */
export function ownSortRow(c: ShellCtx, folder: Path, label: string): MenuRow {
  return { label, icon: "sort-down", disabled: c.store.prefs.pageSort.sort === "manual", sub: ownSortRows(c, folder), testid: "own-sort" };
}

/** 显示: 视图, 列 (列表's), 瀑布流's 大小 and 间距, 排序, 仅此文件夹. A phone shows 宫格 and 列表 alone.
 *  `shown`: the view the page shows (a folder never set may open as 瀑布流, masonry/mod.rs AUTO). */
export function viewRows(c: ShellCtx, folder: Path, shown?: FolderView): MenuRow[] {
  const s = c.store, phone = c.ui.narrow;
  const view = shown ?? s.folderPrefs(folder).view ?? "card";
  const setView = (v: FolderView) => s.setPrefs((x) => { x.folders[folder] = { ...x.folders[folder], view: v }; });
  const hidden = s.prefs.pageSort.hiddenCols;
  return [
    { heading: t("视图", "View") },
    { label: t("宫格", "Grid"), icon: "view-grid", checked: view === "card", run: () => setView("card"), testid: "view-card" },
    { label: t("列表", "List"), icon: "view-list", checked: view === "list", run: () => setView("list"), testid: "view-list" },
    ...(!phone ? [{ label: t("表格", "Table"), icon: "table", checked: view === "table", run: () => setView("table"), testid: "view-table" }] : []),
    // the least used, last; picked, the menu stays and turns to its options (folder_header.rs view_menu)
    ...(!phone && c.backend.pictures ? [{ label: t("图片瀑布流", "Masonry"), icon: "view-masonry", checked: view === "masonry", keep: true, run: () => setView("masonry"), testid: "view-masonry" }] : []),
    ...(!phone && view === "masonry" ? ["sep" as const, { node: createElement(MasonryOptions, { folder }) }] : []),
    ...(!phone && view === "list" ? ["sep" as const, { heading: t("列", "Columns") }, ...COLS.map((k) => ({
      label: colLabel(k), checked: !hidden.includes(k), keep: true, testid: `col-${k}`,
      run: () => s.setPrefs((x) => { const h = x.pageSort.hiddenCols; x.pageSort.hiddenCols = h.includes(k) ? h.filter((y) => y !== k) : [...h, k]; }) }))] : []),
    "sep",
    { heading: t("排序", "Sort by") },
    // a folder under a top-level one sorts itself here (#732); the top-level folder's page sets the default
    ...(folder !== rootOf(folder) && s.prefs.pageSort.sort !== "manual" ? folderSortRows(c, folder)
      : [...globalSortRows(c), ownSortRow(c, folder, t("仅此文件夹", "This folder only"))]),
  ];
}

export { sortBy };
