// The handle's block menu, the slash menu, the colour panel and the link field.
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { BlockId, Op, RenderBlock } from "@quiet/core";
import type { EditorApi } from "../api";
import { DrillIn, Icon, MenuItem, MenuLabel, MenuSep, Popover, type Anchor, type HangOn } from "../ui";
import { t } from "../strings";
import { CUSTOM_GRID, anyColorYet, applyColor, colorPresets, customColor, lastColors, limits, recentColors, rememberColor, setColorPresets } from "../colors";
import { isMac } from "../keymap";
import { Button } from "@quiet/ui";
import { ALIGNS, HUES, mdOk, SLASH_BASIC, SLASH_GROUPS, TURN_INTO, type Action } from "./actions";
import { kindIcon, markBg, textColor } from "../blocks";
import { registry } from "../registry";

const TEXTUAL = new Set(["text", "heading", "bullet", "ordered", "todo"]);

function TurnGrid({ api, current, onDone }: { api: EditorApi; current?: RenderBlock; onDone: () => void }) {
  return (
    <div className="q-turn-grid">
      {TURN_INTO.filter(a => mdOk(api, a)).map(a => {
        const on = current && (a.id === current.kind.t || (current.kind.t === "heading" && a.id === `h${current.kind.level}`));
        return (
          <button key={a.id} type="button" className={`q-turn${on ? " q-turn-on" : ""}`} title={t(a.label)} aria-label={t(a.label)} onMouseDown={e => e.preventDefault()} onClick={() => { a.run(api); onDone() }}>
            <Icon name={a.icon} size={16} color={a.color} />
          </button>
        );
      })}
    </div>
  );
}

/** A row's submenu (design::beside): off the whole menu's right edge by 4, its first row level with the
 *  row, on the left when the right has no room, so it never covers the menu. The pointer crossing
 *  the gap keeps it open a moment. */
/** A row's submenu (design::beside): off the whole menu's right edge by 4, its first row level with the
 *  row, on the left when the right has no room, so it never covers the menu; the pointer crossing
 *  the gap keeps it open a moment. Where neither side has room (a phone) a tap shows it in the
 *  menu's place, with a row back (DrillIn). */
const SUB_W = 200;
function Sub({ label, icon, children }: { label: string; icon: string; children: ReactNode }) {
  const [open, setOpen] = useState<(Anchor & { dark: boolean; look?: string }) | null>(null);
  const drill = useContext(DrillIn);
  const timer = useRef(0);
  const stay = () => clearTimeout(timer.current);
  const leave = () => { stay(); timer.current = window.setTimeout(() => setOpen(null), 200) };
  useEffect(() => stay, []);
  const beside = (row: HTMLElement) => {
    const menu = (row.closest(".q-pop") ?? row).getBoundingClientRect();
    if (menu.right + 4 + SUB_W > innerWidth - 8 && menu.left - 4 - SUB_W < 8) return false;
    const r = row.getBoundingClientRect(), theme = row.closest<HTMLElement>(".q-editor-portal")?.dataset;
    stay();
    setOpen({ left: menu.left, right: menu.right, top: r.top - 4, bottom: r.top - 4, dark: theme?.theme === "dark", look: theme?.docTheme });
    return true;
  };
  return (
    <div onPointerEnter={e => { if (e.pointerType === "mouse") beside(e.currentTarget) }} onPointerLeave={e => { if (e.pointerType === "mouse") leave() }}
      onClick={e => { if (!beside(e.currentTarget)) drill?.({ label: t(label), body: children }) }}>
      <MenuItem icon={icon} label={t(label)} sub active={!!open} />
      {open && <Popover anchor={open} side="right" align="start" offset={4} width={SUB_W} className="q-sub-pop" onClose={() => setOpen(null)} onPointerEnter={stay} onPointerLeave={leave} dark={open.dark} look={open.look}>{children}</Popover>}
    </div>
  );
}

/** The hues by name (countdown.rs COLOR_NAMES), for tips and screen readers. */
const HUE_NAME: Record<string, string> = { gray: "灰色", red: "红色", orange: "橙色", yellow: "黄色", green: "绿色", blue: "蓝色", purple: "紫色" };

