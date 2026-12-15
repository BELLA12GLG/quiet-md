// A 数据表 shown (src/table/mod.rs `TableView`): a file is one table with one view, so the chrome is
// one line. Full page: 添加记录 on the left; 撤销 重做 | 字段配置 筛选 分组 排序 行高 填色 | 搜索, 「…」
// (导出为 CSV, 复制为 Markdown 表格) and, for a page's table opened full, 退出全屏 on the right. In a page:
// the table's mark and name, the tools as icons while the pointer is over it, and 全屏. 记录详情 opens
// beside the grid (a sheet on a phone).
import * as React from "react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Input, Popover, PopoverContent, PopoverTrigger, Tip, toast } from "@quiet/ui";
import {
  ArrowRedoIcon, ArrowUndoIcon, BinIcon, ChevronDownIcon, CopyIcon, DocTableIcon, EllipsisIcon, ExportIcon, ListIcon, MaximizeIcon, PaletteIcon, PlusIcon, SearchIcon,
  SortDownIcon, TextSearchIcon, ViewSettingsIcon, XIcon, ListTreeIcon,
} from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import { tableMeta } from "./engine";
import { FieldForm } from "./fieldform";
import { Grid, type Found } from "./grid";
import { Panel, type PanelKind } from "./panels";
import { RecordPanel } from "./record";
import type { TableFile } from "./store";
import type { Id, View } from "./types";

export interface TableViewProps {
  file: TableFile;
  /** A page's block (`inline`) or the file full page. */
  mode: "page" | "inline";
  /** Which table and view (a block's `table` / `view`); the first of each otherwise. */
  table?: Id | null; view?: Id | null;
  /** …or by name, as a page's \<datatable\> names them (`table`, `view`). */
  tableName?: string | null; viewName?: string | null;
  /** The name in a block's header (the file's name). */
  name?: string;
  readOnly?: boolean;
  /** 全屏 (a block), 退出全屏 (a block's table opened full). */
  onExpand?: () => void; onCollapse?: () => void;
  className?: string;
}

export function useFile(file: TableFile) {
  return React.useSyncExternalStore(React.useCallback(l => file.subscribe(l), [file]), () => file.version);
}

/** The width under which the view is a phone's (记录详情 a sheet, the bar's tools as icons). */
const PHONE = 640;

