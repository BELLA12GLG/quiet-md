// The bar on the phone keyboard, as the desktop's touch mode has it (src/editor/touch.rs, `key_bar`,
// itself Feishu's): 格式 (Aa: marks, then what the block turns into, in a popover over it), 插入 (the
// slash menu at the caret), the caret block's menu, 图片, 待办, indent and outdent, undo and redo, and
// the keyboard put away at its right end. It scrolls sideways when too narrow. Every button keeps the
// focus in the editor (pointer and mouse down are cancelled) so the keyboard stays up.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BlockKind, DocSession, Marks, Op } from "@quiet/core";
import type { InputController } from "./host";
import { keepCaretVisible, watchKeyboard, type KeyboardState } from "./viewport";
import { icons } from "./icons";

export const KEY_BAR_H = 44;

export interface KeyBarProps {
  controller: InputController;
  session: DocSession;
  root: HTMLElement;
  /** UI strings, keyed by the Chinese source (src/l10n); missing keys show the Chinese. */
  t?: (zh: string) => string;
  /** 插入: open the slash menu at the caret (L2 owns it). */
  onInsert?: () => void;
  /** The caret block's menu (L2 owns it). */
  onBlockMenu?: () => void;
  /** 图片: pick a picture (#636: on the bar itself, used too often for the + menu). */
  onImage?: () => void;
  /** Show it without a keyboard (the test bench and the component gallery). */
  force?: boolean;
}

const keep = (e: { preventDefault(): void }) => e.preventDefault();

function Tool(p: { label: string; icon?: keyof typeof icons; text?: string; on?: boolean; onPress: () => void; popup?: boolean }) {
  return (
    <button type="button" aria-label={p.label} title={p.label} aria-pressed={p.on} aria-haspopup={p.popup ? "dialog" : undefined}
      data-state={p.on ? "on" : "off"} tabIndex={-1}
      onPointerDown={keep} onMouseDown={keep} onClick={p.onPress}
      className="inline-flex size-10 flex-none items-center justify-center rounded-md text-foreground transition-colors hover:bg-accent active:bg-accent data-[state=on]:bg-accent [&_svg]:size-[18px]">
      {p.icon ? <span aria-hidden dangerouslySetInnerHTML={{ __html: icons[p.icon] }} className="contents" /> : <span className="text-[15px] font-medium">{p.text}</span>}
    </button>
  );
}

function caretMarks(s: DocSession): { marks: Marks; kind: BlockKind | null } {
  const sel = s.selection();
  const id = sel.head.block;
  let b;
  try { b = s.block(id) } catch { return { marks: {}, kind: null } }
  let at = 0;
  const o = Math.min(sel.anchor.offset, sel.head.offset);
  let marks: Marks = {};
  for (const sp of b.spans) {
    // The span before the caret (what typing continues), or the first.
    if (at < o || at === 0) marks = sp.marks;
    at += sp.text.length;
    if (at >= o && o > 0) break;
  }
  return { marks, kind: b.kind };
}