export function ColorPanel({ api, onDone }: { api: EditorApi; onDone: () => void }) {
  // 自定义's picker open under a row (text or fill), and drawn again as the lists change
  const [pick, setPick] = useState<"text" | "bg" | null>(null);
  const [, redraw] = useState(0);
  const sw = (key: string, style: React.CSSProperties, run: () => void, title: string, children: ReactNode = "A") => (
    <button key={key} type="button" className="q-swatch" title={title} aria-label={title} style={style} onMouseDown={e => e.preventDefault()} onClick={() => { run(); onDone() }}>{children}</button>
  );
  const custom = (bg: boolean, hex: string) => { rememberColor(api, hex); applyColor(api, bg ? undefined : hex, bg ? hex : undefined) };
  /** 自定义 (#606): the colours of one's own used last, then + opening the grid and a hex field. */
  const customRow = (bg: boolean) => {
    const slots = limits(api).recent, recent = recentColors(api).slice(0, slots - 1);
    const open = pick === (bg ? "bg" : "text");
    return <>
      <div className="q-swatches" data-testid={bg ? "color-custom-bg" : "color-custom-text"}>
        {recent.map(h => sw(`${bg ? "cb" : "ct"}-${h}`, bg ? { background: h, color: "transparent" } : { color: h }, () => custom(bg, h), h))}
        <button type="button" className="q-swatch q-swatch-add" data-on={open || undefined} aria-label={t("自定义")} title={t("自定义")} onMouseDown={e => e.preventDefault()}
          onClick={() => setPick(open ? null : bg ? "bg" : "text")}><Icon name="plus" size={14} /></button>
      </div>
      {open && <CustomPicker api={api} onPick={h => { custom(bg, h); onDone() }} />}
    </>;
  };
  /** 我的配色: the pairs kept, each an A as it would show (⌃⌥ and its number put it on; × on hover lets it
   *  go), then + keeping the colours last applied. */
  const mine = () => {
    const kept = colorPresets(api), slots = limits(api).presets, last = lastColors(api);
    const can = kept.length < slots && !kept.some(p => p.text === last.text && p.bg === last.bg) && (last.text != null || last.bg != null);
    return <div className="q-swatches" data-testid="color-presets">
      {kept.slice(0, slots).map((p, i) => (
        <span key={i} className="q-preset">
          {sw(`mc-${i}`, { color: p.text ? textColor(p.text) : "var(--q-text)", background: p.bg ? markBg(p.bg) : undefined }, () => applyColor(api, p.text, p.bg), `${t("我的配色")} ${isMac ? "⌃⌥" : "Ctrl+Alt+"}${i + 1}`)}
          <button type="button" className="q-preset-x" aria-label={t("删除")} onMouseDown={e => e.preventDefault()}
            onClick={e => { e.stopPropagation(); setColorPresets(api, kept.filter((_, j) => j !== i)); redraw(n => n + 1) }}><Icon name="x" size={10} /></button>
        </span>
      ))}
      {kept.length < slots && <button type="button" className="q-swatch q-swatch-add" disabled={!can} aria-label={t("保存当前配色")} title={t("保存当前配色")} onMouseDown={e => e.preventDefault()}
        onClick={() => { setColorPresets(api, [...kept, { text: last.text, bg: last.bg }]); redraw(n => n + 1) }}><Icon name="plus" size={14} /></button>}
    </div>;
  };
  return (
    <div className="q-colors">
      <MenuLabel>{t("字体颜色")}</MenuLabel>
      <div className="q-swatches" data-testid="color-text">
        {sw("c-none", { color: "var(--q-text)" }, () => applyColor(api, null, undefined), t("默认"))}
        {HUES.map(h => sw(`c-${h}`, { color: `var(--q-c-${h})` }, () => applyColor(api, h, undefined), t(HUE_NAME[h]!)))}
      </div>
      {customRow(false)}
      <MenuLabel>{t("背景颜色")}</MenuLabel>
      <div className="q-swatches" data-testid="color-bg">
        {sw("b-none", { background: "transparent", boxShadow: "inset 0 0 0 1px var(--q-line-border)" }, () => applyColor(api, undefined, null), t("默认"))}
        {HUES.map(h => sw(`b-${h}`, { background: `var(--q-h-${h})`, color: "transparent" }, () => applyColor(api, undefined, `light-${h}`), t(HUE_NAME[h]!)))}
        <span />
        {HUES.map(h => sw(`B-${h}`, { background: `var(--q-H-${h})`, color: "transparent" }, () => applyColor(api, undefined, h), t(HUE_NAME[h]!)))}
      </div>
      {customRow(true)}
      {anyColorYet(api) && <><MenuLabel>{t("我的配色")}</MenuLabel>{mine()}</>}
      <button type="button" className="q-reset" onMouseDown={e => e.preventDefault()} onClick={() => { applyColor(api, null, null); onDone() }}>{t("恢复默认")}</button>
    </div>
  );
}

