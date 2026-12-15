// A mock `DocSession` in TypeScript, standing in for crates/web-core (L1) until it lands. It follows
// the contract in @quiet/core and the desktop's editor::Core closely enough to drive the editor view:
// typing, Enter / Backspace / merges, cross-block deletes, marks, indent, turn into, moves, paste,
// Markdown shortcuts and undo. The real behaviour is fdl_core's; where this differs, fdl_core wins.
import type { BlockId, BlockKind, Change, Copied, DocSession, Engine, Extra, Thread, Typing, InlineObject, Marks, Op, Pos, RenderBlock, Selection, Span } from "@quiet/core";
import { emptyDoc, newBlock, push, readDocxml, sameMarks, writeBlocks, writeDoc, writeSpans, type MBlock, type MDoc } from "./docxml";

const TITLE = 0;
const TEXTUAL = new Set(["text", "heading", "bullet", "ordered", "todo", "code"]);
const NESTS = new Set(["text", "bullet", "ordered", "todo"]);
const CONTAINER = new Set(["quote", "callout", "grid", "column"]);

const len = (spans: Span[]) => spans.reduce((n, s) => n + s.text.length, 0);
const textOf = (spans: Span[]) => spans.map(s => s.text).join("");
const clone = <T,>(x: T): T => structuredClone(x);

export function slice(spans: Span[], from: number, to: number): Span[] {
  const out: Span[] = [];
  let at = 0;
  for (const s of spans) {
    const a = Math.max(from, at), b = Math.min(to, at + s.text.length);
    if (a < b) out.push({ text: s.text.slice(a - at, b - at), marks: { ...s.marks } });
    at += s.text.length;
  }
  return out;
}
export function normalize(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) { if (s.marks.inline) out.push(s); else push(out, s.text, s.marks) }
  return out;
}
function splice(spans: Span[], from: number, to: number, ins: Span[]): Span[] {
  return normalize([...slice(spans, 0, from), ...ins, ...slice(spans, to, Infinity)]);
}
/** The marks typing at `at` carries: the character before's (links and objects don't spread). */
function marksAt(spans: Span[], at: number): Marks {
  const before = slice(spans, Math.max(0, at - 1), at)[0] ?? slice(spans, at, at + 1)[0];
  if (!before) return {};
  const { link: _l, inline: _i, comments: _c, ...m } = before.marks;
  return m;
}

interface Snap { doc: MDoc; sel: Selection; extra: Extra }

const graphemes = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
/** Where the grapheme cluster before `at` starts (UTF-16). */
function graphemeBefore(t: string, at: number): number {
  if (!graphemes) return at - ((t.codePointAt(at - 2) ?? 0) > 0xffff && at >= 2 ? 2 : 1);
  let start = 0;
  for (const g of graphemes.segment(t)) { if (g.index >= at) break; start = g.index }
  return start;
}
/** Where the grapheme cluster at `at` ends. */
function graphemeAfter(t: string, at: number): number {
  if (!graphemes) return at + ((t.codePointAt(at) ?? 0) > 0xffff ? 2 : 1);
  for (const g of graphemes.segment(t)) if (g.index + g.segment.length > at) return g.index + g.segment.length;
  return t.length;
}

export class MockSession implements DocSession {
  doc: MDoc;
  sel: Selection = { anchor: { block: TITLE, offset: 0 }, head: { block: TITLE, offset: 0 } };
  ext: Extra = null;
  gen = 1;
  pending: Marks | null = null;
  private undoStack: Snap[] = [];
  private redoStack: Snap[] = [];
  private coalesce: string | null = null;
  private group = 0;
  private grouped = false;
  // the Change being built
  private touched = new Set<BlockId>();
  private removedSet = new Set<BlockId>();
  private structural = false;
  private titleChanged = false;

  constructor(doc: MDoc) {
    this.doc = doc;
    if (!doc.roots.length) doc.roots.push(newBlock(doc, { t: "text" }).id);
    const first = this.units()[0] ?? TITLE;
    this.sel = { anchor: { block: first, offset: 0 }, head: { block: first, offset: 0 } };
  }

  // —— reads ——
  title() { return this.doc.title }
  icon() { return this.doc.icon }
  cover() { return this.doc.cover }
  roots() { return this.doc.roots.slice() }
  block(id: BlockId): RenderBlock {
    const b = this.doc.blocks.get(id);
    if (!b) throw new Error(`no block ${id}`);
    return { id: b.id, kind: b.kind, spans: b.spans, align: b.align, bg: b.bg, folded: b.folded, comments: b.comments, children: b.children };
  }
  selection() { return this.sel }
  generation() { return this.gen }
  units(): BlockId[] {
    const out: BlockId[] = [];
    const walk = (ids: number[]) => {
      let hideBelow = 0;
      for (const id of ids) {
        const b = this.doc.blocks.get(id)!;
        if (b.kind.t === "heading") { if (hideBelow && b.kind.level > hideBelow) continue; hideBelow = b.folded ? b.kind.level : 0 }
        else if (hideBelow) continue;
        if (TEXTUAL.has(b.kind.t)) out.push(id);
        if (b.kind.t === "table") for (const row of b.kind.rows) for (const c of row) walk(c.blocks);
        if (!b.folded || CONTAINER.has(b.kind.t)) walk(b.children);
      }
    };
    walk(this.doc.roots);
    return out;
  }
  serialize() { return new TextEncoder().encode(writeDoc(this.doc)) }
  extra(): Extra { return this.ext }
  threads(): Thread[] { return [] }
  props(): string | null { return null }
  setTyping(_t: Typing) {}
  wordAt(block: BlockId, offset: number): [number, number] | null {
    const t = this.b(block)?.spans.map(s => s.text).join("") ?? "";
    let a = offset, b = offset;
    while (a > 0 && /\w/.test(t[a - 1]!)) a--;
    while (b < t.length && /\w/.test(t[b]!)) b++;
    return a < b ? [a, b] : null;
  }
  docxml() { return writeDoc(this.doc) }
  receive(bytes: Uint8Array): Change {
    const { doc, ids } = readDocxml(new TextDecoder().decode(bytes));
    doc.roots = ids;
    this.doc = doc; this.structural = true; this.titleChanged = true;
    return this.finish();
  }
  dispose() {}

