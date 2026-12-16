// 打字机模式, 段落聚焦 and Vim 编辑模式 (src/typewriter.rs, src/editor/vim.rs, render.rs lit_rows): switches
// in 设置 (EditorHooks.doc) that the page's keys flip too — ⌃⌘T (Alt+Shift+T elsewhere), ⌘⇧F, ⌘⇧J —
// written back through doc.set with a toast as the desktop's. Vim's state machine is the engine's
// (fdl_core::editor::vim) through the "vim" op; this side dispatches keys and draws the mode badge.
import { useEffect, useRef, useState, type RefObject } from "react";
import { Badge } from "@quiet/ui";
import type { Change, Op, Typing, VimOutcome, VimView } from "@quiet/core";
import { findSteps } from "./overlays/Find";
import type { EditorApi } from "./api";
import { isMac, keyName } from "./keymap";
import { t } from "./strings";
import { domFromPos } from "./input/dom";

type Flags = { vim: boolean; typewriter: boolean; paraFocus: boolean };
type FlashTarget = { block: number; offset: number; to: number; label: string };

const TYPEWRITER_KEY = isMac ? "Ctrl-Mod-t" : "Alt-Shift-t";
/** 段落聚焦's dim (render.rs FOCUS_DIM). */
export const FOCUS_DIM = 0.3;

