// The shell's menus as data, drawn either as a DropdownMenu (hung on its trigger: "…", "+") or a
// ContextMenu (at the pointer: right-click, a long press): the same rows either way, two levels at
// most. The row menu (sidebar.rs `render_row_menu`), the 新建 menu (folders.rs `render_create_menu`).
import { ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger,
  DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger,
  DropdownMenuCheckboxItem, ContextMenuCheckboxItem, DropdownMenuLabel, ContextMenuLabel, type MenuWidth } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import type { Path } from "@quiet/backend";
import { Glyph } from "./glyph";
import type { ShellCtx } from "./ctx";
import { askConvert, askDelete, canSaveTemplate, copyLink, fromCsv, download, duplicate, folderPin, fromTemplate, make, pin, routeFor, saveTemplate, takesChildren, templatesFolder, templatesOf, KIND_GLYPH, type Make } from "./actions";
import { rootOf } from "./routes";
import { importFiles, importFolder, importSiyuan } from "./transfer";
import { ownSortRow } from "./viewmenu";
import { useState } from "react";
import { useCtx } from "./ctx";

/** `keep`: picking it leaves the menu open (列's columns, as the desktop's). */
type Row = { label: string; description?: string; icon?: string; run?: () => void; shortcut?: string; destructive?: boolean; disabled?: boolean; checked?: boolean; keep?: boolean; sub?: MenuRow[]; subWidth?: MenuWidth; testid?: string };
export type MenuRow =
  | Row
  | "sep"
  /** A heading over the rows after it (`MenuLabel`: 显示's 视图, 列, 排序). */
  | { heading: string }
  /** A panel of its own among the rows (页面设置's width cards, docmenu.rs width_panel). */
  | { node: React.ReactNode };

export function MenuRows({ rows, kind, width = "sm", align = "start", side }: { rows: MenuRow[]; kind: "dropdown" | "context"; width?: MenuWidth; align?: "start" | "end" | "center"; side?: "top" | "bottom" | "left" | "right" }) {
  const D = kind === "dropdown";
  const Content = D ? DropdownMenuContent : ContextMenuContent;
  const body = rows.map((r, i) => <Row key={i} r={r} D={D} />);
  return D ? <DropdownMenuContent width={width} align={align} side={side} finalFocus={keepField}>{body}</DropdownMenuContent> : <Content width={width} finalFocus={keepField}>{body}</Content>;
}

/** A row that put the caret in a field (新建文件夹's name, 重命名) keeps it there: the menu, closing
 *  after it, would hand the focus back to its trigger and the field, blurred, would take its first name. */
const keepField = () => !document.activeElement?.matches("input:not([type=file]), textarea, [contenteditable=true]");

/** A phone's submenu: no room beside its menu on either side, so it opens in place, its rows
 *  below its own, indented (the row says which way with its chevron). */
