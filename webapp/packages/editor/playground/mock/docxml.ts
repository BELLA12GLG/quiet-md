// A small DocxXML reader / writer for the mock engine (only until crates/web-core lands: the real
// reader and writer are fdl_core's). It reads crates/core/tests/fixtures/all-blocks.xml and the
// guides well enough to draw them; it makes no promise of a byte-exact round trip.
import type { BlockKind, InlineObject, Marks, RenderBlock, Span, TableCell } from "@quiet/core";

export interface MBlock extends Omit<RenderBlock, "id" | "children"> { id: number; children: number[]; parent: number | null }
export interface MDoc { title: Span[]; icon: string | null; cover: string | null; blocks: Map<number, MBlock>; roots: number[]; next: number; rawHead: string }

const OBJ = "￼";
const HEADING = /^h([1-9])$/;

export function newBlock(doc: MDoc, kind: BlockKind, spans: Span[] = [], parent: number | null = null): MBlock {
  const b: MBlock = { id: doc.next++, kind, spans, align: "left", bg: null, folded: false, comments: [], children: [], parent };
  doc.blocks.set(b.id, b);
  return b;
}

export function emptyDoc(): MDoc { return { title: [], icon: null, cover: null, blocks: new Map(), roots: [], next: 1, rawHead: "" } }

/** Parse DocxXML (a sequence of top-level elements, no single root). */
export function readDocxml(xml: string, doc: MDoc = emptyDoc()): { doc: MDoc; ids: number[] } {
  const dom = new DOMParser().parseFromString(`<doc>${xml}</doc>`, "application/xml");
  const root = dom.documentElement;
  if (root.querySelector("parsererror")) throw new Error("bad DocxXML: " + root.querySelector("parsererror")!.textContent);
  const ids: number[] = [];
  for (const el of elements(root)) {
    if (el.tagName === "title") {
      doc.title = inline(el); doc.icon = el.getAttribute("icon"); doc.cover = el.getAttribute("cover");
      continue;
    }
    if (el.tagName === "properties") { doc.rawHead += new XMLSerializer().serializeToString(el); continue }
    ids.push(...readBlock(doc, el, null));
  }
  return { doc, ids };
}

function elements(el: Element): Element[] { return Array.from(el.children) }

function common(b: MBlock, el: Element) {
  const a = el.getAttribute("align"); if (a === "center" || a === "right" || a === "justify") b.align = a;
  b.bg = el.getAttribute("background-color");
  b.folded = el.getAttribute("folded") === "true";
  const c = el.getAttribute("comment-ids"); if (c) b.comments = c.split(/\s+/);
}

