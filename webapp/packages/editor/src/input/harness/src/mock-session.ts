// A DocSession in TypeScript with editor::Core's text semantics, enough to test the input layer before
// L1's wasm engine is in: flat blocks of marked text, the selection, the typing ops, Enter/Backspace
// as Feishu does them (an empty list item turns into text, a heading's Enter makes text), marks with
// a pending set at a collapsed caret, undo/redo by snapshots, and `receive` standing in for another
// device's edit (JSON: {block, offset, text}). Offsets are UTF-16 like the contract's.
import type { BlockId, BlockKind, Change, Copied, DocSession, Extra, Thread, Typing, Mark, Marks, Op, Pos, RenderBlock, Selection, Span } from "@quiet/core";

interface Blk { id: BlockId; kind: BlockKind; text: string; marks: Marks[]; depth: number }
interface Snap { blocks: Blk[]; sel: Selection }

const clone = (b: Blk): Blk => ({ ...b, kind: { ...b.kind } as BlockKind, marks: b.marks.slice() });
const sameMarks = (a: Marks, b: Marks) => JSON.stringify(a) === JSON.stringify(b);
const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
const words = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;

function prevGrapheme(s: string, o: number): number {
  if (!seg) return Math.max(0, o - 1);
  let last = 0;
  for (const g of seg.segment(s)) { if (g.index >= o) break; last = g.index }
  return last;
}
function nextGrapheme(s: string, o: number): number {
  if (!seg) return Math.min(s.length, o + 1);
  for (const g of seg.segment(s)) if (g.index >= o) return g.index + g.segment.length;
  return s.length;
}
function prevWord(s: string, o: number): number {
  if (!words) return 0;
  let start = 0;
  for (const w of words.segment(s.slice(0, o))) if (w.isWordLike) start = w.index; else if (w.index + w.segment.length === o && !/\s/.test(w.segment)) start = w.index;
  // Spaces just before the caret go with the word.
  return start;
}

export class MockSession implements DocSession {
  private blocks: Blk[];
  private sel: Selection;
  private gen = 1;
  private next = 100;
  private pending: Marks | null = null;
  private undos: Snap[] = [];
  private redos: Snap[] = [];
  private lastTyping = 0;
  log: Op[] = [];

  constructor(texts: (string | [string, BlockKind])[]) {
    this.blocks = texts.map((t, i) => {
      const [text, kind] = typeof t === "string" ? [t, { t: "text" } as BlockKind] : t;
      return { id: i + 1, kind, text, marks: Array.from({ length: text.length }, () => ({})), depth: 0 };
    });
    this.sel = { anchor: { block: 1, offset: 0 }, head: { block: 1, offset: 0 } };
  }

  title(): Span[] { return [{ text: "输入测试", marks: {} }] }
  icon() { return null }
  cover() { return null }
  roots(): BlockId[] { return this.blocks.map(b => b.id) }
  units(): BlockId[] { return this.roots() }
  generation() { return this.gen }
  selection(): Selection { return { anchor: { ...this.sel.anchor }, head: { ...this.sel.head } } }
  text(id: BlockId) { return this.get(id).text }
  texts() { return this.blocks.map(b => b.text) }
  depth(id: BlockId) { return this.get(id).depth }

  block(id: BlockId): RenderBlock {
    const b = this.get(id);
    const spans: Span[] = [];
    for (let i = 0; i < b.text.length; i++) {
      const m = b.marks[i] ?? {};
      const last = spans[spans.length - 1];
      if (last && sameMarks(last.marks, m)) last.text += b.text[i]; else spans.push({ text: b.text[i]!, marks: m });
    }
    return { id, kind: b.kind, spans, align: "left", bg: null, folded: false, comments: [], children: [] };
  }

