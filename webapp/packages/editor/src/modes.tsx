// 打字机模式, 段落聚焦 and Vim 编辑模式 (src/typewriter.rs, src/editor/vim.rs, render.rs lit_rows): switches
// in 设置 (EditorHooks.doc) that the page's keys flip too — ⌃⌘T (Alt+Shift+T elsewhere), ⌘⇧F, ⌘⇧J —
// written back through doc.set with a toast as the desktop's. Vim's state machine is the engine's
// (fdl_core::editor::vim) through the "vim" op; this side dispatches keys and draws the mode badge.
import { useEffect, useRef, useState, type RefObject } from "react";
import { Badge } from "@quiet/ui";
import type { Change, Op } from "@quiet/core";
import type { EditorApi } from "./api";
import { isMac, keyName } from "./keymap";
import { t } from "./strings";

type Flags = { vim: boolean; typewriter: boolean; paraFocus: boolean };
/** The engine's answer to a key (Change.vim). */
export interface VimOutcome { consumed: boolean; view?: unknown; mode: string; badge: string; pending?: string }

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

  // Vim: Normal on turning it on, what was pending dropped on turning it off (vim_pref_changed)
  const [vim, setVim] = useState<VimOutcome | null>(null);
  const engine = useRef<boolean | null>(null);
  const run = (op: Op): VimOutcome | null => {
    if (engine.current === false) return null;
    try {
      const c = api.exec(op) as Change & { vim?: VimOutcome };
      engine.current = !!c.vim;
      return c.vim ?? null;
    } catch { engine.current = false; return null }
  };
  useEffect(() => {
    if (!on.vim || !editable) { if (engine.current) run({ op: "vimMode", to: "reset" } as unknown as Op); setVim(null); return }
    setVim(run({ op: "vimMode", to: "normal" } as unknown as Op) ?? { consumed: true, mode: "normal", badge: "NORMAL" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on.vim, editable]);
  const vimRef = useRef(vim); vimRef.current = vim;
  useEffect(() => {
    const root = rootRef.current;
    if (!on.vim || !editable || !root) return;
    const f = (e: KeyboardEvent) => {
      if (!root.contains(e.target as Node) || e.metaKey || e.altKey || (e.isComposing && e.key !== "Escape")) return;
      const esc = e.key === "Escape" || (e.ctrlKey && e.key === "[");
      const key = esc ? { named: "escape" } : e.key.length === 1 ? { ch: e.key, ctrl: e.ctrlKey || undefined } : { named: e.key.toLowerCase().replace(/^arrow/, ""), ctrl: e.ctrlKey || undefined };
      if (engine.current !== false) {
        const out = run({ op: "vim", key } as unknown as Op);
        if (out) {
          if (out.consumed) { e.preventDefault(); e.stopPropagation() }
          setVim(out);
          return;
        }
      }
      // no engine yet: Insert with i / a, back to Normal with Esc; Normal keeps letters from the page
      const mode = vimRef.current?.mode ?? "normal";
      if (esc && mode !== "normal") { e.preventDefault(); e.stopPropagation(); setVim({ consumed: true, mode: "normal", badge: "NORMAL" }); return }
      if (mode === "normal" && !e.ctrlKey && (e.key === "i" || e.key === "a")) {
        e.preventDefault(); e.stopPropagation();
        if (e.key === "a") getSelection()?.modify("move", "forward", "character");
        setVim({ consumed: true, mode: "insert", badge: "INSERT" });
        return;
      }
      if (mode === "normal" && e.key.length === 1 && !e.ctrlKey) { e.preventDefault(); e.stopPropagation() }
    };
    const before = (e: InputEvent) => { if ((vimRef.current?.mode ?? "normal") !== "insert" && engine.current !== true) e.preventDefault() };
    // ahead of the page's own keys (its capture on the wrapper)
    window.addEventListener("keydown", f, true);
    root.addEventListener("beforeinput", before, true);
    return () => { window.removeEventListener("keydown", f, true); root.removeEventListener("beforeinput", before, true) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on.vim, editable, api, rootRef]);

  return { ...on, vim: on.vim && editable ? vim : null };
}

/** The element whose scroll moves the page. */
function scroller(el: Element): Element | null {
  for (let e: Element | null = el.parentElement; e; e = e.parentElement) {
    const o = getComputedStyle(e).overflowY;
    if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight) return e;
  }
  return document.scrollingElement;
}

/** Vim's mode at the note's bottom right (vim.rs render_vim_badge): outlined in Normal, filled otherwise. */
export function VimBadge({ vim }: { vim: VimOutcome | null }) {
  if (!vim) return null;
  return (
    <div className="q-vim-dock" contentEditable={false}>
      <Badge variant={vim.mode === "normal" && !vim.badge.startsWith("FLASH") ? "outline" : "primary"} className="q-vim-badge" data-testid="vim-badge">{vim.badge}</Badge>
    </div>
  );
}
