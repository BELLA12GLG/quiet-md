// 属性: the page's front matter as a panel under the title (src/editor/props.rs props_el), while 设置 ›
// 外观 › 文档属性 is on: 属性 ▾ folding it, then a row a property, its name (148 wide, the type's glyph) and
// its value by type — text, a list's chips, a checkbox, a date. Read here: the engine's props::parse
// (propsParse) when the build has it, else a reading of the flat YAML a front matter mostly is; what it
// can't read shows as written. Editing comes with the engine's props::set (the "setProps" op).
import { useState } from "react";
import type { EditorApi } from "./api";
import { Icon } from "./ui";
import { t } from "./strings";

import { readProps, type Prop } from "./props-read";

/** The data table's glyph for the same kind of field (props.rs Kind::glyph). */
const GLYPH: Record<string, string> = { text: "type", list: "list", number: "list-ordered", checkbox: "todo-check", date: "alarm-clock", datetime: "alarm-clock" };

/** A list item's chip colour: the same words, the same colour, on every page (props.rs slot). */
const slot = (s: string) => { let h = 7; for (const b of new TextEncoder().encode(s)) h = (h * 31 + b) >>> 0; return h % 9 };
const CHIP = ["gray", "red", "orange", "yellow", "green", "blue", "purple", "gray", "blue"];

export function PropsPanel({ api }: { api: EditorApi }) {
  const [folded, setFolded] = useState(false);
  if (!api.doc?.props) return null;
  const src = api.session.props?.() ?? "";
  if (!src.trim()) return null;
  const engine = (api.session as { propsParse?(yaml: string): string }).propsParse;
  let props: Prop[];
  try { props = engine ? JSON.parse(engine.call(api.session, src)) as Prop[] : readProps(src) } catch { props = readProps(src) }
  if (!props.length) return null;
  return (
    <div className="q-props" data-testid="doc-props" contentEditable={false}>
      <button type="button" className="q-props-head" onMouseDown={e => e.preventDefault()} onClick={() => setFolded(f => !f)}>
        <span className="q-props-chev" data-folded={folded || undefined}><Icon name="chevron-down" size={14} /></span>{t("属性")}
      </button>
      {!folded && props.map(p => (
        <div key={p.key} className="q-props-row">
          <div className="q-props-key"><Icon name={p.kind ? GLYPH[p.kind]! : "code"} size={14} /><span>{p.key}</span></div>
          <div className="q-props-val" data-kind={p.kind ?? "raw"}>{value(p)}</div>
        </div>
      ))}
    </div>
  );
}

function value(p: Prop) {
  switch (p.kind) {
    case "list": return (p.value as string[]).map((it, i) => <span key={i} className="q-props-chip" style={{ background: `var(--q-B-${CHIP[slot(it)]})` }}>{it}</span>);
    case "checkbox": return <span role="checkbox" aria-checked={!!p.value} className={`q-check${p.value ? " q-on" : ""}`}>{p.value ? <Icon name="check" size={13} /> : null}</span>;
    case null: return <code>{String(p.value)}</code>;
    default: return <span>{String(p.value)}</span>;
  }
}