  private get(id: BlockId): Blk { const b = this.blocks.find(x => x.id === id); if (!b) throw new Error(`no block ${id}`); return b }
  private idx(id: BlockId) { return this.blocks.findIndex(x => x.id === id) }
  private ordered(): [Pos, Pos] {
    const { anchor: a, head: h } = this.sel;
    const ia = this.idx(a.block), ih = this.idx(h.block);
    return ia < ih || (ia === ih && a.offset <= h.offset) ? [a, h] : [h, a];
  }
  private collapsed() { const [s, e] = this.ordered(); return s.block === e.block && s.offset === e.offset }
  private caret(p: Pos) { this.sel = { anchor: { ...p }, head: { ...p } } }
  private snapshot(typing = false) {
    const now = Date.now();
    // Typing within a second coalesces into one undo step, as the core does.
    if (typing && this.lastTyping && now - this.lastTyping < 1000 && this.undos.length) { this.lastTyping = now; return }
    this.lastTyping = typing ? now : 0;
    this.undos.push({ blocks: this.blocks.map(clone), sel: this.selection() });
    this.redos = [];
  }

  /** Delete the selection; returns changed and removed blocks. */
  private deleteSel(ch: Set<BlockId>, removed: Set<BlockId>) {
    if (this.collapsed()) return;
    const [s, e] = this.ordered();
    const a = this.get(s.block), b = this.get(e.block);
    if (a === b) { a.text = a.text.slice(0, s.offset) + a.text.slice(e.offset); a.marks.splice(s.offset, e.offset - s.offset) }
    else {
      a.text = a.text.slice(0, s.offset) + b.text.slice(e.offset);
      a.marks = a.marks.slice(0, s.offset).concat(b.marks.slice(e.offset));
      const [i, j] = [this.idx(a.id), this.idx(b.id)];
      for (const x of this.blocks.splice(i + 1, j - i)) removed.add(x.id);
    }
    ch.add(a.id);
    this.caret(s);
  }

  private marksAt(b: Blk, o: number): Marks {
    if (this.pending) return this.pending;
    const out = { ...(b.marks[o - 1] ?? b.marks[o] ?? {}) };
    const next = b.marks[o];
    // A link or inline code does not grow past its end.
    if (out.link && next?.link !== out.link) delete out.link;
    if (out.code && !next?.code) delete out.code;
    delete out.inline; delete out.comments;
    return out;
  }

  private insert(text: string, ch: Set<BlockId>) {
    const p = this.sel.head;
    const b = this.get(p.block);
    const m = this.marksAt(b, p.offset);
    b.text = b.text.slice(0, p.offset) + text + b.text.slice(p.offset);
    b.marks.splice(p.offset, 0, ...Array.from({ length: text.length }, () => ({ ...m })));
    ch.add(b.id);
    this.caret({ block: b.id, offset: p.offset + text.length });
  }

  private split(ch: Set<BlockId>) {
    const p = this.sel.head;
    const b = this.get(p.block);
    const list = b.kind.t === "bullet" || b.kind.t === "ordered" || b.kind.t === "todo";
    if (list && b.text === "") { b.kind = { t: "text" }; ch.add(b.id); return }
    const nb: Blk = { id: this.next++, kind: list ? (b.kind.t === "todo" ? { t: "todo", done: false } : { ...b.kind } as BlockKind) : { t: "text" }, text: b.text.slice(p.offset), marks: b.marks.slice(p.offset), depth: b.depth };
    if (p.offset === 0 && b.text !== "" && !list) { nb.kind = b.kind; b.kind = { t: "text" } }
    b.text = b.text.slice(0, p.offset); b.marks = b.marks.slice(0, p.offset);
    this.blocks.splice(this.idx(b.id) + 1, 0, nb);
    ch.add(b.id); ch.add(nb.id);
    this.caret({ block: nb.id, offset: 0 });
  }

