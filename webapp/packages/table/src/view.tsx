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
import type { Action, ExecResult, Id, View } from "./types";
import type { DocSession } from "@quiet/core";
import { DeleteAsk, NotePane, NotePicker, NotesContext, useNotes, type NoteInfo, type Notes } from "./notes";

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
  /** The table's 笔记 (a table that is a file of the library): with them, 笔记 columns can be added. */
  notes?: Notes | null;
  /** How a note is drawn and read (the page's Editor, the engine's DocSession). */
  noteEditor?: (session: DocSession, path: string, onChange: () => void) => React.ReactNode;
  openSession?: (bytes: Uint8Array, kind: "xml" | "md", path: string) => Promise<DocSession>;
  /** 整页打开: a note as any page. */
  onOpenDoc?: (path: string) => void;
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
  // the element measured is the one shown: 正在读取… first, the table after (measuring the first one only,
  // a table came up at width 0, as on a phone)
  const root = React.useRef<HTMLDivElement | null>(null);
  const [rootEl, setRootEl] = React.useState<HTMLDivElement | null>(null);
  const rootRef = React.useCallback((el: HTMLDivElement | null) => { root.current = el; setRootEl(el) }, []);
  const [width, setWidth] = React.useState(1200);
  React.useLayoutEffect(() => { const el = rootEl; if (!el) return; const ro = new ResizeObserver(() => setWidth(el.clientWidth)); ro.observe(el); setWidth(el.clientWidth); return () => ro.disconnect() }, [rootEl]);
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
  const notes = useNotes(p.notes ?? null);
  const [note, setNote] = React.useState<{ r: Id; f: Id; path: string } | null>(null);
  const [pick, setPick] = React.useState<{ r: Id; f: Id; at: { left: number; top: number }; isNew: boolean } | null>(null);
  const [ask, setAsk] = React.useState<{ a: Action; fields: number; records: number; notes: NoteInfo[] } | null>(null);
  const readOnly = !!p.readOnly || file.readOnly;
  const tid = tb?.id;
  // the library looked at again: cells whose note moved follow it
  const look = React.useCallback(async () => {
    if (!notes || !session || tid === undefined) return;
    const moved = await notes.refresh(session.noteCells(tid));
    if (moved.length) file.exec({ op: "setCells", t: tid, cells: moved.map(([r, f, h]) => [r, f, { Text: h }]) });
  }, [notes, session, tid, file]);
  React.useEffect(() => { void look() }, [look]);
  React.useEffect(() => { const off = notes?.backend.onChange?.(() => void look()); return typeof off === "function" ? off : undefined }, [notes, look]);
  const found: Found | null = React.useMemo(() => {
    if (!find || !find.q.trim() || !session || !tb || !v) return null;
    return { cells: session.find(tb.id, v.id, find.q), current: find.at };
  }, [find, session, tb?.id, v?.id, version]);

  if (file.error && !session) return <div className="qt-root flex h-40 items-center justify-center text-sm text-muted-foreground" ref={rootRef}>{file.error}</div>;
  if (!session || !tb || !v || !shown) return <div className="qt-root flex h-40 items-center justify-center text-sm text-muted-foreground" ref={rootRef} data-testid="table-loading">{t("正在读取…", "Loading…")}</div>;

  const cells = () => notes?.allowed ? session.noteCells(tb.id) : [];
  const exec = (a: Action): ExecResult => {
    if (readOnly && !["undo", "redo"].includes(a.op)) return { changed: false };
    // deleting fields is asked first (as 飞书 and Notion do: the data in every record goes); records only
    // when they have notes of the table's own, which may go to the 回收站 with them
    if (a.op === "removeFields" || a.op === "removeRecords") {
      const ids = new Set<Id>(a.ids as Id[]);
      const owned = notes?.owned(cells().filter(([r, f]) => ids.has(a.op === "removeFields" ? f : r))) ?? [];
      if (a.op === "removeFields" || owned.length) { setAsk({ a, fields: a.op === "removeFields" ? ids.size : 0, records: a.op === "removeRecords" ? ids.size : 0, notes: owned }); return { changed: false } }
    }
    if ((a.op === "undo" || a.op === "redo") && notes?.mine.size) {
      const before = notes.pointed(cells());
      const r = file.exec(a);
      const after = notes.pointed(cells());
      if (note && !after.has(note.path) && before.has(note.path)) setNote(null);
      void notes.afterHistory(before, after).then(ch => { if (ch) void look() });
      return r;
    }
    return file.exec(a);
  };
  const finishDelete = async (withNotes: boolean) => {
    const x = ask; setAsk(null);
    if (!x) return;
    const ids = new Set<Id>(x.a.ids as Id[]);
    if (note && ids.has(x.a.op === "removeFields" ? note.f : note.r)) setNote(null);
    if (withNotes && notes) await notes.trash(x.notes.map(n => n.path));
    file.exec(x.a);
    if (x.a.op === "removeRecords" && record !== null && ids.has(record)) setRecord(null);
  };
  // a 笔记 cell opened: its note in 记录详情; an empty one, or one whose note isn't there, the picker
  const openNote = async (r: Id, f: Id, at: { left: number; top: number }) => {
    if (!notes) return;
    await look();
    if (!notes.allowed) return;
    const href = session.noteCells(tb.id).find(([a, b]) => a === r && b === f)?.[2];
    const n = href ? notes.info(href) : null;
    if (n) { setRecord(r); setNote({ r, f, path: n.path }) }
    else setPick({ r, f, at, isNew: !href });
  };
  const makeNote = async () => {
    const x = pick; setPick(null);
    if (!x || !notes) return;
    const prim = tb.fields[0];
    const title = prim ? session.records(tb.id, [x.r], [prim.id])[0]?.cells[String(prim.id)]?.d ?? "" : "";
    const made = await notes.create(title).catch(e => { console.error("笔记没能建立", e); return null });
    if (!made) return;
    file.exec({ op: "setCells", t: tb.id, cells: [[x.r, x.f, { Text: made.href }]] });
    setRecord(x.r); setNote({ r: x.r, f: x.f, path: made.path });
  };
  const pointAt = (path: string) => {
    const x = pick; setPick(null);
    const href = x && notes?.hrefOf(path);
    if (!x || !href) return;
    file.exec({ op: "setCells", t: tb.id, cells: [[x.r, x.f, { Text: href }]] });
    if (record === x.r) setNote({ r: x.r, f: x.f, path });
  };
  const closeRecord = () => { setRecord(null); setNote(null) };
  const notePane = note && notes && record === note.r && p.noteEditor && p.openSession
    ? <NotePane key={note.path} notes={notes} path={note.path} tableName={p.name ?? tb.name} editor={p.noteEditor} openSession={p.openSession}
      onPoint={at => setPick({ r: note.r, f: note.f, at, isNew: false })} onFull={p.onOpenDoc ? () => p.onOpenDoc!(note.path) : undefined}
      onClose={closeRecord} onSaved={() => void look()} />
    : undefined;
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
            <PopoverContent align="end" className="w-auto max-w-[calc(100vw-16px)] max-h-[calc(100vh-80px)] overflow-auto" onCloseAutoFocus={e => e.preventDefault()}>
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
    <NotesContext.Provider value={notes}>
    <div ref={rootRef} className={"qt-root flex min-w-0 flex-col " + (p.mode === "page" ? "h-full" : "") + (p.className ? " " + p.className : "")} data-testid={p.mode === "page" ? "table-page" : "table-inline"}
      onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}
      onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") { e.preventDefault(); setFind(f => f ?? { q: "", at: 0 }) } }}>
      {bar}
      <div className={"flex min-h-0 " + (p.mode === "page" ? "flex-1" : "") + (p.mode === "inline" ? " overflow-hidden rounded-md border border-border" : "")}>
        <div className="min-w-0 flex-1">
          <Grid session={session} table={tb} view={v} shown={shown} meta={meta} version={version} readOnly={readOnly}
            inline={p.mode === "inline"} maxBodyHeight={1120} found={found} exec={exec} setView={setView}
            onOpenRecord={r => { setRecord(r); setNote(null) }} onNote={(r, f, at) => void openNote(r, f, at)} onEditField={openForm} onFind={() => setFind(f => f ?? { q: "", at: 0 })} onSelection={setChecked} added={added} />
        </div>
        {record !== null && !phone && p.mode === "page" && <RecordPanel session={session} table={tb} view={v} meta={meta} records={shown.records} rec={record} version={version} readOnly={readOnly} phone={false} exec={exec} onGo={r => { setRecord(r); setNote(null) }} onClose={closeRecord} onNote={(r, f, at) => void openNote(r, f, at)} pane={notePane} />}
      </div>
      {record !== null && (phone || p.mode === "inline") && <>
        <div className="fixed inset-0 z-30 bg-black/20" onClick={closeRecord} />
        {phone ? <RecordPanel session={session} table={tb} view={v} meta={meta} records={shown.records} rec={record} version={version} readOnly={readOnly} phone exec={exec} onGo={r => { setRecord(r); setNote(null) }} onClose={closeRecord} onNote={(r, f, at) => void openNote(r, f, at)} pane={notePane} />
          : <div className="fixed inset-y-0 right-0 z-40 shadow-[var(--shadow-sheet)]"><RecordPanel session={session} table={tb} view={v} meta={meta} records={shown.records} rec={record} version={version} readOnly={readOnly} phone={false} exec={exec} onGo={r => { setRecord(r); setNote(null) }} onClose={closeRecord} onNote={(r, f, at) => void openNote(r, f, at)} pane={notePane} /></div>}
      </>}
      {pick && notes && <NotePicker notes={notes} at={pick.at} isNew={pick.isNew} onNew={() => void makeNote()} onPick={pointAt} onClose={() => setPick(null)} />}
      {ask && <DeleteAsk fields={ask.fields} records={ask.records} total={tb.count ?? shown.records.length} notes={ask.notes} onCancel={() => setAsk(null)} onDelete={w => void finishDelete(w)} />}
      {form && <FieldForm table={tb} view={v} meta={meta} session={session} field={tb.fields.find(f => f.id === form.field) ?? null} at={form.at} anchor={form.anchor}
        exec={exec} setView={setView} onClose={() => setForm(null)} />}
    </div>
    </NotesContext.Provider>
  );
}
