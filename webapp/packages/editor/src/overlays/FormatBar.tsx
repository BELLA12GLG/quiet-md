// The toolbar over a text selection (overlays.rs:1582-1786, design/toolbar.rs): 40 high, 4 padding,
// radius 10, the popover shadow; 45 above the selection's first line (5 below its last when there
// is no room), centred on the head and kept 8 inside the pane. Items in the desktop's order.
import { useCallback, useRef, useState } from "react";
import type { Mark, Span } from "@quiet/core";
import { TITLE } from "@quiet/core";
import type { EditorApi } from "../api";
import { AnchoredPopover } from "@quiet/ui";
import { Icon, lookOf, MenuItem, Popover, ToolButton, ToolSep, useAnchor, type Anchor } from "../ui";
import { t } from "../strings";
import { ALIGNS, mdOk, TURN_INTO } from "./actions";
import { ColorPanel, comment } from "./menus";
import { kindIcon } from "../blocks";
import { isMac } from "../keymap";
import { registry } from "../registry";

/** Marks every selected character has. */
export function activeMarks(api: EditorApi): Set<string> {
  const s = api.session.selection();
  const u = api.session.units();
  const spansOf = (id: number): Span[] => (id === TITLE ? api.session.title() : api.session.block(id).spans);
  const ia = s.anchor.block === TITLE ? -1 : u.indexOf(s.anchor.block), ih = s.head.block === TITLE ? -1 : u.indexOf(s.head.block);
  const [a, h] = ia < ih || (ia === ih && s.anchor.offset <= s.head.offset) ? [s.anchor, s.head] : [s.head, s.anchor];
  const ids = a.block === h.block ? [a.block] : [...(a.block === TITLE ? [TITLE] : []), ...u.slice(Math.max(0, Math.min(ia, ih)), Math.max(ia, ih) + 1)];
  let on = null as Set<string> | null;
  for (const id of ids) {
    let at = 0;
    const from = id === a.block ? a.offset : 0, to = id === h.block ? h.offset : Infinity;
    for (const sp of spansOf(id)) {
      const end = at + sp.text.length;
      if (end > from && at < to && !sp.marks.inline) {
        const here = new Set(Object.entries(sp.marks).filter(([k, v]) => v != null && v !== false && k !== "comments").map(([k]) => k));
        on = on ? new Set([...on].filter((x: string) => here.has(x))) : here;
      }
      at = end;
    }
  }
  return on ?? new Set();
}

const BAR_H = 40;
// narrower than the bar (a phone): it scrolls inside the 8 kept each side, and the side hiding buttons fades
function fade(el: HTMLElement) {
  const l = el.scrollLeft > 1, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
  el.toggleAttribute("data-more-l", l); el.toggleAttribute("data-more-r", r);
}
const edges = (el: HTMLDivElement | null) => {
  if (!el) return;
  fade(el);
  const ro = new ResizeObserver(() => fade(el)); ro.observe(el);
  return () => ro.disconnect();
};
const kb = (mac: string, pc: string) => (isMac ? mac : pc);