export function useModes(api: EditorApi, wrapRef: RefObject<HTMLDivElement | null>, rootRef: RefObject<HTMLDivElement | null>) {
  const doc = api.doc;
  // a key flips the switch at once; 设置's value wins again once it changes
  const [over, setOver] = useState<Partial<Flags>>({});
  useEffect(() => setOver({}), [doc?.vim, doc?.typewriter, doc?.paraFocus]);
  const on: Flags = { vim: over.vim ?? !!doc?.vim, typewriter: over.typewriter ?? !!doc?.typewriter, paraFocus: over.paraFocus ?? !!doc?.paraFocus };
  const onRef = useRef(on); onRef.current = on;
  const editable = !api.readOnly;

  useEffect(() => {
    const flip = (k: keyof Flags, words: [string, string]) => {
      const v = !onRef.current[k];
      setOver(o => ({ ...o, [k]: v }));
      doc?.set?.({ [k]: v });
      api.toast?.(t(v ? words[0] : words[1]), "info");
    };
    const f = (e: KeyboardEvent) => {
      const wrap = wrapRef.current;
      if (!wrap || !wrap.getClientRects().length || e.isComposing) return;
      const k = keyName(e);
      if (k === "Mod-Shift-j") flip("vim", ["Vim 编辑模式已打开", "Vim 编辑模式已关闭"]);
      else if (k === TYPEWRITER_KEY) flip("typewriter", ["打字机模式已打开", "打字机模式已关闭"]);
      else if (k === "Mod-Shift-f") flip("paraFocus", ["段落聚焦已打开", "段落聚焦已关闭"]);
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, [api, doc, wrapRef]);

  // 打字机模式 (render.rs typewriter_on): a caret, not a selection or a word being composed, keeps its
  // line in the middle of the page; the page has room under its end for the last line to get there
  useEffect(() => {
    if (!on.typewriter || !editable) return;
    let raf = 0;
    const centre = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const s = getSelection(), root = rootRef.current;
        if (!s?.rangeCount || !s.isCollapsed || !root?.contains(s.anchorNode)) return;
        const r = s.getRangeAt(0), rect = r.getClientRects()[0] ?? (r.startContainer instanceof Element ? r.startContainer.getBoundingClientRect() : r.startContainer.parentElement?.getBoundingClientRect());
        const box = scroller(root);
        if (!rect || !box) return;
        const view = box === document.scrollingElement ? { top: 0, height: innerHeight } : box.getBoundingClientRect();
        const dy = rect.top + rect.height / 2 - (view.top + view.height / 2);
        if (Math.abs(dy) > 1) box.scrollBy({ top: dy });
      });
    };
    const off = api.store.subscribeSelection(centre);
    const comp = (e: Event) => { if (e.type === "compositionend") centre() };
    document.addEventListener("compositionend", comp);
    return () => { off(); document.removeEventListener("compositionend", comp); cancelAnimationFrame(raf) };
  }, [on.typewriter, editable, api, rootRef]);

  // 段落聚焦 (render.rs lit_rows, item_opacity): the rows the caret or selection is in stay clear, the
  // others fade to 0.3 over 0.15s; a row is a block's own line, not its children
  useEffect(() => {
    const root = rootRef.current;
    if (!on.paraFocus || !editable || !root) return;
    let lit: Element[] = [];
    const light = () => {
      for (const e of lit) e.removeAttribute("data-lit");
      lit = [];
      const sel = api.session.selection();
      const a = root.querySelector(`[data-block="${sel.anchor.block}"]`), b = root.querySelector(`[data-block="${sel.head.block}"]`);
      const picked = [...root.querySelectorAll(".q-block.q-selected")];
      if (a && b) {
        const all = [...root.querySelectorAll("[data-block]")];
        let [i, j] = [all.indexOf(a), all.indexOf(b)];
        if (i > j) [i, j] = [j, i];
        lit = all.slice(i, j + 1).concat(picked);
      } else lit = picked;
      for (const e of lit) e.setAttribute("data-lit", "");
    };
    light();
    const off = api.store.subscribeSelection(light);
    return () => { off(); for (const e of lit) e.removeAttribute("data-lit") };
  }, [on.paraFocus, editable, api, rootRef]);

  // Vim: the engine's switch (Typing.vim: vim_pref_changed — Normal on turning it on, what was pending
  // dropped on turning it off); a build without it answers no "vim" op and i / a / Esc stand in
  const [vim, setVim] = useState<VimOutcome | null>(null);
  const [flash, setFlash] = useState<FlashTarget[] | null>(null);
  const engine = useRef<boolean | null>(null);
  const vimOn = on.vim && editable;
  const run = (op: Op): VimOutcome | null => {
    if (engine.current === false) return null;
    try {
      // an op that changes nothing may come back without the engine's word (the input layer's no-change)
      const c = (op.op === "vimFlash" ? api.session.exec(op) : api.exec(op)) as Change & { vim?: VimOutcome };
      if (engine.current === null) engine.current = !!c.vim;
      return c.vim ?? null;
    } catch { engine.current = false; return null }
  };
  useEffect(() => {
    api.session.setTyping({ vim: vimOn } as Typing);
    setFlash(null);
    if (!vimOn) { setVim(null); return }
    // out of React's commit: exec redraws synchronously
    queueMicrotask(() => setVim(run({ op: "vimMode", to: "normal" } as Op) ?? { consumed: true, mode: "normal", badge: "NORMAL", pending: "", view: null, flashActive: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vimOn, api]);
  const vimRef = useRef(vim); vimRef.current = vim;

  /** What the engine leaves to the page (vim.rs run_vim_key's view_cmd). */
  const view = (v: VimView) => {
    const sel = getSelection();
    switch (v.t) {
      case "moveVertical":
        // by laid-out rows, as j / k on the desktop: the browser's line moves keep the column
        for (let i = 0; i < v.count; i++) sel?.modify(v.extend ? "extend" : "move", v.down ? "forward" : "backward", "line");
        run({ op: "vimMode", to: "postVertical" } as Op);
        break;
      case "halfPage": {
        const root = rootRef.current, box = root && scroller(root);
        const h = box === document.scrollingElement ? innerHeight : box?.clientHeight ?? innerHeight;
        box?.scrollBy({ top: (v.down ? 1 : -1) * h / 2 });
        for (let i = 0; i < Math.max(1, Math.round(h / 2 / 24)); i++) sel?.modify("move", v.down ? "forward" : "backward", "line");
        run({ op: "vimMode", to: "postVertical" } as Op);
        break;
      }
      case "openFind": api.openFind(false); break;
      case "findNext": findSteps.get(api)?.(v.forward); break;
      case "startFlash": sendFlash(); break;
      case "toggleCatalogue": api.onOutlineOpen?.(!api.outlineOpen); break;
      // the window's own (后退 / 前进, 搜索文档, 侧栏, 快捷键): the shell's
      default: api.vimView?.(v);
    }
  };
  /** Flash: the text in sight, for the engine to label (vim.rs refresh_flash_targets). */
  const sendFlash = () => {
    const root = rootRef.current;
    if (!root) return;
    const visible: { block: number; from: number; to: number }[] = [];
    for (const el of root.querySelectorAll<HTMLElement>("[data-text]")) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight || !r.height) continue;
      visible.push({ block: Number(el.dataset.text), from: 0, to: (el.textContent ?? "").length });
    }
    const out = run({ op: "vimFlash", visible } as Op);
    if (out) { setVim(out); setFlash(out.targets ?? []) }
  };

  useEffect(() => {
    const root = rootRef.current;
    if (!vimOn || !root) return;
    const f = (e: KeyboardEvent) => {
      if (!root.contains(e.target as Node) || e.metaKey || e.altKey || (e.isComposing && e.key !== "Escape")) return;
      // a menu, the find bar or a dialog takes the keys (vim_overlay_busy)
      if (document.querySelector(".q-editor-portal [role=menu], .q-find, [role=dialog]")) return;
      const esc = e.key === "Escape" || (e.ctrlKey && e.key === "[");
      const key = esc ? { named: "escape" } : e.key.length === 1 ? { ch: e.key, ctrl: e.ctrlKey || undefined } : { named: e.key.toLowerCase().replace(/^arrow/, ""), ctrl: e.ctrlKey || undefined };
      if (engine.current !== false) {
        const mode = vimRef.current?.mode;
        const out = run({ op: "vim", key } as Op);
        if (out) {
          if (out.consumed) { e.preventDefault(); e.stopPropagation() }
          // in Insert the engine keeps what is typed for `.` (note_inserted_key)
          else if (mode === "insert" && (e.key === "Enter" || e.key === "Backspace")) run({ op: "vimNote", key: e.key.toLowerCase() } as Op);
          setVim(out);
          if (out.flash === "refresh") sendFlash();
          if (!out.flashActive) setFlash(null);
          if (out.view) view(out.view);
          return;
        }
      }
      // no engine yet: Insert with i / a, back to Normal with Esc; Normal keeps letters from the page
      const mode = vimRef.current?.mode ?? "normal";
      const set = (m: "normal" | "insert") => setVim({ consumed: true, mode: m, badge: m === "normal" ? "NORMAL" : "INSERT", pending: "", view: null, flashActive: false });
      if (esc && mode !== "normal") { e.preventDefault(); e.stopPropagation(); set("normal"); return }
      if (mode === "normal" && !e.ctrlKey && (e.key === "i" || e.key === "a")) {
        e.preventDefault(); e.stopPropagation();
        if (e.key === "a") getSelection()?.modify("move", "forward", "character");
        set("insert");
        return;
      }
      if (mode === "normal" && e.key.length === 1 && !e.ctrlKey) { e.preventDefault(); e.stopPropagation() }
    };
    const before = (e: InputEvent) => {
      const mode = vimRef.current?.mode ?? "normal";
      if (mode !== "insert") { e.preventDefault(); return }
      if (engine.current && e.inputType === "insertText" && e.data) run({ op: "vimNote", text: e.data } as Op);
    };
    // a click: a range is Visual, a click leaves Visual for Normal, in Insert a new undo step (vim_after_pointer)
    const up = () => { if (engine.current) setVim(run({ op: "vimMode", to: vimRef.current?.mode === "insert" ? "insertMoved" : "clamp" } as Op) ?? vimRef.current) };
    // ahead of the page's own keys (its capture on the wrapper)
    window.addEventListener("keydown", f, true);
    root.addEventListener("beforeinput", before, true);
    root.addEventListener("pointerup", up);
    return () => { window.removeEventListener("keydown", f, true); root.removeEventListener("beforeinput", before, true); root.removeEventListener("pointerup", up) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vimOn, api, rootRef]);

  return { ...on, vim: vimOn ? vim : null, flash: vimOn ? flash : null };
}

/** The element whose scroll moves the page. */
export function scroller(el: Element): Element | null {
  for (let e: Element | null = el.parentElement; e; e = e.parentElement) {
    const o = getComputedStyle(e).overflowY;
    if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight) return e;
  }
  return document.scrollingElement;
}

