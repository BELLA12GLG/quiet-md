// 属性: the page's front matter as a panel under the title (src/editor/props.rs props_el), while 设置 ›
// 外观 › 文档属性 is on: 属性 ▾ folding it, then a row a property — its
// name (148 wide, the type's glyph; a click opens 属性类型 / 重命名 / 删除属性) and its value by type: text,
// a number, a date typed in place, a checkbox, a list's chips with 添加…. Every change is one
// `{op:"setProps"}` (one undo step) of YAML the engine's fdl_core::props rewrote (only the property's lines);
// an engine without those (the playground's mock) shows the panel read-only from a reading of its own.
import { useEffect, useRef, useState } from "react";
import type { Engine, Op, Prop as EngineProp, PropValue } from "@quiet/core";
import type { EditorApi } from "./api";
import { Icon, MenuItem, MenuLabel, MenuSep, Popover, follow } from "./ui";
import { t } from "./strings";
import { readProps, type Kind, type Prop } from "./props-read";

/** The engine's props:: functions, as the shell hands them over (EditorHooks.engine). */
export type PropsEngine = Pick<Engine, "propsParse" | "propsSet" | "propsRemove" | "propsRename" | "propsMove" | "propsFreeKey" | "colorPalette" | "customColor">;

/** The data table's glyph for the same kind of field (props.rs Kind::glyph). */
const GLYPH: Record<string, string> = { text: "type", list: "list", number: "list-ordered", checkbox: "todo-check", date: "alarm-clock", datetime: "alarm-clock" };
const KINDS: [Exclude<Kind, null>, string][] = [["text", "文本"], ["list", "列表"], ["number", "数字"], ["checkbox", "复选框"], ["date", "日期"], ["datetime", "日期和时间"]];

/** A list item's chip colour: the same words, the same colour, on every page (props.rs slot). */
const slot = (s: string) => { let h = 7; for (const b of new TextEncoder().encode(s)) h = (h * 31 + b) >>> 0; return h % 9 };
const CHIP = ["gray", "red", "orange", "yellow", "green", "blue", "purple", "gray", "blue"];

const isNumber = (s: string) => /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s);
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const isDateTime = (s: string) => /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s);
const display = (p: Prop) => Array.isArray(p.value) ? (p.value as string[]).join(", ") : p.value === null || p.value === undefined ? "" : String(p.value);

/** props::Value::convert: what carries over does, words that don't fit stay words. */
function convert(p: Prop, kind: Exclude<Kind, null>): PropValue {
  const list = Array.isArray(p.value);
  const text = list ? ((p.value as string[])[0] ?? "") : p.kind === null ? "" : display(p);
  const fits = kind === "number" ? isNumber(text) : kind === "date" || kind === "datetime" ? isDate(text) || isDateTime(text)
    : kind === "checkbox" ? p.kind === "checkbox" || /^(true|false)$/i.test(text) : true;
  if (!fits && text) return { kind: "text", value: list ? display(p) : text };
  switch (kind) {
    case "text": return { kind, value: list ? display(p) : text };
    case "list": return { kind, value: list ? p.value as string[] : text ? [text] : [] };
    case "number": return { kind, value: isNumber(text) ? text : "" };
    case "checkbox": return { kind, value: p.value === true || /^true$/i.test(text) };
    case "date": return { kind, value: isDate(text) || isDateTime(text) ? text.slice(0, 10) : "" };
    case "datetime": return { kind, value: isDateTime(text) ? text : isDate(text) ? `${text}T00:00` : "" };
  }
}
/** props::Value::typed: what was typed into a field of `kind`. */
function typed(kind: Exclude<Kind, null>, raw: string): PropValue {
  const s = raw.trim();
  if (kind === "number" && (isNumber(s) || !s)) return { kind, value: s };
  if (kind === "date" && (isDate(s) || !s)) return { kind, value: s };
  if (kind === "datetime" && (isDateTime(s) || !s)) return { kind, value: s.replace(" ", "T") };
  if (kind === "datetime" && isDate(s)) return { kind, value: `${s}T00:00` };
  return { kind: "text", value: s };
}

type Edit = { what: "value" | "key" | "item"; key: string } | { what: "new" | "source" } | null;