/** 自定义's picker (overlays.rs custom_colors, open): twelve hues at five lightnesses and the greys, then a hex
 *  field (#3370ff, 3370FF, #37f) with its preview and 确定. */
function CustomPicker({ api, onPick }: { api: EditorApi; onPick: (hex: string) => void }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus() }, []);
  const hex = text.trim() ? customColor(api, text) : null;
  const ok = () => { if (hex) onPick(hex) };
  return <div className="q-custom">
    <div className="q-custom-grid">
      {CUSTOM_GRID.flat().map((h, i) => <button key={i} type="button" className="q-custom-cell" style={{ background: h }} title={h} aria-label={h} onMouseDown={e => e.preventDefault()} onClick={() => onPick(h)} />)}
    </div>
    <div className="q-custom-field">
      <label className="q-custom-hex" data-invalid={(!!text.trim() && !hex) || undefined}>
        <span className="q-custom-preview" style={{ background: hex ?? "transparent" }} />
        <input ref={ref} value={text} placeholder="#3370ff" spellCheck={false} onChange={e => setText(e.target.value)}
          onKeyDown={e => { e.stopPropagation(); if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); ok() } }} />
      </label>
      <Button variant="outline" size="sm" disabled={!hex} onMouseDown={e => e.preventDefault()} onClick={ok}>{t("确定")}</Button>
    </div>
  </div>;
}