/** One element → blocks (a `<ul>` gives one per `<li>`). */
function readBlock(doc: MDoc, el: Element, parent: number | null): number[] {
  const tag = el.tagName;
  const h = HEADING.exec(tag);
  const make = (kind: BlockKind, textEl: Element | null, childEls: Element[]) => {
    const b = newBlock(doc, kind, textEl ? inline(textEl) : [], parent);
    common(b, el);
    for (const c of childEls) b.children.push(...readBlock(doc, c, b.id));
    return [b.id];
  };
  // text-bearing elements: their text is the direct text and inline children; block children nest
  const split = (e: Element): [Element, Element[]] => {
    const kids = elements(e).filter(c => BLOCK_TAGS.has(c.tagName));
    return [e, kids];
  };
  if (h) return make({ t: "heading", level: +h[1]!, seqAuto: el.getAttribute("seq") === "auto" }, el, []);
  switch (tag) {
    case "p": { const [t, k] = split(el); return make({ t: "text" }, t, k) }
    case "ul": case "ol": {
      const out: number[] = [];
      for (const li of elements(el)) {
        const kind: BlockKind = tag === "ul" ? { t: "bullet" } : { t: "ordered", seq: li.getAttribute("seq") ? +li.getAttribute("seq")! : null };
        let [t, k] = split(li);
        // `<li><p>x</p><p>y</p></li>`: the first p is the item's text
        let textEl: Element | null = t;
        if (k[0]?.tagName === "p" && !directText(li)) { textEl = k[0]; k = k.slice(1) }
        const b = newBlock(doc, kind, textEl ? inline(textEl) : [], parent);
        common(b, li);
        for (const c of k) b.children.push(...readBlock(doc, c, b.id));
        out.push(b.id);
      }
      return out;
    }
    case "checkbox": { const [t, k] = split(el); return make({ t: "todo", done: el.getAttribute("done") === "true" }, t, k) }
    case "blockquote": return make({ t: "quote" }, null, elements(el));
    case "callout": return make({ t: "callout", emoji: el.getAttribute("emoji") ?? "💡", bg: el.getAttribute("background-color"), border: el.getAttribute("border-color"), textColor: el.getAttribute("text-color"), md: null }, null, elements(el));
    case "grid": return make({ t: "grid" }, null, elements(el));
    case "column": return make({ t: "column", ratio: +(el.getAttribute("width-ratio") ?? "0.5") }, null, elements(el));
    case "hr": return make({ t: "divider" }, null, []);
    case "pre": {
      const code = el.querySelector("code")?.textContent ?? "";
      const b = newBlock(doc, { t: "code", lang: el.getAttribute("lang") ?? "plaintext", caption: el.getAttribute("caption"), wrap: el.getAttribute("wrap") === "true", showCode: el.getAttribute("view") !== "code" ? true : true, raw: el.getAttribute("md-raw") === "true", lines: el.getAttribute("line-numbers") !== "false" }, [{ text: code, marks: {} }], parent);
      common(b, el);
      return [b.id];
    }
    case "img": {
      const b = newBlock(doc, { t: "image", src: el.getAttribute("href") ?? el.getAttribute("path") ?? "", srcKind: el.hasAttribute("href") ? "href" : "path", width: num(el.getAttribute("width")), height: num(el.getAttribute("height")), caption: el.getAttribute("caption"), crop: null, share: num(el.getAttribute("width-ratio")) }, [], parent);
      common(b, el);
      return [b.id];
    }
    case "whiteboard": return make({ t: "board", height: +(el.getAttribute("height") ?? "360"), scene: el.textContent ?? "" }, null, []);
    case "table": {
      const b = newBlock(doc, { t: "table", colWidths: [], headerRows: 0, headerCol: false, caption: el.getAttribute("caption"), nowrap: [], rows: [] }, [], parent);
      const k = b.kind as Extract<BlockKind, { t: "table" }>;
      k.colWidths = Array.from(el.querySelectorAll("colgroup > col")).map(c => +(c.getAttribute("width") ?? "100"));
      k.headerRows = el.querySelectorAll("thead > tr").length;
      for (const tr of Array.from(el.querySelectorAll("tr"))) {
        const row: TableCell[] = [];
        for (const td of elements(tr)) {
          const cell: TableCell = { blocks: [], bg: td.getAttribute("background-color"), valign: td.getAttribute("vertical-align"), colspan: +(td.getAttribute("colspan") ?? "1"), rowspan: +(td.getAttribute("rowspan") ?? "1") };
          for (const c of elements(td)) cell.blocks.push(...readBlock(doc, c, b.id));
          row.push(cell);
        }
        k.rows.push(row);
      }
      return [b.id];
    }
    case "file": return make({ t: "file", file: { src: el.getAttribute("path") ?? el.getAttribute("href") ?? "", name: el.getAttribute("name") ?? "" } }, null, []);
    case "sub-page-list": return make({ t: "subPageList" }, null, []);
    default: {
      const b = newBlock(doc, { t: "raw", tag, summary: "" }, [], parent);
      (b as MBlock & { xml?: string }).xml = new XMLSerializer().serializeToString(el);
      return [b.id];
    }
  }
}

const BLOCK_TAGS = new Set(["p", "ul", "ol", "checkbox", "blockquote", "callout", "grid", "column", "hr", "pre", "img", "whiteboard", "table", "file", "h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8", "h9", "sub-page-list", "countdown", "datatable"]);
function num(s: string | null) { return s == null ? null : +s }
function directText(el: Element) { return Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent!.trim() !== "") || elements(el).some(c => !BLOCK_TAGS.has(c.tagName)) }