export function PropsPanel({ api, changed }: { api: EditorApi; changed: Set<() => void> }) {
  const [folded, setFolded] = useState(false);
  const [edit, setEdit] = useState<Edit>(null);
  const [menu, setMenu] = useState<{ key: string; el: HTMLElement } | null>(null);
  const [, redraw] = useState(0);
  // the panel's fields are its own: their typing is not the page's (the input layer listens on the root)
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const stop = (e: Event) => { if ((e.target as Element).matches?.("input, textarea")) e.stopPropagation() };
    const kinds = ["beforeinput", "input", "compositionstart", "compositionupdate", "compositionend", "paste", "cut", "copy"];
    for (const k of kinds) el.addEventListener(k, stop);
    return () => { for (const k of kinds) el.removeEventListener(k, stop) };
  });
  // another pane's or an undo's properties (Change.props): read again
  useEffect(() => { const f = () => redraw(n => n + 1); changed.add(f); return () => { changed.delete(f) } }, [changed]);
  useEffect(() => { const f = () => { if (api.doc?.props && !api.readOnly) { setFolded(false); setEdit({ what: "new" }) } }; adders.set(api, f); return () => { adders.delete(api) } }, [api]);
  if (!api.doc?.props) return null;
  const src = api.session.props?.() ?? "";
  const eng = api.engine?.() ?? undefined;
  const ro = api.readOnly || !eng?.propsSet;
  let props: Prop[];
  try { props = eng?.propsParse ? (eng.propsParse(src) as EngineProp[]).map(p => ({ key: p.key, kind: p.kind as Kind, value: p.value })) : readProps(src) } catch { props = readProps(src) }
  props = props.filter((p, i) => props.findIndex(q => q.key === p.key) === i);
  if (!props.length && edit?.what !== "new" && edit?.what !== "source") return null;

  const write = (yaml: string) => { api.exec({ op: "setProps", yaml } as Op); redraw(n => n + 1) };
  const set = (key: string, v: PropValue) => write(eng!.propsSet!(src, key, v));
  const done = () => setEdit(null);
  const source = edit?.what === "source";

  return (
    <div ref={box} className="q-props" data-testid="doc-props" contentEditable={false} onMouseDown={e => e.stopPropagation()}>
      <button type="button" className="q-props-head" onMouseDown={e => e.preventDefault()} onClick={() => setFolded(f => !f)}>
        <span className="q-props-chev" data-folded={folded || undefined}><Icon name="chevron-down" size={14} /></span>{t("属性")}
      </button>
      {!folded && source && <SourceField src={src} onDone={yaml => { if (yaml !== src) write(yaml); done() }} />}
      {!folded && !source && props.map(p => (
        <div key={p.key} className="q-props-row">
          {edit?.what === "key" && edit.key === p.key
            ? <Field className="q-props-key q-props-field" initial={p.key} onDone={v => { const k = v.trim().replace(/[:：]$/, "").trim(); if (k && k !== p.key) write(eng!.propsRename!(src, p.key, k)); done() }} />
            : <button type="button" className="q-props-key" data-open={menu?.key === p.key || undefined} disabled={ro} onClick={e => setMenu({ key: p.key, el: e.currentTarget })}>
                <Icon name={p.kind ? GLYPH[p.kind]! : "code"} size={14} /><span>{p.key}</span></button>}
          <div className="q-props-val" data-kind={p.kind ?? "raw"}>{value(p)}</div>
        </div>
      ))}
      {!folded && !source && !ro && (edit?.what === "new"
        ? <Field className="q-props-key q-props-field" initial="" placeholder={t("属性名称")} onDone={v => {
            const k = v.trim().replace(/[:：]$/, "").trim();
            if (k) write(eng!.propsSet!(src, eng!.propsFreeKey ? eng!.propsFreeKey(src, k) : k, { kind: "text", value: "" }));
            done();
          }} />
        : <button type="button" className="q-props-key q-props-add" onClick={() => setEdit({ what: "new" })}><Icon name="plus" size={14} /><span>{t("添加属性")}</span></button>)}
      {menu && (() => {
        const p = props.find(q => q.key === menu.key);
        if (!p) return null;
        return (
          <Popover anchor={follow(menu.el.getBoundingClientRect(), menu.el)} onClose={() => setMenu(null)} width={200}>
            <MenuLabel>{t("属性类型")}</MenuLabel>
            {KINDS.map(([k, label]) => <MenuItem key={k} icon={GLYPH[k]} label={t(label)} selected={p.kind === k}
              onSelect={() => { setMenu(null); if (p.kind !== k) set(p.key, convert(p, k)) }} />)}
            <MenuSep />
            <MenuItem icon="pen-line" label={t("重命名")} onSelect={() => { setMenu(null); setEdit({ what: "key", key: p.key }) }} />
            <MenuItem icon="code" label={t("在源码中编辑")} onSelect={() => { setMenu(null); setEdit({ what: "source" }) }} />
            <MenuItem icon="trash-2" label={t("删除属性")} destructive onSelect={() => { setMenu(null); write(eng!.propsRemove!(src, p.key)) }} />
          </Popover>
        );
      })()}
    </div>
  );

  function value(p: Prop) {
    const key = p.key;
    switch (p.kind) {
      case "checkbox":
        return <span role="checkbox" aria-checked={!!p.value} className={`q-check${p.value ? " q-on" : ""}`}
          onClick={() => { if (!ro) set(key, { kind: "checkbox", value: !p.value }) }}>{p.value ? <Icon name="check" size={13} /> : null}</span>;
      case "list": {
        const items = p.value as string[];
        return <>
          {items.map((it, i) => <span key={i} className="q-props-chip" style={{ background: `var(--q-B-${CHIP[slot(it)]})` }}>{it}
            {!ro && <button type="button" aria-label={t("清除")} onClick={() => set(key, { kind: "list", value: items.filter((_, j) => j !== i) })}><Icon name="x" size={10} /></button>}</span>)}
          {!ro && (edit?.what === "item" && edit.key === key
            ? <Field className="q-props-item" initial="" onDone={v => { const s = v.trim(); if (s) set(key, { kind: "list", value: [...items, ...s.split(",").map(x => x.trim()).filter(Boolean)] }); done() }} keep={v => { const s = v.trim(); if (s) set(key, { kind: "list", value: [...items, s] }) }} />
            : <button type="button" className="q-props-more" onClick={() => setEdit({ what: "item", key })}>{t("添加…")}</button>)}
        </>;
      }
      case null: return <code>{String(p.value)}</code>;
      default: {
        const kind = p.kind!;
        if (!ro && edit?.what === "value" && edit.key === key)
          return <Field className="q-props-text" initial={display(p)} type={kind === "date" ? "date" : kind === "datetime" ? "datetime-local" : "text"}
            onDone={v => { const nv = typed(kind, v); if (String(nv.value) !== display(p)) set(key, nv); done() }} />;
        const shown = display(p);
        return <span className={`q-props-text${shown ? "" : " q-props-empty"}`} onClick={() => { if (!ro) setEdit({ what: "value", key }) }}>{shown || t("空")}</span>;
      }
    }
  }
}