/** The menu a block's handle opens (overlays.rs:898-1045). */
export function BlockMenu({ api, ids, anchor, onClose }: { api: EditorApi; ids: BlockId[]; anchor: HangOn; onClose: () => void }) {
  // drawn again when its block changes (a switch flipped with the menu open)
  useSyncExternalStore(l => api.subscribe(ids[0]!, l), () => api.store.version(ids[0]!));
  // its block deleted (删除, 剪切) before the menu closes: nothing to draw
  let b: RenderBlock;
  try { b = api.session.block(ids[0]!) } catch { return null }
  const textual = TEXTUAL.has(b.kind.t);
  const copy = (cut: boolean) => {
    api.selectBlocks(ids);
    const c = api.session.copy();
    if (c) {
      const item = new ClipboardItem({ "text/plain": new Blob([c.text], { type: "text/plain" }), "text/html": new Blob([`<!--quiet-docxml:${btoa(String.fromCharCode(...new TextEncoder().encode(c.docxml)))}-->${c.html}`], { type: "text/html" }) });
      void navigator.clipboard?.write([item]).catch(() => navigator.clipboard?.writeText(c.text));
    }
    if (cut) api.exec({ op: "backspace" });
    onClose();
  };
  if (b.kind.t === "table") {
    // overlays.rs `table_block_menu`: no turning into, colours or comments; the table's switches
    const k = b.kind;
    const run = (op: Op, keep = false) => { api.exec(op); if (!keep) onClose() };
    return (
      <Popover anchor={anchor} side="bottom" align="start" onClose={onClose} width={256} dark={api.dark} look={api.look}>
        <Sub label="缩进" icon="indent-align">
          <MenuItem icon="indent-increase" label={t("增加缩进")} onSelect={() => run({ op: "indent" })} />
          <MenuItem icon="indent-decrease" label={t("减少缩进")} onSelect={() => run({ op: "outdent" })} />
        </Sub>
        <MenuSep />
        <MenuItem icon="scissors" label={t("剪切")} onSelect={() => copy(true)} />
        <MenuItem icon="copy" label={t("复制")} onSelect={() => copy(false)} />
        <MenuItem icon="trash-2" label={t("删除")} destructive onSelect={() => { api.selectBlocks(ids); api.exec({ op: "backspace" }); onClose() }} />
        <MenuSep />
        <MenuItem icon="header-row" label={t("标题行")} on={k.headerRows > 0} onSelect={() => run({ op: "tableHeaderRow", table: b.id }, true)} />
        <MenuItem icon="header-col" label={t("标题列")} on={k.headerCol} onSelect={() => run({ op: "tableHeaderCol", table: b.id }, true)} />
        <MenuItem icon="distribute-cols" label={t("均分列宽")} onSelect={() => run({ op: "tableDistribute", table: b.id })} />
        <MenuItem icon="caption" label={t(k.caption?.trim() ? "编辑标题" : "添加标题")} onSelect={() => { onClose(); setTimeout(() => dispatchEvent(new CustomEvent(TABLE_CAPTION_EVENT, { detail: b.id }))) }} />
        <MenuSep />
        <AddBelow api={api} ids={ids} onClose={onClose} />
      </Popover>
    );
  }
  return (
    <Popover anchor={anchor} side="bottom" align="start" onClose={onClose} width={256} dark={api.dark} look={api.look}>
      {(textual || b.kind.t === "code" || b.kind.t === "quote" || b.kind.t === "callout") && <><TurnGrid api={api} current={b} onDone={onClose} /><MenuSep /></>}
      <Sub label={textual && !api.markdown ? "缩进和对齐" : "缩进"} icon="indent-increase">
        {textual && !api.markdown && ALIGNS.map(a => <MenuItem key={a.id} icon={a.icon} label={t(a.label)} selected={b.align === a.id} onSelect={() => { api.exec({ op: "setAlign", align: a.id }); onClose() }} />)}
        {textual && !api.markdown && <MenuSep />}
        <MenuItem icon="indent-increase" label={t("增加缩进")} onSelect={() => { api.exec({ op: "indent" }); onClose() }} />
        <MenuItem icon="indent-decrease" label={t("减少缩进")} onSelect={() => { api.exec({ op: "outdent" }); onClose() }} />
      </Sub>
      {b.kind.t === "code" && <MenuItem icon="list-ordered" label={t("显示行号")} selected={b.kind.lines} onSelect={() => { api.exec({ op: "setBlock", block: b.id, kind: { ...b.kind, lines: !(b.kind as { lines: boolean }).lines } as typeof b.kind }); onClose() }} />}
      {textual && !api.markdown && <Sub label="颜色" icon="palette"><ColorPanel api={api} onDone={onClose} /></Sub>}
      <MenuSep />
      <MenuItem icon="scissors" label={t("剪切")} onSelect={() => copy(true)} />
      <MenuItem icon="copy" label={t("复制")} onSelect={() => copy(false)} />
      <MenuItem icon="comment" label={t("评论")} onSelect={() => { comment(api, { blocks: ids }); onClose() }} />
      <MenuItem icon="trash-2" label={t("删除")} destructive onSelect={() => { api.selectBlocks(ids); api.exec({ op: "backspace" }); onClose() }} />
      <MenuSep />
      <AddBelow api={api} ids={ids} onClose={onClose} />
    </Popover>
  );
}

/** 在下方添加: a new block of a kind after the last of `ids`. */
function AddBelow({ api, ids, onClose }: { api: EditorApi; ids: BlockId[]; onClose: () => void }) {
  return (
    <Sub label="在下方添加" icon="plus">
      {[...TURN_INTO.slice(0, 4), ...TURN_INTO.slice(6), ...SLASH_GROUPS[0]!.items.slice(1, 5)].filter(a => mdOk(api, a)).map(a => (
        <MenuItem key={a.id} icon={a.icon} iconColor={a.color} label={t(a.label)} onSelect={() => {
          const last = ids[ids.length - 1]!;
          api.group(() => {
            api.exec({ op: "select", selection: { anchor: { block: last, offset: 0 }, head: { block: last, offset: 0 } } , extra: null });
            api.exec({ op: "insertBlocks", docxml: "<p></p><p></p>" });
            a.run(api);
          });
          onClose();
        }} />
      ))}
    </Sub>
  );
}