/** Inline content of a text element, block children skipped. */
export function inline(el: Element): Span[] {
  const out: Span[] = [];
  const walk = (n: Node, m: Marks) => {
    if (n.nodeType === 3) { push(out, n.textContent!.replace(/\n\s*$/, ""), m); return }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    if (BLOCK_TAGS.has(e.tagName)) return;
    const mm: Marks = { ...m };
    const obj = (o: InlineObject) => out.push({ text: OBJ, marks: { ...m, inline: o } });
    switch (e.tagName) {
      case "b": case "strong": mm.bold = true; break;
      case "em": case "i": mm.italic = true; break;
      case "u": mm.underline = true; break;
      case "del": case "s": mm.strike = true; break;
      case "code": mm.code = true; break;
      case "a": mm.link = e.getAttribute("href") ?? ""; break;
      case "span": { const c = e.getAttribute("text-color"), b = e.getAttribute("background-color"); if (c) mm.color = c; if (b) mm.bg = b; break }
      case "br": push(out, "\n", m); return;
      case "latex": obj({ t: "equation", latex: e.textContent ?? "" }); return;
      case "footnote-ref": obj({ t: "footnote", id: e.getAttribute("id") ?? "" }); return;
      case "cite": obj(e.getAttribute("type") === "doc" ? { t: "docLink", id: e.getAttribute("href") ?? "", title: e.textContent ?? "" } : { t: "other", tag: "cite" }); return;
      case "comment": { mm.comments = [...(m.comments ?? []), e.getAttribute("id") ?? ""]; break }
      default: if (!["span"].includes(e.tagName)) { obj({ t: "other", tag: e.tagName }); return }
    }
    for (const c of Array.from(e.childNodes)) walk(c, mm);
  };
  for (const c of Array.from(el.childNodes)) walk(c, {});
  // trim the pretty-printer's indentation before nested blocks
  const last = out[out.length - 1];
  if (last && !last.marks.inline) { last.text = last.text.replace(/\s+$/, m => (m.includes("\n") ? "" : m)); if (!last.text) out.pop() }
  if (out[0] && !out[0].marks.inline) out[0].text = out[0].text.replace(/^\n\s*/, "");
  return out.filter(s => s.text !== "");
}

export function push(out: Span[], text: string, m: Marks) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && !last.marks.inline && !m.inline && sameMarks(last.marks, m)) last.text += text;
  else out.push({ text, marks: m });
}
export function sameMarks(a: Marks, b: Marks) {
  return !!a.bold === !!b.bold && !!a.italic === !!b.italic && !!a.underline === !!b.underline && !!a.strike === !!b.strike && !!a.code === !!b.code
    && a.link === b.link && a.color === b.color && a.bg === b.bg && (a.comments ?? []).join() === (b.comments ?? []).join() && !a.inline && !b.inline;
}