  exec(op: Op): Change {
    this.log.push(op);
    const ch = new Set<BlockId>(), removed = new Set<BlockId>();
    let structure = false;
    const before = this.blocks.length;
    switch (op.op) {
      case "select":
        this.sel = { anchor: { ...op.selection.anchor }, head: { ...op.selection.head } };
        this.pending = null; this.lastTyping = 0;
        break;
      case "insertText": this.snapshot(true); this.deleteSel(ch, removed); this.insert(op.text, ch); break;
      case "softBreak": this.snapshot(); this.deleteSel(ch, removed); this.insert("\n", ch); break;
      case "replaceInBlock": {
        this.snapshot(true);
        const b = this.get(op.block);
        const m = this.marksAt(b, op.from);
        b.text = b.text.slice(0, op.from) + op.text + b.text.slice(op.to);
        b.marks.splice(op.from, op.to - op.from, ...Array.from({ length: op.text.length }, () => ({ ...m })));
        ch.add(b.id);
        // The caret where the replaced text ends (the input layer selects after anyway).
        this.caret({ block: b.id, offset: op.from + op.text.length });
        break;
      }
      case "enter": this.snapshot(); this.deleteSel(ch, removed); this.split(ch); this.pending = null; break;
      case "backspace": case "deleteForward": case "deleteWordBack": case "deleteToStart": {
        this.snapshot(op.op === "backspace" || op.op === "deleteForward");
        if (!this.collapsed()) { this.deleteSel(ch, removed); break }
        const p = this.sel.head, b = this.get(p.block);
        if (op.op === "deleteForward") {
          if (p.offset < b.text.length) { const n = nextGrapheme(b.text, p.offset); b.text = b.text.slice(0, p.offset) + b.text.slice(n); b.marks.splice(p.offset, n - p.offset); ch.add(b.id) }
          else { const nx = this.blocks[this.idx(b.id) + 1]; if (nx) { b.text += nx.text; b.marks.push(...nx.marks); this.blocks.splice(this.idx(nx.id), 1); removed.add(nx.id); ch.add(b.id) } }
          break;
        }
        if (p.offset > 0) {
          const from = op.op === "backspace" ? prevGrapheme(b.text, p.offset) : op.op === "deleteWordBack" ? prevWord(b.text, p.offset) : 0;
          b.text = b.text.slice(0, from) + b.text.slice(p.offset); b.marks.splice(from, p.offset - from);
          ch.add(b.id); this.caret({ block: b.id, offset: from });
        } else if (b.kind.t !== "text") { b.kind = { t: "text" }; ch.add(b.id) }
        else if (b.depth > 0) { b.depth--; ch.add(b.id) }
        else {
          const i = this.idx(b.id), pv = this.blocks[i - 1];
          if (pv) { const o = pv.text.length; pv.text += b.text; pv.marks.push(...b.marks); this.blocks.splice(i, 1); removed.add(b.id); ch.add(pv.id); this.caret({ block: pv.id, offset: o }) }
        }
        break;
      }
      case "indent": case "outdent": {
        this.snapshot();
        const [s, e] = this.ordered();
        for (let i = this.idx(s.block); i <= this.idx(e.block); i++) { const b = this.blocks[i]!; b.depth = Math.max(0, Math.min(6, b.depth + (op.op === "indent" ? 1 : -1))); ch.add(b.id) }
        break;
      }
      case "toggleMark": {
        if (this.collapsed()) {
          const b = this.get(this.sel.head.block);
          const cur = { ...(this.pending ?? this.marksAt(b, this.sel.head.offset)) } as Record<string, unknown>;
          if (cur[op.mark]) delete cur[op.mark]; else cur[op.mark] = true;
          this.pending = cur as Marks;
          ch.add(b.id);
          break;
        }
        this.snapshot();
        const [s, e] = this.ordered();
        const span: [Blk, number, number][] = [];
        for (let i = this.idx(s.block); i <= this.idx(e.block); i++) { const b = this.blocks[i]!; span.push([b, b.id === s.block ? s.offset : 0, b.id === e.block ? e.offset : b.text.length]) }
        const all = span.every(([b, f, t]) => b.marks.slice(f, t).every(m => (m as Record<string, unknown>)[op.mark]));
        for (const [b, f, t] of span) { for (let k = f; k < t; k++) { const m = { ...b.marks[k] } as Record<string, unknown>; if (all) delete m[op.mark]; else m[op.mark] = true; b.marks[k] = m as Marks } ch.add(b.id) }
        break;
      }
      case "setLink": {
        this.snapshot();
        const [s, e] = this.ordered();
        if (s.block === e.block) { const b = this.get(s.block); for (let k = s.offset; k < e.offset; k++) { const m = { ...b.marks[k] }; if (op.href) m.link = op.href; else delete m.link; b.marks[k] = m } ch.add(b.id) }
        break;
      }
      case "turnInto": {
        this.snapshot();
        const [s, e] = this.ordered();
        for (let i = this.idx(s.block); i <= this.idx(e.block); i++) {
          const b = this.blocks[i]!;
          const k = op.kind;
          b.kind = k === "heading" ? { t: "heading", level: op.level ?? 1, seqAuto: false } : k === "todo" ? { t: "todo", done: false } : k === "ordered" ? { t: "ordered", seq: null }
            : k === "code" ? { t: "code", lang: "", caption: null, wrap: true, showCode: true, raw: false, lines: false } : { t: k } as BlockKind;
          ch.add(b.id);
        }
        break;
      }
      case "paste": {
        this.snapshot();
        this.deleteSel(ch, removed);
        const text = op.text ?? (op.html ? new DOMParser().parseFromString(op.html, "text/html").body.innerText : "") ?? op.markdown ?? "";
        const lines = text.replace(/\r\n?/g, "\n").split("\n");
        lines.forEach((l, i) => { if (i > 0) this.split(ch); if (l) this.insert(l, ch) });
        break;
      }
      case "undo": case "redo": {
        const from = op.op === "undo" ? this.undos : this.redos, to = op.op === "undo" ? this.redos : this.undos;
        const s = from.pop();
        if (!s) break;
        to.push({ blocks: this.blocks.map(clone), sel: this.selection() });
        for (const b of this.blocks) removed.add(b.id);
        this.blocks = s.blocks; this.sel = s.sel;
        for (const b of this.blocks) { removed.delete(b.id); ch.add(b.id) }
        structure = true; this.lastTyping = 0;
        break;
      }
      default: break;
    }
    if (this.blocks.length !== before || removed.size) structure = true;
    if (op.op !== "select") this.gen++;
    return { blocks: [...ch].filter(x => !removed.has(x)), removed: [...removed], structure, title: false, selection: this.selection(), extra: null, generation: this.gen };
  }

  copy(): Copied | null { return null }
  serialize(): Uint8Array { return new TextEncoder().encode(this.texts().join("\n")) }
  extra(): Extra { return null }
  threads(): Thread[] { return [] }
  props(): string | null { return null }
  setTyping(_t: Typing) {}
  wordAt(_block: BlockId, _offset: number): [number, number] | null { return null }
  docxml(): string { return this.texts().map(t => `<p>${t.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`).join("") }
  receive(bytes: Uint8Array): Change {
    const { block, offset, text } = JSON.parse(new TextDecoder().decode(bytes)) as { block: BlockId; offset: number; text: string };
    const b = this.get(block);
    b.text = b.text.slice(0, offset) + text + b.text.slice(offset);
    b.marks.splice(offset, 0, ...Array.from({ length: text.length }, () => ({})));
    // The caret moves with the text after it.
    for (const p of [this.sel.anchor, this.sel.head]) if (p.block === block && p.offset >= offset) p.offset += text.length;
    this.gen++;
    return { blocks: [block], removed: [], structure: false, title: false, selection: this.selection(), extra: null, generation: this.gen };
  }
  dispose() {}
}

export type { Mark };
