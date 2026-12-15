// 新增字段 / 修改字段 (src/table/fields.rs): 标题, 字段类型 from the engine's list in its groups, and the
// chosen type's settings: options with their colours, a number's format, a currency, decimals, the
// most stars, a date's format and time, a number's prefix, a formula checked as typed, a default.
// Opened under the header it acts on (or 添加字段), as the desktop's popup.
import * as React from "react";
import {
  Badge, Button, Input, Label, Popover, PopoverAnchor, PopoverContent, Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue, Swatch, Switch, Textarea,
} from "@quiet/ui";
import { CheckIcon, PlusIcon, XIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import { NotesContext, useNotes } from "./notes";
import { FieldGlyph } from "./cells";
import type { TableSession } from "./engine";
import { orderedFields } from "./grid";
import type { Action, ExecResult, Field, FieldOpts, FieldType, Meta, NumberStyle, SelectOption, TableInfo, View } from "./types";

const CURRENCIES: [string, string, string, string][] = [
  ["CNY", "¥", "人民币", "Chinese yuan"], ["USD", "$", "美元", "US dollar"], ["EUR", "€", "欧元", "Euro"], ["GBP", "£", "英镑", "British pound"], ["HKD", "HK$", "港元", "Hong Kong dollar"],
  ["AED", "dh", "阿联酋迪拉姆", "UAE dirham"], ["AUD", "A$", "澳大利亚元", "Australian dollar"], ["BRL", "R$", "巴西雷亚尔", "Brazilian real"], ["CAD", "C$", "加拿大元", "Canadian dollar"],
  ["CHF", "CHF", "瑞士法郎", "Swiss franc"], ["INR", "₹", "印度卢比", "Indian rupee"], ["KRW", "₩", "韩元", "South Korean won"], ["RUB", "₽", "俄罗斯卢布", "Russian ruble"],
];
function numberFormats(): [string, number | null, NumberStyle][] {
  const out: [string, number | null, NumberStyle][] = [[t("默认", "Default"), null, "plain"], [t("整数", "Integer"), 0, "plain"], [t("千分位", "Thousands"), 0, "thousands"], [t("千分位（小数点）", "Thousands (decimal)"), 2, "thousands"]];
  for (let p = 1; p <= 9; p++) out.push([t("保留 {p} 位小数", "{p|one:# decimal place|other:# decimal places}", { p }), p, "plain"]);
  out.push([t("百分比", "Percent"), 0, "percent"], [t("百分比（小数点）", "Percent (decimal)"), 2, "percent"]);
  return out;
}

export interface FieldFormProps {
  table: TableInfo; view: View; meta: Meta; session: TableSession;
  /** The field to change, or null for a new one. */
  field: Field | null;
  /** A new field's place in the view (its index among the visible fields). */
  at?: number;
  anchor: { x: number; y: number };
  exec: (a: Action) => ExecResult; setView: (v: View) => void; onClose: () => void;
}

export function FieldForm({ table, view, meta, session, field, at, anchor, exec, setView, onClose }: FieldFormProps) {
  const [name, setName] = React.useState(field?.name ?? "");
  const [ty, setTy] = React.useState<FieldType>(field?.ty ?? "text");
  const [opts, setOpts] = React.useState<FieldOpts>(() => structuredClone(field?.opts ?? meta.types.find(x => x.ty === "text")!.defaults));
  const legacy = field && (field.ty === "link" || field.ty === "lookup");
  const typeMeta = meta.types.find(x => x.ty === ty)!;
  const problem = ty === "formula" ? session.formulaCheck(table.id, opts.formula ?? "") : null;
  const ok = !problem && !legacy;
  const pickType = (n: FieldType) => {
    setTy(n);
    // the new type's settings, keeping the options a select carries over
    const d = structuredClone(meta.types.find(x => x.ty === n)!.defaults);
    if ((n === "single_select" || n === "multi_select" || n === "person") && opts.options?.length) d.options = opts.options;
    if (field && n === field.ty) setOpts(structuredClone(field.opts)); else setOpts(d);
  };
  const confirm = () => {
    if (!ok) return;
    const nm = name.trim() || (field?.name ?? typeMeta.label);
    if (field) exec({ op: "changeField", t: table.id, field: { ...field, name: nm, ty, opts } });
    else {
      const r = exec({ op: "addField", t: table.id, ty, name: nm, opts });
      // where it was asked for in this view (向左/向右插入, or last)
      if (r.id != null && at !== undefined) {
        const ids = orderedFields(table, view).filter(f => !view.opts.hidden.includes(f.id) || true).map(f => f.id).filter(x => x !== r.id);
        const vis = orderedFields(table, view).filter(f => !view.opts.hidden.includes(f.id));
        const before = vis[at]?.id;
        const i = before === undefined ? ids.length : ids.indexOf(before);
        ids.splice(i < 0 ? ids.length : i, 0, r.id);
        const vw = session.base().tables.find(x => x.id === table.id)?.views.find(x => x.id === view.id) ?? view;
        setView({ ...vw, opts: { ...vw.opts, order: ids.slice(1) } });
      }
    }
    onClose();
  };
  const groups = [...new Set(meta.types.map(x => x.group))];
  const notes = useNotes(React.useContext(NotesContext));
  return (
    <Popover open onOpenChange={o => { if (!o) onClose() }}>
      <PopoverAnchor asChild><span style={{ position: "fixed", left: anchor.x, top: anchor.y, width: 1, height: 1 }} /></PopoverAnchor>
      <PopoverContent padded={false} className="flex max-h-[min(640px,calc(100vh-32px))] w-[340px] flex-col" data-testid="field-form"
        onKeyDown={e => { e.stopPropagation(); if (e.key === "Enter" && (e.metaKey || e.ctrlKey || (e.target as HTMLElement).tagName === "INPUT")) { e.preventDefault(); confirm() } }}>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
          <Block label={t("标题", "Title")}>
            <Input autoFocus value={name} placeholder={t("请输入字段标题", "Field title")} onChange={e => setName(e.target.value)} data-testid="field-name" />
          </Block>
          <Block label={t("字段类型", "Field type")}>
            <Select value={ty} onValueChange={v => pickType(v as FieldType)} disabled={!!legacy || (field !== null && table.fields[0]?.id === field.id && false)}>
              <SelectTrigger className="w-full" data-testid="field-type"><SelectValue /></SelectTrigger>
              <SelectContent className="max-h-80">
                {groups.map(g => (
                  <SelectGroup key={g}>
                    <SelectLabel>{g}</SelectLabel>
                    {meta.types.filter(x => x.group === g && x.ty !== "link" && x.ty !== "lookup").map(x => (
                      // 笔记 needs a table that is a file of the library: greyed, with why, in one kept inside a page
                      x.ty === "note" && !notes?.allowed && field?.ty !== "note"
                        ? <SelectItem key={x.ty} value={x.ty} disabled icon={<FieldGlyph ty={x.ty} />} title={t("独立的数据库才能加笔记列", "Only a database of its own can have a notes column")}>
                          <span className="flex flex-col"><span>{x.label}</span><span aria-hidden className="text-xs text-muted-foreground">{t("独立的数据库才能加笔记列", "Only a database of its own can have a notes column")}</span></span></SelectItem>
                        : <SelectItem key={x.ty} value={x.ty} icon={<FieldGlyph ty={x.ty} />}>{x.label}</SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </Block>
          <Settings ty={ty} opts={opts} setOpts={setOpts} table={table} meta={meta} problem={problem} field={field} />
        </div>
        <div className="flex justify-end gap-2 border-t border-border p-3">
          <Button variant="outline" size="sm" onClick={onClose}>{t("取消", "Cancel")}</Button>
          <Button size="sm" disabled={!ok} onClick={confirm} data-testid="field-ok">{t("确定", "OK")}</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Block({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return <div className="flex flex-col gap-2"><Label className="text-muted-foreground text-xs font-normal">{label}</Label>{children}</div>;
}
function SwitchRow({ label, on, set }: { label: string; on: boolean; set: (on: boolean) => void }) {
  return <label className="flex h-6 items-center gap-2 text-sm"><span className="flex-1">{label}</span><Switch checked={on} onCheckedChange={set} /></label>;
}

function Settings({ ty, opts, setOpts, table, meta, problem, field }: {
  ty: FieldType; opts: FieldOpts; setOpts: (o: FieldOpts) => void; table: TableInfo; meta: Meta; problem: { start: number; end: number; msg: string } | null; field: Field | null;
}) {
  const set = (o: Partial<FieldOpts>) => setOpts({ ...opts, ...o });
  const def = <Block label={t("默认值", "Default")}><Input value={opts.default ?? ""} placeholder={t("请输入默认值", "Default value")} onChange={e => set({ default: e.target.value })} /></Block>;
  switch (ty) {
    case "text": case "phone": case "email": case "url": case "location": case "barcode": return def;
    case "attachment": case "checkbox": case "note": return null;
    case "single_select": case "multi_select": case "person": return <Options opts={opts} set={set} person={ty === "person"} />;
    case "number": return <><NumberFormat opts={opts} set={set} />{def}</>;
    case "currency": {
      const sym = opts.currency || "¥";
      return <>
        <Block label={t("货币", "Currency")}>
          <Select value={sym} onValueChange={v => set({ currency: v })}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">{CURRENCIES.map(c => <SelectItem key={c[0]} value={c[1]}>{`${c[0]} - ${c[1]} ${t(c[2], c[3])}`}</SelectItem>)}</SelectContent>
          </Select>
        </Block>
        <Decimals opts={opts} set={set} max={4} sample={p => `${sym}1,000${p > 0 ? "." + "0".repeat(p) : ""}`} />
        {def}
      </>;
    }
    case "progress": return <Decimals opts={opts} set={set} max={2} sample={p => `50${p > 0 ? "." + "0".repeat(p) : ""}%`} />;
    case "rating": {
      const max = !opts.max ? 5 : Math.min(opts.max, 10);
      return <Block label={t("最大分值", "Most stars")}>
        <Select value={String(max)} onValueChange={v => set({ max: Number(v) })}>
          <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{Array.from({ length: 10 }, (_, i) => <SelectItem key={i} value={String(i + 1)}>{i + 1}</SelectItem>)}</SelectContent>
        </Select>
      </Block>;
    }
    case "date": return <><DateFormat opts={opts} set={set} meta={meta} />
      <SwitchRow label={t("显示时间", "Show time")} on={!!opts.time} set={on => set({ time: on })} />
      <SwitchRow label={t("新记录默认填入创建日期", "New records get the date they're made")} on={opts.default === "now"} set={on => set({ default: on ? "now" : "" })} /></>;
    case "created_time": case "modified_time": return <><DateFormat opts={opts} set={set} meta={meta} /><SwitchRow label={t("显示时间", "Show time")} on={!!opts.time} set={on => set({ time: on })} /></>;
    case "auto_number": return <Block label={t("编号前缀", "Prefix")}><Input value={opts.prefix ?? ""} placeholder={t("编号前缀，例如 NO.", "A prefix, e.g. NO.")} onChange={e => set({ prefix: e.target.value })} /></Block>;
    case "formula": return <Formula opts={opts} set={set} table={table} meta={meta} problem={problem} self={field?.id ?? null} />;
    case "link": case "lookup": return <p className="text-xs leading-[18px] text-placeholder">{t("这个字段来自有多张表的旧文件：它照常显示，设置不能再修改。", "This field comes from an older file with several tables: it shows as before, its settings can no longer change.")}</p>;
  }
}

function NumberFormat({ opts, set }: { opts: FieldOpts; set: (o: Partial<FieldOpts>) => void }) {
  const fmts = numberFormats();
  const at = Math.max(0, fmts.findIndex(f => f[1] === (opts.precision ?? null) && f[2] === (opts.style ?? "plain")));
  return <Block label={t("数字格式", "Number format")}>
    <Select value={String(at)} onValueChange={v => { const f = fmts[Number(v)]!; set({ precision: f[1], style: f[2] }) }}>
      <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent className="max-h-72">{fmts.map((f, i) => <SelectItem key={i} value={String(i)}>{f[0]}</SelectItem>)}</SelectContent>
    </Select>
  </Block>;
}
function Decimals({ opts, set, max, sample }: { opts: FieldOpts; set: (o: Partial<FieldOpts>) => void; max: number; sample: (p: number) => string }) {
  const p = opts.precision ?? 0;
  return <Block label={t("小数位数", "Decimal places")}>
    <Select value={String(p)} onValueChange={v => set({ precision: Number(v) })}>
      <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent>{Array.from({ length: max + 1 }, (_, i) => <SelectItem key={i} value={String(i)}>{`${sample(i)}`}</SelectItem>)}</SelectContent>
    </Select>
  </Block>;
}
function DateFormat({ opts, set, meta }: { opts: FieldOpts; set: (o: Partial<FieldOpts>) => void; meta: Meta }) {
  return <Block label={t("日期格式", "Date format")}>
    <Select value={opts.date ?? "slash"} onValueChange={v => set({ date: v as FieldOpts["date"] })}>
      <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
      <SelectContent>{meta.dates.map(d => <SelectItem key={d.fmt} value={d.fmt}>{opts.time ? `${d.sample} 14:00` : d.sample}</SelectItem>)}</SelectContent>
    </Select>
  </Block>;
}

function Options({ opts, set, person }: { opts: FieldOpts; set: (o: Partial<FieldOpts>) => void; person: boolean }) {
  const list = opts.options ?? [];
  const [colorOf, setColorOf] = React.useState<number | null>(null);
  const put = (l: SelectOption[]) => set({ options: l });
  return <Block label={person ? t("成员", "Members") : t("选项内容", "Options")}>
    <div className="flex max-h-64 flex-col gap-1.5 overflow-auto">
      {list.map((o, i) => (
        <React.Fragment key={o.id || `new${i}`}>
          <div className="flex items-center gap-1.5">
            {!person && <button className="flex size-[18px] shrink-0 items-center justify-center rounded-full" style={{ background: `var(--p-chip-${o.color % 20})` }} aria-label={t("颜色", "Colour")} onClick={() => setColorOf(colorOf === i ? null : i)} />}
            <Input size="sm" value={o.name} placeholder={person ? t("添加成员", "Add a member") : t("请输入选项", "Option")} onChange={e => put(list.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
            <Button size="icon-xs" variant="ghost" aria-label={t("删除", "Delete")} onClick={() => put(list.filter((_, j) => j !== i))}><XIcon /></Button>
          </div>
          {colorOf === i && <div className="flex flex-wrap gap-1.5 pl-6">{Array.from({ length: 10 }, (_, slot) => (
            <Swatch key={slot} size={20} fill={`var(--p-chip-${slot})`} picked={o.color === slot} onClick={() => { put(list.map((x, j) => j === i ? { ...x, color: slot } : x)); setColorOf(null) }}>
              {o.color === slot && <CheckIcon className="size-3" style={{ color: `var(--p-chip-${slot}-text)` }} />}
            </Swatch>
          ))}</div>}
        </React.Fragment>
      ))}
    </div>
    <div><Button size="sm" variant="ghost" onClick={() => put([...list, { id: 0, name: "", color: list.length % 10 }])}><PlusIcon />{person ? t("添加成员", "Add a member") : t("添加选项", "Add option")}</Button></div>
    {!person && list.length > 0 && <div className="flex flex-wrap gap-1">{list.filter(o => o.name).map((o, i) => <Badge key={o.id || `n${i}`} chip={o.color}>{o.name}</Badge>)}</div>}
  </Block>;
}

function Formula({ opts, set, table, meta, problem, self }: { opts: FieldOpts; set: (o: Partial<FieldOpts>) => void; table: TableInfo; meta: Meta; problem: { msg: string } | null; self: number | null }) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const [shown, setShown] = React.useState<number | null>(null);
  const insert = (s: string) => {
    const el = ref.current; const src = opts.formula ?? "";
    const a = el?.selectionStart ?? src.length, b = el?.selectionEnd ?? src.length;
    const next = src.slice(0, a) + s + src.slice(b); set({ formula: next });
    requestAnimationFrame(() => { el?.focus(); const c = a + s.length - (s.endsWith("()") ? 1 : 0); el?.setSelectionRange(c, c) });
  };
  const fns = meta.functions;
  let group = "";
  return <>
    <Block label={t("公式内容", "Formula")}>
      <Textarea ref={ref} className="min-h-20 font-mono text-xs" value={opts.formula ?? ""} placeholder={t("请输入公式", "Type a formula")} onChange={e => set({ formula: e.target.value })} data-testid="formula" />
      {problem ? <p className="text-xs text-destructive">{t(problem.msg, problem.msg)}</p> : <p className="text-xs text-muted-foreground">{t("公式有效", "The formula is valid")}</p>}
    </Block>
    <Block label={t("字段与函数", "Fields and functions")}>
      <div className="flex max-h-56 flex-col overflow-auto rounded-md border border-border py-1">
        <div className="px-2 py-1 text-xs text-muted-foreground">{t("字段引用", "Fields")}</div>
        {table.fields.filter(f => f.id !== self).map(f => (
          <button key={f.id} className="mx-1 flex h-7 items-center gap-1.5 rounded-sm px-1.5 text-left text-sm hover:bg-accent" onClick={() => insert(`{${f.name}}`)}>
            <FieldGlyph ty={f.ty} className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{f.name}</span>
          </button>
        ))}
        {fns.map((d, i) => {
          const head = d.group !== group ? (group = d.group, <div key={`h${i}`} className="px-2 py-1 text-xs text-muted-foreground">{t(d.group + "函数", d.group + " functions")}</div>) : null;
          return <React.Fragment key={d.name}>{head}
            <button className="mx-1 flex h-7 items-center gap-2 rounded-sm px-1.5 text-left hover:bg-accent" onMouseEnter={() => setShown(i)} onClick={() => insert(`${d.name}()`)}>
              <span className="shrink-0 font-mono text-xs">{d.name}</span><span className="truncate text-xs text-muted-foreground">{d.sig}</span>
            </button></React.Fragment>;
        })}
      </div>
      {shown !== null && fns[shown] && <div className="flex flex-col gap-1 text-xs"><span className="font-mono">{fns[shown]!.sig}</span><span className="text-muted-foreground">{t(fns[shown]!.desc, fns[shown]!.desc)}</span></div>}
    </Block>
  </>;
}
