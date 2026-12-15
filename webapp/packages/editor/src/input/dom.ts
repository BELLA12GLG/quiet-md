// The DOM convention the input layer reads blocks by, and default DOM ↔ Pos mapping on it. The view
// (L2) renders to this shape and may use these or its own:
//   <div data-block="12">            one per block; children render inside it, after the text
//     <div data-text>…</div>         the block's own text, `white-space: pre-wrap`
//   </div>
// Inside `data-text`: text nodes and mark elements (<strong>, <a>, <span>…) nested freely; an inline
// object is one element with `data-inline` and `contenteditable="false"` and counts as U+FFFC; a soft
// break is "\n" in a text node. A <br> counts as "\n" except the last node of the text element (the
// filler a browser needs to show an empty line or a trailing "\n").
import type { BlockId, Pos } from "@quiet/core";
import type { DomPoint } from "./host";

export const OBJ = "￼";

export function blockElOf(node: Node | null, root: HTMLElement): HTMLElement | null {
  for (let n: Node | null = node; n && n !== root; n = n.parentNode) {
    if (n instanceof HTMLElement && n.dataset.block !== undefined) return n;
  }
  return null;
}

export function blockIdOf(node: Node | null, root: HTMLElement): BlockId | null {
  const el = blockElOf(node, root);
  return el ? Number(el.dataset.block) : null;
}

/** The block's own text element (not a child block's). */
export function textElOf(block: HTMLElement): HTMLElement | null {
  for (const c of block.children) if (c instanceof HTMLElement && c.dataset.text !== undefined) return c;
  return block.querySelector<HTMLElement>(":scope > * [data-text]");
}

const isInline = (n: Node): n is HTMLElement => n instanceof HTMLElement && n.dataset.inline !== undefined;
const isBr = (n: Node): n is HTMLBRElement => n.nodeName === "BR";
function lastLeaf(el: Node): Node | null {
  let n: Node | null = el.lastChild;
  while (n && n.lastChild && !isInline(n)) n = n.lastChild;
  return n;
}
/** A <br> that only holds a line open: the text element's last leaf. */
const isFiller = (br: Node, textEl: HTMLElement) => lastLeaf(textEl) === br;

/** Length in UTF-16 units of a node as the model counts it. */
function lenOf(n: Node, textEl: HTMLElement): number {
  if (n.nodeType === Node.TEXT_NODE) return (n as Text).data.length;
  if (isInline(n)) return 1;
  if (isBr(n)) return isFiller(n, textEl) ? 0 : 1;
  let l = 0;
  for (let c = n.firstChild; c; c = c.nextSibling) l += lenOf(c, textEl);
  return l;
}

export function readTextEl(textEl: HTMLElement): string {
  let s = "";
  const walk = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) { s += (n as Text).data; return }
    if (isInline(n)) { s += OBJ; return }
    if (isBr(n)) { if (!isFiller(n, textEl)) s += "\n"; return }
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
  };
  walk(textEl);
  return s;
}

/** The text offset of DOM point (node, offset) within `textEl`. */
export function offsetIn(textEl: HTMLElement, node: Node, offset: number): number {
  // Inside an inline object: before it, or after it when the point is past its start.
  for (let n: Node | null = node; n && n !== textEl; n = n.parentNode) {
    if (isInline(n)) { const o = offsetIn(textEl, n.parentNode!, indexOf(n)); return offset > 0 || n !== node ? o + 1 : o }
  }
  if (!textEl.contains(node)) {
    // A point on the block element around the text element (before or after it).
    const pos = textEl.compareDocumentPosition(node);
    return pos & Node.DOCUMENT_POSITION_PRECEDING ? 0 : lenOf(textEl, textEl);
  }
  let count = 0;
  if (node.nodeType === Node.TEXT_NODE) count = offset;
  else for (let i = 0, c = node.firstChild; c && i < offset; i++, c = c.nextSibling) count += lenOf(c, textEl);
  // Add everything before `node` inside textEl.
  for (let n: Node = node; n !== textEl; n = n.parentNode!) {
    for (let p = n.previousSibling; p; p = p.previousSibling) count += lenOf(p, textEl);
  }
  return count;
}

function indexOf(n: Node): number { let i = 0; for (let p = n.previousSibling; p; p = p.previousSibling) i++; return i }

export function posFromDom(root: HTMLElement, node: Node, offset: number): Pos | null {
  let block = blockElOf(node, root);
  if (!block) {
    // The root itself: the block before or at the offset.
    if (node !== root) return null;
    const kids = [...root.querySelectorAll<HTMLElement>("[data-block]")].filter(b => textElOf(b));
    if (!kids.length) return null;
    const after = root.childNodes[offset];
    const target = after ? blockElOf(after.firstChild ?? after, root) ?? (after as HTMLElement) : null;
    block = target && target.dataset?.block !== undefined ? target : kids[kids.length - 1]!;
    const t = textElOf(block);
    return { block: Number(block.dataset.block), offset: after && target === block ? 0 : t ? lenOf(t, t) : 0 };
  }
  const textEl = textElOf(block);
  if (!textEl) return { block: Number(block.dataset.block), offset: 0 };
  // A point in a child block's subtree belongs to that child (blockElOf found the innermost).
  return { block: Number(block.dataset.block), offset: offsetIn(textEl, node, offset) };
}

export function domFromPos(textEl: HTMLElement, offset: number): DomPoint {
  let left = offset;
  let found: DomPoint | null = null;
  const walk = (n: Node): boolean => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === Node.TEXT_NODE) {
        const l = (c as Text).data.length;
        if (left <= l) { found = { node: c, offset: left }; return true }
        left -= l;
      } else if (isInline(c) || isBr(c)) {
        const l = lenOf(c, textEl);
        if (left === 0) { found = { node: n, offset: indexOf(c) }; return true }
        if (left <= l) { found = { node: n, offset: indexOf(c) + 1 }; return true }
        left -= l;
      } else if (walk(c)) return true;
    }
    return false;
  };
  walk(textEl);
  return found ?? { node: textEl, offset: textEl.childNodes.length };
}