function InlineSub({ r, D, icon }: { r: Row; D: boolean; icon?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const I = D ? DropdownMenuItem : ContextMenuItem;
  return <>
    <I icon={icon} disabled={r.disabled} aria-expanded={open} data-testid="menu-inline-sub" closeOnClick={false} onClick={() => setOpen((o) => !o)}>
      <span className="min-w-0 flex-1 truncate">{r.label}</span>
      <Glyph name={open ? "chevron-down" : "chevron-right"} size={12} className="ml-auto flex-none text-[var(--q-icon)]" />
    </I>
    {open && <div className="pl-6">{r.sub!.map((s, i) => <Row key={i} r={s} D={D} />)}</div>}
  </>;
}

function Row({ r, D }: { r: MenuRow; D: boolean }) {
  // a phone (the layout's breakpoint; the context reaches the menu through its portal)
  const narrow = useCtx().ui.narrow;
  if (r === "sep") return D ? <DropdownMenuSeparator /> : <ContextMenuSeparator />;
  if ("node" in r) return <>{r.node}</>;
  if ("heading" in r) return D ? <DropdownMenuLabel>{r.heading}</DropdownMenuLabel> : <ContextMenuLabel>{r.heading}</ContextMenuLabel>;
  const icon = r.icon ? <Glyph name={r.icon} /> : undefined;
  if (r.sub && narrow) return <InlineSub r={r} D={D} icon={icon} />;
  if (r.sub) {
    const Sub = D ? DropdownMenuSub : ContextMenuSub, Trig = D ? DropdownMenuSubTrigger : ContextMenuSubTrigger, Cont = D ? DropdownMenuSubContent : ContextMenuSubContent;
    return <Sub><Trig icon={icon} label={r.label} disabled={r.disabled} data-testid={r.testid} /><Cont width={r.subWidth ?? "sm"}>{r.sub.map((s, i) => <Row key={i} r={s} D={D} />)}</Cont></Sub>;
  }
  if (r.checked !== undefined) {
    const C = D ? DropdownMenuCheckboxItem : ContextMenuCheckboxItem;
    return <C icon={icon} label={r.label} checked={r.checked} shortcut={r.shortcut} disabled={r.disabled} data-testid={r.testid} closeOnClick={!r.keep} onClick={() => r.run?.()} />;
  }
  const I = D ? DropdownMenuItem : ContextMenuItem;
  return <I icon={icon} label={r.label} description={r.description} shortcut={r.shortcut} disabled={r.disabled} data-testid={r.testid} variant={r.destructive ? "destructive" : "default"} closeOnClick={!r.keep} onClick={() => r.run?.()} />;
}

/** The kinds the 新建 menu makes, in order (数据库 above 画板, the maintainer 2026-11-25). */
export const MAKES: { kind: Make; icon: string; label: () => string }[] = [
  { kind: "doc", icon: "doc", label: () => t("文档", "Document") },
  { kind: "md", icon: "doc-md", label: () => "Markdown" },
  { kind: "table", icon: "doc-table", label: () => t("数据库", "Database") },
  { kind: "board", icon: "whiteboard", label: () => t("画板", "Board") },
  { kind: "folder", icon: "folder", label: () => t("文件夹", "Folder") },
];

/** 新建 in `parent`: the kinds, 从模板新建 and (from a page's header) 新标签页 first. */
export function createRows(c: ShellCtx, parent: Path, opts: { newTab?: boolean } = {}): MenuRow[] {
  const tpl = templatesOf(c, rootOf(parent));
  const folder = templatesFolder(c, rootOf(parent));
  const openFolder = { label: t("打开模板文件夹", "Open Templates Folder"), icon: "folder", run: () => folder ? c.store.open({ t: "folder", path: folder.path }) : c.store.open({ t: "templates" }) };
  return [
    ...(opts.newTab ? [{ label: t("新标签页", "New Tab"), icon: "plus", run: () => c.store.newTab() }, "sep" as const] : []),
    ...MAKES.map((m) => ({ label: m.label(), icon: m.icon, run: () => void make(c, m.kind, parent) })),
    "sep",
    { label: t("从模板新建", "From Template"), icon: "template", subWidth: "md", sub: tpl.length
      ? [...tpl.map((x) => ({ label: x.title || t("未命名", "Untitled"), icon: KIND_GLYPH[x.kind], run: () => void fromTemplate(c, x.path, parent) })), "sep" as const, openFolder]
      : [{ ...openFolder, label: t("还没有模板，先把文档存为模板", "No templates yet"), disabled: true }] },
    // 导入's submenu (transfer.rs `import_list`, into the same place)
    { label: t("导入", "Import"), icon: "import", subWidth: "md", sub: [
      { label: t("导入 Markdown 文件…", "Import Markdown Files…"), icon: "doc-md", run: () => void importFiles(c, parent, "md") },
      { label: t("导入文件夹…", "Import Folder…"), icon: "folder", run: () => void importFolder(c, parent) },
      // where 从其他应用导入… is: the web can't look for apps on the disk, so of its sources (import_sources.rs) 思源笔记's
      // .sy.zip, picked (Obsidian, Typora: 导入文件夹…)
      ...(c.backend.importSiyuan ? [{ label: t("导入思源笔记…", "Import from SiYuan…"), icon: "folder", run: () => void importSiyuan(c, parent) }] : []),
      { label: t("导入 DocxXML…", "Import DocxXML…"), icon: "doc", run: () => void importFiles(c, parent, "xml") },
      ...(c.backend.tableFile ? [{ label: t("从 CSV 新建数据库…", "New Database from CSV…"), icon: "table-import", run: () => void fromCsv(c, parent) }] : []),
    ] },
  ];
}

/** A row's (or a card's) menu: the folder's or the page's, in the desktop's order (sidebar.rs
 *  `render_row_menu`, folders.rs `folder_row_menu`). `dots`: from a "…" — a folder's leaves 新建 to its
 *  "+"; `page`: its own page's "…", where 显示 › 仅此文件夹 is its 排序. No 在新窗口中打开 (one window on
 *  the web), 在访达中显示 or the file paths; 复制链接 is the web's own. */
export function rowRows(c: ShellCtx, path: Path, opts: { dots?: boolean; page?: boolean } = {}): MenuRow[] {
  const e = c.store.entry(path);
  if (!e) return [];
  const folder = e.kind === "folder" && !e.note;
  const route = routeFor(e);
  const open: MenuRow[] = [
    { label: t("在新标签页中打开", "Open in New Tab"), icon: "plus", run: () => c.store.open(route, { newTab: true }) },
    { label: t("在右侧打开", "Open to the Side"), icon: "page-width", run: () => c.store.open(route, { side: "right" }) },
  ];
  const pinRow: MenuRow = { label: e.pinned ? t("从“置顶”移除", "Remove from Pinned") : t("添加到“置顶”", "Add to Pinned"), icon: e.pinned ? "pin-off" : "pin", run: () => void pin(c, path, !e.pinned) };
  const linkRow: MenuRow = { label: t("复制链接", "Copy Link"), icon: "link", run: () => void copyLink(c, route) };
  const del: MenuRow = { label: t("删除", "Delete"), icon: "bin", destructive: true, run: () => askDelete(c, [path]) };
  const renameRow: MenuRow = { label: t("重命名", "Rename"), icon: "pen-line", run: () => c.ui.rename(path) };
  const dup: MenuRow = { label: t("创建副本", "Duplicate"), icon: "copy", run: () => void duplicate(c, path) };
  const tpl: MenuRow = { label: t("存为模板", "Save as Template"), icon: "template", run: () => void saveTemplate(c, path) };
  const moveRow: MenuRow = { label: t("移动到", "Move To"), icon: "folder-input", run: () => c.ui.moveTo([path]) };
  if (folder) return [
    ...(!opts.dots && !opts.page ? [
      { label: t("新建文档", "New Document"), icon: "doc", run: () => void make(c, c.store.prefs.quickNew === "md" ? "md" : "doc", path) },
      { label: t("新建文件夹", "New Folder"), icon: "folder", run: () => void make(c, "folder", path) }] : []),
    ...open,
    { label: t("查看评论", "View Comments"), icon: "comment", run: () => c.store.open({ t: "comments", root: rootOf(path) }) },
    renameRow, dup, ...(canSaveTemplate(c, path) ? [tpl] : []), moveRow,
    ...(!opts.page ? [ownSortRow(c, path, t("排序", "Sort"))] : []),
    linkRow, pinRow, del,
  ];
  return [
    // 新建子文档 only where a page can go under it (tree.rs `takes_children`)
    ...(takesChildren(c, path) ? [{ label: t("新建子文档", "New child page"), icon: "plus", run: () => void make(c, "doc", path) }] : []),
    // 存为模板 on any row, 画板 and 数据库 too (sidebar.rs 1060, templates.rs `can_save_as_template`)
    ...open, dup, ...(canSaveTemplate(c, path) ? [tpl] : []), moveRow, linkRow, pinRow,
    // 在文件夹内置顶 (sidebar.rs rm-folder-pin, #735): first in its own folder, apart from 置顶; not at the top level
    ...(c.backend.setFolderPinned && e.parent ? [{ label: e.folderPinned ? t("取消在文件夹内置顶", "Unpin in Folder") : t("在文件夹内置顶", "Pin in Folder"), icon: e.folderPinned ? "pin-off" : "pin", testid: "rm-folder-pin", run: () => void folderPin(c, path, !e.folderPinned) }] : []),
    "sep",
    // 下载 › (sidebar.rs rm-download): the web's one way is Markdown, through 导出 Markdown's dialog; a 画板 or
    // a 数据库, which has no Markdown, its file as it is
    e.kind === "doc" || e.kind === "md"
      ? { label: t("下载", "Download"), icon: "export", testid: "rm-download", sub: [{ label: "Markdown", testid: "rm-md", run: () => c.ui.exportMd(path) }] }
      : { label: t("下载", "Download"), icon: "export", run: () => void download(c, path) },
    // sidebar.rs: documents only, not a 画板, a 数据表, a folder's 正文 or a page that can't be written
    ...(c.backend.convert && (e.kind === "doc" || e.kind === "md") && !c.store.isNote(e) && !c.store.root(path)?.locked && !/\.html?$/i.test(e.file ?? "") ? [e.kind === "md"
      ? { label: t("转换为 Quiet 文档", "Convert to Quiet Document"), icon: "doc", run: () => void askConvert(c, path, false) }
      : { label: t("转换为 Markdown", "Convert to Markdown"), icon: "doc-md", run: () => void askConvert(c, path, true) }] : []),
    renameRow,
    "sep",
    del,
  ];
}