export function FormatBar({ api, rects, onLink }: { api: EditorApi; rects: DOMRect[]; onLink: () => void }) {
  const [menu, setMenu] = useState<null | "turn" | "align" | "color">(null);
  const [menuAnchor, setMenuAnchor] = useState<Anchor | null>(null);
  const marks = activeMarks(api);
  const head = api.session.selection().head.block;
  const b = head === TITLE ? null : api.session.block(head);
  // centred on the selection's head, above its first line, below its last when the top has no room:
  // the selection's whole height is the anchor, so the bar never covers what is selected
  const on = useCallback((): Anchor | null => {
    if (!rects.length) return null;
    const first = rects[0]!, last = rects[rects.length - 1]!;
    const sel = api.session.selection();
    const hx = rects.length === 1 || sel.head.offset >= sel.anchor.offset ? last.right : first.left;
    return { left: hx, right: hx, top: Math.min(...rects.map(r => r.top)), bottom: Math.max(...rects.map(r => r.bottom)) };
  }, [rects]); // eslint-disable-line react-hooks/exhaustive-deps
  const { rect } = useAnchor(on);
  // a press on the bar closes its open menu first (outside it): that press's click mustn't open it again
  const closed = useRef<{ m: string; at: number } | null>(null);
  const shut = () => { if (menu) closed.current = { m: menu, at: performance.now() }; setMenu(null) };
  const open = (m: "turn" | "align" | "color", e: React.MouseEvent) => {
    if (closed.current?.m === m && performance.now() - closed.current.at < 500) { closed.current = null; return }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenuAnchor({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    setMenu(menu === m ? null : m);
  };
  const toggle = (m: Mark) => api.exec({ op: "toggleMark", mark: m });
  const [ki, kc] = b ? kindIcon(b.kind) : ["type", "#336df4"];
  return (
    <>
      <AnchoredPopover open={!!rect} rect={rect} side="top" align="center" sideOffset={5} padded={false} {...lookOf(api.dark, api.look)}
        className={`${lookOf(api.dark, api.look).className} q-format-bar w-auto p-0 bg-transparent shadow-none overflow-visible`}>
        <div className="q-toolbar" role="toolbar" style={{ height: BAR_H }}><div className="q-toolbar-row" ref={edges} onScroll={e => fade(e.currentTarget)}>
          {b && <>
            <ToolButton label={t("转换为")} width={44} onClick={e => open("turn", e)} pressed={menu === "turn"}><Icon name={ki} size={16} color={kc} /><Icon name="chevron-down" size={12} style={{ opacity: 0.6 }} /></ToolButton>
            {!api.markdown && <><ToolSep />
            <ToolButton label={t("对齐")} width={44} onClick={e => open("align", e)} pressed={menu === "align"}><Icon name={`align-${b.align}`} size={16} /><Icon name="chevron-down" size={12} style={{ opacity: 0.6 }} /></ToolButton>
            <ToolSep /></>}
          </>}
          <ToolButton icon="bold" label={`${t("粗体")} ${kb("⌘B", "Ctrl+B")}`} pressed={marks.has("bold")} onClick={() => toggle("bold")} />
          <ToolButton icon="strikethrough" label={`${t("删除线")} ${kb("⌘⇧X", "Ctrl+Shift+X")}`} pressed={marks.has("strike")} onClick={() => toggle("strike")} />
          <ToolButton icon="italic" label={`${t("斜体")} ${kb("⌘I", "Ctrl+I")}`} pressed={marks.has("italic")} onClick={() => toggle("italic")} />
          <ToolButton icon="underline" label={`${t("下划线")} ${kb("⌘U", "Ctrl+U")}`} pressed={marks.has("underline")} onClick={() => toggle("underline")} />
          <ToolButton icon="link" label={`${t("链接")} ${kb("⌘K", "Ctrl+K")}`} pressed={marks.has("link")} onClick={onLink} />
          <ToolButton icon="code" label={`${t("代码")} ${kb("⌘⌃C", "Ctrl+Shift+C")}`} pressed={marks.has("code")} onClick={() => toggle("code")} />
          <ToolButton icon="sigma" label={t("转为公式")} onClick={() => {
            const c = api.session.copy();
            api.exec({ op: "insertInline", object: { t: "equation", latex: c?.text ?? "" } });
          }} />
          {b && !api.markdown && <ToolButton label={t("颜色")} width={64} onClick={e => open("color", e)} pressed={menu === "color"}><Icon name="baseline" size={16} /><Icon name="chevron-down" size={12} style={{ opacity: 0.6 }} /></ToolButton>}
          <ToolSep />
          <ToolButton icon="layout-grid" label={t("更多")} width={32} onClick={e => open("turn", e)} />
          {registry.formatTools().length
            ? registry.formatTools().map((C, i) => <C key={i} editor={api} />)
            : <ToolButton icon="comment" label={t("评论")} onClick={() => comment(api, {})} />}
        </div></div>
      </AnchoredPopover>
      {menu && menuAnchor && (
        <Popover anchor={menuAnchor} onClose={shut} width={menu === "turn" ? 224 : menu === "color" ? 230 : 200} dark={api.dark} look={api.look}>
          {menu === "turn" && TURN_INTO.filter(a => mdOk(api, a)).map(a => <MenuItem key={a.id} icon={a.icon} iconColor={a.color} label={t(a.label)} selected={!!b && (a.id === b.kind.t || (b.kind.t === "heading" && a.id === `h${b.kind.level}`))} onSelect={() => { a.run(api); setMenu(null) }} />)}
          {menu === "align" && ALIGNS.map(a => <MenuItem key={a.id} icon={a.icon} label={t(a.label)} selected={b?.align === a.id} onSelect={() => { api.exec({ op: "setAlign", align: a.id }); setMenu(null) }} />)}
          {menu === "color" && <ColorPanel api={api} onDone={() => setMenu(null)} />}
        </Popover>
      )}
    </>
  );
}
