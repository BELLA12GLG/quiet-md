// The input pipeline: what the person types, composes, dictates, corrects or pastes becomes `Op`s on
// the core. The rules (README.md beside this file has the reasoning and the browser notes):
//
// 1. Plain text typed inside one block's text (insertText, insertReplacementText, deletes within a
//    block, no inline object in the way) is left to the browser. A MutationObserver marks the block
//    dirty; on `input` the block's text is read back from the DOM, diffed against the core's and sent
//    as one `replaceInBlock`, then the view patches marks only (`domCurrent`): the text nodes the
//    browser, its IME, autocorrect and spellcheck hold on to are never replaced under them. This is
//    what keeps iOS Korean (#748), autocorrect and dictation from doubling text.
// 2. Everything structural or not plain (Enter, Backspace at a block's start, a selection across
//    blocks or over an inline object, marks, paste, undo) is `preventDefault`ed and sent as its Op.
// 3. During an IME composition (compositionstart → compositionend) nothing is cancelled and the DOM is
//    not touched: the browser owns the composing block. At compositionend (and at any later `input`)
//    the block is read back and committed with `replaceInBlock`; if the core's text moved meanwhile
//    (another device's edit), the composed edit is rebased over it and the block redrawn.
// 4. Where `beforeinput` cannot be cancelled (Android Chrome with Gboard: keyCode 229, composition-
//    based typing everywhere) rule 1 covers text, and a structural change the browser made itself
//    (a block split or merged in the DOM) is undone by redrawing from the core and replaying the
//    intent the `beforeinput` announced (insertParagraph → enter, deleteContentBackward → backspace).
//    The approach follows ProseMirror's DOMObserver / readDOMChange and Lexical's beforeinput handling
//    (both MIT): read the DOM back rather than trust Android's events.
import type { BlockId, Change, Op, Pos, Selection } from "@quiet/core";
import type { InputController, InputHost, InputOptions } from "./host";
import { blockElOf, blockIdOf, OBJ, textElOf } from "./dom";
import { findDiff, mapThrough } from "./diff";

const NATIVE_TEXT = new Set(["insertText", "insertReplacementText", "deleteContentBackward", "deleteContentForward",
  "deleteWordBackward", "deleteWordForward", "deleteSoftLineBackward", "deleteSoftLineForward", "deleteHardLineBackward", "deleteHardLineForward"]);
const COMPOSITION = new Set(["insertCompositionText", "deleteCompositionText", "insertFromComposition", "deleteByComposition"]);

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function plainText(host: InputHost, id: BlockId): string {
  return host.session.block(id).spans.map(s => s.text).join("");
}

const samePos = (a: Pos, b: Pos) => a.block === b.block && a.offset === b.offset;
const sameSel = (a: Selection, b: Selection) => samePos(a.anchor, b.anchor) && samePos(a.head, b.head);

function merge(a: Change | null, b: Change): Change {
  if (!a) return b;
  const blocks = [...new Set([...a.blocks, ...b.blocks])].filter(x => !b.removed.includes(x));
  return { blocks, removed: [...new Set([...a.removed, ...b.removed])], structure: a.structure || b.structure,
    title: a.title || b.title, selection: b.selection, extra: b.extra, generation: b.generation };
}

interface Intent { type: string; sel: Selection | null }

