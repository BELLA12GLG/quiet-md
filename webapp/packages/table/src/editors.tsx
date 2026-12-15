// Editing one cell (src/table/edit.rs): typing replaces the text in a box over the cell (Enter
// writes and moves down, Tab right, Esc drops it, ⇧Enter a new line); 单选/多选 a list of options
// with what is typed added as a new one; 日期 a calendar with the time when the field keeps it;
// 关联 the linked table's records to pick; 附件 the files there are. 复选框 and 评分 edit in place.
import * as React from "react";
import { Badge, Button, Calendar, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Input, Popover, PopoverAnchor, PopoverContent } from "@quiet/ui";
import { CheckIcon, XIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import type { Cell, Field, Id, Value } from "./types";
import { valueOf } from "./types";
/** cmdk writes data-disabled="false" on every item, which @quiet/ui's row reads as disabled (L4 to fix in command.tsx). */
const ITEM = "data-[disabled=false]:pointer-events-auto! data-[disabled=false]:opacity-100!";
import type { TableSession } from "./engine";

export type EditKind = "text" | "select" | "date" | "link" | "files" | "none";
export function editKind(f: Field, computed: boolean): EditKind {
  if (computed) return "none";
  switch (f.ty) {
    case "single_select": case "multi_select": return "select";
    case "date": return "date";
    case "link": return "link";
    case "attachment": return "files";
    case "checkbox": case "rating": return "none";
    default: return "text";
  }
}

/** What goes into the box when editing starts: the cell's text (a number unformatted, as typed). */
export function editText(f: Field, cell: Cell | undefined): string {
  const v = cell?.v ?? "Empty";
  if (f.ty === "number" || f.ty === "currency" || f.ty === "progress") {
    const n = valueOf.num(v);
    if (n === null) return "";
    return String(f.ty === "progress" ? +(n * 100).toFixed(6) : n);
  }
  return cell?.d ?? "";
}

export interface EditorProps {
  field: Field; cell: Cell | undefined; rect: { left: number; top: number; width: number; height: number };
  /** Typed to start editing (replaces what was there), or null to edit what is there. */
  initial: string | null;
  session: TableSession; table: Id;
  onText: (text: string) => void;
  onValue: (v: Value) => void;
  /** Done: where to go (Enter down, Tab right, ⇧Tab left), or nowhere (Esc, a click away). */
  onClose: (move?: "down" | "right" | "left" | "up") => void;
}

export function CellEditor(p: EditorProps) {
  const kind = editKind(p.field, false);
  if (kind === "select") return <SelectEditor {...p} />;
  if (kind === "date") return <DateEditor {...p} />;
  if (kind === "link") return <LinkEditor {...p} />;
  if (kind === "files") return <FilesEditor {...p} />;
  return <TextEditor {...p} />;
}

function TextEditor({ field, cell, rect, initial, onText, onClose }: EditorProps) {
  const [text, setText] = React.useState(() => initial ?? editText(field, cell));
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const done = React.useRef(false);
  React.useLayoutEffect(() => {
    const el = ref.current!;
    el.focus({ preventScroll: true });
    const n = el.value.length; el.setSelectionRange(n, n);
    grow(el);
  }, []);
  const commit = (move?: "down" | "right" | "left" | "up") => {
    if (done.current) return;
    done.current = true;
    if (text !== editText(field, cell)) onText(text);
    onClose(move);
  };
  const multi = field.ty === "text" || field.ty === "note" || field.ty === "location";
  return (
    <textarea ref={ref} className="qt-editor" data-qt-editor="" rows={1} value={text} spellCheck={false}
      style={{ left: rect.left, top: rect.top, width: Math.max(rect.width, 160), minHeight: rect.height, maxHeight: 320 }}
      onChange={e => { setText(e.target.value); grow(e.target) }}
      onBlur={() => commit()}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") { e.preventDefault(); done.current = true; onClose() }
        else if (e.key === "Enter" && !(e.shiftKey || e.altKey) ) { e.preventDefault(); commit("down") }
        else if (e.key === "Enter" && !multi) { e.preventDefault(); commit("down") }
        else if (e.key === "Tab") { e.preventDefault(); commit(e.shiftKey ? "left" : "right") }
        e.stopPropagation();
      }} />
  );
}
function grow(el: HTMLTextAreaElement) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px` }

/** The popover editors hang under the cell (sideOffset 4), as the desktop's `hang`. */
function Hung({ rect, children, onClose, width = 288 }: { rect: EditorProps["rect"]; children: React.ReactNode; onClose: () => void; width?: number }) {
  return (
    <Popover open onOpenChange={o => { if (!o) onClose() }}>
      <PopoverAnchor asChild><div style={{ position: "absolute", left: rect.left, top: rect.top, width: rect.width, height: rect.height, pointerEvents: "none", boxShadow: "inset 0 0 0 2px var(--qt-ring)", borderRadius: 2, zIndex: 5 }} /></PopoverAnchor>
      <PopoverContent padded={false} style={{ width }} onKeyDown={e => e.stopPropagation()} onOpenAutoFocus={e => { const i = (e.currentTarget as HTMLElement | null)?.querySelector("input"); if (i) { e.preventDefault(); i.focus() } }}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

function SelectEditor({ field, cell, rect, initial, onValue, onText, onClose }: EditorProps) {
  const multi = field.ty === "multi_select";
  const [picked, setPicked] = React.useState<Id[]>(() => valueOf.select(cell?.v ?? "Empty"));
  const [q, setQ] = React.useState(initial ?? "");
  const options = field.opts.options ?? [];
  const exact = options.some(o => o.name === q.trim());
  const write = (ids: Id[]) => { setPicked(ids); onValue(ids.length ? { Select: ids } : "Empty") };
  return (
    <Hung rect={rect} onClose={() => onClose()}>
      {multi && picked.length > 0 && (
        <div className="flex flex-wrap gap-1 border-b border-border p-2">
          {picked.map(id => { const o = options.find(x => x.id === id); return o && <Badge key={id} chip={o.color} onRemove={() => write(picked.filter(x => x !== id))}>{o.name}</Badge> })}
        </div>
      )}
      <Command shouldFilter>
        <CommandInput value={q} onValueChange={setQ} placeholder={t("搜索或新建选项", "Find or add an option")}
          onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); onClose() } }} />
        <CommandList>
          <CommandEmpty>{t("没有选项", "No options")}</CommandEmpty>
          <CommandGroup>
            {q.trim() && !exact && (
              <CommandItem className={ITEM} value={`\u0000new ${q}`} keywords={[q]} onSelect={() => {
                const names = [...picked.map(id => options.find(o => o.id === id)?.name).filter(Boolean), q.trim()];
                onText(multi ? names.join(", ") : q.trim()); setQ("");
                if (!multi) onClose("down");
              }}>
                <span className="text-muted-foreground">{t("新建选项", "Add option")}</span> <Badge chip={options.length % 10}>{q.trim()}</Badge>
              </CommandItem>
            )}
            {options.map(o => (
              <CommandItem className={ITEM} key={o.id} value={o.name} onSelect={() => {
                if (multi) write(picked.includes(o.id) ? picked.filter(x => x !== o.id) : [...picked, o.id]);
                else { write(picked[0] === o.id ? [] : [o.id]); onClose("down") }
              }}>
                <Badge chip={o.color}>{o.name}</Badge>
                {picked.includes(o.id) && <CheckIcon className="ml-auto size-4" />}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </Hung>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Dates are wall-clock milliseconds with no zone (model.rs): read and written as UTC. */
function parts(ms: number) { const d = new Date(ms); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() } }

function DateEditor({ field, cell, rect, onValue, onText, onClose }: EditorProps) {
  const ms = valueOf.date(cell?.v ?? "Empty");
  const p = ms === null ? null : parts(ms);
  const [time, setTime] = React.useState(p ? `${pad(p.h)}:${pad(p.mi)}` : "09:00");
  const [typed, setTyped] = React.useState(cell?.d ?? "");
  const sel = p ? new Date(p.y, p.m, p.d) : undefined;
  const at = (day: Date) => {
    const [h, mi] = field.opts.time ? time.split(":").map(Number) : [0, 0];
    return Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), h || 0, mi || 0);
  };
  return (
    <Hung rect={rect} onClose={() => onClose()} width={280}>
      <div className="flex flex-col gap-2 p-2">
        <Input size="sm" value={typed} placeholder={t("输入日期", "Type a date")} onChange={e => setTyped(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); onText(typed); onClose("down") } else if (e.key === "Escape") { e.preventDefault(); onClose() } }} />
        <Calendar mode="single" selected={sel} defaultMonth={sel} onSelect={(d?: Date) => { if (d) { onValue({ Date: at(d) }); if (!field.opts.time) onClose("down") } }} />
        {field.opts.time && (
          <div className="flex items-center gap-2">
            <Input size="sm" type="time" value={time} onChange={e => { setTime(e.target.value); if (sel) { const [h, mi] = e.target.value.split(":").map(Number); onValue({ Date: Date.UTC(sel.getFullYear(), sel.getMonth(), sel.getDate(), h || 0, mi || 0) }) } }} />
          </div>
        )}
        <div className="flex justify-between">
          <Button size="sm" variant="ghost" onClick={() => { onValue("Empty"); onClose() }}>{t("清除", "Clear")}</Button>
          <Button size="sm" variant="outline" onClick={() => { const n = new Date(); onValue({ Date: Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), field.opts.time ? n.getHours() : 0, field.opts.time ? n.getMinutes() : 0) }); onClose("down") }}>{t("今天", "Today")}</Button>
        </div>
      </div>
    </Hung>
  );
}

function LinkEditor({ field, cell, rect, session, onValue, onClose }: EditorProps) {
  const target = field.opts.link_table ?? 0;
  const [picked, setPicked] = React.useState<[Id, string][]>(() => cell?.l ?? []);
  const [q, setQ] = React.useState("");
  const found = React.useMemo(() => session.pick(target, q, 50), [session, target, q]);
  const single = !!field.opts.single;
  const write = (l: [Id, string][]) => { setPicked(l); onValue(l.length ? { Links: l.map(x => x[0]) } : "Empty") };
  return (
    <Hung rect={rect} onClose={() => onClose()} width={320}>
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1 border-b border-border p-2">
          {picked.map(([id, name]) => <Badge key={id} variant="secondary" onRemove={() => write(picked.filter(x => x[0] !== id))}>{name || t("未命名记录", "Untitled record")}</Badge>)}
        </div>
      )}
      <Command shouldFilter={false}>
        <CommandInput value={q} onValueChange={setQ} placeholder={t("搜索记录", "Find a record")} />
        <CommandList>
          <CommandEmpty>{t("没有记录", "No records")}</CommandEmpty>
          <CommandGroup>
            {found.map(([id, name]) => (
              <CommandItem className={ITEM} key={id} value={String(id)} onSelect={() => {
                const on = picked.some(x => x[0] === id);
                if (single) { write(on ? [] : [[id, name]]); onClose("down") }
                else write(on ? picked.filter(x => x[0] !== id) : [...picked, [id, name]]);
              }}>
                <span className="truncate">{name || t("未命名记录", "Untitled record")}</span>
                {picked.some(x => x[0] === id) && <CheckIcon className="ml-auto size-4" />}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </Hung>
  );
}

function FilesEditor({ cell, rect, onValue, onClose }: EditorProps) {
  const [files, setFiles] = React.useState(() => valueOf.files(cell?.v ?? "Empty"));
  return (
    <Hung rect={rect} onClose={() => onClose()}>
      <div className="flex flex-col gap-1 p-2">
        {files.length === 0 && <p className="px-1 py-2 text-sm text-muted-foreground">{t("没有附件", "No attachments")}</p>}
        {files.map((f, i) => (
          <div key={i} className="flex items-center gap-2 rounded-sm px-1 py-1 hover:bg-accent">
            <span className="min-w-0 flex-1 truncate text-sm" title={f.path}>{f.name}</span>
            <Button size="icon-xs" variant="ghost" aria-label={t("移除", "Remove")} onClick={() => { const n = files.filter((_, j) => j !== i); setFiles(n); onValue(n.length ? { Files: n } : "Empty") }}><XIcon /></Button>
          </div>
        ))}
      </div>
    </Hung>
  );
}
