// Keyboard commands, as the desktop binds them (src/editor/keymap.rs, src/shortcuts.rs `pc_binding`:
// ⌘ → Ctrl, ⌥ word moves → Ctrl, ⌘⌃C → Ctrl+Shift+C…). Caret moves are the browser's own (lines,
// Home / End, words through Selection.modify) and are read back on `selectionchange`; this handles
// what the browser can't: block selection, tables, marks, turn into, moves, undo.
import type { BlockId, BlockKind, Op, Pos } from "@quiet/core";
import { TITLE } from "@quiet/core";
import type { EditorApi } from "./api";
import { t } from "./strings";
import { formatJsonSelection } from "./json";
import { applyColor, colorPresets, lastColors } from "./colors";
import { insertReminder, insertTable } from "./overlays/actions";
import { BLOCK_SEL, inTableCell, textEl } from "./positions";

const collapsed = (s: { anchor: Pos; head: Pos }) => s.anchor.block === s.head.block && s.anchor.offset === s.head.offset;

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

export interface KeyCtx {
  api: EditorApi;
  openLink(): void;
  openSlash(): void;
  plainPaste(): void;
}

/** "Mod-Shift-x" style name of a key event; Mod = ⌘ on Mac, Ctrl elsewhere. */
export function keyName(e: KeyboardEvent): string {
  const mod = isMac ? e.metaKey : e.ctrlKey;
  const ctrl = isMac ? e.ctrlKey : false;
  let k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  // ⌥ / Shift change e.key on Mac (⌥1 → ¡, ⇧8 → *): use the physical key for letters and digits
  if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3).toLowerCase();
  else if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
  else if (e.code === "Period") k = ".";
  return `${ctrl ? "Ctrl-" : ""}${mod ? "Mod-" : ""}${e.altKey ? "Alt-" : ""}${e.shiftKey ? "Shift-" : ""}${k}`;
}

const sameKind = (k: BlockKind, t: string, level?: number) => k.t === t && (t !== "heading" || (k as { level: number }).level === level);

export function blockText(api: EditorApi, id: BlockId) { return (id === TITLE ? api.session.title() : api.session.block(id).spans).map(s => s.text).join("") }

/** The blocks a command acts on: the block selection, or the units the text selection touches. */
export function selectedBlocks(api: EditorApi): BlockId[] {
  const s = api.session.selection(), x = api.store.extra;
  if (x && "blocks" in x) return x.blocks;
  if (s.anchor.block === s.head.block) return s.head.block === TITLE ? [] : [s.head.block];
  const u = api.session.units(), a = u.indexOf(s.anchor.block), h = u.indexOf(s.head.block);
  return u.slice(Math.min(a, h), Math.max(a, h) + 1).filter(id => id !== TITLE);
}
export function blockSelection(api: EditorApi): BlockId[] | null {
  const x = api.store.extra;
  return x && "blocks" in x && x.blocks.length ? x.blocks : null;
}

/** Visible blocks in document order (block selection walks these). Columns and grids are skipped:
 *  their content is what gets selected. */
function visibleBlocks(api: EditorApi): BlockId[] {
  const root = api.root();
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SEL))
    .filter(el => el.dataset.kind !== "column" && el.offsetParent !== null && !inTableCell(el))
    .map(el => +el.dataset.block!);
}

function toggleTurn(api: EditorApi, t: BlockKind["t"], level?: number) {
  const ids = selectedBlocks(api);
  const all = ids.length > 0 && ids.every(id => sameKind(api.session.block(id).kind, t, level));
  if (t === "quote" && ids.length) {
    // a quote toggles off by lifting the blocks out: the core's turnInto("text") on a quote's child
    const p = api.store.parents.get(ids[0]!);
    if (p != null && api.session.block(p).kind.t === "quote") { api.exec({ op: "turnInto", kind: "text" }); return }
  }
  api.exec(all ? { op: "turnInto", kind: "text" } : { op: "turnInto", kind: t, level });
}

/** 复制为 Markdown (view.rs copy_markdown): the selection, or with only a caret the whole page (its title too,
 *  unless the page is a Markdown file, whose title is its file name), through the engine's export. */
export function copyMarkdown(api: EditorApi) {
  const s = api.session.selection();
  const whole = !blockSelection(api) && s.anchor.block === s.head.block && s.anchor.offset === s.head.offset;
  const xml = whole ? new TextDecoder().decode(api.session.serialize()) : api.session.copy()?.docxml;
  const md = xml && api.toMarkdown?.(xml, whole && !api.markdown ? blockText(api, TITLE) : "");
  if (md == null) return;
  void navigator.clipboard.writeText(md).then(() => api.toast?.(t("已复制为 Markdown"), "success"), () => {});
}