/** 评论 on blocks (or the selection): the registered commenter (L3's), else the "q-comment" event. */
export function comment(api: EditorApi, at: { blocks?: BlockId[] }) {
  const c = registry.commenter();
  if (c) { if (!c(api, at)) api.toast?.(t("先选中文字或块"), "info"); return }
  api.root()?.dispatchEvent(new CustomEvent("q-comment", { detail: at.blocks ? { blocks: at.blocks } : { selection: api.session.selection() }, bubbles: true }));
}

/** L3's table caption editor opens on this window event (blocks/src/table/menus.tsx CAPTION_EVENT). */
export const TABLE_CAPTION_EVENT = "quiet:table-caption";

/** "/" menu: a 6-column grid of the basic kinds, then the groups; typing after "/" filters. */
/** The slash menu's items for a query, in the order ↑ / ↓ walk them. */
export function slashItems(query: string, markdown = false, tables = true) {
  const q = query.trim().toLowerCase();
  // 数据库 only where the host can make its file (`newDataTable`; view.rs new_table_file)
  const match = (a: Action) => mdOk({ markdown }, a) && (tables || a.id !== "datatable") && (!q || t(a.label).toLowerCase().includes(q) || a.label.includes(q) || (a.keywords ?? "").includes(q));
  const basic = SLASH_BASIC.filter(match);
  const groups = SLASH_GROUPS.map(g => ({ ...g, items: g.items.filter(match) })).filter(g => g.items.length);
  return { q, basic, groups, flat: [...basic, ...groups.flatMap(g => g.items)] };
}

export function SlashMenu({ api, anchor, query, onPick, onClose, index, setIndex }: { api: EditorApi; anchor: HangOn; query: string; onPick: (a: Action) => void; onClose: () => void; index: number; setIndex: (i: number) => void }) {
  const { q, basic, groups, flat } = useMemo(() => slashItems(query, api.markdown, !!api.newDataTable), [query, api.markdown, api.newDataTable]);
  let n = basic.length;
  const on = flat[index];
  return (
    <Popover anchor={anchor} side="bottom" align="start" width={256} onClose={onClose} className="q-slash" dark={api.dark} look={api.look}>
      {/* nothing matched: the menu stays, saying so (overlays.rs 未能找到相关结果); Backspace brings the items back */}
      {!flat.length && <div className="q-slash-none">{t("未能找到相关结果")}</div>}
      {on?.sized && <SizePicker key={on.id} api={api} a={on} index={index} onPick={onPick} />}
      {basic.length > 0 && <>
        <MenuLabel>{t("基础")}</MenuLabel>
        {q ? basic.map((a, i) => <Row key={a.id} idx={i} a={a} on={index === i} pick={onPick} hover={() => setIndex(i)} />) : (
          <div className="q-slash-grid">
            {basic.map((a, i) => (
              <button key={a.id} type="button" data-idx={i} aria-selected={index === i} className={`q-turn${index === i ? " q-turn-on" : ""}`} title={t(a.label)} aria-label={t(a.label)} onMouseEnter={() => setIndex(i)} onMouseDown={e => e.preventDefault()} onClick={() => onPick(a)}>
                <Icon name={a.icon} size={16} color={a.color} />
              </button>
            ))}
          </div>
        )}
      </>}
      {groups.map(g => (
        <div key={g.title}>
          <MenuSep />
          <MenuLabel>{t(g.title)}</MenuLabel>
          {g.items.map(a => { const i = n++; return <Row key={a.id} idx={i} a={a} on={index === i} pick={onPick} hover={() => setIndex(i)} /> })}
        </div>
      ))}
    </Popover>
  );
}
/** The size picker (overlays.rs size_picker): beside the slash menu, 4 off it, centred on the 表格 or
 *  分栏 row while that row is the highlighted one. Hovering a cell picks rows × cols, leaving the grid
 *  resets it; a click inserts unless the pick is within the defaults (分栏: more than one column). */