export function TableView(p: TableViewProps) {
  const { file } = p;
  const version = useFile(file);
  const meta = tableMeta();
  const root = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(1200);
  React.useLayoutEffect(() => { const el = root.current; if (!el) return; const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); setWidth(el.clientWidth); return () => ro.disconnect() }, []);
  const phone = width < PHONE;
  const info = file.info;
  const tb = info?.tables.find(x => x.id === p.table) ?? info?.tables.find(x => x.name === p.tableName) ?? info?.tables[0];
  const v = tb?.views.find(x => x.id === p.view) ?? tb?.views.find(x => x.name === p.viewName) ?? tb?.views[0];
  const session = file.session;
  const shown = React.useMemo(() => session && tb && v ? session.view(tb.id, v.id) : null, [session, tb?.id, v?.id, version]);
  const [panel, setPanel] = React.useState<PanelKind | null>(null);
  const [record, setRecord] = React.useState<Id | null>(null);
  const [added, setAdded] = React.useState<{ id: Id; n: number } | null>(null);
  const [form, setForm] = React.useState<null | { field: Id | null; at?: number; anchor: { x: number; y: number } }>(null);
  const [find, setFind] = React.useState<null | { q: string; at: number }>(null);
  const [checked, setChecked] = React.useState<Id[]>([]);
  const [hover, setHover] = React.useState(false);
  const readOnly = !!p.readOnly || file.readOnly;
  const found: Found | null = React.useMemo(() => {
    if (!find || !find.q.trim() || !session || !tb || !v) return null;
    return { cells: session.find(tb.id, v.id, find.q), current: find.at };
  }, [find, session, tb?.id, v?.id, version]);

  if (file.error && !session) return <div className="qt-root flex h-40 items-center justify-center text-sm text-muted-foreground" ref={root}>{file.error}</div>;
  if (!session || !tb || !v || !shown) return <div className="qt-root flex h-40 items-center justify-center text-sm text-muted-foreground" ref={root} data-testid="table-loading">{t("正在读取…", "Loading…")}</div>;

  const exec = (a: Parameters<TableFile["exec"]>[0]) => readOnly && !["undo", "redo"].includes(a.op) ? { changed: false } : file.exec(a);
  const setView = (nv: View) => exec({ op: "setView", t: tb.id, view: nv });
  const o = v.opts;
  const counts: Record<PanelKind, number> = { fields: o.hidden.filter(id => tb.fields.some(f => f.id === id)).length, filter: o.filter.conds.length, group: o.groups.length, sort: o.sorts.length, height: 0, color: o.colors.length };
  const tools: [PanelKind, React.ComponentType<{ className?: string }>, string, string][] = [
    ["fields", ViewSettingsIcon, "字段配置", "Fields"], ["filter", TextSearchIcon, "筛选", "Filter"], ["group", ListTreeIcon, "分组", "Group"],
    ["sort", SortDownIcon, "排序", "Sort"], ["height", ListIcon, "行高", "Row height"], ["color", PaletteIcon, "填色", "Colour"],
  ];
  const named = p.mode === "page" && width >= 1100;
  const openForm = (field: Id | null, at?: number) => {
    const el = field !== null ? root.current?.querySelector(`[data-testid="th-${CSS.escape(tb.fields.find(f => f.id === field)?.name ?? "")}"]`) : root.current?.querySelector('[data-testid="add-field"]');
    const r = el?.getBoundingClientRect();
    setPanel(null);
    setForm({ field, at, anchor: r ? { x: r.left, y: r.bottom } : { x: 80, y: 120 } });
  };
  const toolButtons = (
    <div className="flex items-center gap-1">
      {tools.map(([k, I, zh, en]) => {
        const n = counts[k], label = t(zh, en);
        const btn = named
          ? <Button variant="ghost" size="sm" selected={n > 0} data-testid={`tool-${k}`}><I />{n > 0 ? `${label} ${n}` : label}</Button>
          : <Button variant="ghost" size="icon-sm" selected={n > 0} aria-label={label} data-testid={`tool-${k}`}><I /></Button>;
        return (
          <Popover key={k} open={panel === k} onOpenChange={on => setPanel(on ? k : null)}>
            {named ? <PopoverTrigger asChild>{btn}</PopoverTrigger> : <Tip label={label}><PopoverTrigger asChild>{btn}</PopoverTrigger></Tip>}
            <PopoverContent align="end" className="w-auto max-h-[calc(100vh-80px)] overflow-auto" onCloseAutoFocus={e => e.preventDefault()}>
              <Panel kind={k} table={tb} view={v} meta={meta} setView={setView} onAddField={() => openForm(null)}
                groupKeys={shown.rows.flatMap(r => "g" in r ? [r.g.key] : [])} />
            </PopoverContent>
          </Popover>
        );
      })}
    </div>
  );
  const divider = <div className="mx-1 h-4 w-px shrink-0 bg-border" />;
  const exportCsv = () => {
    const csv = session.csv(tb.id, v.id, ",");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${p.name ?? tb.name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copyMarkdown = () => {
    const rows = session.csv(tb.id, v.id, "\t").split("\n").filter(Boolean).map(l => l.split("\t").map(c => c.replace(/\|/g, "\\|")));
    const md = rows.map((r, i) => `| ${r.join(" | ")} |` + (i === 0 ? `\n| ${r.map(() => "---").join(" | ")} |` : "")).join("\n");
    void navigator.clipboard.writeText(md).then(() => toast(t("已复制", "Copied")));
  };
  const more = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={t("更多", "More")} data-testid="table-more"><EllipsisIcon /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {phone && !readOnly && <>
          <DropdownMenuItem icon={<ArrowUndoIcon />} label={t("撤销", "Undo")} disabled={!info?.canUndo} onSelect={() => exec({ op: "undo" })} />
          <DropdownMenuItem icon={<ArrowRedoIcon />} label={t("重做", "Redo")} disabled={!info?.canRedo} onSelect={() => exec({ op: "redo" })} />
          <DropdownMenuSeparator />
        </>}
        <DropdownMenuItem icon={<ExportIcon />} label={t("导出为 CSV", "Export as CSV")} onSelect={exportCsv} />
        <DropdownMenuItem icon={<CopyIcon />} label={t("复制为 Markdown 表格", "Copy as Markdown table")} onSelect={copyMarkdown} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const findBox = find && (
    <div className="flex items-center gap-1" data-testid="find-bar">
      <Input size="sm" autoFocus className="w-48" value={find.q} placeholder={t("搜索", "Search")} onChange={e => setFind({ q: e.target.value, at: 0 })}
        onKeyDown={e => {
          const n = found?.cells.length ?? 0;
          if (e.key === "Enter" && n) { e.preventDefault(); setFind({ ...find, at: (find.at + (e.shiftKey ? n - 1 : 1)) % n }) }
          else if (e.key === "Escape") { e.preventDefault(); setFind(null) }
        }} />
      <span className="w-12 text-center text-xs text-muted-foreground tabular-nums">{!find.q ? "" : found?.cells.length ? `${find.at + 1}/${found.cells.length}` : t("无结果", "No results")}</span>
      <Button variant="ghost" size="icon-sm" aria-label={t("上一个", "Previous")} onClick={() => { const n = found?.cells.length ?? 0; if (n) setFind({ ...find, at: (find.at + n - 1) % n }) }}><ChevronDownIcon className="rotate-180" /></Button>
      <Button variant="ghost" size="icon-sm" aria-label={t("下一个", "Next")} onClick={() => { const n = found?.cells.length ?? 0; if (n) setFind({ ...find, at: (find.at + 1) % n }) }}><ChevronDownIcon /></Button>
      <Button variant="ghost" size="icon-sm" aria-label={t("关闭", "Close")} onClick={() => setFind(null)}><XIcon /></Button>
    </div>
  );
  const selectionBar = checked.length > 0 && !readOnly && (
    <div className="flex items-center gap-1 text-sm" data-testid="selection-bar">
      <span className="px-2">{t("已选 {n} 条记录", "{n|one:# record selected|other:# records selected}", { n: checked.length })}</span>
      <Button variant="ghost" size="sm" onClick={() => exec({ op: "duplicateRecords", t: tb.id, ids: checked })}><CopyIcon />{t("创建副本", "Duplicate")}</Button>
      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => { exec({ op: "removeRecords", t: tb.id, ids: checked }); setChecked([]) }}><BinIcon />{t("删除", "Delete")}</Button>
    </div>
  );

  const bar = p.mode === "page" ? (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3" style={{ height: 44 }} data-testid="table-bar">
      {selectionBar || (!readOnly ? <Button variant="ghost" size={phone ? "icon-sm" : "sm"} aria-label={t("添加记录", "Add record")} data-testid="add-record" onClick={() => addAtEnd()}><PlusIcon />{!phone && t("添加记录", "Add record")}</Button> : <span />)}
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
        {!readOnly && !phone && <><Tip label={t("撤销", "Undo")} shortcut="⌘Z"><Button variant="ghost" size="icon-sm" disabled={!info?.canUndo} aria-label={t("撤销", "Undo")} onClick={() => exec({ op: "undo" })}><ArrowUndoIcon /></Button></Tip>
          <Tip label={t("重做", "Redo")} shortcut="⇧⌘Z"><Button variant="ghost" size="icon-sm" disabled={!info?.canRedo} aria-label={t("重做", "Redo")} onClick={() => exec({ op: "redo" })}><ArrowRedoIcon /></Button></Tip>{divider}</>}
        {!find && toolButtons}
        {divider}
        {findBox || <Tip label={t("搜索", "Search")} shortcut="⌘F"><Button variant="ghost" size="icon-sm" aria-label={t("搜索", "Search")} data-testid="find" onClick={() => setFind({ q: "", at: 0 })}><SearchIcon /></Button></Tip>}
        {more}
        {p.onCollapse && <Tip label={t("退出全屏", "Exit full screen")}><Button variant="ghost" size="icon-sm" aria-label={t("退出全屏", "Exit full screen")} onClick={p.onCollapse}><XIcon /></Button></Tip>}
      </div>
    </div>
  ) : (
    <div className="flex shrink-0 items-center justify-between" style={{ height: 40 }} data-testid="table-inline-head">
      <div className="flex min-w-0 items-center gap-1.5 px-1">
        <DocTableIcon className="size-4 shrink-0" />
        <span className="max-w-[260px] truncate font-medium">{p.name ?? tb.name}</span>
      </div>
      <div className="relative flex shrink-0 items-center gap-1">
        <div className="flex items-center gap-1" style={{ visibility: hover || panel || find || phone ? "visible" : "hidden" }}>
          {/* on a phone the block keeps its name: the tools are full screen's */}
          {findBox || (!phone && <>{toolButtons}{divider}</>)}
          {!find && <Tip label={t("搜索", "Search")}><Button variant="ghost" size="icon-sm" aria-label={t("搜索", "Search")} onClick={() => setFind({ q: "", at: 0 })}><SearchIcon /></Button></Tip>}
          {p.onExpand && <Tip label={t("全屏", "Full screen")}><Button variant="ghost" size="icon-sm" aria-label={t("全屏", "Full screen")} data-testid="table-expand" onClick={p.onExpand}><MaximizeIcon /></Button></Tip>}
        </div>
        {!hover && !panel && !phone && (o.filter.conds.length > 0 || o.sorts.length > 0 || o.groups.length > 0) && <span className="absolute right-1 top-[11px] size-1.5 rounded-full bg-foreground" />}
      </div>
    </div>
  );
  function addAtEnd() {
    const r = exec({ op: "addRecords", t: tb!.id, v: v!.id, n: 1 });
    const id = r.ids?.[0];
    if (id !== undefined) setAdded(a => ({ id, n: (a?.n ?? 0) + 1 }));
  }

  return (
    <div ref={root} className={"qt-root flex min-w-0 flex-col " + (p.mode === "page" ? "h-full" : "") + (p.className ? " " + p.className : "")} data-testid={p.mode === "page" ? "table-page" : "table-inline"}
      onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}
      onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") { e.preventDefault(); setFind(f => f ?? { q: "", at: 0 }) } }}>
      {bar}
      <div className={"flex min-h-0 " + (p.mode === "page" ? "flex-1" : "") + (p.mode === "inline" ? " overflow-hidden rounded-md border border-border" : "")}>
        <div className="min-w-0 flex-1">
          <Grid session={session} table={tb} view={v} shown={shown} meta={meta} version={version} readOnly={readOnly}
            inline={p.mode === "inline"} maxBodyHeight={1120} found={found} exec={exec} setView={setView}
            onOpenRecord={setRecord} onEditField={openForm} onFind={() => setFind(f => f ?? { q: "", at: 0 })} onSelection={setChecked} added={added} />
        </div>
        {record !== null && !phone && p.mode === "page" && <RecordPanel session={session} table={tb} view={v} meta={meta} records={shown.records} rec={record} version={version} readOnly={readOnly} phone={false} exec={exec} onGo={setRecord} onClose={() => setRecord(null)} />}
      </div>
      {record !== null && (phone || p.mode === "inline") && <>
        <div className="fixed inset-0 z-30 bg-black/20" onClick={() => setRecord(null)} />
        {phone ? <RecordPanel session={session} table={tb} view={v} meta={meta} records={shown.records} rec={record} version={version} readOnly={readOnly} phone exec={exec} onGo={setRecord} onClose={() => setRecord(null)} />
          : <div className="fixed inset-y-0 right-0 z-40 shadow-[var(--shadow-sheet)]"><RecordPanel session={session} table={tb} view={v} meta={meta} records={shown.records} rec={record} version={version} readOnly={readOnly} phone={false} exec={exec} onGo={setRecord} onClose={() => setRecord(null)} /></div>}
      </>}
      {form && <FieldForm table={tb} view={v} meta={meta} session={session} field={tb.fields.find(f => f.id === form.field) ?? null} at={form.at} anchor={form.anchor}
        exec={exec} setView={setView} onClose={() => setForm(null)} />}
    </div>
  );
}
