// The shell's menus as data, drawn either as a DropdownMenu (hung on its trigger: "…", "+") or a
// ContextMenu (at the pointer: right-click, a long press): the same rows either way, two levels at
// most. The row menu (sidebar.rs `render_row_menu`), the 新建 menu (folders.rs `render_create_menu`).
import { ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger,
  DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger,
  DropdownMenuCheckboxItem, ContextMenuCheckboxItem, type MenuWidth } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import type { Path } from "@quiet/backend";
import { Glyph } from "./glyph";
import type { ShellCtx } from "./ctx";
import { askDelete, copyLink, fromCsv, link, download, duplicate, fromTemplate, make, pin, routeFor, saveTemplate, templatesFolder, templatesOf, KIND_GLYPH, type Make } from "./actions";
import { rootOf } from "./routes";
import { importFiles, importFolder } from "./transfer";
import { useState } from "react";
import { useCtx } from "./ctx";

export type MenuRow =
  | { label: string; icon?: string; run?: () => void; shortcut?: string; destructive?: boolean; disabled?: boolean; checked?: boolean; sub?: MenuRow[]; subWidth?: MenuWidth }
  | "sep";

export function MenuRows({ rows, kind, width = "sm", align = "start", side }: { rows: MenuRow[]; kind: "dropdown" | "context"; width?: MenuWidth; align?: "start" | "end" | "center"; side?: "top" | "bottom" | "left" | "right" }) {
  const D = kind === "dropdown";
  const Content = D ? DropdownMenuContent : ContextMenuContent;
  const body = rows.map((r, i) => <Row key={i} r={r} D={D} />);
  return D ? <DropdownMenuContent width={width} align={align} side={side}>{body}</DropdownMenuContent> : <Content width={width}>{body}</Content>;
}

/** A phone's submenu: no room beside its menu on either side, so it opens in place, its rows
 *  below its own, indented (the row says which way with its chevron). */
function InlineSub({ r, D, icon }: { r: Extract<MenuRow, { label: string }>; D: boolean; icon?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const I = D ? DropdownMenuItem : ContextMenuItem;
  return <>
    <I icon={icon} disabled={r.disabled} aria-expanded={open} data-testid="menu-inline-sub" onSelect={(e) => { e.preventDefault(); setOpen((o) => !o); }}>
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
  const icon = r.icon ? <Glyph name={r.icon} /> : undefined;
  if (r.sub && narrow) return <InlineSub r={r as Extract<MenuRow, { label: string }>} D={D} icon={icon} />;
  if (r.sub) {
    const Sub = D ? DropdownMenuSub : ContextMenuSub, Trig = D ? DropdownMenuSubTrigger : ContextMenuSubTrigger, Cont = D ? DropdownMenuSubContent : ContextMenuSubContent;
    return <Sub><Trig icon={icon} label={r.label} disabled={r.disabled} /><Cont width={r.subWidth ?? "sm"}>{r.sub.map((s, i) => <Row key={i} r={s} D={D} />)}</Cont></Sub>;
  }
  if (r.checked !== undefined) {
    const C = D ? DropdownMenuCheckboxItem : ContextMenuCheckboxItem;
    return <C icon={icon} label={r.label} checked={r.checked} disabled={r.disabled} onSelect={() => r.run?.()} />;
  }
  const I = D ? DropdownMenuItem : ContextMenuItem;
  return <I icon={icon} label={r.label} shortcut={r.shortcut} disabled={r.disabled} variant={r.destructive ? "destructive" : "default"} onSelect={() => r.run?.()} />;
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
    // 导入's submenu (transfer.rs `import_list`, into the same place): 从其他应用导入… needs the disk
    { label: t("导入", "Import"), icon: "import", subWidth: "md", sub: [
      { label: t("导入 Markdown 文件…", "Import Markdown Files…"), icon: "doc-md", run: () => void importFiles(c, parent, "md") },
      { label: t("导入文件夹…", "Import Folder…"), icon: "folder", run: () => void importFolder(c, parent) },
      { label: t("导入 DocxXML…", "Import DocxXML…"), icon: "doc", run: () => void importFiles(c, parent, "xml") },
      ...(c.backend.tableFile ? [{ label: t("从 CSV 新建数据库…", "New Database from CSV…"), icon: "table-import", run: () => void fromCsv(c, parent) }] : []),
    ] },
  ];
}

/** A row's (or a card's) menu: the folder's or the page's. */
export function rowRows(c: ShellCtx, path: Path): MenuRow[] {
  const e = c.store.entry(path);
  if (!e) return [];
  const folder = e.kind === "folder" && !e.note;
  const route = routeFor(e);
  const sortRows: MenuRow[] = (["manual", "modified", "created", "title"] as const).map((k) => ({
    label: { manual: t("手动排序", "Manual"), modified: t("修改时间", "Date Modified"), created: t("创建时间", "Date Created"), title: t("名称", "Name") }[k],
    checked: c.store.folderPrefs(path).sort === k,
    run: () => c.store.setPrefs((p) => { p.folders[path] = { ...c.store.folderPrefs(path), sort: k }; }),
  }));
  // the desktop's order (sidebar.rs `render_row_menu`); 在访达中显示 / 复制路径 / 复制相对路径 are 复制链接 here
  const open: MenuRow[] = [
    { label: t("在新标签页中打开", "Open in New Tab"), icon: "plus", run: () => c.store.open(route, { newTab: true }) },
    { label: t("在右侧打开", "Open to the Side"), icon: "page-width", run: () => c.store.open(route, { side: "right" }) },
    { label: t("在新窗口中打开", "Open in New Window"), icon: "copy", run: () => window.open(link(c, route), "_blank") },
  ];
  const tail: MenuRow[] = [
    { label: t("复制链接", "Copy Link"), icon: "link", run: () => void copyLink(c, route) },
    { label: e.pinned ? t("从“置顶”移除", "Remove from Pinned") : t("添加到“置顶”", "Add to Pinned"), icon: e.pinned ? "pin-off" : "pin", run: () => void pin(c, path, !e.pinned) },
  ];
  const del: MenuRow = { label: t("删除", "Delete"), icon: "bin", destructive: true, run: () => askDelete(c, [path]) };
  const renameRow: MenuRow = { label: t("重命名", "Rename"), icon: "pen-line", run: () => c.ui.rename(path) };
  const dup: MenuRow = { label: t("创建副本", "Duplicate"), icon: "copy", run: () => void duplicate(c, path) };
  const tpl: MenuRow = { label: t("存为模板", "Save as Template"), icon: "template", run: () => void saveTemplate(c, path) };
  const moveRow: MenuRow = { label: t("移动到", "Move To"), icon: "folder-input", run: () => c.ui.moveTo([path]) };
  if (folder) return [
    { label: t("新建文档", "New Document"), icon: "doc", run: () => void make(c, "doc", path) },
    { label: t("新建文件夹", "New Folder"), icon: "folder", run: () => void make(c, "folder", path) },
    ...open,
    { label: t("查看评论", "View Comments"), icon: "comment", run: () => c.store.open({ t: "comments", root: rootOf(path) }) },
    renameRow, dup, tpl, moveRow,
    { label: t("排序", "Sort"), icon: "sort-down", sub: sortRows },
    ...tail, del,
  ];
  return [
    { label: t("新建子文档", "New child page"), icon: "doc", run: () => void make(c, "doc", path) },
    ...open, dup, ...(e.kind === "doc" || e.kind === "md" ? [tpl] : []), moveRow, ...tail,
    { label: t("下载", "Download"), icon: "export", run: () => void download(c, path) },
    renameRow, del,
  ];
}