export function attachInput(host: InputHost, opts: InputOptions = {}): InputController {
  const { root, session } = host;
  const trace = opts.trace ?? (() => {});
  const listeners = new Set<(c: Change) => void>();
  let composing = false;
  let compBlock: BlockId | null = null;
  /** The core's text of the composing block when the composition began. */
  let compBase = "";
  /** What the composition replaces in that block (the selection it began on). */
  let compRange: [number, number] | null = null;
  /** The text element whose placeholder is hidden while it composes. */
  let compText: HTMLElement | null = null;
  /** Blocks whose DOM text the browser changed that the core has not seen. */
  const dirty = new Set<BlockId>();
  /** The DOM changed shape (blocks added, removed or split) outside our own redraws. */
  let structural = false;
  /** A beforeinput we could not cancel, replayed if the browser broke the structure doing it. */
  let intent: Intent | null = null;
  // The text a composition just committed, for one keystroke: some IMEs (Korean, the way #748 shows
  // it in the desktop app) unmark the syllable and then send the same text again as a plain
  // insertText. That second insert is dropped. Cleared by the next key, composition or 100 ms.
  let committed: { block: BlockId; offset: number; text: string; at: number } | null = null;
  /** A mark was toggled at a collapsed caret: the next typed text must go through the core. */
  let pendingMarks = false;
  let applying = false;

  const editable = (id: BlockId) => host.editable ? host.editable(id) : !!(host.blockEl(id) && textElOf(host.blockEl(id)!));

  function domSelection(): Selection | null {
    const s = root.ownerDocument.getSelection();
    if (!s || !s.anchorNode || !s.focusNode || !root.contains(s.anchorNode) || host.holdsCaret?.()) return null;
    const anchor = host.posFromDom(s.anchorNode, s.anchorOffset);
    const head = host.posFromDom(s.focusNode, s.focusOffset);
    return anchor && head ? { anchor, head } : null;
  }

  function rangeSel(r: StaticRange): Selection | null {
    const anchor = host.posFromDom(r.startContainer, r.startOffset);
    const head = host.posFromDom(r.endContainer, r.endOffset);
    return anchor && head ? { anchor, head } : null;
  }

  function emit(c: Change) { for (const f of listeners) f(c) }

  /** Run ops and redraw once. */
  function run(ops: Op[], applyOpts?: Parameters<InputHost["apply"]>[1]): Change | null {
    let ch: Change | null = null;
    for (const op of ops) { trace(`op ${JSON.stringify(op)}`); ch = merge(ch, session.exec(op)) }
    if (ch) {
      applying = true;
      try { host.apply(ch, applyOpts) } finally { observer.takeRecords(); applying = false }
      emit(ch);
    }
    return ch;
  }

  /** Make the core's selection the DOM's (before an op that acts on it). */
  function syncSelection(ops: Op[], sel = domSelection()) {
    if (sel && !sameSel(sel, session.selection())) ops.push({ op: "select", selection: sel });
  }

  // ── Reading the DOM back ────────────────────────────────────────────────────────────────────

  function record(muts: MutationRecord[]) {
    if (applying) return;
    for (const m of muts) {
      const id = blockIdOf(m.target, root);
      if (m.type === "childList") {
        const touches = (ns: NodeList) => [...ns].some(n => n instanceof HTMLElement && (n.dataset.block !== undefined || n.dataset.text !== undefined || !!n.querySelector?.("[data-block],[data-text]")));
        if (touches(m.removedNodes) || touches(m.addedNodes) || id === null) {
          // An element the browser made at the root (Android's Enter mid-composition makes a <div>)
          // or a block or text element gone: the shape changed.
          if (id === null || touches(m.removedNodes) || [...m.addedNodes].some(n => n instanceof HTMLElement && n.dataset.block === undefined)) {
            structural = true;
            const desc = (ns: NodeList) => [...ns].map(n => n instanceof HTMLElement ? `<${n.tagName.toLowerCase()}${Object.keys(n.dataset).map(k => ` data-${k}`).join("")}>` : JSON.stringify(n.textContent)).join(",");
            trace(`structural: in ${m.target instanceof HTMLElement ? m.target.tagName.toLowerCase() + Object.keys(m.target.dataset).map(k => ` data-${k}`).join("") : "#text"} block=${id} -[${desc(m.removedNodes)}] +[${desc(m.addedNodes)}]`);
          }
        }
      }
      if (id !== null) dirty.add(id);
    }
  }
  const observer = new MutationObserver(record);
  observer.observe(root, { childList: true, characterData: true, subtree: true, characterDataOldValue: false });

  /** Text the browser put inside a block but outside its text element (a caret that sat on the
   *  block element): moved into the text, at the start or the end. */
  function adoptStrays(id: BlockId) {
    const el = host.blockEl(id), t = el && textElOf(el);
    if (!el || !t) return;
    for (const n of [...el.childNodes]) {
      if (n === t || (n instanceof HTMLElement && (n.dataset.block !== undefined || n.querySelector("[data-block]")))) continue;
      // Text, or an element the browser made around it (no data-* of the view's, still editable).
      if (n.nodeType === Node.TEXT_NODE || (n instanceof HTMLElement && n.isContentEditable && !Object.keys(n.dataset).length && n.textContent)) {
        const before = !!(t.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_PRECEDING);
        const text = n.textContent ?? "";
        n.remove();
        if (!text) continue;
        const tn = root.ownerDocument.createTextNode(text);
        if (before) t.insertBefore(tn, t.firstChild); else t.appendChild(tn);
        trace(`adopted stray "${text}"`);
      }
    }
  }

  /** Commit the DOM's text of every dirty block (but the one an IME is composing in). */
  const alive = (id: BlockId) => { try { host.session.block(id); return true } catch { return false } };
  function flush() {
    record(observer.takeRecords());
    if (structural) { repairStructure(); return }
    if (!dirty.size) return;
    const ops: Op[] = [];
    const current: BlockId[] = [];
    const stale: BlockId[] = [];
    const typed: { id: BlockId; kind: string; ops: Op[] }[] = [];
    let redraw = false;
    for (const id of [...dirty]) {
      if (composing && id === compBlock) continue;
      dirty.delete(id);
      // gone from the DOM, or from the core (a structural change took it: "---" became a divider, the
      // block menu deleted it) with React's removal still in the observer's records
      if (!host.blockEl(id) || !alive(id)) continue;
      // no editable text in the DOM (a Mermaid block showing its diagram, a block drawn by a slot): the
      // DOM holds nothing to commit, and reading "" would empty the block
      if (!editable(id)) continue;
      adoptStrays(id);
      const dom = host.readText(id);
      const model = plainText(host, id);
      const sel = domSelection();
      const caret = sel && sel.head.block === id ? sel.head.offset : undefined;
      // The text the DOM was edited from: the composition's start for the composing block.
      const base = id === compBlock ? compBase : model;
      const d = findDiff(base, dom, caret);
      if (!d) { if (base !== model) redraw = true; continue }
      let from = d.from, to = d.toA;
      if (base !== model) {
        // The core moved on under the composition: rebase the composed edit over it.
        from = mapThrough(from, base, model, -1); to = Math.max(from, mapThrough(to, base, model, 1));
        redraw = true;
        ops.push({ op: "replaceInBlock", block: id, from, to, text: dom.slice(d.from, d.toB) });
        continue;
      }
      const text = dom.slice(d.from, d.toB);
      // Typed text goes in as the core's insertText over what it replaced (as the desktop's
      // replace_text_in_range): the typing marks, Markdown shortcuts and auto-pairs act on it.
      // A pure deletion is a replaceInBlock.
      if (text) typed.push({ id, kind: JSON.stringify(host.session.block(id).kind), ops: [{ op: "select", selection: { anchor: { block: id, offset: from }, head: { block: id, offset: to } } }, { op: "insertText", text }] });
      else { current.push(id); ops.push({ op: "replaceInBlock", block: id, from, to, text }) }
    }
    if (!composing) { compBlock = null; compBase = "" }
    if (!ops.length && !typed.length && !redraw) return;
    let ch: Change | null = null;
    for (const op of ops) { trace(`op ${JSON.stringify(op)}`); ch = merge(ch, session.exec(op)) }
    let moved = false;
    for (const t of typed) {
      for (const op of t.ops) { trace(`op ${JSON.stringify(op)}`); ch = merge(ch, session.exec(op)) }
      // The core made what the browser shows: the DOM stays. Otherwise (a shortcut turned the block
      // into a heading, a bracket was paired) the block is drawn from the core, its caret the core's.
      const same = !!host.blockEl(t.id) && alive(t.id) && JSON.stringify(host.session.block(t.id).kind) === t.kind && plainText(host, t.id) === host.readText(t.id);
      if (same) current.push(t.id); else { moved = true; redraw = true; if (alive(t.id)) stale.push(t.id) }
    }
    // The caret where the browser left it (when the DOM is still the core's).
    if (!moved) { const sel = domSelection(); if (sel) { trace(`op ${JSON.stringify({ op: "select", selection: sel })}`); ch = merge(ch, session.exec({ op: "select", selection: sel })) } }
    if (ch) {
      applying = true;
      try { host.apply(ch, redraw ? { domStale: stale } : { domCurrent: current, keepSelection: true }) } finally { observer.takeRecords(); applying = false }
      emit(ch);
    }
    pendingMarks = false;
  }

  /** The browser changed the blocks' shape itself (only where it would not let us cancel): redraw
   *  the blocks from the core, then do what it was asked to. */
  function repairStructure() {
    const ids = [...dirty];
    dirty.clear();
    structural = false;
    const it = intent;
    intent = null;
    trace(`repair structure (${it?.type ?? "no intent"})`);
    // Keep the text typed into the blocks that survived, before redrawing.
    const ops: Op[] = [];
    for (const id of ids) {
      if (!host.blockEl(id) || !textElOf(host.blockEl(id)!)) continue;
      const dom = host.readText(id), model = plainText(host, id);
      // A split block holds only its first part now: that is the intent's job, not a text edit.
      if (it && (it.type === "insertParagraph" || it.type === "insertLineBreak") && model.startsWith(dom)) continue;
      const d = findDiff(model, dom);
      if (d && !(it && it.type.startsWith("delete"))) ops.push({ op: "replaceInBlock", block: id, from: d.from, to: d.toA, text: dom.slice(d.from, d.toB) });
    }
    if (it?.sel) ops.push({ op: "select", selection: it.sel });
    const replay: Record<string, Op> = { insertParagraph: { op: "enter" }, insertLineBreak: { op: "softBreak" },
      deleteContentBackward: { op: "backspace" }, deleteContentForward: { op: "deleteForward" }, deleteWordBackward: { op: "deleteWordBack" } };
    const r = it && replay[it.type];
    if (r) ops.push(r);
    const ch = ops.length ? ops.reduce<Change | null>((acc, op) => { trace(`op ${JSON.stringify(op)}`); return merge(acc, session.exec(op)) }, null) : null;
    const all: Change = merge({ blocks: ids, removed: [], structure: true, title: false, selection: session.selection(), extra: null, generation: session.generation() }, ch ?? { blocks: [], removed: [], structure: true, title: false, selection: session.selection(), extra: null, generation: session.generation() });
    all.structure = true;
    applying = true;
    try { host.apply(all) } finally { observer.takeRecords(); applying = false }
    emit(all);
  }

  // ── Events ──────────────────────────────────────────────────────────────────────────────────

  function nativeOk(type: string, e: InputEvent, sel: Selection, target: Selection | null): boolean {
    if (!NATIVE_TEXT.has(type) || pendingMarks && type === "insertText") return false;
    const r = target ?? sel;
    if (r.anchor.block !== r.head.block || sel.anchor.block !== sel.head.block || r.anchor.block !== sel.anchor.block) return false;
    const id = r.anchor.block;
    if (!editable(id)) return false;
    const text = plainText(host, id);
    const [a, b] = [Math.min(r.anchor.offset, r.head.offset), Math.max(r.anchor.offset, r.head.offset)];
    if (text.slice(a, b).includes(OBJ)) return false;
    if (type.startsWith("delete")) {
      // A collapsed target (nothing to delete in the block: its start or end) goes to the core.
      if (a === b) return false;
      if (type.endsWith("Backward") && a === 0 && sel.head.offset === 0) return false;
    }
    const data = e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
    if (data.includes("\n")) return false;
    // Selected text replaced: only within the block (checked above).
    return true;
  }

  function onBeforeInput(ev: Event) {
    const e = ev as InputEvent;
    const type = e.inputType;
    trace(`beforeinput ${type} data=${JSON.stringify(e.data)} composing=${e.isComposing}/${composing} cancelable=${e.cancelable}`);
    if (composing || e.isComposing || COMPOSITION.has(type)) return;
    const sel = domSelection();
    if (!sel) return;
    if (type === "insertText" && repeatsCommit(e.data, sel)) {
      committed = null;
      if (e.cancelable) { e.preventDefault(); trace(`dropped repeat of the committed composition ${JSON.stringify(e.data)}`); return }
    }
    const ranges = e.getTargetRanges?.() ?? [];
    const target = ranges[0] ? rangeSel(ranges[0]) : null;
    if (nativeOk(type, e, sel, target)) return;
    if (!e.cancelable) { flush(); intent = { type, sel: domSelection() ?? sel }; return }
    e.preventDefault();
    flush();
    const ops: Op[] = [];
    const data = e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
    const withTarget = () => syncSelection(ops, target ?? sel);
    switch (type) {
      case "insertText": case "insertReplacementText": case "insertFromYank": case "insertFromDrop":
        if (type === "insertText") syncSelection(ops, sel); else withTarget();
        if (data.includes("\n")) ops.push({ op: "paste", text: data }); else if (data) ops.push({ op: "insertText", text: data });
        break;
      case "insertParagraph": syncSelection(ops, sel); ops.push({ op: "enter" }); break;
      case "insertLineBreak": syncSelection(ops, sel); ops.push({ op: "softBreak" }); break;
      case "deleteContentBackward": syncSelection(ops, sel); ops.push({ op: "backspace" }); break;
      case "deleteContentForward": syncSelection(ops, sel); ops.push({ op: "deleteForward" }); break;
      case "deleteWordBackward": syncSelection(ops, sel); ops.push({ op: sel.anchor.offset === sel.head.offset && sel.anchor.block === sel.head.block ? "deleteWordBack" : "backspace" }); break;
      case "deleteSoftLineBackward": case "deleteHardLineBackward": syncSelection(ops, sel); ops.push({ op: "deleteToStart" }); break;
      case "deleteWordForward": case "deleteSoftLineForward": case "deleteHardLineForward": case "deleteByCut": case "deleteContent":
        withTarget(); ops.push({ op: "backspace" }); break;
      case "insertFromPaste": case "insertFromPasteAsQuotation":
        if (opts.paste !== false) { syncSelection(ops, sel); ops.push(pasteOp(e.dataTransfer)) } break;
      case "historyUndo": ops.push({ op: "undo" }); break;
      case "historyRedo": ops.push({ op: "redo" }); break;
      case "formatBold": syncSelection(ops, sel); ops.push({ op: "toggleMark", mark: "bold" }); break;
      case "formatItalic": syncSelection(ops, sel); ops.push({ op: "toggleMark", mark: "italic" }); break;
      case "formatUnderline": syncSelection(ops, sel); ops.push({ op: "toggleMark", mark: "underline" }); break;
      case "formatStrikeThrough": syncSelection(ops, sel); ops.push({ op: "toggleMark", mark: "strike" }); break;
      case "formatIndent": ops.push({ op: "indent" }); break;
      case "formatOutdent": ops.push({ op: "outdent" }); break;
      default: trace(`ignored ${type}`);
    }
    if (ops.length) run(ops);
    if (type.startsWith("format") && sel.anchor.block === sel.head.block && sel.anchor.offset === sel.head.offset) pendingMarks = true;
  }

  function repeatsCommit(data: string | null, sel: Selection) {
    const c = committed;
    if (!c || !data || data !== c.text || performance.now() - c.at > 100) return false;
    return sel.anchor.block === c.block && sel.head.block === c.block && sel.anchor.offset === c.offset && sel.head.offset === c.offset;
  }

  function pasteOp(dt: DataTransfer | null): Op {
    const html = dt?.getData("text/html") || undefined;
    const text = dt?.getData("text/plain") || undefined;
    return { op: "paste", ...(html ? { html } : {}), ...(text !== undefined ? { text } : {}) };
  }

  function onInput(ev: Event) {
    const e = ev as InputEvent;
    trace(`input ${e.inputType} data=${JSON.stringify(e.data)} composing=${e.isComposing}/${composing}`);
    if (composing) return;
    flush();
  }

  function onCompositionStart(e: CompositionEvent) {
    trace(`compositionstart data=${JSON.stringify(e.data)}`);
    committed = null;
    flush();
    // A composition over a selection across blocks or over an inline object: delete it through the
    // core first, so the browser composes in plain text of one block (ProseMirror does the same).
    const sel = domSelection();
    if (sel && !sameSel(sel, { anchor: sel.head, head: sel.head })) {
      const [a, b] = [Math.min(sel.anchor.offset, sel.head.offset), Math.max(sel.anchor.offset, sel.head.offset)];
      if (sel.anchor.block !== sel.head.block || plainText(host, sel.anchor.block).slice(a, b).includes(OBJ)) {
        run([{ op: "select", selection: sel }, { op: "backspace" }]);
      }
    }
    composing = true;
    const s = domSelection();
    compBlock = s ? s.head.block : null;
    compBase = compBlock !== null ? plainText(host, compBlock) : "";
    compRange = s && s.anchor.block === s.head.block ? [Math.min(s.anchor.offset, s.head.offset), Math.max(s.anchor.offset, s.head.offset)] : null;
    // An empty block's placeholder would sit under the marked text.
    const el = compBlock !== null ? host.blockEl(compBlock) : null;
    compText = el ? textElOf(el) : null;
    compText?.setAttribute("data-composing", "");
  }

  function onCompositionEnd(e: CompositionEvent) {
    trace(`compositionend data=${JSON.stringify(e.data)}`);
    composing = false;
    compText?.removeAttribute("data-composing");
    compText = null;
    record(observer.takeRecords());
    // Safari on iOS commits a candidate as deleteCompositionText + insertFromComposition, and in an
    // empty block the delete takes the block's element with it: the text lands at the root, where
    // no block holds it. The composition's text is known: the blocks are drawn again from the core
    // and the text goes in through it, over what the composition began on.
    if (structural && compBlock !== null && compRange && session.block(compBlock) && plainText(host, compBlock) === compBase) {
      const block = compBlock, [from, to] = compRange, text = e.data ?? "";
      trace(`composition broke the blocks' shape: committing ${JSON.stringify(text)} through the core`);
      const ids = [...dirty, block];
      dirty.clear(); structural = false; intent = null; compBlock = null; compBase = ""; compRange = null;
      const ops: Op[] = [{ op: "select", selection: { anchor: { block, offset: from }, head: { block, offset: to } } }];
      if (text) ops.push({ op: "insertText", text });
      let ch: Change | null = null;
      for (const op of ops) { trace(`op ${JSON.stringify(op)}`); ch = merge(ch, session.exec(op)) }
      const all = merge({ blocks: ids, removed: [], structure: true, title: false, selection: session.selection(), extra: null, generation: session.generation() }, ch!);
      all.structure = true;
      applying = true;
      try { host.apply(all) } finally { observer.takeRecords(); applying = false }
      emit(all);
      const sel = session.selection();
      committed = text && samePos(sel.anchor, sel.head) && sel.head.block === block ? { block, offset: sel.head.offset, text, at: performance.now() } : null;
      return;
    }
    compRange = null;
    if (compBlock !== null) dirty.add(compBlock);
    // Commit now: Korean ends one syllable and starts the next in the same keystroke, so waiting
    // for `input` would read the next syllable's first jamo too. Events Safari sends after this
    // (deleteCompositionText / insertFromComposition) re-write the same text: read back, no change.
    const block = compBlock;
    flush();
    compBlock = null;
    const s = domSelection();
    committed = e.data && block !== null && s && s.head.block === block && s.anchor.offset === s.head.offset
      ? { block, offset: s.head.offset, text: e.data, at: performance.now() } : null;
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.keyCode !== 229 && !e.isComposing) committed = null;
    if (e.isComposing || e.keyCode === 229 || composing) return;
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const k = e.key.toLowerCase();
    let ops: Op[] | null = null;
    if (e.key === "Tab" && !mod && !e.altKey) ops = [{ op: e.shiftKey ? "outdent" : "indent" }];
    else if (mod && !e.altKey && k === "z") ops = [{ op: e.shiftKey ? "redo" : "undo" }];
    else if (mod && !e.altKey && !isMac && k === "y") ops = [{ op: "redo" }];
    else if (mod && !e.altKey && !e.shiftKey && (k === "b" || k === "i" || k === "u")) ops = [{ op: "toggleMark", mark: k === "b" ? "bold" : k === "i" ? "italic" : "underline" }];
    else if (mod && e.shiftKey && !e.altKey && k === "x") ops = [{ op: "toggleMark", mark: "strike" }];
    else if (mod && !e.shiftKey && !e.altKey && k === "e") ops = [{ op: "toggleMark", mark: "code" }];
    else if (e.key === "Backspace" && !mod && !e.altKey) {
      // At a block's very start some browsers send no beforeinput (nothing to delete in the DOM):
      // the core decides (a list item outdents, a heading turns into text, blocks merge).
      const sel = domSelection();
      if (sel && samePos(sel.anchor, sel.head) && sel.head.offset === 0) ops = [];
    }
    if (!ops) return;
    e.preventDefault();
    flush();
    const sel = domSelection();
    const all: Op[] = [];
    if (!ops.length) { syncSelection(all, sel); all.push({ op: "backspace" }) }
    else { if (ops[0]!.op === "toggleMark" || ops[0]!.op === "indent" || ops[0]!.op === "outdent") syncSelection(all, sel); all.push(...ops) }
    run(all);
    if (ops[0]?.op === "toggleMark" && sel && samePos(sel.anchor, sel.head)) pendingMarks = true;
  }

  function onPaste(e: ClipboardEvent) {
    if (opts.paste === false || e.defaultPrevented) return;
    e.preventDefault();
    flush();
    const ops: Op[] = [];
    syncSelection(ops);
    ops.push(pasteOp(e.clipboardData));
    run(ops);
  }

  function onSelectionChange() {
    if (composing || applying) return;
    const sel = domSelection();
    if (!sel) return;
    // A caret moved after native typing: the typing first.
    if (dirty.size || structural) flush();
    const now = domSelection();
    if (now && !sameSel(now, session.selection())) {
      pendingMarks = false;
      const ch = session.exec({ op: "select", selection: now });
      applying = true;
      try { host.apply(ch, { keepSelection: true }) } finally { observer.takeRecords(); applying = false }
      emit(ch);
    }
  }

  // Safari and Chrome send `input` after `compositionend`; Firefox before it. A `blur` mid-composition
  // (the keyboard put away, a tap elsewhere) ends it in every browser, and `compositionend` follows.
  root.addEventListener("beforeinput", onBeforeInput);
  root.addEventListener("input", onInput);
  root.addEventListener("compositionstart", onCompositionStart);
  root.addEventListener("compositionend", onCompositionEnd);
  root.addEventListener("keydown", onKeyDown);
  root.addEventListener("paste", onPaste);
  const doc = root.ownerDocument;
  doc.addEventListener("selectionchange", onSelectionChange);

  return {
    get composing() { return composing },
    get composingBlock() { return compBlock },
    flush,
    exec(op) {
      if (composing) { trace(`exec ${op.op} during composition: deferred to its end`); return null }
      flush();
      const ops: Op[] = [];
      if (op.op !== "undo" && op.op !== "redo") syncSelection(ops);
      ops.push(op);
      const ch = run(ops);
      if (op.op === "toggleMark") { const s = session.selection(); if (samePos(s.anchor, s.head)) pendingMarks = true }
      return ch;
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    destroy() {
      observer.disconnect();
      root.removeEventListener("beforeinput", onBeforeInput);
      root.removeEventListener("input", onInput);
      root.removeEventListener("compositionstart", onCompositionStart);
      root.removeEventListener("compositionend", onCompositionEnd);
      root.removeEventListener("keydown", onKeyDown);
      root.removeEventListener("paste", onPaste);
      doc.removeEventListener("selectionchange", onSelectionChange);
    },
  };
}

export { blockElOf };