export function KeyBar(p: KeyBarProps) {
  const t = p.t ?? ((s: string) => s);
  const [kb, setKb] = useState<KeyboardState>({ inset: 0, up: false, viewportHeight: 0, viewportTop: 0, bottom: 0 });
  const [focused, setFocused] = useState(() => p.root.contains(document.activeElement));
  const [format, setFormat] = useState(false);
  const [, setGen] = useState(0);
  const aa = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [aaLeft, setAaLeft] = useState(6);
  // A tap outside the panel and its Aa, or Escape, closes it (as a shadcn popover).
  useEffect(() => {
    if (!format) return;
    const r = aa.current?.getBoundingClientRect();
    if (r) setAaLeft(Math.max(6, Math.round(r.left)));
    const down = (e: PointerEvent) => { const t = e.target as Node; if (!panelRef.current?.contains(t) && !aa.current?.contains(t)) setFormat(false) };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setFormat(false) };
    document.addEventListener("pointerdown", down, true); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("keydown", key) };
  }, [format]);

  useEffect(() => watchKeyboard(setKb), []);
  useEffect(() => {
    const f = () => setFocused(p.root.contains(document.activeElement) || p.root === document.activeElement);
    document.addEventListener("focusin", f); document.addEventListener("focusout", f);
    return () => { document.removeEventListener("focusin", f); document.removeEventListener("focusout", f) };
  }, [p.root]);
  // Pressed states follow the caret; the caret stays clear of the keyboard and the bar.
  useEffect(() => {
    const bump = () => setGen(g => g + 1);
    const off = p.controller.onChange(() => { bump(); if (kb.up) requestAnimationFrame(() => keepCaretVisible(p.root, KEY_BAR_H)) });
    document.addEventListener("selectionchange", bump);
    return () => { off(); document.removeEventListener("selectionchange", bump) };
  }, [p.controller, p.root, kb.up]);
  // When the keyboard comes up (or changes height: emoji, candidates) the browser scrolls the caret
  // just above the keyboard, under the bar; once its own scroll has settled, lift the caret clear.
  // Not on every viewport scroll: the person may be scrolling away on purpose.
  useEffect(() => {
    if (!kb.up) return;
    const t = [0, 120, 400].map(ms => window.setTimeout(() => keepCaretVisible(p.root, KEY_BAR_H), ms));
    return () => t.forEach(clearTimeout);
  }, [kb.up, kb.inset, p.root]);

  const shown = p.force || (kb.up && focused);
  if (!shown) return null;
  const run = (op: Op, close = true) => { if (close) setFormat(false); p.controller.exec(op) };
  const { marks, kind } = caretMarks(p.session);
  const is = (k: BlockKind["t"], level?: number) => kind?.t === k && (level === undefined || (kind as { level?: number }).level === level);

  const panel = (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-0.5">
        <Tool label={t("加粗")} icon="bold" on={!!marks.bold} onPress={() => run({ op: "toggleMark", mark: "bold" }, false)} />
        <Tool label={t("斜体")} icon="italic" on={!!marks.italic} onPress={() => run({ op: "toggleMark", mark: "italic" }, false)} />
        <Tool label={t("下划线")} icon="underline" on={!!marks.underline} onPress={() => run({ op: "toggleMark", mark: "underline" }, false)} />
        <Tool label={t("删除线")} icon="strikethrough" on={!!marks.strike} onPress={() => run({ op: "toggleMark", mark: "strike" }, false)} />
        <Tool label={t("行内代码")} icon="code" on={!!marks.code} onPress={() => run({ op: "toggleMark", mark: "code" }, false)} />
        <Tool label={t("链接")} icon="link" on={!!marks.link} onPress={() => run({ op: "setLink", href: marks.link ? null : prompt(t("链接")) || null })} />
      </div>
      <div className="-mx-1 h-px bg-border" role="separator" />
      <div className="flex items-center gap-0.5">
        <Tool label={t("正文")} icon="type" on={is("text")} onPress={() => run({ op: "turnInto", kind: "text" })} />
        <Tool label={t("一级标题")} icon="heading1" on={is("heading", 1)} onPress={() => run({ op: "turnInto", kind: "heading", level: 1 })} />
        <Tool label={t("二级标题")} icon="heading2" on={is("heading", 2)} onPress={() => run({ op: "turnInto", kind: "heading", level: 2 })} />
        <Tool label={t("三级标题")} icon="heading3" on={is("heading", 3)} onPress={() => run({ op: "turnInto", kind: "heading", level: 3 })} />
      </div>
      <div className="flex items-center gap-0.5">
        <Tool label={t("无序列表")} icon="list" on={is("bullet")} onPress={() => run({ op: "turnInto", kind: "bullet" })} />
        <Tool label={t("有序列表")} icon="listOrdered" on={is("ordered")} onPress={() => run({ op: "turnInto", kind: "ordered" })} />
        <Tool label={t("待办")} icon="todo" on={is("todo")} onPress={() => run({ op: "turnInto", kind: "todo" })} />
        <Tool label={t("引用")} icon="quote" on={is("quote")} onPress={() => run({ op: "turnInto", kind: "quote" })} />
        <Tool label={t("代码块")} icon="braces" on={is("code")} onPress={() => run({ op: "turnInto", kind: "code" })} />
      </div>
    </div>
  );

  const bar: ReactNode = (
    <div role="toolbar" aria-label={t("键盘工具栏")} data-keybar
      onPointerDown={keep} onMouseDown={keep}
      // Hung off the visible area's bottom (iOS pans the visual viewport over a fixed layout one).
      style={{ top: p.force && !kb.up ? undefined : `calc(var(--visual-bottom, 100dvh) - ${KEY_BAR_H}px)`, bottom: p.force && !kb.up ? 0 : undefined, left: "var(--visual-left, 0px)", width: "var(--visual-width, 100%)", height: KEY_BAR_H }}
      className="fixed z-50 flex items-center gap-0.5 border-t border-border bg-background px-1.5 pb-[env(safe-area-inset-bottom,0px)]">
      <div className="flex h-full min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
        <span ref={aa} className="contents">
          <Tool label={t("格式")} text="Aa" on={format} popup onPress={() => setFormat(f => !f)} />
        </span>
        <Tool label={t("插入")} icon="plus" onPress={() => { setFormat(false); p.onInsert?.() }} />
        <Tool label={t("块菜单")} icon="grip" onPress={() => { setFormat(false); p.onBlockMenu?.() }} />
        <Tool label={t("图片")} icon="image" onPress={() => { setFormat(false); p.onImage?.() }} />
        <Tool label={t("待办")} icon="todo" onPress={() => run({ op: "turnInto", kind: is("todo") ? "text" : "todo" })} />
        <Tool label={t("增加缩进")} icon="indent" onPress={() => run({ op: "indent" })} />
        <Tool label={t("减少缩进")} icon="outdent" onPress={() => run({ op: "outdent" })} />
        <Tool label={t("撤销")} icon="undo" onPress={() => run({ op: "undo" })} />
        <Tool label={t("重做")} icon="redo" onPress={() => run({ op: "redo" })} />
      </div>
      <div className="h-5 w-px flex-none bg-border" />
      <Tool label={t("收起键盘")} icon="keyboard" onPress={() => { setFormat(false); p.controller.flush(); (document.activeElement as HTMLElement | null)?.blur() }} />
      {/* The 格式 panel hangs over its Aa inside the bar (side top, align start, 4 px), not portalled:
          a fixed popover is mispositioned by iOS 26 Safari's offsetTop while the keyboard is up. */}
      {format && (
        <div ref={panelRef} role="dialog" aria-label={t("格式")} onPointerDown={keep} onMouseDown={keep}
          style={{ left: aaLeft, bottom: KEY_BAR_H + 4 }}
          className="absolute z-50 rounded-lg bg-popover p-2 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none">
          {panel}
        </div>
      )}
    </div>
  );
  return bar;
}