export function moveBy(api: EditorApi, dir: -1 | 1) {
  const ids = selectedBlocks(api);
  if (!ids.length) return;
  const top = ids.filter(id => !ids.some(o => o !== id && api.store.ancestors(id).includes(o)));
  const first = top[0]!, last = top[top.length - 1]!;
  const p = api.store.parents.get(first);
  const sib = p == null ? api.session.roots() : api.session.block(p).children;
  const i = sib.indexOf(dir < 0 ? first : last), target = sib[i + dir];
  if (target == null) return;
  api.exec({ op: "moveBlocks", ids: top, target, place: dir < 0 ? "before" : "after" });
}

/** The table cell around a block (L3's grid cell, or the plain table's td), and the cell next to it,
 *  above or below. */
const CELL = "td,th,.qb-table-cell";
type Cell = HTMLElement;
function cellOf(api: EditorApi, id: BlockId) { return textEl(api.root()!, id)?.closest<Cell>(CELL) ?? null }
function cellsOf(cell: Cell): Cell[] {
  const t = cell.closest(".qb-table, table")!;
  return Array.from(t.querySelectorAll<Cell>(CELL)).filter(c => c.closest(".qb-table, table") === t);
}
function cellCaret(cell: Cell, end: boolean): Pos | null {
  const texts = cell.querySelectorAll<HTMLElement>("[data-text]");
  const t = end ? texts[texts.length - 1] : texts[0];
  if (!t) return null;
  return { block: +t.dataset.text!, offset: end ? (t.textContent ?? "").length : 0 };
}
function cellVertical(api: EditorApi, cell: Cell, down: boolean): boolean {
  // the cell under (over) the same x, just past this one's edge: merged cells and both tables alike
  const b = cell.getBoundingClientRect(), x = b.left + 4, y = down ? b.bottom + 3 : b.top - 3;
  const c = cellsOf(cell).find(c => { const r = c.getBoundingClientRect(); return r.left <= x && x < r.right && r.top <= y && y < r.bottom });
  if (!c) return false;
  const p = cellCaret(c, !down);
  if (p) api.caretTo(down ? { block: p.block, offset: 0 } : p);
  return !!p;
}
/** Whether the caret is on the first / last visual line of its text element. */
function onEdgeLine(el: HTMLElement, down: boolean): boolean {
  const s = getSelection();
  if (!s || !s.rangeCount) return true;
  const r = s.getRangeAt(0).cloneRange();
  r.collapse(!down);
  const rects = r.getClientRects(), caret = rects[0] ?? r.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
  if (!caret || (caret.top === 0 && caret.bottom === 0)) return true;
  return down ? caret.bottom > box.bottom - lh * 0.9 : caret.top < box.top + lh * 0.9;
}

/** Block selection: ↑ / ↓ to the previous / next visible block, Shift to extend. */
let blockAnchor: BlockId | null = null;
function blockSelMove(api: EditorApi, ids: BlockId[], down: boolean, extend: boolean) {
  const order = visibleBlocks(api);
  const head = down ? ids[ids.length - 1]! : ids[0]!;
  // skip the head's own children going down
  let i = order.indexOf(head);
  if (down) { do i++; while (i < order.length && api.store.ancestors(order[i]!).includes(head)) } else i--;
  const next = order[i];
  if (next == null) return;
  if (!extend) { blockAnchor = next; api.selectBlocks([next]); return }
  const anchor = blockAnchor ?? ids[0]!;
  const a = order.indexOf(anchor), b = order.indexOf(next);
  const range = order.slice(Math.min(a, b), Math.max(a, b) + 1);
  api.selectBlocks(range.filter(id => !range.some(o => o !== id && api.store.ancestors(id).includes(o))));
}

