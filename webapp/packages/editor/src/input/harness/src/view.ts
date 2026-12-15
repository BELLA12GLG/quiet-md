// The smallest view that renders to the input layer's DOM convention (../../dom.ts) and implements
// InputHost: L2's real editor replaces it. Redraws are by block, and a block whose DOM is current
// (`domCurrent`) is only patched when its marks differ, leaving the browser's text nodes in place.
import type { BlockId, Change, DocSession, Marks, Span } from "@quiet/core";
import type { ApplyOptions, InputHost } from "../../host";
import * as dom from "../../dom";

const TAGS: [keyof Marks, string][] = [["link", "a"], ["bold", "strong"], ["italic", "em"], ["underline", "u"], ["strike", "s"], ["code", "code"]];

function renderSpans(spans: Span[], into: HTMLElement) {
  into.textContent = "";
  for (const sp of spans) {
    let node: Node = document.createTextNode(sp.text);
    for (const [k, tag] of [...TAGS].reverse()) {
      if (!sp.marks[k]) continue;
      const el = document.createElement(tag);
      if (k === "link") (el as HTMLAnchorElement).href = String(sp.marks.link);
      el.appendChild(node); node = el;
    }
    into.appendChild(node);
  }
  // An empty line, or one ending in "\n", needs a filler to show.
  const text = spans.map(s => s.text).join("");
  if (text === "" || text.endsWith("\n")) { const br = document.createElement("br"); br.dataset.filler = ""; into.appendChild(br) }
}

/** Text runs with the mark tags around each: what a block shows, ignoring how text nodes are split. */
function signature(el: HTMLElement): string {
  const out: string[] = [];
  const walk = (n: Node, path: string) => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === Node.TEXT_NODE) { const t = (c as Text).data; if (t) { const last = out[out.length - 1]; if (last?.startsWith(path + "|")) out[out.length - 1] = last + t; else out.push(path + "|" + t) } }
      else if (c instanceof HTMLElement && c.nodeName !== "BR") walk(c, path + "/" + c.nodeName.toLowerCase());
    }
  };
  walk(el, "");
  return out.join("\n");
}

export class View implements InputHost {
  root: HTMLElement;
  /** Blocks redrawn by the last apply (the tests read it). */
  redrawn: BlockId[] = [];
  /** Set by the input controller once attached: no redraw of the composing block. */
  composingBlock: () => BlockId | null = () => null;
  private deferred = new Set<BlockId>();

  constructor(root: HTMLElement, public session: DocSession & { depth?(id: BlockId): number }) {
    this.root = root;
    root.contentEditable = "true";
    root.spellcheck = true;
    root.setAttribute("autocapitalize", "sentences");
    root.setAttribute("autocorrect", "on");
    root.setAttribute("role", "textbox");
    root.setAttribute("aria-multiline", "true");
    this.renderAll();
  }

  blockEl(id: BlockId) { return this.root.querySelector<HTMLElement>(`[data-block="${id}"]`) }
  posFromDom(node: Node, offset: number) { return dom.posFromDom(this.root, node, offset) }
  domFromPos(pos: { block: BlockId; offset: number }) {
    const el = this.blockEl(pos.block), t = el && dom.textElOf(el);
    return t ? dom.domFromPos(t, pos.offset) : null;
  }
  readText(id: BlockId) { const el = this.blockEl(id), t = el && dom.textElOf(el); return t ? dom.readTextEl(t) : "" }

  private make(id: BlockId): HTMLElement {
    const b = this.session.block(id);
    const el = document.createElement("div");
    el.dataset.block = String(id);
    const t = document.createElement("div");
    t.dataset.text = "";
    el.appendChild(t);
    this.decorate(el, id);
    renderSpans(b.spans, t);
    return el;
  }
  private decorate(el: HTMLElement, id: BlockId) {
    const b = this.session.block(id);
    const k = b.kind;
    el.className = "blk";
    el.dataset.kind = k.t === "heading" ? `h${k.level}` : k.t;
    el.style.marginLeft = `${(this.session.depth?.(id) ?? 0) * 24}px`;
  }

  renderAll() {
    this.root.textContent = "";
    for (const id of this.session.roots()) this.root.appendChild(this.make(id));
  }

  apply(change: Change, opts: ApplyOptions = {}) {
    this.redrawn = [];
    const comp = this.composingBlock();
    for (const id of change.removed) this.blockEl(id)?.remove();
    if (change.structure) {
      // Put every block in the core's order, making the ones missing (the browser may have removed
      // or split them) and dropping elements the browser made.
      const want = this.session.roots();
      const keepIds = new Set(want.map(String));
      for (const c of [...this.root.childNodes]) if (!(c instanceof HTMLElement) || !keepIds.has(c.dataset.block ?? "")) c.remove();
      let prev: HTMLElement | null = null;
      for (const id of want) {
        let el = this.blockEl(id);
        if (!el || !dom.textElOf(el)) { el?.remove(); el = this.make(id); this.redrawn.push(id) }
        const after: ChildNode | null = prev ? prev.nextSibling : this.root.firstChild;
        if (after !== el) this.root.insertBefore(el, after);
        prev = el;
      }
    }
    for (const id of change.blocks) {
      const el = this.blockEl(id);
      if (!el) continue;
      if (id === comp) { this.deferred.add(id); continue }
      this.decorate(el, id);
      const t = dom.textElOf(el)!;
      const spans = this.session.block(id).spans;
      if (opts.domCurrent?.includes(id)) {
        const want = document.createElement("div");
        renderSpans(spans, want);
        if (signature(want) === signature(t) && dom.readTextEl(t) === spans.map(s => s.text).join("")) continue;
      }
      renderSpans(spans, t);
      this.redrawn.push(id);
    }
    if (comp === null && this.deferred.size) { const d = [...this.deferred]; this.deferred.clear(); for (const id of d) { const el = this.blockEl(id); if (el) renderSpans(this.session.block(id).spans, dom.textElOf(el)!) } }
    if (!opts.keepSelection || this.redrawn.length) this.placeSelection(change);
  }

  placeSelection(change: Change) {
    const s = change.selection;
    const a = this.domFromPos(s.anchor), h = this.domFromPos(s.head);
    if (!a || !h) return;
    const sel = document.getSelection();
    if (!sel) return;
    if (sel.anchorNode === a.node && sel.anchorOffset === a.offset && sel.focusNode === h.node && sel.focusOffset === h.offset) return;
    sel.setBaseAndExtent(a.node, a.offset, h.node, h.offset);
  }
}
