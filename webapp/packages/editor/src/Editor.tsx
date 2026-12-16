// The document editor: one contenteditable root around the title and the blocks. fdl_core (through
// a DocSession) owns the document. The input layer (L12, src/input) turns typing, IME and dictation
// into Ops — plain text the browser types is read back, the rest cancelled and sent as Ops; this view
// is its `InputHost`: it redraws only the blocks a Change names (leaving alone the ones whose DOM the
// browser already wrote), puts the DOM selection where the core says, and owns the keyboard
// commands, clipboard, drag and menus.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { BlockId, Change, DocSession, Op, Pos, Selection } from "@quiet/core";
import { TITLE } from "@quiet/core";
import type { Backend } from "@quiet/backend";
import type { EditorApi, EditorHooks } from "./api";
import { EditorStore } from "./store";
import { useOutline } from "./outline";
import { BLINK_MAC, kernCount, BlockList, Ctx, kindIcon, renderSpans, useStableText } from "./blocks";
import { BLOCK_SEL, collapsed, domToPos, inTableCell, posToDom, readDomSelection, readText, textEl, writeDomSelection } from "./positions";
import { handleKey, blockText, isMac, keyName } from "./keymap";
import { onCopy, onPaste, insertFiles } from "./clipboard";
import { dropAt, indicatorFor, type Drop, type Indicator } from "./drag";
import { BlockMenu, LinkField, SlashMenu, slashItems } from "./overlays/menus";
import { FormatBar } from "./overlays/FormatBar";
import { LinkCard } from "./overlays/LinkCard";
import { TextMenu } from "./overlays/TextMenu";
import { EmojiPicker } from "./overlays/EmojiPicker";
import { MentionPanel, docMatches, mentionQuery, type MentionState } from "./overlays/Mention";
import { CoverPanel, DocCover, useCover } from "./cover";
import { RefsList } from "./refs";
import { docVars, themeType } from "./prefs";
import { InfoLine, shownAgain, useDocInfo } from "./info";
import { VimBadge, useModes } from "./modes";
import { PropsPanel, addProp } from "./props";
import { PlaceButton, markPlace } from "./place";
import { FindBar } from "./overlays/Find";
import { textElOf } from "./input/dom";
import { emojiState, loadEmoji, saveCallout, type Emoji } from "@quiet/core/emoji";
import { Button, Tip } from "@quiet/ui";
import { follow, Icon, type Anchor, type HangOn } from "./ui";
import { t } from "./strings";
import { attachInput, centerSelection, keepCaretVisible, KeyBar, type ApplyOptions, type InputController, type InputHost, type InputOptions } from "./input";
import { pickFiles } from "./overlays/actions";
import { registry } from "./registry";
import type { Action } from "./overlays/actions";

export interface EditorProps {
  session: DocSession;
  backend?: Backend | null;
  docPath?: string | null;
  dark?: boolean;
  /** The document's look (设置 › 外观 › 文档主题, themes.rs BUNDLED): "feishu", the desktop's default for new
   *  libraries, "craft", "notion" or "obsidian" (the last two drawn as Craft until their CSS is ported). */
  look?: "feishu" | "craft" | "notion" | "obsidian";
  /** The input layer: L12's `attachInput` (src/input), given this view as its host. */
  input?: (host: InputHost, opts: InputOptions) => InputController;
  /** The phone key bar above the keyboard (L12's): on by default where the pointer is coarse;
   *  "force" shows it without a keyboard (tests, the playground). */
  keyBar?: boolean | "force";
  /** What the app shell knows (opening documents, titles, the user, toasts), for the blocks (L3). */
  hooks?: EditorHooks;
  /** The interface language, for UI the editor does not translate itself (L8's Excalidraw). */
  lang?: string;
  onChange?: (c: Change) => void;
  /** Changes another view made to the same session (a second pane on the page): `remote(apply)` is
   *  called once and returns its unsubscribe; each `apply(c)` redraws what `c` names here, leaves this
   *  view's selection, a composition and its scroll alone and calls no `onChange`. Keep it stable. */
  remote?: (apply: (c: Change) => void) => () => void;
  className?: string;
}

const rectOf = (r: DOMRect): Anchor => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });

/** A form field inside the page (a code block's name, a link field) has the focus: its caret and keys are its own. */
/** What 阅读模式 lets through: the selection, folds, the comments. */
const READ_OK = new Set(["select", "selectAll", "toggleFold", "beginGroup", "endGroup", "breakCoalescing", "addComment", "addPageComment",
  "replyComment", "editReply", "deleteReply", "deleteComment", "reactComment", "solveComment"]);