/** Handle a keydown; true when it was a command (the event is then cancelled). */
export function handleKey(e: KeyboardEvent, ctx: KeyCtx): boolean {
  const { api } = ctx;
  if (e.isComposing || e.keyCode === 229) return false;
  const k = keyName(e);
  const ex = (op: Op) => { api.exec(op); return true };
  const bsel = blockSelection(api);
  const sel = api.session.selection();
  const head = sel.head.block;
  const inCode = head !== TITLE && !bsel && api.session.block(head).kind.t === "code";
  const cell = !bsel && head !== TITLE ? cellOf(api, head) : null;

  if (bsel) {
    switch (k) {
      case "ArrowUp": case "ArrowDown": case "Shift-ArrowUp": case "Shift-ArrowDown":
        blockSelMove(api, bsel, k.endsWith("Down"), k.startsWith("Shift")); return true;
      case "ArrowLeft": {
        const p = api.store.parents.get(bsel[0]!);
        if (p != null && api.session.block(p).kind.t !== "column") { api.selectBlocks([p]); return true }
        const b = api.session.block(bsel[0]!); if (b.children.length && !b.folded) { api.exec({ op: "toggleFold", block: b.id }); api.selectBlocks(bsel) }
        return true;
      }
      case "ArrowRight": {
        const b = api.session.block(bsel[0]!);
        if (b.folded) { api.exec({ op: "toggleFold", block: b.id }); api.selectBlocks(bsel); return true }
        if (b.children[0] != null) api.selectBlocks([b.children[0]]);
        return true;
      }
      case "Enter": {
        // the caret to the end of the last selected text block
        const units = api.session.units(), last = [...bsel].reverse().map(id => [id, ...descendants(api, id)].reverse().find(x => units.includes(x))).find(x => x != null);
        if (last != null) api.caretTo({ block: last, offset: blockText(api, last).length });
        return true;
      }
      case "Backspace": case "Delete": return ex({ op: "backspace" });
      case "Tab": return ex({ op: "indent" });
      case "Shift-Tab": return ex({ op: "outdent" });
      case "Escape": { const u = api.session.units(); const t = [...descendants(api, bsel[0]!)].concat(bsel[0]!).find(x => u.includes(x)); api.caretTo({ block: t ?? head, offset: 0 }); return true }
    }
  }

  switch (k) {
    // keymap.rs: home / end are the visual line's start / end on every system (Chromium on a Mac
    // scrolls the page instead); the DOM caret moves, selectionchange takes it into the core
    case "Home": case "End": case "Shift-Home": case "Shift-End": {
      const s = getSelection();
      if (!s?.rangeCount || !("modify" in s)) return false;
      s.modify(k.startsWith("Shift") ? "extend" : "move", k.endsWith("Home") ? "backward" : "forward", "lineboundary");
      return true;
    }
    case "Escape": {
      if (head === TITLE) return false;
      if (cell) return false; // cell selection is the table's (L3)
      blockAnchor = head;
      api.selectBlocks([head]);
      return true;
    }
    case "Mod-a": {
      const t = blockText(api, head);
      const s = sel, whole = s.anchor.block === head && s.head.block === head && Math.min(s.anchor.offset, s.head.offset) === 0 && Math.max(s.anchor.offset, s.head.offset) === t.length;
      if (bsel || (whole && t.length) || (!t.length && head !== TITLE)) {
        // outward: the enclosing container, then the whole document as blocks
        const cur = bsel ?? [head];
        const p = api.store.parents.get(cur[0]!);
        if (p != null && !bsel) { const c = api.session.block(p).kind.t; if (c === "quote" || c === "callout" || c === "column") { api.selectBlocks(api.session.block(p).children); return true } }
        api.selectBlocks(api.session.roots());
        return true;
      }
      return ex({ op: "select", selection: { anchor: { block: head, offset: 0 }, head: { block: head, offset: t.length } } , extra: null });
    }
    // in a code block the core's enter is a new line keeping the line's indentation (view.rs on_enter)
    case "Enter": return ex({ op: "enter" });
    case "Shift-Enter": return head === TITLE ? true : ex({ op: "softBreak" });
    // inside a block the browser deletes (spelling and autocorrect state kept) and the input layer reads
    // it back; at a block's edge, or over a selection, the core does
    case "Backspace": case "Shift-Backspace": if (collapsed(sel) && sel.head.offset > 0) return false; return ex({ op: "backspace" });
    case "Delete": if (collapsed(sel) && sel.head.offset < blockText(api, head).length) return false; return ex({ op: "deleteForward" });
    case "Alt-Backspace": if (!isMac) return false; return ex({ op: "deleteWordBack" });
    case "Ctrl-Backspace": if (isMac) return ex({ op: "backspace" }); return false;
    case "Mod-Backspace": if (isMac) return ex({ op: "deleteToStart" }); return ex({ op: "deleteWordBack" });
    case "Ctrl-h": if (isMac) return ex({ op: "backspace" }); return false;
    case "Ctrl-d": if (isMac) return ex({ op: "deleteForward" }); return false;
    case "Tab":
      // a code block: the core's indent unit (设置 › 代码缩进: 2, 4 or a tab), as the desktop
      if (inCode) return ex({ op: "indent" });
      // in a cell the core's indent steps to the next cell, a new row after the last (core.rs cell_step)
      if (cell) return ex({ op: "indent" });
      return head === TITLE ? true : ex({ op: "indent" });
    case "Shift-Tab":
      if (inCode) return ex({ op: "outdent" });
      if (cell) return ex({ op: "outdent" });
      return head === TITLE ? true : ex({ op: "outdent" });
    case "ArrowUp": case "ArrowDown":
      if (cell && onEdgeLine(textEl(api.root()!, head)!, k === "ArrowDown")) {
        // the first / last block of the cell: step to the cell above / below, same column
        const texts = Array.from(cell.querySelectorAll<HTMLElement>("[data-text]")), t = textEl(api.root()!, head)!;
        if ((k === "ArrowDown" && texts[texts.length - 1] === t) || (k === "ArrowUp" && texts[0] === t)) return cellVertical(api, cell, k === "ArrowDown");
      }
      return false;
    case "Mod-z": return ex({ op: "undo" });
    case "Mod-Shift-z": case "Mod-y": return ex({ op: "redo" });
    case "Mod-b": return ex({ op: "toggleMark", mark: "bold" });
    case "Mod-i": return ex({ op: "toggleMark", mark: "italic" });
    case "Mod-u": return ex({ op: "toggleMark", mark: "underline" });
    case "Mod-Shift-x": return ex({ op: "toggleMark", mark: "strike" });
    case "Ctrl-Mod-c": if (isMac) return ex({ op: "toggleMark", mark: "code" }); return false;
    case "Mod-Shift-c": if (!isMac) return ex({ op: "toggleMark", mark: "code" }); copyMarkdown(api); return true;
    case "Mod-e": return false;
    case "Mod-k": if (head === TITLE || inCode) return true; ctx.openLink(); return true;
    case "Mod-Alt-0": toggleTurn(api, "text"); return true;
    case "Mod-Shift-7": toggleTurn(api, "ordered"); return true;
    case "Mod-Shift-8": toggleTurn(api, "bullet"); return true;
    case "Mod-Alt-t": toggleTurn(api, "todo"); return true;
    case "Mod-Alt-c": toggleTurn(api, "code"); return true;
    case "Mod-Alt-w": if (head === TITLE || inCode) return true; insertReminder(api); return true;
    case "Mod-Alt-h": { if (head === TITLE || inCode) return true; const c = lastColors(api); applyColor(api, c.text, c.bg); return true }
    case "Mod-Alt-a": if (head === TITLE) return true; insertTable(api); return true;
    case "Alt-Shift-m": return formatJsonSelection(api, true);
    case "Alt-Shift-n": return formatJsonSelection(api, false);
    case "Mod-Shift-.": toggleTurn(api, "quote"); return true;
    case "Mod-Alt-s": api.exec({ op: "insertBlocks", docxml: "<hr/><p></p>" }); return true;
    // a Markdown file keeps alignment only as a table column's (the table's own toolbar): view.rs align
    case "Mod-Shift-l": return api.markdown || ex({ op: "setAlign", align: "left" });
    case "Mod-Shift-e": return api.markdown || ex({ op: "setAlign", align: "center" });
    case "Mod-Shift-r": return api.markdown || ex({ op: "setAlign", align: "right" });
    case "Ctrl-Shift-ArrowUp": case "Ctrl-Mod-Shift-ArrowUp": if (isMac || k === "Ctrl-Shift-ArrowUp") { moveBy(api, -1); return true } return false;
    case "Ctrl-Shift-ArrowDown": case "Ctrl-Mod-Shift-ArrowDown": moveBy(api, 1); return true;
    case "Mod-Enter": {
      const ids = selectedBlocks(api).filter(id => api.session.block(id).kind.t === "todo");
      if (!ids.length) return true;
      api.group(() => { for (const id of ids) api.exec({ op: "toggleTodo", block: id }) });
      return true;
    }
    case "Mod-Shift-v": ctx.plainPaste(); return false;
    case "Mod-s": api.exec({ op: "breakCoalescing" }); return false;
  }
  // ⌘⌥1–9: headings (toggle back to text)
  const preset = /^Ctrl-Alt-([1-8])$/.exec(k);
  if (preset && isMac) { const c = colorPresets(api)[+preset[1]! - 1]; if (c && head !== TITLE && !inCode) applyColor(api, c.text, c.bg); return true }
  const h = /^Mod-Alt-([1-9])$/.exec(k);
  if (h) { toggleTurn(api, "heading", +h[1]!); return true }
  // Windows / Linux move-block keys are Ctrl+Shift+↑/↓, which keyName calls Mod-Shift-Arrow…
  if (!isMac && (k === "Mod-Shift-ArrowUp" || k === "Mod-Shift-ArrowDown")) { moveBy(api, k.endsWith("Up") ? -1 : 1); return true }
  // in block selection, typing does nothing (the desktop drops it)
  if (bsel && e.key.length === 1 && !e.metaKey && !e.ctrlKey) return true;
  return false;
}

function descendants(api: EditorApi, id: BlockId): BlockId[] {
  const out: BlockId[] = [];
  const walk = (i: BlockId) => { for (const c of api.session.block(i).children) { out.push(c); walk(c) } };
  walk(id);
  return out;
}