/** Vim's mode at the note's bottom right (vim.rs render_vim_badge): outlined in Normal, filled otherwise. */
export function VimBadge({ vim, flash, root }: { vim: VimOutcome | null; flash?: FlashTarget[] | null; root?: HTMLElement | null }) {
  if (!vim) return null;
  return (
    <div className="q-vim-dock" contentEditable={false}>
      {flash && root && <FlashLabels targets={flash} root={root} />}
      <Badge variant={vim.mode === "normal" && !vim.badge.startsWith("FLASH") ? "outline" : "primary"} className="q-vim-badge" data-testid="vim-badge">{vim.badge}</Badge>
    </div>
  );
}

/** Flash's labels over the matches in sight (vim.rs render_flash): each at its match's start. */
function FlashLabels({ targets, root }: { targets: FlashTarget[]; root: HTMLElement }) {
  return <>{targets.map(t => {
    const el = root.querySelector<HTMLElement>(`[data-text="${t.block}"]`);
    if (!el) return null;
    const r = rangeAt(el, t.offset);
    if (!r) return null;
    return <span key={`${t.block}:${t.offset}`} className="q-vim-flash" style={{ left: r.left, top: r.top, height: r.height }}>{t.label}</span>;
  })}</>;
}
function rangeAt(el: HTMLElement, offset: number): DOMRect | null {
  const p = domFromPos(el, offset);
  if (!p) return null;
  const r = document.createRange(); r.setStart(p.node, p.offset); r.collapse(true);
  return r.getClientRects()[0] ?? null;
}
