// 记录详情 (src/table/record.rs): one record's fields in a panel beside the view, after 飞书's. ∧ ∨ step
// through the view's records; the title, then「icon + name | value」, the view's hidden fields folded
// under a line. Text-like values are typed in place; options, dates, links and files open the cell
// editors; a checkbox and the stars take clicks. On a phone it is a sheet over the view.
import * as React from "react";
import { Button, Checkbox, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Textarea } from "@quiet/ui";
import { BinIcon, ChevronDownIcon, CopyIcon, EllipsisIcon, XIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import { CellContent, FieldGlyph, Stars } from "./cells";
import { CellEditor, editKind, editText } from "./editors";
import type { TableSession } from "./engine";
import { orderedFields } from "./grid";
import type { Action, ExecResult, Field, Id, Meta, TableInfo, Value, View } from "./types";
import { valueOf } from "./types";

export const RECORD_W = 560, LABEL_W = 160;

export function RecordPanel({ session, table, view, meta, records, rec, version, readOnly, phone, exec, onGo, onClose, onNote, pane }: {
  session: TableSession; table: TableInfo; view: View; meta: Meta; records: Id[]; rec: Id; version: number; readOnly: boolean; phone: boolean;
  exec: (a: Action) => ExecResult; onGo: (r: Id) => void; onClose: () => void;
  /** A 笔记 field's row clicked: its note (or the picker under `at`). */
  onNote?: (r: Id, f: Id, at: { left: number; top: number }) => void;
  /** A 笔记 cell's note open: the panel is the note alone (src/table/notes.rs `pane`). */
  pane?: React.ReactNode;
}) {
  const [showHidden, setShowHidden] = React.useState(false);
  // Esc shuts it wherever the keys are (the grid's included, as the desktop's: a popup and 搜索 go
  // first, then 记录详情, then the selection); inside it, its own handler below
  const close = React.useRef(onClose); close.current = onClose;
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      const at = e.target instanceof Element ? e.target : null;
      if (at?.closest("[data-testid=record-panel], [data-testid=find-bar]")) return;
      if ([...document.querySelectorAll("[role=menu], [role=listbox], [role=dialog]:not([data-table-full]), [data-slot=popover-content]")].some(e => !e.hasAttribute("data-closed") && e.getAttribute("data-state") !== "closed")) return;
      e.preventDefault(); e.stopPropagation(); close.current();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  const r = React.useMemo(() => session.records(table.id, [rec])[0], [session, table.id, rec, version]);
  const all = orderedFields(table, view);
  const shown = all.filter(f => !view.opts.hidden.includes(f.id));
  const hidden = all.filter(f => view.opts.hidden.includes(f.id));
  const i = records.indexOf(rec);
  const prim = table.fields[0];
  if (!r || !prim) return null;
  if (pane) return (
    <aside className={phone ? "fixed inset-x-0 bottom-0 top-10 z-40 flex flex-col rounded-t-xl bg-popover shadow-[var(--shadow-sheet)]" : "flex h-full shrink-0 flex-col border-l border-border bg-background"}
      style={phone ? undefined : { width: RECORD_W }} data-testid="record-panel">{pane}</aside>
  );
  const computed = (f: Field) => !!meta.types.find(x => x.ty === f.ty)?.computed;
  const fmt = (ms: number) => new Date(ms).toLocaleString(undefined, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <aside className={phone ? "fixed inset-x-0 bottom-0 top-10 z-40 flex flex-col rounded-t-xl bg-popover shadow-[var(--shadow-sheet)]" : "flex h-full shrink-0 flex-col border-l border-border bg-background"}
      style={phone ? undefined : { width: RECORD_W }} data-testid="record-panel" onKeyDown={e => { if (e.key === "Escape") onClose(); e.stopPropagation() }}>
      <div className="flex h-11 shrink-0 items-center gap-1 px-3">
        <Button size="icon-sm" variant="ghost" disabled={i <= 0} aria-label={t("上一条记录", "Previous record")} onClick={() => onGo(records[i - 1]!)}><ChevronDownIcon className="rotate-180" /></Button>
        <Button size="icon-sm" variant="ghost" disabled={i < 0 || i >= records.length - 1} aria-label={t("下一条记录", "Next record")} onClick={() => onGo(records[i + 1]!)}><ChevronDownIcon /></Button>
        <span className="text-xs text-muted-foreground tabular-nums">{i >= 0 ? `${i + 1} / ${records.length}` : ""}</span>
        <span className="flex-1" />
        {!readOnly && <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={t("更多", "More")} />}><EllipsisIcon /></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem icon={<CopyIcon />} label={t("创建副本", "Duplicate")} onClick={() => { const d = exec({ op: "duplicateRecords", t: table.id, ids: [rec] }); if (d.ids?.[0] !== undefined) onGo(d.ids[0]) }} />
            <DropdownMenuItem variant="destructive" icon={<BinIcon />} label={t("删除记录", "Delete record")} onClick={() => { const next = records[i + 1] ?? records[i - 1]; exec({ op: "removeRecords", t: table.id, ids: [rec] }); if (next !== undefined) onGo(next); else onClose() }} />
          </DropdownMenuContent>
        </DropdownMenu>}
        <Button size="icon-sm" variant="ghost" aria-label={t("关闭", "Close")} onClick={onClose}><XIcon /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
        <TitleBox key={`${rec}`} text={r.cells[String(prim.id)]?.d ?? ""} readOnly={readOnly || computed(prim)} onText={s => exec({ op: "setText", t: table.id, r: rec, f: prim.id, text: s })} />
        <div className="mt-4 flex flex-col">
          {shown.slice(1).map(f => <Line key={f.id} f={f} {...{ session, table, rec, readOnly, exec, phone, onNote }} cell={r.cells[String(f.id)]} computed={computed(f)} />)}
        </div>
        {hidden.length > 0 && <>
          <button className="mt-3 flex w-full items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground" onClick={() => setShowHidden(!showHidden)}>
            <ChevronDownIcon className={showHidden ? "size-3.5" : "size-3.5 -rotate-90"} />{t("{n} 个隐藏字段", "{n|one:# hidden field|other:# hidden fields}", { n: hidden.length })}
          </button>
          {showHidden && <div className="mt-2 flex flex-col">{hidden.map(f => <Line key={f.id} f={f} {...{ session, table, rec, readOnly, exec, phone, onNote }} cell={r.cells[String(f.id)]} computed={computed(f)} />)}</div>}
        </>}
        <div className="mt-6 flex flex-col gap-1 text-xs text-muted-foreground">
          <span>{t("创建于", "Created")} {fmt(r.created)}{r.createdBy ? ` · ${r.createdBy}` : ""}</span>
          <span>{t("最后更新于", "Last updated")} {fmt(r.modified)}{r.updatedBy ? ` · ${r.updatedBy}` : ""}</span>
        </div>
      </div>
    </aside>
  );
}

