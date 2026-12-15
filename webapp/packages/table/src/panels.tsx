// The tool bar's panels (src/table/panels.rs): 字段配置, 筛选, 分组, 排序, 行高, 填色. Each changes the
// view as it is set (one undo step a change), the grid redrawing behind it.
import * as React from "react";
import { Badge, Button, Checkbox, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Input, Popover, PopoverContent, PopoverTrigger, Segmented, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Swatch, Switch } from "@quiet/ui";
import { CheckIcon, EyeIcon, GripVerticalIcon, PlusIcon, XIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import { FieldGlyph } from "./cells";
import { orderedFields } from "./grid";
import type { Cond, DateRef, Field, FieldType, FilterOp, Meta, SortBy, TableInfo, View, ViewOpts } from "./types";

export type PanelKind = "fields" | "filter" | "group" | "sort" | "height" | "color";
export interface PanelProps { table: TableInfo; view: View; meta: Meta; setView: (v: View) => void; onAddField: () => void;
  /** The group heads in sight (全部折叠 shuts these). */
  groupKeys: string[] }

const opLabel = (op: FilterOp, meta: Meta, ty: FieldType) => ({ gt: t("大于", "Greater than"), ge: t("大于或等于", "At least"), lt: t("小于", "Less than"), le: t("小于或等于", "At most") } as Partial<Record<FilterOp, string>>)[op]
  ?? meta.types.find(x => x.ty === ty)?.filters.find(f => f.op === op)?.label ?? op;
function orderWords(f: Field | undefined, meta: Meta): [string, string] {
  const m = f && meta.types.find(x => x.ty === f.ty);
  if (m?.select) return [t("选项顺序", "Option order"), t("选项倒序", "Reverse option order")];
  if (m && (m.date || m.numeric)) return ["0 → 9", "9 → 0"];
  if (f?.ty === "checkbox") return [t("顺序", "Ascending"), t("倒序", "Descending")];
  return ["A → Z", "Z → A"];
}
const splitList = (s: string) => s.split(/[,，、]\s*/).map(x => x.trim()).filter(Boolean);

export function Panel({ kind, ...p }: PanelProps & { kind: PanelKind }) {
  switch (kind) {
    case "fields": return <FieldsPanel {...p} />;
    case "filter": return <FilterPanel {...p} />;
    case "group": return <OrderPanel {...p} group />;
    case "sort": return <OrderPanel {...p} />;
    case "height": return <HeightPanel {...p} />;
    case "color": return <ColorPanel {...p} />;
  }
}
const Title = ({ children }: { children: React.ReactNode }) => <div className="text-sm font-medium">{children}</div>;
function useEdit(p: PanelProps) { return (f: (o: ViewOpts) => Partial<ViewOpts>) => p.setView({ ...p.view, opts: { ...p.view.opts, ...f(p.view.opts) } }) }

function FieldPick({ table, value, onPick, skip = [], className = "w-[140px]" }: { table: TableInfo; value: number | null; onPick: (f: number) => void; skip?: number[]; className?: string }) {
  return (
    <Select value={value === null ? undefined : String(value)} onValueChange={v => onPick(Number(v))}>
      <SelectTrigger size="sm" className={className}><SelectValue placeholder={t("选择字段", "Pick a field")} /></SelectTrigger>
      <SelectContent className="max-h-72">
        {table.fields.filter(f => !skip.includes(f.id) || f.id === value).map((f, i) => <SelectItem key={f.id} value={String(f.id)} icon={<FieldGlyph ty={f.ty} />}>{f.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

// ---- 字段配置: show / hide, drag to reorder; the primary field stays first and shown
function FieldsPanel(p: PanelProps) {
  const edit = useEdit(p);
  const fields = orderedFields(p.table, p.view);
  const [drag, setDrag] = React.useState<{ id: number; over: number } | null>(null);
  const hidden = new Set(p.view.opts.hidden);
  return (
    <div className="flex w-[300px] flex-col gap-2 p-1" data-testid="panel-fields">
      <div className="flex max-h-[min(420px,60vh)] flex-col overflow-auto" onPointerUp={() => {
        if (!drag) return;
        const ids = fields.map(f => f.id).filter(x => x !== drag.id);
        ids.splice(Math.max(1, drag.over > fields.findIndex(f => f.id === drag.id) ? drag.over - 1 : drag.over), 0, drag.id);
        edit(() => ({ order: ids.slice(1) })); setDrag(null);
      }}>
        {fields.map((f, i) => (
          <div key={f.id} className="relative flex h-8 items-center gap-2 rounded-sm px-2 hover:bg-accent" data-testid={`pf-${f.name}`}
            onPointerEnter={() => drag && setDrag({ ...drag, over: i })}>
            {drag && drag.over === i && <div className="absolute inset-x-1 top-0 h-0.5 bg-primary" />}
            <span className={i === 0 ? "invisible" : "cursor-grab text-muted-foreground"} onPointerDown={e => { if (i > 0) { e.preventDefault(); setDrag({ id: f.id, over: i }) } }}><GripVerticalIcon className="size-3.5" /></span>
            <FieldGlyph ty={f.ty} primary={i === 0} />
            <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
            <Switch checked={!hidden.has(f.id)} disabled={i === 0} aria-label={f.name}
              onCheckedChange={on => edit(o => ({ hidden: on ? o.hidden.filter(x => x !== f.id) : [...o.hidden, f.id] }))} />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-1 border-t border-border pt-2">
        <Button size="sm" variant="ghost" onClick={p.onAddField}><PlusIcon />{t("新增字段", "New field")}</Button>
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={() => edit(() => ({ hidden: [] }))}>{t("全部显示", "Show all")}</Button>
        <Button size="sm" variant="ghost" onClick={() => edit(() => ({ hidden: fields.slice(1).map(f => f.id) }))}>{t("全部隐藏", "Hide all")}</Button>
      </div>
    </div>
  );
}

// ---- 筛选 (and 填色's rules: the same condition line)
function newCond(table: TableInfo): Cond { return { field: table.fields[0]?.id ?? 0, op: "contains", value: "", date: "exact" } }

function FilterPanel(p: PanelProps) {
  const edit = useEdit(p);
  const f = p.view.opts.filter;
  const setConds = (conds: Cond[]) => edit(o => ({ filter: { ...o.filter, conds } }));
  return (
    <div className="flex w-[560px] max-w-full flex-col gap-3 p-1" data-testid="panel-filter">
      <Title>{t("设置筛选条件", "Filter")}</Title>
      {f.conds.length > 1 && (
        <div className="flex items-center gap-2 text-sm">
          {t("符合以下", "Match")}
          <Select value={f.all ? "all" : "any"} onValueChange={v => edit(o => ({ filter: { ...o.filter, all: v === "all" } }))}>
            <SelectTrigger size="sm" className="w-20"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">{t("所有", "all")}</SelectItem><SelectItem value="any">{t("任一", "any")}</SelectItem></SelectContent>
          </Select>
          {t("条件", "conditions")}
        </div>
      )}
      {f.conds.map((c, i) => (
        <div key={i} className="flex items-center gap-2">
          <CondLine table={p.table} meta={p.meta} cond={c} set={n => setConds(f.conds.map((x, j) => j === i ? n : x))} />
          <Button size="icon-sm" variant="ghost" aria-label={t("删除", "Delete")} onClick={() => setConds(f.conds.filter((_, j) => j !== i))}><XIcon /></Button>
        </div>
      ))}
      <div><Button size="sm" variant="ghost" onClick={() => setConds([...f.conds, newCond(p.table)])} data-testid="add-cond"><PlusIcon />{t("添加条件", "Add condition")}</Button></div>
    </div>
  );
}

function CondLine({ table, meta, cond: c, set, fieldW = 140 }: { table: TableInfo; meta: Meta; cond: Cond; set: (c: Cond) => void; fieldW?: number }) {
  const f = table.fields.find(x => x.id === c.field);
  const tm = f && meta.types.find(x => x.ty === f.ty);
  const pickField = (id: number) => {
    const nf = table.fields.find(x => x.id === id)!; const ops = meta.types.find(x => x.ty === nf.ty)?.filters ?? [];
    set({ field: id, op: ops.some(o => o.op === c.op) ? c.op : (ops[0]?.op ?? "is"), value: "", date: "exact" });
  };
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <FieldPick table={table} value={c.field} onPick={pickField} className="shrink-0" />
      {f && f.ty === "checkbox" ? (
        <Select value={c.value === "true" ? "on" : "off"} onValueChange={v => set({ ...c, op: "is", value: v === "on" ? "true" : "false" })}>
          <SelectTrigger size="sm" className="flex-1"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="on">{t("已勾选", "Checked")}</SelectItem><SelectItem value="off">{t("未勾选", "Unchecked")}</SelectItem></SelectContent>
        </Select>
      ) : f && tm && <>
        <Select value={c.op} onValueChange={v => set({ ...c, op: v as FilterOp, ...((v === "before" || v === "after") && !["exact", "today", "tomorrow", "yesterday"].includes(c.date ?? "exact") ? { date: "exact", value: "" } : {}) })}>
          <SelectTrigger size="sm" className="w-[108px] shrink-0"><SelectValue /></SelectTrigger>
          <SelectContent>{tm.filters.map(o => <SelectItem key={o.op} value={o.op}>{opLabel(o.op, meta, f.ty)}</SelectItem>)}</SelectContent>
        </Select>
        {tm.filters.find(o => o.op === c.op)?.value && (tm.select ? <OptionsPick field={f} value={c.value ?? ""} set={v => set({ ...c, value: v })} />
          : tm.date ? <DateCond meta={meta} cond={c} set={set} />
          : <Typed value={c.value ?? ""} set={v => set({ ...c, value: v })} placeholder={t("请输入", "Enter a value")} />)}
      </>}
      {void fieldW}
    </div>
  );
}

/** A value typed: written when the box is left or Enter pressed (one undo step, not one a key). */
function Typed({ value, set, placeholder, className = "flex-1 min-w-0" }: { value: string; set: (v: string) => void; placeholder?: string; className?: string }) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => setV(value), [value]);
  // and when the panel shuts with the box still in it (Esc, or gone without a blur): what was typed stays
  const last = React.useRef({ v, value, set }); last.current = { v, value, set };
  React.useEffect(() => () => { const l = last.current; if (l.v !== l.value) l.set(l.v) }, []);
  const write = () => { if (v !== value) set(v) };
  return <Input size="sm" className={className} value={v} placeholder={placeholder} onChange={e => setV(e.target.value)} onBlur={write}
    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); write() } else if (e.key === "Escape") write() }} />;
}

function OptionsPick({ field, value, set }: { field: Field; value: string; set: (v: string) => void }) {
  const names = splitList(value);
  const opts = field.opts.options ?? [];
  const toggle = (n: string) => set((names.includes(n) ? names.filter(x => x !== n) : [...names, n]).join(", "));
  return (
    <Popover>
      <PopoverTrigger render={<button className="flex h-7 min-w-0 flex-1 items-center gap-1 overflow-hidden rounded-md border border-input px-2 text-sm" />}>
          {names.length === 0 ? <span className="text-placeholder">{t("请选择选项", "Pick options")}</span> : names.map(n => <Badge key={n} chip={opts.find(o => o.name === n)?.color ?? 9}>{n}</Badge>)}
        </PopoverTrigger>
      <PopoverContent padded={false} className="w-60">
        <Command><CommandInput placeholder={t("搜索", "Search")} /><CommandList><CommandEmpty>{t("无结果", "No results")}</CommandEmpty><CommandGroup>
          {opts.map(o => <CommandItem key={o.id} value={o.name} onSelect={() => toggle(o.name)}><Badge chip={o.color}>{o.name}</Badge>{names.includes(o.name) && <CheckIcon className="ml-auto size-4" />}</CommandItem>)}
        </CommandGroup></CommandList></Command>
      </PopoverContent>
    </Popover>
  );
}

function DateCond({ meta, cond: c, set }: { meta: Meta; cond: Cond; set: (c: Cond) => void }) {
  const near = c.op === "before" || c.op === "after";
  const days = (c.date === "past7" || c.date === "next7") && /^\d+$/.test(c.value ?? "") ;
  const refs: [DateRef, boolean][] = (near ? meta.dateRefs.slice(0, 4) : meta.dateRefs).map(r => [r.ref, false]);
  if (!near) refs.push(["past7", true], ["next7", true]);
  const label = (r: DateRef, d: boolean) => d ? (r === "past7" ? t("过去 N 天内", "Within the past N days") : t("未来 N 天内", "Within the next N days")) : meta.dateRefs.find(x => x.ref === r)?.label ?? r;
  const key = `${c.date ?? "exact"}${days ? ":n" : ""}`;
  const exact = (c.date ?? "exact") === "exact" || days;
  return <>
    <Select value={key} onValueChange={v => { if (v === null) return; const [r, n] = v.split(":"); set({ ...c, date: r as DateRef, value: n ? (days ? c.value : "14") : (days ? "" : c.value) }) }}>
      <SelectTrigger size="sm" className={exact ? "w-[132px] shrink-0" : "flex-1"}><SelectValue /></SelectTrigger>
      <SelectContent>{refs.map(([r, d]) => <SelectItem key={`${r}${d ? ":n" : ""}`} value={`${r}${d ? ":n" : ""}`}>{label(r, d)}</SelectItem>)}</SelectContent>
    </Select>
    {exact && <Typed value={c.value ?? ""} set={v => set({ ...c, value: v })} placeholder={days ? "14" : "2026/01/01"} />}
  </>;
}

// ---- 分组 / 排序
function OrderPanel(p: PanelProps & { group?: boolean }) {
  const edit = useEdit(p);
  const list = p.group ? p.view.opts.groups : p.view.opts.sorts;
  const put = (l: SortBy[]) => edit(() => p.group ? { groups: l } : { sorts: l });
  const free = p.table.fields.filter(f => !list.some(s => s.field === f.id) && (!p.group || p.meta.types.find(x => x.ty === f.ty)?.keyable !== false));
  return (
    <div className="flex w-[420px] max-w-full flex-col gap-3 p-1" data-testid={p.group ? "panel-group" : "panel-sort"}>
      <div className="flex items-center"><Title>{p.group ? t("设置分组条件", "Group") : t("设置排序条件", "Sort")}</Title>
        {p.group && list.length > 0 && <span className="ml-auto flex gap-1">
          <Button size="xs" variant="ghost" onClick={() => edit(() => ({ folded: [] }))}>{t("全部展开", "Expand all")}</Button>
          <Button size="xs" variant="ghost" onClick={() => edit(o => ({ folded: [...new Set([...o.folded, ...p.groupKeys])] }))}>{t("全部折叠", "Collapse all")}</Button>
        </span>}
      </div>
      {list.map((s, i) => {
        const f = p.table.fields.find(x => x.id === s.field); const [a, z] = orderWords(f, p.meta);
        return (
          <div key={i} className="flex items-center gap-2">
            <FieldPick table={p.table} value={s.field} skip={list.map(x => x.field)} onPick={id => put(list.map((x, j) => j === i ? { ...x, field: id } : x))} className="flex-1" />
            <Segmented className="w-[180px]" value={s.desc ? "z" : "a"} onValueChange={v => put(list.map((x, j) => j === i ? { ...x, desc: v === "z" } : x))} options={[{ value: "a", label: a }, { value: "z", label: z }]} />
            <Button size="icon-sm" variant="ghost" aria-label={t("删除", "Delete")} onClick={() => { const l = list.filter((_, j) => j !== i); edit(() => p.group ? { groups: l, folded: [] } : { sorts: l }) }}><XIcon /></Button>
          </div>
        );
      })}
      {free.length > 0 && (!p.group || list.length < 3) && <div><Button size="sm" variant="ghost" onClick={() => put([...list, { field: free[0]!.id, desc: false }])}><PlusIcon />{t("添加条件", "Add condition")}</Button></div>}
    </div>
  );
}

// ---- 行高
function HeightPanel(p: PanelProps) {
  const edit = useEdit(p);
  return (
    <div className="flex w-[200px] flex-col gap-1 p-1" data-testid="panel-height">
      <Title>{t("设置行高", "Row height")}</Title>
      {p.meta.rowHeights.map(h => (
        <button key={h.h} className="flex h-8 items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-accent" onClick={() => edit(() => ({ row_height: h.h }))}>
          <span className="flex-1">{h.label}</span>{p.view.opts.row_height === h.h && <CheckIcon className="size-4" />}
        </button>
      ))}
    </div>
  );
}

// ---- 填色: a colour for the rows a condition picks
function ColorPanel(p: PanelProps) {
  const edit = useEdit(p);
  const rules = p.view.opts.colors;
  const [palette, setPalette] = React.useState<number | null>(null);
  const put = (l: ViewOpts["colors"]) => edit(() => ({ colors: l }));
  return (
    <div className="flex w-[560px] max-w-full flex-col gap-3 p-1" data-testid="panel-color">
      <Title>{t("设置填色条件", "Row colours")}</Title>
      {rules.map((r, i) => (
        <React.Fragment key={i}>
          <div className="flex items-center gap-2">
            <Swatch size={28} fill={`var(--p-chip-${r.color % 10})`} picked={palette === i} onClick={() => setPalette(palette === i ? null : i)} aria-label={t("颜色", "Colour")} />
            {r.filter.conds[0] ? <CondLine table={p.table} meta={p.meta} cond={r.filter.conds[0]} fieldW={120} set={c => put(rules.map((x, j) => j === i ? { ...x, filter: { ...x.filter, conds: [c, ...x.filter.conds.slice(1)] } } : x))} /> : <div className="flex-1" />}
            <Button size="icon-sm" variant="ghost" aria-label={t("删除", "Delete")} onClick={() => put(rules.filter((_, j) => j !== i))}><XIcon /></Button>
          </div>
          {palette === i && <div className="flex gap-2 pl-9">{Array.from({ length: 10 }, (_, s) => (
            <Swatch key={s} fill={`var(--p-chip-${s})`} picked={r.color % 10 === s} onClick={() => { put(rules.map((x, j) => j === i ? { ...x, color: s } : x)); setPalette(null) }}>
              {r.color % 10 === s && <CheckIcon className="size-3" style={{ color: `var(--p-chip-${s}-text)` }} />}
            </Swatch>
          ))}</div>}
        </React.Fragment>
      ))}
      <div><Button size="sm" variant="ghost" onClick={() => put([...rules, { filter: { all: true, conds: [newCond(p.table)] }, color: rules.length % 10 }])}><PlusIcon />{t("添加条件", "Add condition")}</Button></div>
    </div>
  );
}
export { Checkbox, EyeIcon };
