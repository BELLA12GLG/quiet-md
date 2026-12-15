// The document editor: one contenteditable root around the title and the blocks. fdl_core (through
// a DocSession) owns the document; the browser owns caret movement and IME composition; everything
// else — typing, deleting, Enter, marks, structure — is an Op whose Change redraws only the blocks it
// names, after which the DOM selection is put where the core says.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { BlockId, Change, DocSession, Op, Pos, Selection } from "@quiet/core";
import { TITLE } from "@quiet/core";
import type { Backend } from "@quiet/backend";
import type { EditorApi, InputController, InputHost } from "./api";
import { EditorStore } from "./store";
import { BlockList, Ctx, kindIcon, renderSpans } from "./blocks";
import { collapsed, domToPos, owningText, posToDom, readDomSelection, readText, textEl, writeDomSelection } from "./positions";
import { handleKey, blockText } from "./keymap";
import { onCopy, onPaste, insertFiles } from "./clipboard";
import { dropAt, indicatorFor, type Drop, type Indicator } from "./drag";
import { BlockMenu, LinkField, SlashMenu, slashItems } from "./overlays/menus";
import { FormatBar } from "./overlays/FormatBar";
import { Icon, type Anchor } from "./ui";
import { t } from "./strings";
import { basicInput } from "./basicInput";
import type { Action } from "./overlays/actions";

export interface EditorProps {
  session: DocSession;
  backend?: Backend | null;
  docPath?: string | null;
  dark?: boolean;
  /** The document's look (设置 › 外观 › 文档风格): "feishu", the desktop's default for new libraries, or "craft". */
  look?: "feishu" | "craft";
  /** The input layer (L12's `src/input`); the editor's basic one until it lands. */
  input?: InputController;
  onChange?: (c: Change) => void;
  className?: string;
}

const rectOf = (r: DOMRect): Anchor => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });

/** A form field inside the page (a code block's name, a link field) has the focus: its caret and keys are its own. */
const inField = () => { const a = document.activeElement; return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") };

export function Editor({ session, backend = null, docPath = null, dark = false, look = "feishu", input = basicInput, onChange, className }: EditorProps) {
  const store = useMemo(() => new EditorStore(session), [session]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const composing = useRef<{ on: boolean; block?: BlockId }>({ on: false });
  const plainNext = useRef(false);
  const selectedEls = useRef<HTMLElement[]>([]);
  const focusEls = useRef<HTMLElement[]>([]);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // overlays
  const [hover, setHover] = useState<{ id: BlockId; left: number; top: number; empty: boolean; kind: string } | null>(null);
  const [menu, setMenu] = useState<{ ids: BlockId[]; anchor: Anchor } | null>(null);
  const [slash, setSlash] = useState<{ block: BlockId; offset: number; anchor: Anchor; index: number; q?: string } | null>(null);
  const [link, setLink] = useState<{ anchor: Anchor; initial: string } | null>(null);
  const [barRects, setBarRects] = useState<DOMRect[] | null>(null);
  const [drag, setDrag] = useState<{ ids: BlockId[]; x: number; y: number; drop: Drop | null; ind: Indicator | null; label: string } | null>(null);
  const [fileOver, setFileOver] = useState(false);

  /** Put the DOM selection where the core's is, and mark the selected / focused blocks. */
  const decorate = useCallback((sel: Selection, moveDom: boolean) => {
    const root = rootRef.current;
    if (!root) return;
    const x = store.extra;
    const ids = x && "blocks" in x ? x.blocks : [];
    for (const el of selectedEls.current) el.classList.remove("q-selected");
    selectedEls.current = ids.map(id => root.querySelector<HTMLElement>(`[data-block="${id}"]`)).filter((e): e is HTMLElement => !!e);
    for (const el of selectedEls.current) el.classList.add("q-selected");
    root.classList.toggle("q-blocksel", ids.length > 0);
    for (const el of focusEls.current) el.classList.remove("q-focus", "q-focus-block");
    focusEls.current = [];
    if (!ids.length) {
      const t = textEl(root, sel.head.block);
      const blk = t?.closest<HTMLElement>("[data-block]");
      if (blk) { blk.classList.add("q-focus-block"); focusEls.current.push(blk) }
      for (let p = blk; p; p = p.parentElement?.closest<HTMLElement>("[data-block]") ?? null) {
        if (p.dataset.kind === "code" || p.dataset.kind === "column") { p.classList.add("q-focus"); focusEls.current.push(p) }
      }
    }
    if (!moveDom || composing.current.on) return;
    if (ids.length) {
      const s = getSelection();
      if (s && root.contains(s.anchorNode)) s.removeAllRanges();
      if (document.activeElement !== root) root.focus({ preventScroll: true });
      return;
    }
    writeDomSelection(root, sel);
  }, [store]);

  /** The DOM's selection into the core when it moved without a selectionchange yet (that event is
   *  queued: a key pressed right after an arrow arrives first). */
  const syncFromDom = () => {
    const root = rootRef.current;
    if (!root || composing.current.on || dragging.current || store.extra || inField()) return;
    const s = getSelection();
    if (!s?.rangeCount || !root.contains(s.anchorNode)) return;
    const dom = readDomSelection(root);
    if (dom && !same(dom, session.selection())) store.exec({ op: "select", selection: dom, extra: null });
  };
  const exec = useCallback((op: Op): Change => {
    if (op.op !== "select") syncFromDom();
    let c!: Change;
    flushSync(() => { c = store.exec(op) });
    decorate(c.selection, op.op !== "select" || op.extra !== undefined);
    if (op.op !== "select") scrollCaretIntoView();
    onChangeRef.current?.(c);
    return c;
  }, [store, decorate]);

  const api: EditorApi = useMemo(() => ({
    store, session, backend, docPath, dark, look,
    root: () => rootRef.current,
    exec,
    group(f) { session.exec({ op: "beginGroup" }); try { f() } finally { session.exec({ op: "endGroup" }) } },
    selectBlocks(ids) { exec({ op: "select", selection: session.selection(), extra: { blocks: ids } }) },
    caretTo(p) { exec({ op: "select", selection: { anchor: p, head: p }, extra: null }) },
    focus() { rootRef.current?.focus({ preventScroll: true }); decorate(session.selection(), true) },
  }), [store, session, backend, docPath, dark, look, exec, decorate]);

  // —— selection from the DOM ——
  useEffect(() => {
    const onSel = () => {
      const root = rootRef.current;
      if (!root || composing.current.on || dragging.current || inField()) return;
      const dom = readDomSelection(root);
      if (!dom) return;
      const cur = session.selection();
      // a block selection stays until the pointer or a key moves the caret (focusing the root
      // to keep the keys puts a DOM caret somewhere: that one doesn't count)
      if (store.extra && !pointerSel.current) return;
      pointerSel.current = false;
      if (same(dom, cur) && !store.extra) { updateBar(); checkSlash(); return }
      // a selection that runs out of a table cell stays the cell's
      flushSync(() => store.exec({ op: "select", selection: dom, extra: null }));
      decorate(dom, false);
      updateBar();
      checkSlash();
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  });

  const scrollCaretIntoView = () => {
    const s = getSelection();
    if (!s?.rangeCount || !rootRef.current?.contains(s.focusNode)) return;
    const r = s.getRangeAt(0).getClientRects()[0];
    if (!r) return;
    const margin = 40;
    if (r.bottom > window.innerHeight - margin) window.scrollBy(0, r.bottom - window.innerHeight + margin);
    else if (r.top < margin) window.scrollBy(0, r.top - margin);
  };

  // the format bar follows a non-empty text selection (not in code, not a block selection)
  const updateBar = () => {
    const s = getSelection(), root = rootRef.current;
    const sel = session.selection();
    if (!s?.rangeCount || !root || collapsed(sel) || store.extra || dragging.current || (sel.head.block !== TITLE && session.block(sel.head.block).kind.t === "code")) { setBarRects(null); return }
    const rects = Array.from(s.getRangeAt(0).getClientRects()).filter(r => r.width > 0);
    setBarRects(rects.length ? rects : null);
  };
  // hide the bar while the mouse is still selecting
  const mouseDown = useRef(false);
  const pointerSel = useRef(false);

  // —— slash menu ——
  const checkSlash = () => {
    setSlash(cur => {
      if (!cur) return cur;
      const sel = session.selection();
      if (sel.head.block !== cur.block || sel.head.offset <= cur.offset || !collapsed(sel)) return null;
      const txt = blockText(api, cur.block);
      if (txt[cur.offset] !== "/") return null;
      const q = txt.slice(cur.offset + 1, sel.head.offset);
      if (/\s{2}|\n/.test(q) || q.length > 20) return null;
      return q === (cur.q ?? "") ? cur : { ...cur, q, index: 0 };
    });
  };
  const slashQuery = slash?.q ?? "";
  const pickSlash = (a: Action) => {
    if (!slash) return;
    const end = session.selection().head.offset;
    setSlash(null);
    api.group(() => {
      exec({ op: "replaceInBlock", block: slash.block, from: slash.offset, to: end, text: "" });
      a.run(api);
    });
  };

  // —— input layer ——
  useEffect(() => {
    const root = rootRef.current!;
    const host: InputHost = {
      root, api, exec,
      selection: () => session.selection(),
      readDomSelection: () => readDomSelection(root),
      domToPos: (n, o) => domToPos(root, n, o),
      posToDom: p => posToDom(root, p),
      readBlockText: id => { const el = textEl(root, id); return el ? readText(el) : null },
      blockOf: n => { const el = owningText(n); return el ? +el.dataset.text! : null },
      setComposing(on, block) { composing.current = { on, block }; if (on) { setBarRects(null) } },
      redraw: id => store.redraw(id),
      syncSelection() { const d = readDomSelection(root); if (d) exec({ op: "select", selection: d }) },
    };
    return input(host);
  }, [api, input]);

  // first paint: the caret where the core has it
  useLayoutEffect(() => { decorate(session.selection(), false) }, [decorate]);

  // —— keys ——
  const onKeyDown = (e: React.KeyboardEvent) => {
    const ne = e.nativeEvent;
    syncFromDom();
    if (slash) {
      const sel = session.selection();
      const flat = slashItems(sel.head.block === slash.block ? blockText(api, slash.block).slice(slash.offset + 1, sel.head.offset) : "").flat;
      const n = flat.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setSlash({ ...slash, index: (slash.index + (e.key === "ArrowDown" ? 1 : n - 1)) % Math.max(1, n) }); return }
      if (e.key === "Enter") { e.preventDefault(); const a = flat[slash.index]; if (a) pickSlash(a); return }
      if (e.key === "Escape") { e.preventDefault(); setSlash(null); return }
    }
    if (handleKey(ne, { api, openLink, openSlash: () => {}, plainPaste: () => { plainNext.current = true } })) { e.preventDefault(); updateBar(); return }
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !composing.current.on) {
      // the menu opens after the "/" lands
      requestAnimationFrame(() => {
        const sel = session.selection();
        if (sel.head.block === TITLE || !collapsed(sel)) return;
        const b = session.block(sel.head.block);
        if (b.kind.t === "code") return;
        const r = caretRect();
        if (r && blockText(api, sel.head.block)[sel.head.offset - 1] === "/") setSlash({ block: sel.head.block, offset: sel.head.offset - 1, anchor: rectOf(r), index: 0 });
      });
    }
  };
  const caretRect = () => { const s = getSelection(); if (!s?.rangeCount) return null; const r = s.getRangeAt(0); const rs = r.getClientRects(); return rs[0] ?? (r.startContainer as Element).getBoundingClientRect?.() ?? null };
  const openLink = () => {
    const s = getSelection();
    if (!s?.rangeCount) return;
    const r = s.getRangeAt(0).getBoundingClientRect();
    const sel = session.selection();
    const sp = sel.head.block === TITLE ? [] : session.block(sel.head.block).spans;
    let at = 0, href = "";
    const lo = Math.min(sel.anchor.offset, sel.head.offset);
    for (const x of sp) { if (lo >= at && lo < at + x.text.length && x.marks.link) href = x.marks.link; at += x.text.length }
    setBarRects(null);
    setLink({ anchor: rectOf(r), initial: href });
  };
  useEffect(() => {
    const root = rootRef.current!;
    const f = () => openLink();
    root.addEventListener("q-open-link", f);
    return () => root.removeEventListener("q-open-link", f);
  });

  // —— clipboard ——
  const onCopyE = (e: React.ClipboardEvent) => onCopy(e.nativeEvent, api, false);
  const onCutE = (e: React.ClipboardEvent) => onCopy(e.nativeEvent, api, true);
  const onPasteE = (e: React.ClipboardEvent) => { const p = plainNext.current; plainNext.current = false; onPaste(e.nativeEvent, api, p) };

  // —— hover: the handle and "+" ——
  const onMouseMove = (e: React.MouseEvent) => {
    if (dragging.current || menu) return;
    const root = rootRef.current!, wrap = wrapRef.current!;
    const w = wrap.getBoundingClientRect();
    let best: HTMLElement | null = null;
    for (const el of Array.from(root.querySelectorAll<HTMLElement>("[data-block]"))) {
      if (el.dataset.kind === "column" || el.closest("td,th") || !el.offsetParent) continue;
      const r = el.getBoundingClientRect();
      if (e.clientY < r.top - 6 || e.clientY > r.bottom + 6 || e.clientX < r.left - 90 || e.clientX > r.right + 20) continue;
      // the row a pointer is on: its own line, not its children's
      const line = el.querySelector<HTMLElement>(":scope > .q-line");
      if (line && el.querySelector(":scope > .q-children")) { const lr = line.getBoundingClientRect(); if (e.clientY > lr.bottom + 6) continue }
      if (!best || best.contains(el)) best = el;
    }
    if (!best) { if (hover) setHover(null); return }
    const id = +best.dataset.block!;
    const b = session.block(id);
    const r = best.getBoundingClientRect();
    const line = best.querySelector<HTMLElement>(":scope > .q-line") ?? best;
    const lr = line.getBoundingClientRect();
    const lh = b.kind.t === "code" ? 32 : Math.min(lr.height, parseFloat(getComputedStyle(line).lineHeight) || 22);
    const foldable = !!best.querySelector(":scope > .q-line > .q-fold");
    const empty = b.kind.t === "text" && b.spans.length === 0;
    const left = r.left - w.left - (empty ? 34 : foldable ? 62 : 48);
    const top = (b.kind.t === "code" ? r.top : lr.top) - w.top + (lh - 26) / 2;
    if (!hover || hover.id !== id || Math.abs(hover.top - top) > 0.5 || Math.abs(hover.left - left) > 0.5) setHover({ id, left, top, empty, kind: b.kind.t });
  };

  // —— dragging blocks by the handle ——
  const dragging = useRef(false);
  const onHandleDown = (e: React.PointerEvent) => {
    if (!hover || e.button !== 0) return;
    e.preventDefault();
    const id = hover.id, x0 = e.clientX, y0 = e.clientY;
    const handle = e.currentTarget as HTMLElement;
    const sel = store.extra && "blocks" in store.extra && store.extra.blocks.includes(id) ? store.extra.blocks : [id];
    let started = false;
    const root = rootRef.current!, wrap = wrapRef.current!;
    const movingH = sel.reduce((h, i) => h + (root.querySelector<HTMLElement>(`[data-block="${i}"]`)?.offsetHeight ?? 0), 0);
    const label = sel.length > 1 ? `${sel.length} ${t("个块")}` : (blockText(api, sel[0]!) || t(session.block(sel[0]!).kind.t === "image" ? "图片" : "块")).slice(0, 60);
    const move = (ev: PointerEvent) => {
      if (!started && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      if (!started) {
        started = true; dragging.current = true;
        setBarRects(null);
        wrap.classList.add("q-dragging");
        for (const i of sel) root.querySelector(`[data-block="${i}"]`)?.classList.add("q-moving");
      }
      const d = dropAt(root, ev.clientX, ev.clientY, new Set(sel));
      setDrag({ ids: sel, x: ev.clientX, y: ev.clientY, drop: d, ind: d ? indicatorFor(root, wrap, d, movingH) : null, label });
      // scroll near the edges
      if (ev.clientY < 40) window.scrollBy(0, -12); else if (ev.clientY > window.innerHeight - 40) window.scrollBy(0, 12);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      wrap.classList.remove("q-dragging");
      for (const el of Array.from(root.querySelectorAll(".q-moving"))) el.classList.remove("q-moving");
      dragging.current = false;
      if (!started) {
        // a click: select the block and open its menu, hung on the handle
        api.selectBlocks(sel);
        const r = handle.getBoundingClientRect();
        setMenu({ ids: sel, anchor: rectOf(r) });
        return;
      }
      setDrag(cur => {
        if (cur?.drop) {
          const d = cur.drop;
          queueMicrotask(() => {
            exec({ op: "moveBlocks", ids: cur.ids, target: d.target, place: d.place });
            api.selectBlocks(cur.ids);
            for (const i of cur.ids) { const el = root.querySelector(`[data-block="${i}"]`); el?.classList.add("q-flash"); setTimeout(() => el?.classList.remove("q-flash"), 2000) }
            api.caretTo(firstCaret(cur.ids) ?? session.selection().head);
          });
        }
        return null;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const firstCaret = (ids: BlockId[]): Pos | null => {
    const u = session.units();
    for (const id of ids) { const el = rootRef.current?.querySelector(`[data-block="${id}"] [data-text]`) as HTMLElement | null; if (el && u.includes(+el.dataset.text!)) return { block: +el.dataset.text!, offset: 0 } }
    return null;
  };

  // —— column widths ——
  const onPointerDownRoot = (e: React.PointerEvent) => {
    pointerSel.current = true;
    const r = (e.target as HTMLElement).closest<HTMLElement>("[data-resize]");
    mouseDown.current = true;
    if (!r) return;
    e.preventDefault();
    const grid = r.closest<HTMLElement>("[data-kind=grid]")!, gid = +r.dataset.grid!;
    const cols = session.block(gid).children, i = cols.indexOf(+r.dataset.resize!);
    const els = Array.from(grid.querySelectorAll<HTMLElement>(":scope > .q-col"));
    const total = grid.getBoundingClientRect().width - 20 * (cols.length - 1);
    const ratios = cols.map(c => { const k = session.block(c).kind; return k.t === "column" ? k.ratio : 1 / cols.length });
    const pair = ratios[i]! + ratios[i + 1]!, x0 = e.clientX, a0 = ratios[i]!;
    r.classList.add("q-active");
    let a = a0;
    const move = (ev: PointerEvent) => {
      const sum = ratios.reduce((s, x) => s + x, 0);
      a = Math.max(0.1 * sum, Math.min(pair - 0.1 * sum, a0 + ((ev.clientX - x0) / total) * sum));
      els[i]!.style.flex = `${a} 1 0`; els[i + 1]!.style.flex = `${pair - a} 1 0`;
    };
    const up = () => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      r.classList.remove("q-active");
      const ki = session.block(cols[i]!).kind, kj = session.block(cols[i + 1]!).kind;
      if (ki.t === "column" && kj.t === "column" && a !== a0) api.group(() => {
        exec({ op: "setBlock", block: cols[i]!, kind: { ...ki, ratio: +a.toFixed(4) } });
        exec({ op: "setBlock", block: cols[i + 1]!, kind: { ...kj, ratio: +(pair - a).toFixed(4) } });
      });
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  useEffect(() => {
    const up = () => { if (mouseDown.current) { mouseDown.current = false; updateBar() } };
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  });

  // —— files dropped in ——
  const onDragOver = (e: React.DragEvent) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setFileOver(true) } };
  const onDrop = (e: React.DragEvent) => {
    setFileOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    e.preventDefault();
    const pos = caretAt(e.clientX, e.clientY);
    if (pos) exec({ op: "select", selection: { anchor: pos, head: pos } });
    void insertFiles(api, files);
  };
  const caretAt = (x: number, y: number): Pos | null => {
    const root = rootRef.current!;
    const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null };
    const cp = doc.caretPositionFromPoint?.(x, y);
    if (cp) return domToPos(root, cp.offsetNode, cp.offset);
    const r = doc.caretRangeFromPoint?.(x, y);
    return r ? domToPos(root, r.startContainer, r.startOffset) : null;
  };

  const title = useSyncExternalStore(l => store.subscribeBlock(TITLE, l), () => store.version(TITLE));
  const struct = useSyncExternalStore(l => store.subscribeStructure(l), () => store.structureVersion());
  void title; void struct;
  const roots = session.roots();
  const titleSpans = session.title();
  const onlyEmpty = roots.length === 1 && session.block(roots[0]!).kind.t === "text" && session.block(roots[0]!).spans.length === 0;
  const hb = hover ? (() => { try { return session.block(hover.id) } catch { return null } })() : null;
  const [hIcon, hColor] = hb ? kindIcon(hb.kind) : ["type", ""];

  return (
    <Ctx.Provider value={api}>
      <div ref={wrapRef} className={`q-editor q-look-${look}${dark ? " q-dark" : ""} ${className ?? ""}`} onMouseMove={onMouseMove} onMouseLeave={() => !menu && setHover(null)}>
        {session.cover() && <Cover api={api} src={session.cover()!} />}
        <div ref={rootRef} className={`q-root${onlyEmpty ? " q-only-empty" : ""}`} contentEditable suppressContentEditableWarning spellCheck={false} translate="no"
          role="textbox" aria-multiline aria-label={t("文档")}
          onKeyDown={onKeyDown} onCopy={onCopyE} onCut={onCutE} onPaste={onPasteE} onPointerDown={onPointerDownRoot}
          onDragOver={onDragOver} onDragLeave={() => setFileOver(false)} onDrop={onDrop}>
          <div className="q-header">
            <div className="q-title-row">
              {session.icon() && <span className="q-icon" contentEditable={false}>{session.icon()}</span>}
              <div className="q-title q-text" data-text={TITLE} data-empty={titleSpans.length ? undefined : ""} data-ph={t("请输入标题")} key={store.nonce(TITLE)}>
                {renderSpans(titleSpans, TITLE)}
                {!titleSpans.length && <br data-skip="" />}
              </div>
            </div>
          </div>
          <BlockList ids={roots} depth={0} />
        </div>
        {hover && !drag && (hover.empty
          ? <button type="button" className="q-plus" style={{ left: hover.left, top: hover.top }} aria-label={t("插入")} onMouseDown={e => e.preventDefault()} onClick={e => {
              api.caretTo({ block: hover.id, offset: 0 });
              exec({ op: "insertText", text: "/" });
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setSlash({ block: hover.id, offset: 0, anchor: rectOf(r), index: 0 });
            }}><Icon name="plus" size={12} /></button>
          : <div className={`q-handle${menu?.ids.includes(hover.id) ? " q-open" : ""}`} style={{ left: hover.left, top: hover.top, width: 42 }} onPointerDown={onHandleDown} role="button" aria-label={t("拖动或点击打开菜单")}>
              <span className="q-kind"><Icon name={hIcon} size={12} color={hColor} /></span>
              <span className="q-grip"><Icon name="grip-vertical" size={12} /></span>
            </div>)}
        {drag?.ind && (drag.ind.kind === "line"
          ? <><div className="q-drop-tint" style={drag.ind.tint} /><div className="q-drop-line" style={{ left: drag.ind.left, top: drag.ind.top, height: drag.ind.height }} /></>
          : <div className="q-drop-slot" style={{ left: drag.ind.left, top: drag.ind.top, width: drag.ind.width, height: drag.ind.height }} />)}
        {drag && <div className="q-drag-card" style={{ left: drag.x + 12, top: drag.y + 8, width: 280 }}>{drag.label}</div>}
        {fileOver && <div className="q-file-over" style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />}
        {menu && <BlockMenu api={api} ids={menu.ids} anchor={menu.anchor} onClose={() => { setMenu(null); setHover(null) }} />}
        {slash && <SlashMenu api={api} anchor={slash.anchor} query={slashQuery} index={slash.index} setIndex={i => setSlash(s => s && { ...s, index: i })} onPick={pickSlash} onClose={() => setSlash(null)} />}
        {link && <LinkField api={api} anchor={link.anchor} initial={link.initial} onClose={() => setLink(null)} />}
        {barRects && !mouseDown.current && !link && !slash && !menu && <FormatBar api={api} rects={barRects} onLink={openLink} />}
      </div>
    </Ctx.Provider>
  );
}

function same(a: Selection, b: Selection) {
  return a.anchor.block === b.anchor.block && a.anchor.offset === b.anchor.offset && a.head.block === b.head.block && a.head.offset === b.head.offset;
}

function Cover({ api, src }: { api: EditorApi; src: string }) {
  const [url, setUrl] = useState<string | null>(/^(https?:|blob:|data:)/.test(src) ? src : null);
  useEffect(() => { if (!url && api.backend && api.docPath) void api.backend.assetUrl(api.docPath, src).then(setUrl, () => {}) }, [src]);
  // a cover that can't be shown keeps its place, grey, as on the desktop
  return <div className="q-cover" contentEditable={false} style={url ? { backgroundImage: `url(${JSON.stringify(url)})` } : undefined} />;
}