function TitleBox({ text, readOnly, onText }: { text: string; readOnly: boolean; onText: (s: string) => void }) {
  const [v, setV] = React.useState(text);
  React.useEffect(() => setV(text), [text]);
  return <Textarea data-testid="record-title" className="min-h-0 resize-none border-0 px-0 text-xl font-semibold shadow-none focus-visible:ring-0 dark:bg-transparent" rows={1} value={v} readOnly={readOnly}
    placeholder={t("未命名记录", "Untitled record")} onChange={e => setV(e.target.value)} onBlur={() => v !== text && onText(v)}
    onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur() } }} />;
}

function Line({ f, cell, computed, session, table, rec, readOnly, exec, phone, onNote }: {
  f: Field; cell: import("./types").Cell | undefined; computed: boolean; session: TableSession; table: TableInfo; rec: Id; readOnly: boolean; exec: (a: Action) => ExecResult; phone: boolean;
  onNote?: (r: Id, f: Id, at: { left: number; top: number }) => void;
}) {
  const kind = editKind(f, computed || readOnly);
  const [open, setOpen] = React.useState(false);
  const [typing, setTyping] = React.useState<string | null>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const setValue = (v: Value) => exec({ op: "setCells", t: table.id, cells: [[rec, f.id, v]] });
  const commit = () => { if (typing !== null && typing !== editText(f, cell)) exec({ op: "setText", t: table.id, r: rec, f: f.id, text: typing }); setTyping(null) };
  const rect = box.current ? { left: 0, top: 0, width: box.current.offsetWidth, height: box.current.offsetHeight } : { left: 0, top: 0, width: 300, height: 32 };
  let value: React.ReactNode;
  if (f.ty === "checkbox") value = <Checkbox checked={valueOf.bool(cell?.v ?? "Empty")} disabled={readOnly || computed} onCheckedChange={c => setValue(c === true ? { Bool: true } : "Empty")} />;
  else if (f.ty === "rating") value = <Stars n={valueOf.num(cell?.v ?? "Empty") ?? 0} max={f.opts.max ?? 5} onPick={readOnly || computed ? undefined : n => setValue(n ? { Number: n } : "Empty")} />;
  else if (kind === "text" && typing !== null) value = <Textarea autoFocus className="min-h-8 resize-none py-1" rows={1} value={typing} onChange={e => setTyping(e.target.value)} onBlur={commit}
    onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commit() } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setTyping(null) } }} />;
  else value = cell?.d || (cell && typeof cell.v === "object") ? <CellContent field={f} cell={cell} wrap /> : <span className="text-placeholder">{kind === "none" ? "" : placeholderFor(f)}</span>;
  return (
    <div className={phone ? "flex flex-col gap-1 py-2" : "flex min-h-9 items-start gap-2 py-0.5"}>
      <div className="flex h-8 shrink-0 items-center gap-2 text-sm text-muted-foreground" style={phone ? undefined : { width: LABEL_W }}>
        <FieldGlyph ty={f.ty} className="size-4 shrink-0" /><span className="truncate">{f.name}</span>
      </div>
      <div ref={box} className={"relative flex min-h-8 min-w-0 flex-1 flex-wrap items-center gap-1 rounded-md px-2 text-sm" + (kind !== "none" && typing === null ? " cursor-text hover:bg-accent" : "")}
        onClick={() => {
          if (kind === "note") { const b = box.current?.getBoundingClientRect(); onNote?.(rec, f.id, b ? { left: b.left, top: b.bottom + 2 } : { left: 100, top: 100 }) }
          else if (kind === "text" && typing === null) setTyping(editText(f, cell)); else if (kind !== "none" && kind !== "text") setOpen(true)
        }}>
        {value}
        {open && <CellEditor field={f} cell={cell} rect={rect} initial={null} session={session} table={table.id}
          onText={s => exec({ op: "setText", t: table.id, r: rec, f: f.id, text: s })} onValue={setValue} onClose={() => setOpen(false)} />}
      </div>
    </div>
  );
}
function placeholderFor(f: Field) {
  switch (f.ty) {
    case "single_select": case "multi_select": return t("请选择选项", "Pick an option");
    case "date": return t("请选择日期", "Pick a date");
    case "person": return t("请选择人员", "Pick a person");
    case "link": return t("请选择记录", "Pick a record");
    case "attachment": return t("添加附件", "Add attachment");
    case "note": return t("新建笔记", "New note");
    default: return t("请输入", "Enter");
  }
}