  // —— helpers ——
  private b(id: BlockId) { return this.doc.blocks.get(id)! }
  private spansOf(id: BlockId) { return id === TITLE ? this.doc.title : this.b(id).spans }
  private setSpans(id: BlockId, s: Span[]) { if (id === TITLE) { this.doc.title = normalize(s); this.titleChanged = true } else { this.b(id).spans = normalize(s); this.touched.add(id) } }
  private siblings(id: BlockId): number[] {
    const p = this.b(id).parent;
    if (p == null) return this.doc.roots;
    const pb = this.b(p);
    if (pb.kind.t === "table") for (const row of pb.kind.rows) for (const c of row) if (c.blocks.includes(id)) return c.blocks;
    return pb.children;
  }
  private order(a: Pos, b: Pos): [Pos, Pos] {
    if (a.block === b.block) return a.offset <= b.offset ? [a, b] : [b, a];
    if (a.block === TITLE) return [a, b];
    if (b.block === TITLE) return [b, a];
    const u = this.units();
    return u.indexOf(a.block) <= u.indexOf(b.block) ? [a, b] : [b, a];
  }
  private caret(p: Pos) { this.sel = { anchor: { ...p }, head: { ...p } }; this.ext = null }
  private remove(id: BlockId) {
    // (already out of its list when a merge moved its children up: indexOf -1 would drop the last one)
    const sib = this.siblings(id), at = sib.indexOf(id);
    if (at >= 0) sib.splice(at, 1);
    const drop = (i: number) => { const b = this.b(i); b.children.forEach(drop); if (b.kind.t === "table") b.kind.rows.flat().forEach(c => c.blocks.forEach(drop)); this.doc.blocks.delete(i); this.removedSet.add(i); this.touched.delete(i) };
    drop(id);
    this.structural = true;
  }
  private insertAfter(ref: BlockId, b: MBlock) {
    const sib = this.siblings(ref);
    b.parent = this.b(ref).parent;
    sib.splice(sib.indexOf(ref) + 1, 0, b.id);
    this.touched.add(b.id); this.structural = true;
  }
  private snapshot(): Snap { return { doc: clone(this.doc), sel: clone(this.sel), extra: clone(this.ext) } }
  private record(kind: string) {
    if (this.group && this.grouped) return;
    if (kind === "type" && this.coalesce === "type") return;
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 500) this.undoStack.shift();
    this.redoStack = [];
    this.coalesce = kind;
    if (this.group) this.grouped = true;
  }
  private finish(): Change {
    const c: Change = { blocks: [...this.touched].filter(id => this.doc.blocks.has(id)), removed: [...this.removedSet], structure: this.structural, title: this.titleChanged, selection: this.sel, extra: this.ext, generation: ++this.gen };
    this.touched.clear(); this.removedSet.clear(); this.structural = false; this.titleChanged = false;
    return c;
  }
  private diffAll(before: MDoc) {
    for (const [id, b] of this.doc.blocks) { const o = before.blocks.get(id); if (!o || JSON.stringify(o) !== JSON.stringify(b)) this.touched.add(id) }
    for (const id of before.blocks.keys()) if (!this.doc.blocks.has(id)) this.removedSet.add(id);
    this.structural = true; this.titleChanged = true;
  }

  /** Delete the selected text (and blocks between); the caret lands at the start. */
  private deleteSelection(): boolean {
    if (this.ext && "blocks" in this.ext && this.ext.blocks.length) {
      const ids = this.ext.blocks;
      const u = this.units();
      const firstUnit = u.indexOf(ids[0]!);
      const anchorBefore = u.slice(0, Math.max(0, firstUnit)).reverse().find(id => !ids.includes(id));
      const sib = this.siblings(ids[0]!), at = sib.indexOf(ids[0]!);
      for (const id of ids) if (this.doc.blocks.has(id)) this.remove(id);
      const fresh = newBlock(this.doc, { t: "text" }, [], null);
      // leave an empty paragraph where the blocks were, as the desktop does
      fresh.parent = sib === this.doc.roots ? null : this.b(sib[0] ?? anchorBefore ?? -1)?.parent ?? null;
      sib.splice(Math.min(at, sib.length), 0, fresh.id);
      this.touched.add(fresh.id);
      this.caret({ block: fresh.id, offset: 0 });
      return true;
    }
    const [s, e] = this.order(this.sel.anchor, this.sel.head);
    if (s.block === e.block && s.offset === e.offset) return false;
    if (s.block === e.block) { this.setSpans(s.block, splice(this.spansOf(s.block), s.offset, e.offset, [])); this.caret(s); return true }
    const tail = slice(this.spansOf(e.block), e.offset, Infinity);
    this.setSpans(s.block, [...slice(this.spansOf(s.block), 0, s.offset), ...tail]);
    if (e.block !== TITLE && s.block !== TITLE) {
      const u = this.units();
      const mid = u.slice(u.indexOf(s.block) + 1, u.indexOf(e.block) + 1);
      const endKids = this.b(e.block).children.slice();
      for (const id of mid) if (id !== e.block && this.doc.blocks.has(id) && !this.isAncestor(id, e.block)) this.remove(id);
      // the last block's children move up to where it was
      if (this.doc.blocks.has(e.block)) {
        const sib = this.siblings(e.block);
        const at = sib.indexOf(e.block);
        for (const k of endKids) this.b(k).parent = this.b(e.block).parent;
        sib.splice(at, 1, ...endKids);
        this.b(e.block).children = [];
        this.remove(e.block);
      }
    }
    this.caret(s);
    return true;
  }
  private isAncestor(a: BlockId, b: BlockId) { for (let p = this.b(b).parent; p != null; p = this.b(p).parent) if (p === a) return true; return false }

  private insertSpans(ins: Span[]) {
    const p = this.sel.head;
    this.setSpans(p.block, splice(this.spansOf(p.block), p.offset, p.offset, ins));
    this.caret({ block: p.block, offset: p.offset + len(ins) });
  }

  /** Markdown shortcuts at the start of a paragraph, as editor::Core applies them on a space. */
  private markdown(id: BlockId) {
    if (id === TITLE) return;
    const b = this.b(id);
    if (b.kind.t !== "text") return;
    const t = textOf(b.spans);
    const rules: [RegExp, BlockKind][] = [
      [/^#{1,9} $/, { t: "heading", level: t.trim().length, seqAuto: false }],
      [/^[-*+] $/, { t: "bullet" }], [/^1[.)] $/, { t: "ordered", seq: null }],
      [/^\[[ xX]?\] $/, { t: "todo", done: /x/i.test(t) }],
    ];
    for (const [re, kind] of rules) if (re.test(t)) {
      b.kind = kind; this.setSpans(id, []); this.caret({ block: id, offset: 0 }); return;
    }
    if (t === "> ") { this.setSpans(id, []); this.wrap(id, { t: "quote" }); return }
    if (t === "---" || t === "***") { b.kind = { t: "divider" }; this.setSpans(id, []); const n = newBlock(this.doc, { t: "text" }); this.insertAfter(id, n); this.caret({ block: n.id, offset: 0 }); return }
    if (/^```\w*$/.test(t)) { b.kind = { t: "code", lang: t.slice(3) || "plaintext", caption: null, wrap: false, showCode: true, raw: false, lines: true }; this.setSpans(id, []); this.caret({ block: id, offset: 0 }) }
  }
  private wrap(id: BlockId, kind: BlockKind) {
    const sib = this.siblings(id), at = sib.indexOf(id);
    const w = newBlock(this.doc, kind, [], this.b(id).parent);
    sib.splice(at, 1, w.id);
    w.children = [id]; this.b(id).parent = w.id;
    this.touched.add(w.id); this.touched.add(id); this.structural = true;
  }

  private enter() {
    const p = this.sel.head;
    if (p.block === TITLE) { const first = this.units()[0]; const n = newBlock(this.doc, { t: "text" }, slice(this.doc.title, p.offset, Infinity)); this.setSpans(TITLE, slice(this.doc.title, 0, p.offset)); this.doc.roots.unshift(n.id); this.touched.add(n.id); this.structural = true; this.caret({ block: n.id, offset: 0 }); void first; return }
    const b = this.b(p.block);
    if (b.kind.t === "code") { this.insertSpans([{ text: "\n", marks: {} }]); return }
    const empty = len(b.spans) === 0;
    if (empty && b.kind.t !== "text") {
      // an empty list item / heading: outdent if nested, else turn into text
      if (b.parent != null && NESTS.has(this.b(b.parent).kind.t)) { this.outdent([p.block]); return }
      b.kind = { t: "text" }; this.touched.add(b.id); return;
    }
    if (empty && b.parent != null && CONTAINER.has(this.b(b.parent).kind.t) && this.b(b.parent).kind.t !== "column" && this.siblings(b.id).at(-1) === b.id && this.siblings(b.id).length > 1) {
      // leave a quote / callout from its last empty line
      const parent = b.parent;
      this.remove(b.id);
      const n = newBlock(this.doc, { t: "text" });
      this.insertAfter(parent, n); this.caret({ block: n.id, offset: 0 }); return;
    }
    const keep = slice(b.spans, 0, p.offset), move = slice(b.spans, p.offset, Infinity);
    const kind: BlockKind = b.kind.t === "heading" ? { t: "text" } : b.kind.t === "todo" ? { t: "todo", done: false } : b.kind.t === "ordered" ? { t: "ordered", seq: null } : clone(b.kind);
    if (p.offset === 0 && len(b.spans) > 0) {
      // at the start: a new empty block before, the caret stays with the text
      const n = newBlock(this.doc, kind.t === "text" || b.kind.t === "heading" ? { t: "text" } : kind);
      const sib = this.siblings(b.id); n.parent = b.parent; sib.splice(sib.indexOf(b.id), 0, n.id);
      this.touched.add(n.id); this.structural = true; this.caret({ block: b.id, offset: 0 }); return;
    }
    this.setSpans(b.id, keep);
    const n = newBlock(this.doc, kind, normalize(move));
    if (b.children.length && !b.folded && NESTS.has(b.kind.t)) { n.parent = b.id; b.children.unshift(n.id); this.touched.add(n.id); this.structural = true }
    else this.insertAfter(b.id, n);
    this.caret({ block: n.id, offset: 0 });
  }

  private backspace() {
    const p = this.sel.head;
    if (p.offset > 0) {
      // a whole grapheme cluster (👍🏽, 👨‍👩‍👧, é), as core.rs
      const step = p.offset - graphemeBefore(textOf(this.spansOf(p.block)), p.offset);
      this.setSpans(p.block, splice(this.spansOf(p.block), p.offset - step, p.offset, []));
      this.caret({ block: p.block, offset: p.offset - step });
      return;
    }
    if (p.block === TITLE) return;
    const b = this.b(p.block);
    if (b.kind.t !== "text" && b.kind.t !== "code") { b.kind = { t: "text" }; this.touched.add(b.id); return }
    if (b.parent != null && NESTS.has(this.b(b.parent).kind.t) && this.siblings(b.id)[0] !== b.id) { /* fall through to merge */ }
    else if (b.parent != null && NESTS.has(this.b(b.parent).kind.t)) { this.outdent([b.id]); return }
    else if (b.parent != null && (this.b(b.parent).kind.t === "quote" || this.b(b.parent).kind.t === "callout") && this.siblings(b.id)[0] === b.id) {
      // the first line of a quote: lift it out before the quote
      const q = b.parent; const sib = this.siblings(q);
      this.b(q).children.shift(); b.parent = this.b(q).parent; sib.splice(sib.indexOf(q), 0, b.id);
      this.touched.add(q); this.structural = true;
      if (!this.b(q).children.length) this.remove(q);
      return;
    }
    const u = this.units(), i = u.indexOf(b.id);
    const prev = i > 0 ? u[i - 1]! : TITLE;
    if (prev !== TITLE && this.b(prev).kind.t === "code" && b.kind.t !== "code" && len(b.spans)) { this.caret({ block: prev, offset: len(this.b(prev).spans) }); return }
    // a divider just before: drop it instead
    const sib = this.siblings(b.id), si = sib.indexOf(b.id);
    if (si > 0 && this.b(sib[si - 1]!).kind.t === "divider") { this.remove(sib[si - 1]!); return }
    const at = len(this.spansOf(prev));
    this.setSpans(prev, [...this.spansOf(prev), ...b.spans]);
    const kids = b.children.slice();
    if (prev !== TITLE && kids.length) { for (const k of kids) this.b(k).parent = prev; this.b(prev).children.push(...kids); b.children = []; this.touched.add(prev) }
    else if (kids.length) { const s2 = this.siblings(b.id); s2.splice(s2.indexOf(b.id) + 1, 0, ...kids); for (const k of kids) this.b(k).parent = b.parent; b.children = [] }
    this.remove(b.id);
    this.caret({ block: prev, offset: at });
  }

  private deleteForward() {
    const p = this.sel.head, n = len(this.spansOf(p.block));
    if (p.offset < n) { const step = graphemeAfter(textOf(this.spansOf(p.block)), p.offset) - p.offset; this.setSpans(p.block, splice(this.spansOf(p.block), p.offset, p.offset + step, [])); return }
    const u = this.units(), i = p.block === TITLE ? -1 : u.indexOf(p.block);
    const next = u[i + 1];
    if (next == null) return;
    this.caret({ block: next, offset: 0 });
    this.backspace();
  }

  private indent(ids: BlockId[]) {
    for (const id of ids) {
      const sib = this.siblings(id), i = sib.indexOf(id);
      const prev = sib[i - 1];
      if (prev == null || !NESTS.has(this.b(prev).kind.t)) continue;
      sib.splice(i, 1); this.b(prev).children.push(id); this.b(id).parent = prev;
      this.touched.add(prev); this.touched.add(id); this.structural = true;
    }
  }
  private outdent(ids: BlockId[]) {
    for (const id of ids.slice().reverse()) {
      const b = this.b(id); if (b.parent == null) continue;
      const parent = this.b(b.parent);
      if (!NESTS.has(parent.kind.t)) continue;
      const sib = parent.children, i = sib.indexOf(id);
      // the siblings after it become its children (as editor::Core does)
      const after = sib.splice(i);
      after.shift();
      for (const a of after) this.b(a).parent = id;
      b.children.push(...after);
      const outer = this.siblings(parent.id);
      outer.splice(outer.indexOf(parent.id) + 1, 0, id); b.parent = parent.parent;
      this.touched.add(parent.id); this.touched.add(id); this.structural = true;
    }
  }
  private selectedBlocks(): BlockId[] {
    if (this.ext && "blocks" in this.ext) return this.ext.blocks;
    const [s, e] = this.order(this.sel.anchor, this.sel.head);
    if (s.block === TITLE) return [];
    const u = this.units();
    return u.slice(u.indexOf(s.block), u.indexOf(e.block) + 1);
  }
  /** Top-most blocks of a selection (children of selected ones dropped). */
  private tops(ids: BlockId[]) { return ids.filter(id => !ids.some(o => o !== id && this.isAncestor(o, id))) }

  private forEachRange(f: (id: BlockId, from: number, to: number) => void) {
    if (this.ext && "blocks" in this.ext) { for (const id of this.ext.blocks) f(id, 0, len(this.b(id).spans)); return }
    const [s, e] = this.order(this.sel.anchor, this.sel.head);
    if (s.block === e.block) { f(s.block, s.offset, e.offset); return }
    const u = this.units();
    const mid = s.block === TITLE ? u.slice(0, u.indexOf(e.block) + 1) : u.slice(u.indexOf(s.block), u.indexOf(e.block) + 1);
    if (s.block === TITLE) f(TITLE, s.offset, len(this.doc.title));
    for (const id of mid) f(id, id === s.block ? s.offset : 0, id === e.block ? e.offset : len(this.b(id).spans));
  }
  private mapMarks(f: (m: Marks) => Marks) {
    this.forEachRange((id, a, b) => { if (a < b) { const sp = this.spansOf(id); this.setSpans(id, [...slice(sp, 0, a), ...slice(sp, a, b).map(s => ({ text: s.text, marks: s.marks.inline ? s.marks : f({ ...s.marks }) })), ...slice(sp, b, Infinity)]) } });
  }
  private collapsed() { const { anchor: a, head: h } = this.sel; return !this.ext && a.block === h.block && a.offset === h.offset }

  exec(op: Op): Change {
    switch (op.op) {
      case "select": {
        // a caret that stays where it is keeps the marks toggled there (the input layer re-sends the
        // DOM's caret after every read-back)
        const s = op.selection, same = s.anchor.block === this.sel.anchor.block && s.anchor.offset === this.sel.anchor.offset && s.head.block === this.sel.head.block && s.head.offset === this.sel.head.offset;
        this.sel = clone(s); this.ext = op.extra ?? null; this.coalesce = null; if (!same) this.pending = null;
        break;
      }
      case "insertText": {
        this.record("type");
        this.deleteSelection();
        const p = this.sel.head;
        const marks = this.pending ?? marksAt(this.spansOf(p.block), p.offset);
        const code = p.block !== TITLE && this.b(p.block).kind.t === "code";
        this.insertSpans([{ text: op.text, marks: code ? {} : marks }]);
        if (op.text === " " || op.text === "`") this.markdown(p.block);
        if (/^`{3}\w*$/.test(textOf(this.spansOf(p.block))) && op.text === "`") this.markdown(p.block);
        break;
      }
      case "replaceInBlock": {
        this.record("type");
        const sp = this.spansOf(op.block);
        // as core.rs replace_in_block: the pending marks, else those at the start; none in code or the title
        const plain = op.block === TITLE || this.b(op.block).kind.t === "code";
        this.setSpans(op.block, splice(sp, op.from, op.to, [{ text: op.text, marks: plain ? {} : this.pending ?? marksAt(sp, op.from) }]));
        this.caret({ block: op.block, offset: op.from + op.text.length });
        if (op.text.endsWith(" ")) this.markdown(op.block);
        break;
      }
      case "enter": this.record("enter"); this.deleteSelection(); this.enter(); break;
      case "softBreak": this.record("type"); this.deleteSelection(); this.insertSpans([{ text: "\n", marks: {} }]); break;
      case "backspace": this.record("delete"); if (!this.deleteSelection()) this.backspace(); break;
      case "deleteForward": this.record("delete"); if (!this.deleteSelection()) this.deleteForward(); break;
      case "deleteWordBack": {
        this.record("delete");
        if (this.deleteSelection()) break;
        const p = this.sel.head, t = textOf(this.spansOf(p.block)).slice(0, p.offset);
        if (!t) { this.backspace(); break }
        const seg = [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(t)];
        let from = p.offset;
        for (let i = seg.length - 1; i >= 0; i--) { from = seg[i]!.index; if (seg[i]!.isWordLike) break }
        this.setSpans(p.block, splice(this.spansOf(p.block), from, p.offset, [])); this.caret({ block: p.block, offset: from });
        break;
      }
      case "deleteToStart": { this.record("delete"); if (this.deleteSelection()) break; const p = this.sel.head; this.setSpans(p.block, splice(this.spansOf(p.block), 0, p.offset, [])); this.caret({ block: p.block, offset: 0 }); break }
      case "indent": this.record("indent"); this.indent(this.tops(this.selectedBlocks())); break;
      case "outdent": this.record("indent"); this.outdent(this.tops(this.selectedBlocks())); break;
      case "toggleMark": {
        this.record("mark");
        if (this.collapsed()) { const p = this.sel.head; const m = this.pending ?? marksAt(this.spansOf(p.block), p.offset); this.pending = { ...m, [op.mark]: m[op.mark] ? undefined : true }; break }
        let all = true;
        this.forEachRange((id, a, b) => { for (const s of slice(this.spansOf(id), a, b)) if (!s.marks[op.mark] && !s.marks.inline) all = false });
        this.mapMarks(m => { if (all) delete m[op.mark]; else m[op.mark] = true; return m });
        break;
      }
      case "setLink": this.record("mark"); this.mapMarks(m => { if (op.href == null) delete m.link; else m.link = op.href; return m }); break;
      case "setColor": this.record("mark"); this.mapMarks(m => { if (op.color !== undefined) { if (op.color) m.color = op.color; else delete m.color } if (op.bg !== undefined) { if (op.bg) m.bg = op.bg; else delete m.bg } return m }); break;
      case "turnInto": {
        this.record("turn");
        const kind: BlockKind = op.kind === "heading" ? { t: "heading", level: op.level ?? 1, seqAuto: false } : op.kind === "ordered" ? { t: "ordered", seq: null } : op.kind === "todo" ? { t: "todo", done: false }
          : op.kind === "code" ? { t: "code", lang: "plaintext", caption: null, wrap: false, showCode: true, raw: false, lines: true } : op.kind === "callout" ? { t: "callout", emoji: "💡", bg: "light-orange", border: "orange", textColor: null, md: null } : { t: op.kind } as BlockKind;
        const ids = this.tops(this.selectedBlocks().length ? this.selectedBlocks() : [this.sel.head.block]).filter(i => i !== TITLE);
        if (kind.t === "quote" || kind.t === "callout") { if (ids.length) { const first = ids[0]!; this.wrap(first, kind); const w = this.b(first).parent!; for (const id of ids.slice(1)) { const s = this.siblings(id); s.splice(s.indexOf(id), 1); this.b(w).children.push(id); this.b(id).parent = w } } break }
        for (const id of ids) { const b = this.b(id); if (b.kind.t === "code" && kind.t !== "code") b.spans = normalize(b.spans); b.kind = clone(kind); this.touched.add(id) }
        break;
      }
      case "setAlign": this.record("align"); for (const id of this.selectedBlocks().length ? this.selectedBlocks() : [this.sel.head.block]) if (id !== TITLE) { this.b(id).align = op.align; this.touched.add(id) } break;
      case "toggleTodo": { this.record("todo"); const b = this.b(op.block); if (b.kind.t === "todo") { b.kind = { ...b.kind, done: !b.kind.done }; this.touched.add(b.id) } break }
      case "toggleFold": { const b = this.b(op.block); b.folded = !b.folded; this.touched.add(b.id); this.structural = true; break }
      case "moveBlocks": {
        this.record("move");
        const ids = this.tops(op.ids).filter(id => id !== op.target && !this.isAncestor(id, op.target));
        if (!ids.length) break;
        for (const id of ids) { const s = this.siblings(id); s.splice(s.indexOf(id), 1); const p = this.b(id).parent; if (p != null) this.touched.add(p) }
        const t = this.b(op.target);
        if (op.place === "inside") { const into = t.kind.t === "grid" ? t.children[0]! : t.id; this.b(into).children.push(...ids); for (const id of ids) this.b(id).parent = into; this.touched.add(into) }
        else if (op.place === "left" || op.place === "right") {
          // a new column beside the target (in its grid), or a new grid around it
          const col = newBlock(this.doc, { t: "column", ratio: 0.5 });
          col.children = ids; for (const id of ids) this.b(id).parent = col.id;
          if (t.kind.t === "column") {
            const g = this.b(t.parent!), at = g.children.indexOf(t.id) + (op.place === "right" ? 1 : 0);
            g.children.splice(at, 0, col.id); col.parent = g.id;
            const n = g.children.length; for (const c of g.children) { (this.b(c).kind as { ratio: number }).ratio = 1 / n; this.touched.add(c) } this.touched.add(g.id);
          } else {
            const sib = this.siblings(t.id), at = sib.indexOf(t.id);
            const g = newBlock(this.doc, { t: "grid" }, [], t.parent);
            const other = newBlock(this.doc, { t: "column", ratio: 0.5 }, [], g.id);
            other.children = [t.id]; t.parent = other.id; col.parent = g.id;
            g.children = op.place === "left" ? [col.id, other.id] : [other.id, col.id];
            sib.splice(at, 1, g.id);
            [g, col, other].forEach(x => this.touched.add(x.id));
          }
        } else { const s = this.siblings(t.id); s.splice(s.indexOf(t.id) + (op.place === "after" ? 1 : 0), 0, ...ids); for (const id of ids) this.b(id).parent = t.parent }
        ids.forEach(id => this.touched.add(id));
        this.cleanupColumns();
        this.structural = true;
        if (this.ext && "blocks" in this.ext) this.ext = { blocks: ids };
        break;
      }
      case "paste": {
        this.record("paste");
        this.deleteSelection();
        if (op.html && /<(p|h[1-6]|ul|ol|li|pre|blockquote|div|table)\b/i.test(op.html)) { this.pasteHtml(op.html); break }
        const text = op.text ?? op.markdown ?? (op.html ? new DOMParser().parseFromString(op.html, "text/html").body.textContent ?? "" : "");
        const lines = text.replace(/\r\n?/g, "\n").split("\n");
        const p = this.sel.head;
        if (lines.length === 1 || (p.block !== TITLE && this.b(p.block).kind.t === "code")) { this.insertSpans([{ text, marks: {} }]); break }
        this.insertSpans([{ text: lines[0]!, marks: {} }]);
        for (const line of lines.slice(1)) { this.enter(); this.insertSpans([{ text: line, marks: {} }]) }
        break;
      }
      case "insertBlocks": {
        this.record("paste");
        this.deleteSelection();
        const { ids } = readDocxml(op.docxml, this.doc);
        this.placeBlocks(ids);
        break;
      }
      case "insertInline": this.record("type"); this.deleteSelection(); this.insertSpans([{ text: "￼", marks: { inline: op.object as InlineObject } }]); break;
      case "setBlock": this.record("set"); this.b(op.block).kind = clone(op.kind); this.touched.add(op.block); break;
      case "undo": case "redo": {
        const from = op.op === "undo" ? this.undoStack : this.redoStack, to = op.op === "undo" ? this.redoStack : this.undoStack;
        const s = from.pop(); if (!s) break;
        to.push(this.snapshot());
        const before = this.doc;
        this.doc = s.doc; this.sel = s.sel; this.ext = s.extra; this.coalesce = null;
        this.diffAll(before);
        break;
      }
      case "beginGroup": if (!this.group++) this.grouped = false; break;
      case "endGroup": this.group = Math.max(0, this.group - 1); break;
      case "breakCoalescing": this.coalesce = null; break;
    }
    if (op.op !== "select" && op.op !== "toggleMark") this.pending = null;
    return this.finish();
  }

  /** Pasted blocks: merge the first into the caret's block when both are text, the rest after. */
  private placeBlocks(ids: number[]) {
    const p = this.sel.head;
    if (!ids.length) return;
    if (p.block === TITLE) { this.doc.roots.unshift(...ids); this.structural = true; ids.forEach(i => this.touched.add(i)); return }
    const cur = this.b(p.block);
    const first = this.b(ids[0]!);
    let rest = ids, after = cur.id;
    const tail = slice(cur.spans, p.offset, Infinity);
    if (cur.kind.t === "text" && !len(cur.spans) && !cur.children.length) {
      // an empty paragraph takes the pasted blocks' place
      const sib = this.siblings(cur.id);
      sib.splice(sib.indexOf(cur.id), 1, ...ids);
      for (const id of ids) { this.b(id).parent = cur.parent; this.touched.add(id) }
      this.doc.blocks.delete(cur.id); this.removedSet.add(cur.id); this.structural = true;
      const u = this.units(), lastUnit = [...ids].reverse().map(id => this.lastUnitIn(id, u)).find(x => x != null);
      if (lastUnit != null) this.caret({ block: lastUnit, offset: len(this.b(lastUnit).spans) });
      else { const n = newBlock(this.doc, { t: "text" }); this.insertAfter(ids[ids.length - 1]!, n); this.caret({ block: n.id, offset: 0 }) }
      return;
    }
    if (TEXTUAL.has(first.kind.t) && first.kind.t !== "code" && !first.children.length) {
      this.setSpans(cur.id, [...slice(cur.spans, 0, p.offset), ...first.spans]);
      this.doc.blocks.delete(first.id); rest = ids.slice(1);
      if (!rest.length) { this.setSpans(cur.id, [...this.b(cur.id).spans, ...tail]); this.caret({ block: cur.id, offset: len(this.b(cur.id).spans) - len(tail) }); return }
      this.setSpans(cur.id, this.b(cur.id).spans.slice(0, Infinity).length ? slice(this.b(cur.id).spans, 0, len(this.b(cur.id).spans)) : []);
      // what followed the caret goes after the pasted blocks
      if (len(tail)) { const t = newBlock(this.doc, { t: "text" }, normalize(tail)); this.setSpans(cur.id, slice(this.b(cur.id).spans, 0, len(this.b(cur.id).spans) - 0)); rest = [...rest, t.id]; const sp = this.b(cur.id).spans; this.b(cur.id).spans = slice(sp, 0, len(sp)) }
    }
    const sib = this.siblings(after);
    sib.splice(sib.indexOf(after) + 1, 0, ...rest);
    for (const id of rest) { this.b(id).parent = cur.parent; this.touched.add(id) }
    this.structural = true;
    const u = this.units(), lastUnit = [...rest].reverse().map(id => this.lastUnitIn(id, u)).find(x => x != null);
    if (lastUnit != null) this.caret({ block: lastUnit, offset: len(this.b(lastUnit).spans) });
  }
  private lastUnitIn(id: BlockId, u: BlockId[]): BlockId | null {
    let last: BlockId | null = null;
    for (const x of u) if (x === id || this.isAncestor(id, x)) last = x;
    return last;
  }
  private pasteHtml(html: string) {
    const d = new DOMParser().parseFromString(html, "text/html");
    let xml = "";
    const inl = (el: Node): string => Array.from(el.childNodes).map(n => {
      if (n.nodeType === 3) return (n.textContent ?? "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
      if (n.nodeType !== 1) return "";
      const e = n as HTMLElement, t = e.tagName.toLowerCase(), inner = inl(e);
      const bold = t === "b" || t === "strong" || /font-weight:\s*(bold|[6-9]00)/.test(e.getAttribute("style") ?? "");
      if (t === "br") return "<br/>";
      if (t === "a") return `<a href="${(e.getAttribute("href") ?? "").replace(/"/g, "&quot;").replace(/&/g, "&amp;")}">${inner}</a>`;
      if (t === "code") return `<code>${inner}</code>`;
      if (t === "em" || t === "i") return `<em>${inner}</em>`;
      if (t === "u") return `<u>${inner}</u>`;
      if (t === "s" || t === "del" || t === "strike") return `<del>${inner}</del>`;
      return bold ? `<b>${inner}</b>` : inner;
    }).join("");
    const blk = (el: Element) => {
      for (const c of Array.from(el.children)) {
        const t = c.tagName.toLowerCase();
        if (/^h[1-6]$/.test(t)) xml += `<${t}>${inl(c)}</${t}>`;
        else if (t === "p") xml += `<p>${inl(c)}</p>`;
        else if (t === "ul" || t === "ol") xml += `<${t}>${Array.from(c.children).map(li => `<li>${inl(li)}</li>`).join("")}</${t}>`;
        else if (t === "pre") xml += `<pre lang="plaintext"><code>${(c.textContent ?? "").replace(/[&<>]/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[x]!)}</code></pre>`;
        else if (t === "blockquote") { xml += `<blockquote>`; blk(c); xml += `</blockquote>` }
        else if (t === "hr") xml += `<hr/>`;
        else if (t === "div" || t === "section" || t === "article" || t === "body" || t === "meta" || t === "style") { if (c.children.length) blk(c); else if (c.textContent?.trim()) xml += `<p>${inl(c)}</p>` }
        else if (c.textContent?.trim()) xml += `<p>${inl(c)}</p>`;
      }
    };
    blk(d.body);
    const { ids } = readDocxml(xml, this.doc);
    this.placeBlocks(ids);
  }
  private cleanupColumns() {
    for (const b of [...this.doc.blocks.values()]) {
      if (b.kind.t === "column" && !b.children.length && this.doc.blocks.has(b.id)) { const g = this.b(b.parent!); this.remove(b.id); const n = g.children.length; for (const c of g.children) (this.b(c).kind as { ratio: number }).ratio = 1 / n }
    }
    for (const g of [...this.doc.blocks.values()]) {
      if (g.kind.t === "grid" && g.children.length === 1 && this.doc.blocks.has(g.id)) {
        const col = this.b(g.children[0]!), kids = col.children, sib = this.siblings(g.id);
        sib.splice(sib.indexOf(g.id), 1, ...kids); for (const k of kids) this.b(k).parent = g.parent;
        col.children = []; this.remove(g.id);
      } else if (g.kind.t === "grid" && !g.children.length && this.doc.blocks.has(g.id)) this.remove(g.id);
    }
  }

  copy(): Copied | null {
    if (this.collapsed()) return null;
    const ids = this.ext && "blocks" in this.ext ? this.tops(this.ext.blocks) : null;
    if (ids) {
      const docxml = writeBlocks(this.doc, ids);
      const text = this.plain(ids);
      return { text, html: docxmlToHtml(docxml), docxml };
    }
    const [s, e] = this.order(this.sel.anchor, this.sel.head);
    if (s.block === e.block) {
      const sp = slice(this.spansOf(s.block), s.offset, e.offset);
      const docxml = `<p>${writeSpans(sp)}</p>`;
      return { text: textOf(sp), html: docxmlToHtml(docxml), docxml };
    }
    // a range across blocks: whole blocks in between, the ends cut
    const u = this.units(), mid = u.slice(Math.max(0, u.indexOf(s.block)), u.indexOf(e.block) + 1);
    const tmp: MDoc = { ...emptyDoc(), blocks: new Map(), next: 1 };
    const out: number[] = [];
    for (const id of mid) {
      const b = this.b(id), a = id === s.block ? s.offset : 0, z = id === e.block ? e.offset : len(b.spans);
      const c = newBlock(tmp, clone(b.kind), slice(b.spans, a, z)); c.align = b.align; out.push(c.id);
    }
    tmp.roots = out;
    const docxml = writeBlocks(tmp, out);
    return { text: out.map(id => textOf(tmp.blocks.get(id)!.spans)).join("\n"), html: docxmlToHtml(docxml), docxml };
  }
  private plain(ids: number[], depth = 0): string {
    return ids.map(id => { const b = this.b(id); return "  ".repeat(depth) + textOf(b.spans) + (b.children.length ? "\n" + this.plain(b.children, depth + 1) : "") }).join("\n");
  }
}

function docxmlToHtml(docxml: string): string {
  return docxml.replace(/<checkbox done="(true|false)"[^>]*>/g, (_, d) => `<p>${d === "true" ? "☑" : "☐"} `).replace(/<\/checkbox>/g, "</p>").replace(/<del>/g, "<s>").replace(/<\/del>/g, "</s>").replace(/<span [^>]*>/g, "<span>").replace(/<pre lang="[^"]*"[^>]*>/g, "<pre>");
}

export const mockEngine: Engine = {
  open(bytes, kind) {
    const text = new TextDecoder().decode(bytes);
    if (kind === "md") {
      const doc = emptyDoc();
      const s = new MockSession(doc);
      s.exec({ op: "paste", text });
      return s;
    }
    const { doc, ids } = readDocxml(text);
    doc.roots = ids;
    return new MockSession(doc);
  },
  strings() { return {} },
  async loadStrings() { return {} },
  /** No lexer in the mock: code stays uncoloured. */
  highlight() { return [] },
};
