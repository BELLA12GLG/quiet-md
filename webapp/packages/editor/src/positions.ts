// DOM selection ↔ contract positions. A block's text lives in one `[data-text]` element (the title's
// is `data-text="0"`); inside it, text nodes count their UTF-16 length and an inline object slot
// (`[data-obj]`, contenteditable=false) counts as one (its U+FFFC). Anything marked `data-skip`
// (placeholders, the trailing <br> of an empty or newline-ended block) counts as nothing.
import type { BlockId, Pos, Selection } from "@quiet/core";

export const textEl = (root: ParentNode, id: BlockId) => root.querySelector<HTMLElement>(`[data-text="${id}"]`);

/** Blocks, not the title (its row carries `data-block="0"` for the input layer). */
export const BLOCK_SEL = '[data-block]:not([data-block="0"])';

function isObj(n: Node): n is HTMLElement { return n.nodeType === 1 && (n as HTMLElement).hasAttribute("data-obj") }
function isSkip(n: Node) { return n.nodeType === 1 && (n as HTMLElement).hasAttribute("data-skip") }

/** UTF-16 length of what a node contributes to its block's text. */
function nodeLen(n: Node): number {
  if (n.nodeType === 3) return (n as Text).data.length;
  if (isObj(n)) return 1;
  if (isSkip(n) || n.nodeName === "BR") return 0;
  let s = 0;
  for (let c = n.firstChild; c; c = c.nextSibling) s += nodeLen(c);
  return s;
}

/** The `[data-text]` element a DOM point is in, if any. */
export function owningText(node: Node | null): HTMLElement | null {
  for (let n: Node | null = node; n; n = n.parentNode) {
    if (n.nodeType === 1 && (n as HTMLElement).hasAttribute("data-text")) return n as HTMLElement;
    if (n.nodeType === 1 && (n as HTMLElement).classList.contains("q-root")) return null;
  }
  return null;
}

/** A DOM point → Pos. Points outside any text (between blocks, on a block frame) snap to the
 *  nearest text: the start of the next or the end of the previous. */
export function domToPos(root: HTMLElement, node: Node, offset: number): Pos | null {
  let el = owningText(node);
  if (!el) {
    // a point in a block's frame or between blocks: take the text before / after it
    const probe = node.nodeType === 1 ? ((node as Element).childNodes[offset] ?? null) : null;
    const after = probe ? firstTextIn(probe) ?? nextTextAfter(root, probe) : nextTextAfter(root, node);
    if (after) return { block: +after.dataset.text!, offset: 0 };
    const before = prevTextBefore(root, node);
    if (before) return { block: +before.dataset.text!, offset: nodeLen(before) };
    return null;
  }
  const id = +el.dataset.text!;
  // inside an object slot: before it
  for (let n: Node | null = node; n && n !== el; n = n.parentNode) if (isObj(n)) { return { block: id, offset: offsetOf(el, n, 0) } }
  return { block: id, offset: offsetOf(el, node, offset) };
}

function offsetOf(el: HTMLElement, node: Node, offset: number): number {
  let total = 0;
  if (node === el || node.nodeType === 1) {
    // offset counts child nodes
    const kids = node.childNodes;
    let s = 0;
    for (let i = 0; i < Math.min(offset, kids.length); i++) s += nodeLen(kids[i]!);
    if (node === el) return s;
    total = s;
  } else total = Math.min(offset, nodeLen(node));
  // add everything before `node` within el
  for (let n: Node = node; n !== el; n = n.parentNode!) {
    for (let p = n.previousSibling; p; p = p.previousSibling) total += nodeLen(p);
  }
  return total;
}

function firstTextIn(n: Node): HTMLElement | null {
  if (n.nodeType !== 1) return null;
  const e = n as HTMLElement;
  return e.hasAttribute("data-text") ? e : e.querySelector<HTMLElement>("[data-text]");
}
function allTexts(root: HTMLElement) { return Array.from(root.querySelectorAll<HTMLElement>("[data-text]")) }
function nextTextAfter(root: HTMLElement, n: Node) {
  for (const t of allTexts(root)) if (n.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING && !(n.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_CONTAINED_BY)) return t;
  return null;
}
function prevTextBefore(root: HTMLElement, n: Node) {
  let last: HTMLElement | null = null;
  for (const t of allTexts(root)) { if (n.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_PRECEDING) last = t; else break }
  return last;
}

/** Pos → a DOM point (a text node and offset where possible, so the caret draws in the text). */
export function posToDom(root: HTMLElement, p: Pos): { node: Node; offset: number } | null {
  const el = textEl(root, p.block);
  if (!el) return null;
  let left = p.offset;
  const walk = (n: Node): { node: Node; offset: number } | null => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) {
        const l = (c as Text).data.length;
        if (left <= l) return { node: c, offset: left };
        left -= l;
      } else if (isObj(c)) {
        const parent = c.parentNode!, i = Array.prototype.indexOf.call(parent.childNodes, c);
        if (left === 0) return { node: parent, offset: i };
        left -= 1;
        if (left === 0) return { node: parent, offset: i + 1 };
      } else if (!isSkip(c) && c.nodeName !== "BR") {
        const r = walk(c);
        if (r) return r;
      }
    }
    return null;
  };
  const r = walk(el);
  if (r) return r;
  // past the end (or an empty block): after the last real child, before any trailing <br>
  let i = el.childNodes.length;
  while (i > 0 && (isSkip(el.childNodes[i - 1]!) || el.childNodes[i - 1]!.nodeName === "BR")) i--;
  return { node: el, offset: i };
}

export function readDomSelection(root: HTMLElement): Selection | null {
  const s = root.ownerDocument.getSelection();
  if (!s || !s.rangeCount || !s.anchorNode || !root.contains(s.anchorNode)) return null;
  const a = domToPos(root, s.anchorNode, s.anchorOffset), h = domToPos(root, s.focusNode!, s.focusOffset);
  return a && h ? { anchor: a, head: h } : null;
}

export function writeDomSelection(root: HTMLElement, sel: Selection) {
  const s = root.ownerDocument.getSelection();
  if (!s) return;
  const a = posToDom(root, sel.anchor), h = posToDom(root, sel.head);
  if (!a || !h) return;
  if (s.anchorNode === a.node && s.anchorOffset === a.offset && s.focusNode === h.node && s.focusOffset === h.offset) return;
  try { s.setBaseAndExtent(a.node, a.offset, h.node, h.offset) } catch { /* a node went away mid-render */ }
}

/** The text of a `[data-text]` element as the model counts it (U+FFFC for objects). */
export function readText(el: HTMLElement): string {
  let s = "";
  const walk = (n: Node) => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) s += (c as Text).data;
      else if (isObj(c)) s += "￼";
      else if (!isSkip(c) && c.nodeName !== "BR") walk(c);
    }
  };
  walk(el);
  return s;
}

export function samePos(a: Pos, b: Pos) { return a.block === b.block && a.offset === b.offset }
export function collapsed(s: Selection) { return samePos(s.anchor, s.head) }

/** A block inside a table's cell (the editor's own <td>, or L3's grid under [data-kind="table"]): it has
 *  no handle and is not a block-selection stop; the table is. */
export const inTableCell = (el: HTMLElement) => !!(el.closest("td,th,.qb-table-cell") || el.parentElement?.closest('[data-kind="table"]'));
