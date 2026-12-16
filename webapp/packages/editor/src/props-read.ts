// A front matter read without the engine (props.tsx): the flat YAML most of it is, as props::parse
// would type it; what this cannot read comes back as written (kind null).
export type Kind = "text" | "list" | "number" | "checkbox" | "date" | "datetime" | null;
export interface Prop { key: string; kind: Kind; value: unknown }

/** props::LIST_KEYS: a list even when written as one word. */
const LIST_KEYS = ["tags", "aliases", "cssclasses"];
const unquote = (s: string) => { const m = /^(["'])(.*)\1$/.exec(s.trim()); return m ? m[2]! : s.trim() };

/** The flat YAML of most front matter: `key: value`, `key: [a, b]`, `key:` then `- a` lines. */
export function readProps(src: string): Prop[] {
  const out: Prop[] = [];
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^([^\s#-][^:]*):(?:\s+(.*))?$/.exec(lines[i]!.trimEnd());
    if (!m) continue;
    const key = m[1]!.trim(), raw = (m[2] ?? "").trim();
    if (!raw) {
      const items: string[] = [];
      while (i + 1 < lines.length && /^\s+-\s*/.test(lines[i + 1]!)) items.push(unquote(lines[++i]!.replace(/^\s+-\s*/, "")));
      // nested maps and the like: as written
      if (!items.length && i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]!)) {
        const body = [lines[i]!]; while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]!)) body.push(lines[++i]!);
        out.push({ key, kind: null, value: body.join("\n") }); continue;
      }
      out.push({ key, kind: items.length || LIST_KEYS.includes(key) ? "list" : "text", value: items.length || LIST_KEYS.includes(key) ? items : "" });
      continue;
    }
    if (/^\[.*\]$/.test(raw)) { out.push({ key, kind: "list", value: raw.slice(1, -1).split(",").map(unquote).filter(Boolean) }); continue }
    if (LIST_KEYS.includes(key)) { out.push({ key, kind: "list", value: [unquote(raw)] }); continue }
    if (raw === "true" || raw === "false") { out.push({ key, kind: "checkbox", value: raw === "true" }); continue }
    if (/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(raw)) { out.push({ key, kind: "number", value: raw }); continue }
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) { out.push({ key, kind: "date", value: raw }); continue }
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(raw)) { out.push({ key, kind: "datetime", value: raw }); continue }
    out.push({ key, kind: "text", value: unquote(raw) });
  }
  // a key written twice: the panel shows the first
  return out.filter((p, i) => out.findIndex(q => q.key === p.key) === i);
}