// —— writer ——
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (s: string) => esc(s).replace(/"/g, "&quot;");

export function writeSpans(spans: Span[]): string {
  let s = "";
  for (const sp of spans) {
    const m = sp.marks;
    if (m.inline) {
      const o = m.inline;
      s += o.t === "equation" ? `<latex>${esc(o.latex)}</latex>` : o.t === "footnote" ? `<footnote-ref id="${attr(o.id)}"/>` : o.t === "docLink" ? `<cite type="doc" href="${attr(o.id)}">${esc(o.title)}</cite>` : `<${o.t === "other" ? o.tag : o.t}/>`;
      continue;
    }
    let t = esc(sp.text).replace(/\n/g, "<br/>");
    if (m.code) t = `<code>${t}</code>`;
    if (m.color || m.bg) t = `<span${m.color ? ` text-color="${attr(m.color)}"` : ""}${m.bg ? ` background-color="${attr(m.bg)}"` : ""}>${t}</span>`;
    if (m.strike) t = `<del>${t}</del>`;
    if (m.underline) t = `<u>${t}</u>`;
    if (m.italic) t = `<em>${t}</em>`;
    if (m.bold) t = `<b>${t}</b>`;
    if (m.link != null) t = `<a href="${attr(m.link)}">${t}</a>`;
    s += t;
  }
  return s;
}

export function writeBlocks(doc: MDoc, ids: number[], ind = ""): string {
  let s = "", i = 0;
  while (i < ids.length) {
    const b = doc.blocks.get(ids[i]!)!;
    if (b.kind.t === "bullet" || b.kind.t === "ordered") {
      const t = b.kind.t, tag = t === "bullet" ? "ul" : "ol";
      s += `${ind}<${tag}>\n`;
      while (i < ids.length && doc.blocks.get(ids[i]!)!.kind.t === t) {
        const li = doc.blocks.get(ids[i]!)!;
        const seq = li.kind.t === "ordered" && li.kind.seq != null ? ` seq="${li.kind.seq}"` : "";
        s += `${ind}  <li${seq}${attrs(li)}>${writeSpans(li.spans)}${kids(doc, li, ind + "  ")}</li>\n`;
        i++;
      }
      s += `${ind}</${tag}>\n`;
      continue;
    }
    s += writeOne(doc, b, ind);
    i++;
  }
  return s;
}
function attrs(b: MBlock) {
  return (b.align !== "left" ? ` align="${b.align}"` : "") + (b.bg ? ` background-color="${attr(b.bg)}"` : "") + (b.folded ? ` folded="true"` : "") + (b.comments.length ? ` comment-ids="${b.comments.join(" ")}"` : "");
}
function kids(doc: MDoc, b: MBlock, ind: string) { return b.children.length ? "\n" + writeBlocks(doc, b.children, ind + "  ") + ind : "" }
function writeOne(doc: MDoc, b: MBlock, ind: string): string {
  const k = b.kind, a = attrs(b);
  switch (k.t) {
    case "text": return `${ind}<p${a}>${writeSpans(b.spans)}${kids(doc, b, ind)}</p>\n`;
    case "heading": return `${ind}<h${k.level}${k.seqAuto ? ` seq="auto"` : ""}${a}>${writeSpans(b.spans)}</h${k.level}>\n`;
    case "todo": return `${ind}<checkbox done="${k.done}"${a}>${writeSpans(b.spans)}${kids(doc, b, ind)}</checkbox>\n`;
    case "quote": return `${ind}<blockquote${a}>\n${writeBlocks(doc, b.children, ind + "  ")}${ind}</blockquote>\n`;
    case "callout": return `${ind}<callout emoji="${attr(k.emoji)}"${k.bg ? ` background-color="${k.bg}"` : ""}${k.border ? ` border-color="${k.border}"` : ""}${a}>\n${writeBlocks(doc, b.children, ind + "  ")}${ind}</callout>\n`;
    case "grid": return `${ind}<grid${a}>\n${writeBlocks(doc, b.children, ind + "  ")}${ind}</grid>\n`;
    case "column": return `${ind}<column width-ratio="${k.ratio}">\n${writeBlocks(doc, b.children, ind + "  ")}${ind}</column>\n`;
    case "divider": return `${ind}<hr${a}/>\n`;
    case "code": return `${ind}<pre lang="${attr(k.lang)}"${k.caption != null ? ` caption="${attr(k.caption)}"` : ""}${k.wrap ? ` wrap="true"` : ""}${a}><code>${esc(b.spans.map(s => s.text).join(""))}</code></pre>\n`;
    case "image": return `${ind}<img href="${attr(k.src)}"${k.width ? ` width="${k.width}"` : ""}${k.caption != null ? ` caption="${attr(k.caption)}"` : ""}${a}/>\n`;
    case "raw": return ind + ((b as MBlock & { xml?: string }).xml ?? `<${k.tag}/>`) + "\n";
    default: return `${ind}<p${a}>${writeSpans(b.spans)}</p>\n`;
  }
}

export function writeDoc(doc: MDoc): string {
  const t = `<title${doc.icon ? ` icon="${attr(doc.icon)}"` : ""}${doc.cover ? ` cover="${attr(doc.cover)}"` : ""}>${writeSpans(doc.title)}</title>\n`;
  return t + (doc.rawHead ? doc.rawHead + "\n" : "") + writeBlocks(doc, doc.roots);
}