/** A field that commits on Enter or blur and gives up on Esc; `keep` takes Enter and goes on (a list's next item). */
function Field({ initial, onDone, keep, className, placeholder, type = "text" }: { initial: string; onDone(v: string): void; keep?(v: string): void; className?: string; placeholder?: string; type?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const out = useRef(false);
  useEffect(() => { ref.current?.focus(); ref.current?.select() }, []);
  const finish = (v: string | null) => { if (out.current) return; out.current = true; onDone(v ?? initial) };
  return <input ref={ref} className={className} type={type} defaultValue={type === "datetime-local" ? initial.slice(0, 16) : initial} placeholder={placeholder}
    onKeyDown={e => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); finish(null) }
      else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
        e.preventDefault();
        if (keep && e.currentTarget.value.trim()) { keep(e.currentTarget.value); e.currentTarget.value = "" } else finish(e.currentTarget.value);
      }
    }}
    onBlur={e => finish(e.currentTarget.value)} />;
}

/** 在源码中编辑: the YAML in a box, written back on leaving it (Esc: as it was). */
function SourceField({ src, onDone }: { src: string; onDone(yaml: string): void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus() }, []);
  return <textarea ref={ref} className="q-props-yaml" defaultValue={src} rows={Math.max(3, src.split("\n").length)} spellCheck={false}
    onKeyDown={e => { e.stopPropagation(); if (e.key === "Escape") onDone(src) }} onBlur={e => onDone(e.currentTarget.value)} />;
}

/** The header's 添加属性 (cover.rs): a name to type in the panel. */
const adders = new WeakMap<EditorApi, () => void>();
export const addProp = (api: EditorApi) => adders.get(api)?.();