function SizePicker({ api, a, index, onPick }: { api: EditorApi; a: Action; index: number; onPick: (a: Action) => void }) {
  const z = a.sized!;
  const [[r, c], setPick] = useState<[number, number]>([0, 0]);
  const [at, setAt] = useState<Anchor | null>(null);
  useLayoutEffect(() => {
    const row = document.querySelector<HTMLElement>(`.q-slash [data-idx="${index}"]`), menu = row?.closest(".q-pop");
    if (!row || !menu) return;
    const m = menu.getBoundingClientRect(), b = row.getBoundingClientRect(), mid = b.top + b.height / 2;
    setAt({ left: m.left, right: m.right, top: mid, bottom: mid });
  }, [index]);
  if (!at) return null;
  const off = r <= z.def[0] && c <= z.def[1];
  const cellH = z.rows === 1 ? 80 : 24;
  const width = Math.min(312, 12 + z.cols * 24 + (z.cols - 1) * 6 + 12);
  return (
    <Popover anchor={at} side="right" align="center" offset={4} width={width} className="q-sub-pop q-size-picker" dark={api.dark} look={api.look}>
      <div className="q-size-head"><span>{t(z.title)}</span><span className="q-size-count" style={{ opacity: off ? 0 : 1 }}>{z.rows > 1 ? `${c} x ${r}` : c}</span></div>
      <div className="q-size-grid" role="grid" onPointerLeave={() => setPick([0, 0])} onClick={e => {
        // the cell clicked, not the last pick drawn (a pointer move may not have rendered yet)
        const m = /^(\d+)x(\d+)$/.exec((e.target as HTMLElement).dataset.gridCell ?? "");
        const [ri, cj] = m ? [+m[1]!, +m[2]!] : [r, c];
        if (ri > z.def[0] || cj > z.def[1]) onPick({ ...a, run: x => z.run(x, ri, cj) });
      }}>
        {Array.from({ length: z.rows }, (_, i) => (
          <div key={i} className="q-size-line" style={{ height: cellH }}>
            {Array.from({ length: z.cols }, (_, j) => {
              const ri = i + 1, cj = j + 1, def = ri <= z.def[0] && cj <= z.def[1];
              return <div key={j} role="gridcell" data-grid-cell={`${ri}x${cj}`} className={`q-size-cell${def ? " q-size-def" : !off && ri <= r && cj <= c ? " q-size-on" : ""}`} onPointerMove={() => { if (r !== ri || c !== cj) setPick([ri, cj]) }} />;
            })}
          </div>
        ))}
      </div>
    </Popover>
  );
}

function Row({ a, on, pick, hover, idx }: { a: Action; on: boolean; pick: (a: Action) => void; hover: () => void; idx: number }) {
  return <div onMouseEnter={hover} data-idx={idx}><MenuItem icon={a.icon} iconColor={a.color} label={t(a.label)} active={on} sub={!!a.sized} onSelect={() => pick(a)} /></div>;
}

export function LinkField({ api, anchor, initial, onClose }: { api: EditorApi; anchor: HangOn; initial: string; onClose: () => void }) {
  const [v, setV] = useState(initial);
  return (
    <Popover anchor={anchor} side="bottom" align="start" width={320} onClose={onClose} dark={api.dark} look={api.look}>
      <form className="q-link-form" onSubmit={e => {
        e.preventDefault();
        const sel = api.session.selection();
        api.exec({ op: "setLink", href: v.trim() ? (/^[a-z]+:|^#|^\//i.test(v.trim()) ? v.trim() : `https://${v.trim()}`) : null });
        // the caret after the link (link.rs: Selection::caret at its end), so the format bar doesn't cover it
        if (sel.anchor.block === sel.head.block) { const end = { block: sel.head.block, offset: Math.max(sel.anchor.offset, sel.head.offset) }; api.exec({ op: "select", selection: { anchor: end, head: end } , extra: null }) }
        onClose(); api.focus();
      }}>
        <Icon name="link" size={16} />
        <input autoFocus className="q-link-input" placeholder={t("粘贴或输入链接")} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === "Escape") { onClose(); api.focus() } }} />
        {initial && <button type="button" className="q-tb" aria-label={t("取消链接")} title={t("取消链接")} onClick={() => { api.exec({ op: "setLink", href: null }); onClose(); api.focus() }}><Icon name="x" size={16} /></button>}
      </form>
    </Popover>
  );
}

export function handleIcon(b: RenderBlock) { return kindIcon(b.kind) }