const inField = () => { const a = document.activeElement; return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") };

/** The `n`th block in the page as the core's for_each_block walks it (a block, its children, a table's
 *  cells' blocks): where 反向引用's lines and search hits point. */
export function blockAtPlace(api: EditorApi, n: number): BlockId | null {
  let k = 0, found: BlockId | null = null;
  const walk = (ids: BlockId[]): boolean => {
    for (const id of ids) {
      if (k++ === n) { found = id; return true }
      const b = api.session.block(id);
      if (walk(b.children)) return true;
      if (b.kind.t === "table") for (const r of b.kind.rows) for (const c of r) if (walk(c.blocks)) return true;
    }
    return false;
  };
  walk(api.session.roots());
  return found;
}

export function Editor({ session, backend = null, docPath = null, dark = false, look = "feishu", lang = "zh-CN", input = attachInput, keyBar, hooks, onChange, remote, className }: EditorProps) {
  const store = useMemo(() => new EditorStore(session), [session]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const ctl = useRef<InputController | null>(null);
  const [ctlState, setCtlState] = useState<InputController | null>(null);
  const showKeyBar = keyBar ?? (typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches);
  /** An IME composition is on: the browser owns the composing block's DOM and the caret. */
  const composing = () => ctl.current?.composing ?? false;
  /** Blocks whose text the browser wrote and React did not draw: their next redraw mounts afresh. */
  const domOwned = useRef(new Set<BlockId>());
  const [rootKey, setRootKey] = useState(0);
  const plainNext = useRef(false);
  const selectedEls = useRef<HTMLElement[]>([]);
  const focusEls = useRef<HTMLElement[]>([]);
  /** Called after every redraw (the aside measures its anchors again). */
  const changed = useRef(new Set<() => void>());
  const readOnlyRef = useRef(!!hooks?.readOnly);
  /** The session's generation this view last drew: one it didn't (another pane on the same session
   *  changed it, and the shell rendered this one again) redraws everything. */
  const drawnGen = useRef(session.generation());
  const [room, setRoom] = useState(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // overlays
  const [hover, setHover] = useState<{ id: BlockId; left: number; top: number; empty: boolean; kind: string } | null>(null);
  const [menu, setMenu] = useState<{ ids: BlockId[]; anchor: HangOn } | null>(null);
  // the emoji picker: on the page's icon (target null) or a callout's emoji
  const [emoji, setEmoji] = useState<{ target: BlockId | null; el: Element } | null>(null);
  // 添加封面's panel, under the button
  const [coverPick, setCoverPick] = useState<Element | null>(null);
  // the @ panel (links.rs Mention): 「@」 at `trigger`, the query from `start`
  const [mention, setMention] = useState<MentionState | null>(null);
  // 查找和替换: open, on which tab; `nonce` re-focuses it when the shortcut comes again
  const [find, setFind] = useState<{ replace: boolean; nonce: number } | null>(null);
  // after the last block: L3's 全文评论
  const PageEnd = useSyncExternalStore(registry.subscribe, registry.pageEnd);
  const [slash, setSlash] = useState<{ block: BlockId; offset: number; anchor: HangOn; index: number; q?: string } | null>(null);
  const [link, setLink] = useState<{ anchor: HangOn; initial: string } | null>(null);
  /** A block's element, what a menu on it moves with (follow). */
  const blockEl = (id: BlockId | undefined) => id == null ? null : id === TITLE ? rootRef.current?.querySelector(".q-title-row") : rootRef.current?.querySelector(`[data-block="${id}"]`);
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
    // 文档属性's fields keep the focus through their own edits (a list's next item)
    if (!moveDom || composing() || document.activeElement?.closest(".q-props")) return;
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
    if (!root || composing() || dragging.current || store.extra || inField()) return;
    const s = getSelection();
    if (!s?.rangeCount || !root.contains(s.anchorNode)) return;
    // the caret on a picture, a file, a divider (a block with no text: the browser can't show it there)
    // stays: the browser's selection is where it was left, not where the core is (an image clicked, then ⌘C)
    const cur = session.selection();
    if (holdsCaret()) return;
    const dom = readDomSelection(root);
    if (dom && !same(dom, cur)) applyChange(session.exec({ op: "select", selection: dom, extra: null }), { keepSelection: true });
  };
  /** Does the block's DOM text already show the core's spans, one element per span as renderSpans
   *  draws them? Then the browser's typing stands and nothing is redrawn. */
  const domMatches = (id: BlockId): boolean => {
    const root = rootRef.current, el = root && textEl(root, id);
    if (!el) return false;
    if (id !== TITLE && session.block(id).kind.t === "code" && registry.highlighter()) return false;
    const spans = (id === TITLE ? session.title() : session.block(id).spans).filter(x => x.text !== "" || x.marks.inline);
    if (!spans.length) return false;
    const kids = Array.from(el.childNodes).filter(n => !(n.nodeName === "BR" && (n as HTMLElement).dataset.skip !== undefined));
    const last = spans[spans.length - 1]!;
    const trailing = !last.marks.inline && last.text.endsWith("\n");
    if (kids.length !== spans.length || el.dataset.empty !== undefined || trailing !== (el.lastChild?.nodeName === "BR")) return false;
    // the 1/8 em before full-width punctuation after a Latin letter (kernCjk): the browser types none
    if (kernCount(spans) !== el.querySelectorAll(".q-kern").length) return false;
    return spans.every((x, i) => {
      const n = kids[i]!;
      if (n.nodeType !== 1) return false;
      if (x.marks.inline) return (n as HTMLElement).dataset.obj !== undefined;
      return n.textContent === x.text && !(n as HTMLElement).querySelector("br,[data-obj]");
    });
  };
  /** Elements React did not draw among the blocks (a browser that split or merged blocks itself). */
  const strayDom = () => {
    const root = rootRef.current;
    if (!root) return false;
    const seen = new Set<string>();
    for (const el of Array.from(root.querySelectorAll<HTMLElement>(".q-blocks > *"))) {
      const id = el.dataset.block;
      if (id === undefined || seen.has(id)) return true;
      seen.add(id);
    }
    return false;
  };
  /** The InputHost's `apply`, and every Op's redraw: the blocks the Change names, the DOM selection. */
  const applyChange = useCallback((c: Change, opts: ApplyOptions = {}) => {
    const keep = new Set<BlockId>();
    // a text mounted afresh loses the DOM caret in it: the core's (which is the DOM's) goes back
    let remount = false;
    for (const id of opts.domCurrent ?? []) {
      if (domMatches(id)) { keep.add(id); domOwned.current.add(id) } else { domOwned.current.delete(id); store.renew(id); remount = true }
    }
    for (const id of opts.domStale ?? []) { domOwned.current.delete(id); store.renew(id); remount = true }
    const comp = ctl.current?.composingBlock;
    if (comp != null) keep.add(comp);
    for (const id of [...c.blocks, ...(c.title ? [TITLE] : [])]) if (!keep.has(id) && domOwned.current.delete(id)) { store.renew(id); remount = true }
    const stray = c.structure && strayDom();
    drawnGen.current = c.generation;
    flushSync(() => { store.apply(c, undefined, keep); if (stray) { domOwned.current.clear(); setRootKey(k => k + 1) } });
    decorate(c.selection, !opts.keepSelection || remount || stray);
    onChangeRef.current?.(c);
    for (const l of changed.current) l();
  }, [store]);
  // another view's Change, already in the session: drawn here, nothing else of ours moves
  const applyRemote = useCallback((c: Change) => {
    const keep = new Set<BlockId>();
    const comp = ctl.current?.composingBlock;
    if (comp != null) keep.add(comp);
    for (const id of [...c.blocks, ...(c.title ? [TITLE] : [])]) if (!keep.has(id) && domOwned.current.delete(id)) store.renew(id);
    if (c.structure && strayDom()) domOwned.current.clear();
    // this view's own block / cell selection, not the other's
    const extra = store.extra;
    drawnGen.current = c.generation;
    flushSync(() => store.apply({ ...c, extra }, undefined, keep));
    for (const l of changed.current) l();
  }, [store]);
  useEffect(() => remote?.(applyRemote), [remote, applyRemote]);
  const noChange = (): Change => ({ blocks: [], removed: [], structure: false, title: false, selection: session.selection(), extra: store.extra, generation: session.generation() });
  const exec = useCallback((op: Op): Change => {
    // 阅读模式: seen, selected, folded and commented on, nothing else written (modes.rs set_read_only)
    if (readOnlyRef.current && !READ_OK.has(op.op)) return noChange();
    // Through the input layer, which first commits what the browser typed and keeps its pending
    // marks; a block selection or a caret move goes straight to the core.
    if (ctl.current && op.op !== "select" && !store.extra) {
      const c = ctl.current.exec(op);
      if (c) scrollCaretIntoView();
      return c ?? noChange();
    }
    if (op.op !== "select") syncFromDom();
    const c = session.exec(op);
    applyChange(c, { keepSelection: op.op === "select" && op.extra === undefined });
    if (op.op !== "select") scrollCaretIntoView();
    return c;
  }, [store, applyChange]);

  // The hooks as of the last render, without making a new api: a shell that passes a fresh object
  // (or fresh callbacks) on every render must not re-render every block. Functions are called
  // through the ref, so the latest one runs; the api is made again only when a value (user,
  // readOnly…) or the set of hooks changes.
  const hooksRef = useRef(hooks);
  hooksRef.current = hooks;
  const hookSig = hooks ? Object.keys(hooks).sort().map(k => { const v = (hooks as Record<string, unknown>)[k]; return typeof v === "function" ? `${k}()` : `${k}=${typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)}` }).join("|") : "";
  const liveHooks = useMemo(() => {
    const h = hooksRef.current as Record<string, unknown> | undefined;
    if (!h) return {};
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(h)) out[k] = typeof h[k] === "function" ? (...a: unknown[]) => ((hooksRef.current as Record<string, unknown> | undefined)?.[k] as ((...a: unknown[]) => unknown) | undefined)?.(...a) : h[k];
    return out as EditorHooks;
  }, [hookSig]);
  // the typing helpers into this page's engine session: on opening it, and as 设置 › 编辑 changes them
  // 代码块自动换行 (设置 › 编辑) with them: the engine makes new and pasted code blocks wrapped
  // (model::set_code_wrap; a key the engine doesn't know yet is passed over)
  const typing = liveHooks.typing, codeWrap = liveHooks.doc?.codeWrap;
  useEffect(() => { if (typing || codeWrap !== undefined) session.setTyping({ ...typing, ...(codeWrap !== undefined && { codeWrap }) } as typeof typing & {}) }, [session, typing, codeWrap]);
  // 阅读模式: the shell's (meta.reading) once it says, else switched here for the page
  const [readingHere, setReadingHere] = useState<boolean | null>(null);
  useEffect(() => setReadingHere(null), [liveHooks.reading]);
  // or the shell's readOnly with leaveReading: it switches, the editor only reads (and asks to leave on E)
  const shellReads = !!liveHooks.leaveReading;
  const reading = readingHere ?? (!!liveHooks.reading || (shellReads && !!liveHooks.readOnly));
  readOnlyRef.current = !!hooks?.readOnly || reading;
  const api: EditorApi = useMemo(() => ({
    ...liveHooks,
    readOnly: liveHooks.readOnly || reading, reading,
    store, session, backend, docPath, dark, look, path: docPath ?? "", t, lang,
    subscribe: (id, l) => store.subscribeBlock(id, l),
    parentOf: id => store.parents.get(id) ?? null,
    root: () => rootRef.current,
    exec,
    group(f) { session.exec({ op: "beginGroup" }); try { f() } finally { session.exec({ op: "endGroup" }) } },
    selectBlocks(ids) { exec({ op: "select", selection: session.selection(), extra: { blocks: ids } }) },
    caretTo(p) { exec({ op: "select", selection: { anchor: p, head: p }, extra: null }) },
    focus() { rootRef.current?.focus({ preventScroll: true }); decorate(session.selection(), true) },
    command(name) { const f = registry.command(name); f?.(this as EditorApi); return !!f },
    openFind(replace) { setSlash(null); setMention(null); setFind(f => ({ replace, nonce: (f?.nonce ?? 0) + 1 })) },
    openEmoji(target, el) { setEmoji(e => e && e.el === el ? null : { target, el }) },
    redraw(ids) {
      ctl.current?.flush();
      const cb = ctl.current?.composing ? ctl.current.composingBlock : null;
      flushSync(() => { for (const id of ids ?? store.ids()) if (id !== cb) { store.redraw(id); domOwned.current.delete(id) } });
      if (rootRef.current?.contains(document.activeElement)) decorate(session.selection(), true);
      for (const l of changed.current) l();
    },
  }), [store, session, backend, docPath, dark, look, lang, exec, decorate, liveHooks, reading]);

  // —— selection from the DOM ——
  useEffect(() => {
    const onSel = () => {
      const root = rootRef.current;
      if (!root || composing() || dragging.current || inField()) return;
      const dom = readDomSelection(root);
      if (!dom) return;
      const cur = session.selection();
      // a block selection stays until the pointer or a key moves the caret (focusing the root
      // to keep the keys puts a DOM caret somewhere: that one doesn't count)
      if (store.extra && !pointerSel.current) return;
      // a press on a picture, a file, a divider: the block takes the caret itself (its own select); the
      // browser's caret that the press put beside it doesn't count (else ⌘C copies nothing)
      if (holdsCaret()) return;
      pointerSel.current = false;
      if (same(dom, cur) && !store.extra) { updateBar(); checkSlash(); checkMention(); noteCaret(); return }
      // a selection that runs out of a table cell stays the cell's
      applyChange(session.exec({ op: "select", selection: dom, extra: null }), { keepSelection: true });
      updateBar();
      checkSlash();
      checkMention();
      noteCaret();
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  });

  const scrollCaretIntoView = () => {
    const s = getSelection();
    if (!s?.rangeCount || !rootRef.current?.contains(s.focusNode)) return;
    // 40 clear of the page's edges (render.rs Reveal::Caret), in whatever scrolls the page (the app's
    // pane, not the window) and above a phone's keyboard bar
    const bar = document.querySelector<HTMLElement>("[data-keybar]")?.getBoundingClientRect();
    keepCaretVisible(rootRef.current, bar && bar.height > 0 ? bar.height : 0, 40);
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
  // the last press was on an object block (no text of its own): see onSel
  const pressedObject = useRef(false);
  /** A press on a picture, a file (a caret stop with no text), and then the caret on it: the browser's
   *  selection is where the press left it, not where the core is (an image clicked, then ⌘C), and
   *  isn't read back until the caret moves off or the pointer presses elsewhere. */
  const holdsCaret = () => {
    if (!pressedObject.current) return false;
    // still held: the block selects itself on release
    if (mouseDown.current) return true;
    const c = session.selection(), root = rootRef.current;
    return !!root && collapsed(c) && c.head.block !== TITLE && !textEl(root, c.head.block);
  };
  const pointerSel = useRef(false);

  // —— slash menu ——
  const checkSlash = () => {
    setSlash(cur => {
      if (!cur) return cur;
      const sel = session.selection();
      if (sel.head.block !== cur.block || sel.head.offset <= cur.offset || !collapsed(sel)) return null;
      const txt = blockText(api, cur.block);
      if (txt[cur.offset] !== "/" && txt[cur.offset] !== "、") return null;
      const q = txt.slice(cur.offset + 1, sel.head.offset);
      // view.rs sync_slash: two spaces, a new line or an address typed close it
      if (/\s{2}$|\n/.test(q) || /^(https?:\/\/|www\.)/i.test(q)) return null;
      return q === (cur.q ?? "") ? cur : { ...cur, q, index: 0 };
    });
  };
  // —— @ 文档 (links.rs) ——
  const mentionDocs = () => api.mentionDocs?.() ?? [];
  const checkMention = () => {
    setMention(cur => {
      if (!cur) return cur;
      const sel = session.selection();
      const q = mentionQuery(cur, blockText(api, cur.block), sel.head, collapsed(sel) && !store.extra, mentionDocs);
      if (q === null) return null;
      if (q === cur.q) return cur;
      // a new query: its first match
      return { ...cur, q, selected: 0 };
    });
  };
  /** links.rs maybe_open_mention: 「@」 just typed in a text block other than code or the title. */
  const maybeOpenMention = (h: { block: BlockId; offset: number }, txt: string) => {
    if (!api.mentionDocs || api.readOnly) return;
    const c = txt[h.offset - 1];
    if (c !== "@" && c !== "＠") return;
    const k = session.block(h.block).kind.t;
    if (k === "code" || ["table", "divider", "image", "file", "equation", "board", "columns", "column", "embed"].includes(k)) return;
    requestAnimationFrame(() => { const r = caretRect(); if (r) setMention({ block: h.block, trigger: h.offset - 1, start: h.offset, selected: 0, anchor: follow(rectOf(r), blockEl(h.block)), q: "" }) });
  };
  const pickMention = (d: { id: string; title: string }) => {
    const m = mention; if (!m) return;
    setMention(null);
    const head = session.selection().head;
    api.group(() => {
      exec({ op: "select", selection: { anchor: { block: m.block, offset: m.trigger }, head }, extra: null });
      exec({ op: "insertInline", object: { t: "docLink", id: d.id, title: d.title } });
    });
  };
  // view.rs maybe_open_slash: "/" or "、" just typed at a line's start or after a space, in a text block
  // other than code (the input layer types it; an IME commits 「、」)
  const typedAt = useRef<{ block: BlockId; offset: number; len: number } | null>(null);
  const noteCaret = () => {
    const sel = session.selection();
    typedAt.current = sel.head.block === TITLE || !collapsed(sel) ? null : { block: sel.head.block, offset: sel.head.offset, len: blockText(api, sel.head.block).length };
  };
  const maybeOpenSlash = () => {
    const sel = session.selection(), was = typedAt.current;
    const h = sel.head;
    if (h.block === TITLE || !collapsed(sel)) { typedAt.current = null; return }
    const txt = blockText(api, h.block);
    typedAt.current = { block: h.block, offset: h.offset, len: txt.length };
    // what this change typed (fast typing reaches the core several characters at a time)
    // (the caret noted may already be past it: the browser moves it before the text is read back)
    const n = txt.length - (was?.len ?? 0);
    if (!was || was.block !== h.block || n <= 0 || h.offset - n < 0) return;
    maybeOpenMention(h, txt);
    let at = -1;
    for (let k = h.offset - n; k < h.offset; k++) if ((txt[k] === "/" || txt[k] === "、") && (k === 0 || /\s/.test(txt[k - 1]!))) { at = k; break }
    if (at < 0 || /\s{2}|\n/.test(txt.slice(at + 1, h.offset))) return;
    const b = session.block(h.block);
    if (!["text", "heading", "bullet", "ordered", "todo"].includes(b.kind.t)) return;
    requestAnimationFrame(() => { const r = caretRect(); if (r) setSlash(s => s ?? { block: h.block, offset: at, anchor: follow(rectOf(r), blockEl(h.block)), index: 0, q: txt.slice(at + 1, h.offset) }) });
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
    // The core as the input layer sees it: the title is block 0, and a caret the browser puts down
    // while blocks are selected (focusing the root to keep the keys) doesn't clear the selection.
    const view = new Proxy(session, {
      get(t, k) {
        if (k === "exec") return (op: Op) => op.op === "select" && store.extra && !pointerSel.current ? noChange() : t.exec(op);
        if (k === "block") return (id: BlockId) => id === TITLE ? { id: TITLE, kind: { t: "text" }, spans: t.title(), children: [], folded: false, align: "left", color: null, bg: null } : t.block(id);
        const v = Reflect.get(t, k, t);
        return typeof v === "function" ? v.bind(t) : v;
      },
    }) as DocSession;
    const host: InputHost = {
      root, session: view,
      blockEl: id => id === TITLE ? root.querySelector<HTMLElement>(".q-title-row") : root.querySelector<HTMLElement>(`[data-block="${id}"]`),
      posFromDom: (n, o) => domToPos(root, n, o),
      domFromPos: p => posToDom(root, p),
      readText: id => { const el = textEl(root, id); return el ? readText(el) : "" },
      apply: (c, o) => { applyChange(c, o); if (!o?.keepSelection) scrollCaretIntoView(); updateBar(); checkSlash(); checkMention(); maybeOpenSlash() },
      editable: id => !!textEl(root, id),
      holdsCaret,
    };
    // window.__qtrace = console.log before the page loads prints what the input layer sees
    const c = input(host, { paste: false, trace: (window as unknown as { __qtrace?: (l: string) => void }).__qtrace });
    ctl.current = c; setCtlState(c);
    const off = c.onChange(() => { if (c.composing) setBarRects(null) });
    return () => { off(); c.destroy(); ctl.current = null; setCtlState(null) };
  }, [session, store, input, applyChange]);

  // another view of the session changed it: draw it afresh (not under a composition)
  useLayoutEffect(() => {
    const g = session.generation();
    if (g === drawnGen.current || ctl.current?.composing) return;
    drawnGen.current = g;
    domOwned.current.clear();
    store.resync();
    if (rootRef.current?.contains(document.activeElement)) decorate(session.selection(), true);
    for (const l of changed.current) l();
  });

  // first paint: the caret where the core has it
  useLayoutEffect(() => { decorate(session.selection(), false) }, [decorate]);

  // An Escape that a layer open over the page takes (its own document listener, added when it opens,
  // runs after this one, added at mount, and closes it before the editor's keys see the event).
  const panelEscapes = useMemo(() => new WeakSet<Event>(), []);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "Escape" && document.querySelector("[data-raised]:not([data-bar])")) panelEscapes.add(e) };
    document.addEventListener("keydown", f, true);
    return () => document.removeEventListener("keydown", f, true);
  }, [panelEscapes]);
  // —— keys ——
  // Keys reach the editor's commands first (a capture listener above the root): one it handles stops
  // there; the rest go on to the input layer's own keys and to the browser.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.keyCode === 229 || composing()) return;
    // a key, not the pointer, moves what comes next (a block selection stays through the caret
    // the browser puts down when the root takes the focus)
    pointerSel.current = false;
    const done = () => { e.preventDefault(); e.stopPropagation() };
    // Escape with a block's or an inline object's panel open (a reminder's editor, a picker) is the
    // panel's: it closes, the selection stays (desktop: close_reminder and the like)
    if (e.key === "Escape" && panelEscapes.has(e)) return;
    syncFromDom();
    // where typing starts from, for the slash menu (the core's caret, before what the key types)
    if (!typedAt.current) noteCaret();
    if (mention) {
      const sel = session.selection();
      const q = mentionQuery(mention, blockText(api, mention.block), sel.head, true, mentionDocs) ?? mention.q;
      const found = docMatches(mentionDocs(), q), n = Math.max(1, found.length);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { done(); setMention({ ...mention, selected: (mention.selected + (e.key === "ArrowDown" ? 1 : n - 1)) % n }); return }
      if (e.key === "Enter" && !e.isComposing) { done(); const d = found[mention.selected]; if (d) pickMention(d); else setMention(null); return }
      if (e.key === "Escape") { done(); setMention(null); return }
    }
    if (slash) {
      const sel = session.selection();
      const flat = slashItems(sel.head.block === slash.block ? blockText(api, slash.block).slice(slash.offset + 1, sel.head.offset) : "", api.markdown, !!api.newDataTable).flat;
      const n = flat.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { done(); setSlash({ ...slash, index: (slash.index + (e.key === "ArrowDown" ? 1 : n - 1)) % Math.max(1, n) }); return }
      if (e.key === "Enter") { done(); const a = flat[slash.index]; if (a) pickSlash(a); return }
      if (e.key === "Escape") { done(); setSlash(null); return }
    }
    for (const h of registry.keyHandlers()) if (h(api, e)) { e.preventDefault(); e.stopPropagation(); updateBar(); return }
    if (handleKey(e, { api, openLink, openSlash: () => {}, plainPaste: () => { plainNext.current = true } })) { done(); updateBar(); return }
  };
  // the page's commands for the shell's 文档 menu and routes (EditorHooks.onCommands)
  useEffect(() => {
    const on = hooksRef.current?.onCommands;
    if (!on) return;
    on({
      pageComment: () => { api.command("pageComment") },
      commentHistory: () => { api.command("commentHistory") },
      find: replace => api.openFind(!!replace && !api.readOnly),
      // 视图 › 标记阅读位置 (place.rs)
      markPlace: () => { if (rootRef.current) markPlace(api, rootRef.current) },
      // 页面设置 › 全文首行缩进: the engine's indent_all_paragraphs, one undo step, its count told (view.rs)
      indentAll: () => {
        if (api.readOnly) return;
        let c: Change & { indented?: number; paraIndents?: number };
        try { c = api.exec({ op: "indentAll" } as unknown as Op) } catch { return }
        const n = c.indented ?? 0;
        if (n > 0) api.toast?.(t("已为 {} 段正文添加首行缩进").replace("{}", String(n)), "success");
        else api.toast?.(t((c.paraIndents ?? 0) > 0 ? "所有正文段落已有首行缩进" : "文档中没有可缩进的正文段落"), "info");
      },
      // the block in view, centred, the caret at its start (an object: the block selected)
      reveal: block => {
        const id = typeof block === "number" ? blockAtPlace(api, block) : Number(block);
        if (id == null || Number.isNaN(id)) return;
        const el = rootRef.current?.querySelector<HTMLElement>(`[data-block="${id}"]`);
        if (el && textElOf(el)) api.caretTo({ block: id, offset: 0 }); else api.selectBlocks([id]);
        requestAnimationFrame(() => rootRef.current?.querySelector(`[data-block="${id}"]`)?.scrollIntoView({ block: "center" }));
      },
      // a 搜索 hit opened (search.rs pick_search → the editor's reveal_body_hit): the core finds the term where
      // the hit's line has it, the selection goes over it and it comes to the middle; not in the text, nothing
      revealHit: ({ term, line, nth }) => {
        let hit: { block: number; start: number; end: number } | null | undefined;
        try { hit = api.session.bodyHit?.(term, line || null, nth) } catch { return }
        if (!hit) return;
        const { block, start, end } = hit;
        try { api.exec({ op: "select", selection: { anchor: { block, offset: start }, head: { block, offset: end } }, extra: null }) } catch { return }
        requestAnimationFrame(() => {
          const root = rootRef.current;
          if (root && !centerSelection(root)) root.querySelector(`[data-block="${block}"]`)?.scrollIntoView({ block: "center" });
        });
      },
    });
    return () => on(null);
  }, [api]);
  // ⌘F 查找, ⌘⇧H (Windows Ctrl+H too) and ⌘⌥F 查找和替换: the window's keys while this page shows (app.rs
  // FindInDoc / ReplaceInDoc), not only with the caret in it
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const wrap = wrapRef.current;
      if (!wrap || !wrap.getClientRects().length || e.isComposing) return;
      const k = keyName(e);
      const replace = k === "Mod-Shift-h" || k === "Mod-Alt-f" || (!isMac && k === "Mod-h") ? true : k === "Mod-f" ? false : null;
      if (replace === null) return;
      e.preventDefault(); e.stopPropagation();
      api.openFind(replace && !api.readOnly);
    };
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, [api]);
  useEffect(() => {
    const wrap = wrapRef.current!, root = rootRef.current!;
    const f = (e: KeyboardEvent) => { if (root.contains(e.target as Node) && !inField()) onKeyDown(e) };
    wrap.addEventListener("keydown", f, true);
    return () => wrap.removeEventListener("keydown", f, true);
  });
  const caretRect = () => { const s = getSelection(); if (!s?.rangeCount) return null; const r = s.getRangeAt(0); const rs = r.getClientRects(); return rs[0] ?? (r.startContainer as Element).getBoundingClientRect?.() ?? null };
  // 添加图标: a random emoji at once, then its picker opens on it (cover.rs add_doc_icon)
  const addIcon = () => void loadEmoji().then(d => {
    exec({ op: "setIcon", icon: d.randomPick().char });
    setTimeout(() => { const el = rootRef.current?.querySelector(".q-icon"); if (el) setEmoji({ target: null, el }) }, 200);
  });
  const pickEmoji = (e: Emoji | null, record: boolean) => {
    const target = emoji?.target ?? null;
    if (e && record) void loadEmoji().then(d => d.addFrequent(emojiState(), e.id));
    if (target === null) { exec({ op: "setIcon", icon: e?.char ?? null }); return }
    const b = session.block(target);
    if (!e || b.kind.t !== "callout") return;
    exec({ op: "setBlock", block: target, kind: { ...b.kind, emoji: e.char } });
    // new callouts start from the last one's look (emoji.rs save_callout)
    saveCallout(emojiState(), b.kind.bg, b.kind.border, e.char);
  };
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
    setLink({ anchor: follow(rectOf(r), blockEl(sel.head.block)), initial: href });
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
    for (const el of Array.from(root.querySelectorAll<HTMLElement>(BLOCK_SEL))) {
      if (el.dataset.kind === "column" || inTableCell(el) || !el.offsetParent) continue;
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
        setMenu({ ids: sel, anchor: follow(rectOf(r), blockEl(sel[0])) });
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

  // —— 框选 (view.rs Marquee, Feishu's): a drag that starts in the page's margin, beside every top-level
  // block as drawn, draws a box; the blocks from the one nearest the press to the one under the pointer
  // are selected, for 删除, 拖动, 复制 as a handle's are ——
  const [marquee, setMarquee] = useState<{ x: number; y: number; at: [number, number] } | null>(null);
  /** The top-level block drawn at height `y`, or the nearest one above or below (view.rs top_block_near). */
  const topBlockNear = (y: number): BlockId | null => {
    let best: BlockId | null = null, d0 = Infinity;
    for (const id of session.roots()) {
      const r = rootRef.current?.querySelector(`.q-root > .q-blocks > [data-block="${id}"]`)?.getBoundingClientRect();
      if (!r || !r.height) continue;
      const d = Math.max(0, r.top - y, y - r.bottom);
      if (d < d0) { d0 = d; best = id }
    }
    return best;
  };
  const besideColumn = (x: number) => {
    let l = Infinity, r = -Infinity;
    rootRef.current?.querySelectorAll(".q-root > .q-blocks > [data-block]").forEach(el => { const b = el.getBoundingClientRect(); l = Math.min(l, b.left); r = Math.max(r, b.right) });
    return l <= r && (x < l - 4 || x > r + 4);
  };
  const onPointerDownWrap = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.shiftKey || e.pointerType === "touch" || api.readOnly) return;
    const t = e.target as Element;
    // the handles, the header, the cover, a popup, anything to press
    if (t.closest(".q-handle, .q-plus, .q-header, .q-cover, [data-raised], button, a, input, textarea, [role=button], [data-resize]") || !wrapRef.current?.contains(t)) return;
    if (!besideColumn(e.clientX)) return;
    const anchor = topBlockNear(e.clientY), root = rootRef.current;
    if (anchor === null || !root) return;
    // the press doesn't put the caret down or start the browser's text drag
    e.preventDefault();
    const top0 = root.getBoundingClientRect().top, x0 = e.clientX, y0 = e.clientY - top0;
    let on = false;
    const order = () => session.roots();
    const move = (ev: PointerEvent) => {
      if (!on && Math.hypot(ev.clientX - x0, ev.clientY - (y0 + root.getBoundingClientRect().top)) <= 4) return;
      on = true;
      setMarquee({ x: x0, y: y0, at: [ev.clientX, ev.clientY] });
      const head = topBlockNear(ev.clientY);
      if (head === null) return;
      const ids = order(), a = ids.indexOf(anchor), b = ids.indexOf(head);
      if (a < 0 || b < 0) return;
      root.focus({ preventScroll: true });
      api.selectBlocks(ids.slice(Math.min(a, b), Math.max(a, b) + 1));
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); setMarquee(null) };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const marqueeBox = (() => {
    if (!marquee || !rootRef.current) return null;
    const fy = marquee.y + rootRef.current.getBoundingClientRect().top, [ax, ay] = marquee.at;
    return { left: Math.min(marquee.x, ax), top: Math.min(fy, ay), width: Math.abs(ax - marquee.x), height: Math.abs(ay - fy) };
  })();

  // —— column widths ——
  const onPointerDownRoot = (e: React.PointerEvent) => {
    pointerSel.current = true;
    { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-block]"), id = b ? +b.dataset.block! : NaN;
      // a caret stop of its own (session.units: a picture, a file — not a column's gap, a table's edge)
      pressedObject.current = !!b && !textEl(rootRef.current!, id) && !(e.target as HTMLElement).closest("[data-text]") && session.units().includes(id) }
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
    // where it was let go; off the text (the title, the margin, above the page) the nearest block's start,
    // as the desktop's drop lands by the nearest block
    let pos = caretAt(e.clientX, e.clientY);
    if (!pos || pos.block === TITLE) { const id = topBlockNear(e.clientY); pos = id === null ? pos : firstCaret([id]) ?? pos }
    if (pos && pos.block !== TITLE) exec({ op: "select", selection: { anchor: pos, head: pos }, extra: null });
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
  const outline = useOutline({ api, wrap: wrapRef, root: rootRef, changed: changed.current, room, t });
  const roots = session.roots();
  const cover = useCover(api);
  const titleSpans = session.title();
  // 外观 › 文档 over the look's own type (prefs.ts); 标题 隐藏 leaves out a title with text while the caret
  // is elsewhere (render.rs title_hidden)
  const doc = hooks?.doc;
  const docStyle = useMemo(() => docVars(doc, themeType(look)), [doc, look]);
  const inTitle = useSyncExternalStore(l => store.subscribeSelection(l), () => session.selection().head.block === TITLE);
  const titleHidden = doc?.title === "hidden" && titleSpans.length > 0 && !inTitle;
  const [info, setInfoRow] = useDocInfo(api, changed.current);
  // 文档属性 (设置 › 外观): the header's 添加属性 / 移除属性 (cover.rs header_entries)
  const propsOn = !!api.doc?.props && !!session.props;
  const readHasProps = () => propsOn && !!(session.props?.() ?? "").trim();
  const [hasProps, setHasProps] = useState(readHasProps);
  useEffect(() => {
    const f = () => setHasProps(readHasProps());
    f(); changed.current.add(f);
    return () => { changed.current.delete(f) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, propsOn]);
  const modes = useModes(api, wrapRef, rootRef);
  // 阅读模式 ⌃⌥V, 编辑模式 ⌃⌥E (the shell's while the page hasn't the focus), and E alone while reading (modes.rs)
  useEffect(() => {
    if (liveHooks.readOnly && !shellReads) return;
    const set = (on: boolean) => {
      if (on === reading) return;
      if (shellReads) { if (!on) api.leaveReading?.(); return }
      setReadingHere(on);
      api.setReading?.(on);
      api.toast?.(t(on ? "已切换为阅读模式" : "已切换为编辑模式"), "info");
      if (!on) requestAnimationFrame(() => api.focus());
    };
    const f = (e: KeyboardEvent) => {
      const wrap = wrapRef.current, a = document.activeElement;
      if (!wrap || !(wrap.contains(a) || ((!a || a === document.body) && reading)) || inField() || e.isComposing) return;
      const k = e.code === "KeyV" ? "v" : e.code === "KeyE" ? "e" : "";
      if (e.ctrlKey && e.altKey && !e.metaKey && !e.shiftKey && k) { if (!shellReads) { e.preventDefault(); e.stopPropagation(); set(k === "v") } }
      else if (reading && k === "e" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); set(false) }
    };
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, [api, reading, liveHooks.readOnly, shellReads]);
  const infoHidden = !!info?.row.hidden && !!hooks?.setInfoRow;
  const titleContent = useStableText(api, TITLE, () => <>{renderSpans(titleSpans, TITLE, undefined, api)}{!titleSpans.length && <br data-skip="" />}</>);
  const onlyEmpty = roots.length === 1 && session.block(roots[0]!).kind.t === "text" && session.block(roots[0]!).spans.length === 0;
  const hb = hover ? (() => { try { return session.block(hover.id) } catch { return null } })() : null;
  const [hIcon, hColor] = hb ? kindIcon(hb.kind) : ["type", ""];

  return (
    <Ctx.Provider value={api}>
      <div ref={wrapRef} className={`q-editor q-width-${liveHooks.doc?.width ?? "standard"} q-look-${look}${dark ? " q-dark" : ""}${modes.typewriter && !api.readOnly ? " q-typewriter" : ""}${modes.paraFocus && !api.readOnly ? " q-paraf" : ""} ${className ?? ""}`} data-theme={dark ? "dark" : "light"} data-doc-theme={look} data-blink-mac={BLINK_MAC} data-scaled={docStyle["--q-k"] ? "" : undefined} style={{ ...docStyle, ...(room ? { paddingRight: room } : null) } as React.CSSProperties} onPointerDown={onPointerDownWrap} onMouseMove={onMouseMove} onMouseLeave={() => !menu && setHover(null)}>
        {find && <FindBar api={api} replace={find.replace} nonce={find.nonce} changed={changed.current} exec={exec} onClose={() => setFind(null)} />}
        <DocCover api={api} />
        {marqueeBox && <div className="q-marquee" style={marqueeBox} />}
        {outline.node}
        <TextMenu api={api} openLink={openLink} sync={syncFromDom}>
        <div ref={rootRef} className={`q-root${onlyEmpty ? " q-only-empty" : ""}`} style={outline.layout?.cat.t === "pinned" ? { marginLeft: outline.layout.ml - 66, marginRight: outline.layout.mr - 66, maxWidth: "none" } : undefined} contentEditable={!reading} suppressContentEditableWarning spellCheck={false} data-reading={reading || undefined} tabIndex={reading ? -1 : undefined} translate="no"
          role="textbox" aria-multiline aria-label={t("文档")}
          onCopy={onCopyE} onCut={onCutE} onPaste={onPasteE} onPointerDown={onPointerDownRoot}
          onDragOver={onDragOver} onDragLeave={() => setFileOver(false)} onDrop={onDrop}>
          <div className="q-header">
            {/* 添加图标 on hover (cover.rs header_entries); a Markdown file has none */}
            {!api.readOnly && ((!api.markdown && (!session.icon() || !cover)) || infoHidden || propsOn) && <div className="q-header-entries" contentEditable={false} data-on={coverPick ? "" : undefined}>
              {!session.icon() && !api.markdown && <Button variant="ghost" size="tool" className="q-header-entry" onMouseDown={e => e.preventDefault()} onClick={addIcon}><Icon name="smile-plus" size={16} />{t("添加图标")}</Button>}
              {!cover && !api.markdown && <Button variant="ghost" size="tool" className="q-header-entry" onMouseDown={e => e.preventDefault()} onClick={e => { const el = e.currentTarget; setCoverPick(p => p ? null : el) }}><Icon name="image" size={16} />{t("添加封面")}</Button>}
              {/* 文档属性 on: 添加属性, or once there are some 移除属性 (all of them, one undo step) */}
              {propsOn && !hasProps && <Button variant="ghost" size="tool" className="q-header-entry" data-testid="add-doc-props" onMouseDown={e => e.preventDefault()} onClick={() => addProp(api)}><Icon name="list" size={16} />{t("添加属性")}</Button>}
              {propsOn && hasProps && <Button variant="ghost" size="tool" className="q-header-entry" data-testid="remove-doc-props" onMouseDown={e => e.preventDefault()} onClick={() => exec({ op: "setProps", yaml: "" } as Op)}><Icon name="list" size={16} />{t("移除属性")}</Button>}
              {infoHidden && <Button variant="ghost" size="tool" className="q-header-entry" onMouseDown={e => e.preventDefault()} onClick={() => setInfoRow(shownAgain(info!.row))}><Icon name="doc-info" size={16} />{t("展示文档信息")}</Button>}
            </div>}
            <div className="q-title-row" data-block={TITLE} data-hidden={titleHidden || undefined}>
              {session.icon() && (api.readOnly
                ? <span className="q-icon" contentEditable={false}>{session.icon()}</span>
                : <Tip label={t("更换图标")} side="top"><span className="q-icon" contentEditable={false} data-open={emoji?.target === null || undefined}
                    onMouseDown={e => { e.preventDefault(); e.stopPropagation() }} onClick={e => api.openEmoji(null, e.currentTarget)}>{session.icon()}</span></Tip>)}
              <div className="q-title q-text" data-text={TITLE} data-empty={titleSpans.length ? undefined : ""} data-ph={t("请输入标题")} key={store.nonce(TITLE)}>
                {titleContent}
              </div>
            </div>
            <InfoLine api={api} info={info} set={setInfoRow} />
            <PropsPanel api={api} changed={changed.current} />
          </div>
          <BlockList key={rootKey} ids={roots} depth={0} />
          {PageEnd && <PageEnd editor={api} />}
          <RefsList api={api} changed={changed.current} />
        </div>
        </TextMenu>
        <PlaceButton api={api} root={rootRef.current} />
        <VimBadge vim={modes.vim} flash={modes.flash} root={rootRef.current} />
        {hover && !drag && (hover.empty
          ? <button type="button" className="q-plus" style={{ left: hover.left, top: hover.top }} aria-label={t("插入")} onMouseDown={e => e.preventDefault()} onClick={e => {
              api.caretTo({ block: hover.id, offset: 0 });
              exec({ op: "insertText", text: "/" });
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setSlash({ block: hover.id, offset: 0, anchor: follow(rectOf(r), blockEl(hover.id)), index: 0 });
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
        {mention && <MentionPanel api={api} m={mention} docs={docMatches(mentionDocs(), mention.q)} onPick={pickMention}
          onHover={i => setMention(x => x && { ...x, selected: i })} onClose={() => setMention(null)} />}
        {slash && <SlashMenu api={api} anchor={slash.anchor} query={slashQuery} index={slash.index} setIndex={i => setSlash(s => s && { ...s, index: i })} onPick={pickSlash} onClose={() => setSlash(null)} />}
        {link && <LinkField api={api} anchor={link.anchor} initial={link.initial} onClose={() => setLink(null)} />}
        {coverPick && coverPick.isConnected && <CoverPanel api={api} anchor={coverPick} onClose={() => setCoverPick(null)} />}
        {emoji && emoji.el.isConnected && <EmojiPicker anchor={emoji.el} doc={emoji.target === null} dark={dark} look={look}
          onPick={pickEmoji} onClose={() => { setEmoji(null); api.focus() }} />}
        <LinkCard api={api} busy={!!link || !!drag || !!menu} openLink={openLink} />
        {showKeyBar && ctlState && rootRef.current && <KeyBar controller={ctlState} session={session} root={rootRef.current} t={t} force={showKeyBar === "force"}
          onInsert={() => {
            const at = session.selection().head;
            if (at.block === TITLE) return;
            exec({ op: "insertText", text: "/" });
            const r = caretRect();
            if (r) setSlash({ block: at.block, offset: at.offset, anchor: follow(rectOf(r), blockEl(at.block)), index: 0 });
          }}
          onImage={() => pickFiles("image/*")(api)}
          onBlockMenu={() => {
            const b = session.selection().head.block, el = b === TITLE ? null : rootRef.current?.querySelector(`[data-block="${b}"]`);
            if (!el) return;
            api.selectBlocks([b]);
            setMenu({ ids: [b], anchor: follow(rectOf((caretRect() ?? el.getBoundingClientRect())), el) });
          }} />}
        <AsideHost api={api} wrap={wrapRef} root={rootRef} changed={changed.current} room={room} setRoom={setRoom} />
        {barRects && !mouseDown.current && !link && !slash && !menu && <FormatBar api={api} rects={barRects} onLink={openLink} />}
      </div>
    </Ctx.Provider>
  );
}

function same(a: Selection, b: Selection) {
  return a.anchor.block === b.anchor.block && a.anchor.offset === b.anchor.offset && a.head.block === b.head.block && a.head.offset === b.head.offset;
}

/** The registered column beside the page (L3's 评论 pane): absolute at the editor's right, as tall as
 *  the page, its anchors measured after every redraw and on resize. */
function AsideHost({ api, wrap, root, changed, room, setRoom }: { api: EditorApi; wrap: React.RefObject<HTMLDivElement | null>; root: React.RefObject<HTMLDivElement | null>; changed: Set<() => void>; room: number; setRoom(px: number): void }) {
  const Aside = useSyncExternalStore(registry.subscribe, registry.aside);
  const [tops, setTops] = useState<Map<string, number>>(() => new Map());
  useEffect(() => {
    if (!Aside) return;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const w = wrap.current, r = root.current;
      if (!w || !r) return;
      const top = w.getBoundingClientRect().top;
      const m = new Map<string, number>();
      for (const el of r.querySelectorAll<HTMLElement>("[data-comments]")) {
        const y = el.getBoundingClientRect().top - top;
        for (const id of el.dataset.comments!.split(" ")) if (!m.has(id) || m.get(id)! > y) m.set(id, y);
      }
      // a new comment's place: the selection's first line
      const s = r.ownerDocument.getSelection();
      if (s?.rangeCount && r.contains(s.anchorNode)) { const rc = s.getRangeAt(0).getClientRects()[0] ?? s.getRangeAt(0).getBoundingClientRect(); if (rc && (rc.width || rc.height)) m.set("draft", rc.top - top) }
      setTops(prev => prev.size === m.size && [...m].every(([k, v]) => prev.get(k) === v) ? prev : m);
    };
    const later = () => { if (!raf) raf = requestAnimationFrame(measure) };
    changed.add(later);
    const ro = new ResizeObserver(later);
    if (root.current) ro.observe(root.current);
    later();
    return () => { changed.delete(later); ro.disconnect(); if (raf) cancelAnimationFrame(raf) };
  }, [Aside, changed, wrap, root]);
  useEffect(() => { if (!Aside) setRoom(0) }, [Aside, setRoom]);
  if (!Aside) return null;
  return <div className="q-aside" contentEditable={false} style={{ width: room || undefined }}><Aside editor={api} tops={tops} setRoom={setRoom} /></div>;
}
