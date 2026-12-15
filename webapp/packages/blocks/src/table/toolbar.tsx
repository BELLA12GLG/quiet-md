// The toolbar over selected cells (overlays.rs `table_toolbar`): no text toolbar and no context menu
// show then, so this bar carries the cell operations — 合并 / 拆分, 单元格背景颜色, 转换为, 对齐 (the
// three alignments and the vertical ones), the five marks, 转为公式, A▾ (colours), and 删除行 / 删除列
// for whole lines (its hover turns what would go red). Marks, colours and 转换为 act on every text
// block of the cells (the engine's `whole_blocks`). It sits 15 above the selection (22 above the table when the selection
// starts at the first row), below it when there is no room, centred, kept 12 inside the window.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { RenderBlock } from "@quiet/core";
import { tr, type BlocksOp } from "../host";
import { toast } from "../inline/shared";
import { Button, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Popover, PopoverContent, PopoverTrigger, Tooltip } from "../ui";
import { Icon } from "../ui/icon";
import { useHang } from "../ui/hang";
import { cellsIn, docBg, mergedAt, TOOLBAR_GAP, TOOLBAR_GAP_TOP, TOOLBAR_MARGIN } from "./geom";
import type { TableCtl } from "./table";

/** `CELL_BG_COLORS`: no colour, the light tints, then the strong ones (crates/core/src/palette.rs). */
const CELL_BG = [null, "light-gray", "light-red", "light-orange", "light-yellow", "light-green", "light-blue", "light-purple",
  "medium-gray", "gray", "red", "orange", "yellow", "green", "blue", "purple"] as const;

/** `TURN_ITEMS` less 高亮块, which a cell can't hold (menus.rs). */
const TURN: { label: string; icon: string; kind: string; level?: number; keys: string }[] = [
  { label: "正文", icon: "type", kind: "text", keys: "⌘ + ⌥ + 0" },
  ...[1, 2, 3, 4, 5].map(l => ({ label: ["一级标题", "二级标题", "三级标题", "四级标题", "五级标题"][l - 1]!, icon: `heading-${l}`, kind: "heading", level: l, keys: `⌘ + ⌥ + ${l}` })),
  { label: "有序列表", icon: "list-ordered", kind: "ordered", keys: "⌘ + Shift + 7" },
  { label: "无序列表", icon: "list", kind: "bullet", keys: "⌘ + Shift + 8" },
  { label: "任务", icon: "todo", kind: "todo", keys: "⌘ + ⌥ + T" },
  { label: "代码块", icon: "braces", kind: "code", keys: "⌘ + ⌥ + C" },
  { label: "引用", icon: "quote", kind: "quote", keys: "⌘ + Shift + >" },
];

type MarkName = "bold" | "strike" | "italic" | "underline" | "code";
/** The five marks in the bar's order, with the desktop's shortcut hints and Markdown. */
const MARKS: [MarkName, string, string, string, string][] = [
  ["bold", "bold", "粗体", "⌘ + B", "**文本** 空格"], ["strike", "strikethrough", "删除线", "⌘ + Shift + X", "~~文本~~ 空格"],
  ["italic", "italic", "斜体", "⌘ + I", "*文本* 空格"], ["underline", "underline", "下划线", "⌘ + U", "~文本~ 空格"],
  ["code", "code", "代码", "⌘ + Control + C", "`代码`"],
];

/** `FONT_COLORS` (none first) and the A panel's `BG_COLORS` (crates/core/src/palette.rs). */
const FONT = [null, "gray", "red", "orange", "yellow", "green", "blue", "purple"] as const;
const HIGHLIGHT = CELL_BG;

/** The colours last applied (`settings::last_colors`, every note's): the A applies them at once; by
 *  default the yellow highlight. */
const LAST_KEY = "quiet.lastColors";
function lastColors(): [string | null, string | null] {
  try { const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? "null"); if (Array.isArray(v)) return v as [string | null, string | null] } catch { /* none kept */ }
  return [null, "light-yellow"];
}
function remember(t: string | null | undefined, b: string | null | undefined) {
  const [lt, lb] = lastColors();
  try { localStorage.setItem(LAST_KEY, JSON.stringify([t === undefined ? lt : t, b === undefined ? lb : b])) } catch { /* private mode */ }
}

/** An "A" in a text colour on a highlight (`color_glyph`). */
const Glyph = ({ t, b, size = 20, text = 16 }: { t: string | null; b: string | null; size?: number; text?: number }) => (
  <span className="qb-table-glyph" style={{ width: size, height: size, fontSize: text, color: t ? `var(--doc-text-${t})` : "var(--q-text)", background: b ? `var(--doc-highlight-${b})` : undefined }}>A</span>
);

export function TableToolbar({ ctl, colSegs, rowSegs }: { ctl: TableCtl; colSegs: RefObject<(HTMLDivElement | null)[]>; rowSegs: RefObject<(HTMLDivElement | null)[]> }) {
  const { t, editor: e, range, sel } = ctl;
  const bar = useRef<HTMLDivElement>(null);
  // Gone with its pointer still on 删除: what would go isn't red any more.
  useEffect(() => () => ctl.setDanger(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  // centred over the selected columns, TOOLBAR_GAP above the top row (from the first row, above the
  // column handles), below the bottom row when the top has no room; the cells are the anchor, so it
  // never covers them, and it follows the page's scrolling (floating-ui)
  const hang = useHang(() => {
    if (!range) return null;
    const cs = colSegs.current, rs = rowSegs.current;
    const [l, r, top, bot, head] = [cs[range.left], cs[range.right], rs[range.top], rs[range.bottom], cs[0]].map(x => x?.getBoundingClientRect());
    if (!l || !r || !top || !bot || !head) return null;
    return { left: l.left, right: r.right, top: range.top === 0 ? head.bottom - TOOLBAR_GAP_TOP + TOOLBAR_GAP : top.top, bottom: bot.bottom };
  }, { placement: "top", offset: TOOLBAR_GAP, fallback: ["bottom"], pad: TOOLBAR_MARGIN, context: colSegs.current?.[0] ?? null });
  // the selection or the table moved: again
  useLayoutEffect(() => { hang.update() });
  if (!range || !sel) return null;

  const n = cellsIn(t, range).length;
  const merged = mergedAt(t, range);
  const first = t.rows[range.top]?.[range.left];
  const firstBlock = first?.blocks[0] != null ? (() => { try { return e.session.block(first.blocks[0]) } catch { return null } })() : null;
  const align = firstBlock?.align ?? "left";
  const valign = first?.valign ?? null;
  const whole = sel.kind !== "range";
  // Every block of the selected cells, nested ones too: what the marks and colours reach.
  const blocks = cellsIn(t, range).flatMap(([r, c]) => t.rows[r]![c]!.blocks).flatMap(function walk(id: number): RenderBlock[] {
    try { const b = e.session.block(id); return [b, ...b.children.flatMap(walk)] } catch { return [] }
  });
  const texty = blocks.filter(b => b.kind.t !== "code" && b.spans.some(x => x.text.length));
  const markOn = (m: MarkName) => texty.length > 0 && texty.every(b => b.spans.every(x => !x.text.length || x.marks[m]));
  const head = firstBlock?.kind as { t: string; level?: number } | undefined;
  const turnIcon = TURN.find(x => x.kind === head?.t && (x.level == null || x.level === head?.level))?.icon ?? "type";
  const span0 = texty[0]?.spans.find(x => x.text.length)?.marks;
  const [lt, lb] = lastColors();
  const color = (t: string | null | undefined, b: string | null | undefined) => {
    const op: Record<string, unknown> = { op: "setColor" };
    if (t !== undefined) op.color = t;
    if (b !== undefined) op.bg = b;
    remember(t, b);
    ctl.run(op as unknown as BlocksOp);
  };
  const sep = <span className="qb-table-tsep" />;

  return createPortal(
    <div ref={el => { bar.current = el; hang.ref(el) }} className="qb-table-toolbar" style={hang.style} onPointerDown={ev => ev.stopPropagation()}>
      {merged ? (
        <Tooltip label={tr(e, "拆分单元格")}><Button size="icon" data-tb="split" aria-label={tr(e, "拆分单元格")} onClick={() => ctl.run({ op: "tableUnmerge" })}><Icon name="editor/split-cells" /></Button></Tooltip>
      ) : (
        <Tooltip label={tr(e, "合并单元格")}><Button size="icon" data-tb="merge" aria-label={tr(e, "合并单元格")} disabled={n < 2} onClick={() => ctl.run({ op: "tableMerge" })}><Icon name="editor/merge-cells" /></Button></Tooltip>
      )}
      {sep}
      <Popover>
        <Tooltip label={tr(e, "单元格背景颜色")}>
          <PopoverTrigger asChild><Button size="icon" data-tb="bg" aria-label={tr(e, "单元格背景颜色")}><Icon name="editor/palette" /></Button></PopoverTrigger>
        </Tooltip>
        <PopoverContent className="qb-table-bgpanel">
          <div className="qb-table-bgtitle">{tr(e, "单元格背景颜色")}</div>
          <div className="qb-table-swatches">
            {CELL_BG.map(c => (
              <button key={c ?? "none"} type="button" className="qb-table-swatch" data-on={(first?.bg ?? null) === c || undefined} data-swatch={c ?? "none"} aria-label={c ?? tr(e, "无")}
                onClick={() => ctl.run({ op: "tableCellBg", bg: c })}>
                {c ? <span style={{ background: docBg(c) }} /> : <span className="qb-none"><Icon name="editor/swatch-none" size={20} /></span>}
              </button>
            ))}
          </div>
          <Button variant="outline" size="xs" className="qb-table-reset" onClick={() => ctl.run({ op: "tableCellBg", bg: null })}>{tr(e, "恢复默认")}</Button>
        </PopoverContent>
      </Popover>
      {sep}
      <Menu modal={false}>
        <MenuTrigger asChild>
          <Button data-tb="turn" className="qb-table-drop" aria-label={tr(e, "转换为")}><Icon name={`editor/${turnIcon}`} /><Icon name="chevron-down" size={14} /></Button>
        </MenuTrigger>
        <MenuContent>
          {TURN.map(x => (
            <MenuItem key={x.label} icon={<Icon name={`editor/${x.icon}`} />} shortcut={x.keys} selected={x.icon === turnIcon}
              onSelect={() => ctl.run({ op: "turnInto", kind: x.kind, ...(x.level ? { level: x.level } : {}) } as BlocksOp)}>{tr(e, x.label)}</MenuItem>
          ))}
        </MenuContent>
      </Menu>
      {sep}
      <Menu modal={false}>
        <MenuTrigger asChild>
          <Button data-tb="align" className="qb-table-drop" aria-label={tr(e, "对齐方式")}><Icon name={`editor/align-${align === "justify" ? "left" : align}`} /><Icon name="chevron-down" size={14} /></Button>
        </MenuTrigger>
        <MenuContent>
          {(["left", "center", "right"] as const).map(a => (
            <MenuItem key={a} icon={<Icon name={`editor/align-${a}`} />} selected={align === a} onSelect={() => ctl.run({ op: "setAlign", align: a })}>
              {tr(e, a === "left" ? "左对齐" : a === "center" ? "居中对齐" : "右对齐")}
            </MenuItem>
          ))}
          <MenuSeparator />
          {([["top", "顶部对齐"], ["middle", "垂直居中"], ["bottom", "底部对齐"]] as const).map(([v, label]) => (
            <MenuItem key={v} icon={<Icon name={`editor/valign-${v}`} />} selected={(valign ?? "top") === v} onSelect={() => ctl.run({ op: "tableValign", valign: v })}>{tr(e, label)}</MenuItem>
          ))}
        </MenuContent>
      </Menu>
      {sep}
      {MARKS.map(([m, icon, label, keys, md]) => (
        <Tooltip key={m} label={<>{tr(e, label)} <span className="qb-table-keys">{keys}</span><div className="qb-table-md">{tr(e, md)}</div></>}>
          <Button size="icon" className="qb-table-toggle" data-tb={m} aria-label={tr(e, label)} selected={markOn(m)} aria-pressed={markOn(m)} onClick={() => ctl.run({ op: "toggleMark", mark: m })}><Icon name={`editor/${icon}`} /></Button>
        </Tooltip>
      ))}
      <Tooltip label={<>{tr(e, "转为公式")}<div className="qb-table-md">{tr(e, "$$文字$$")}</div></>}>
        <Button size="icon" className="qb-table-toggle" data-tb="equation" aria-label={tr(e, "转为公式")} onClick={() => {
          const g = e.session.generation();
          ctl.run({ op: "tableToEquations" } as unknown as BlocksOp);
          if (e.session.generation() === g) toast(e, tr(e, "单元格里没有能转为公式的文字"));
        }}><Icon name="editor/sigma" /></Button>
      </Tooltip>
      <span className="qb-table-split">
        <Button size="icon" data-tb="color" aria-label={tr(e, "文字颜色")} onClick={() => color(lt, lb)}><Glyph t={lt} b={lb} /></Button>
        <Popover>
          <PopoverTrigger asChild><Button size="icon" className="qb-table-chev" data-tb="color-more"><Icon name="chevron-down" size={14} /></Button></PopoverTrigger>
          <PopoverContent className="qb-table-bgpanel" data-colorpanel>
            <div className="qb-table-bgtitle">{tr(e, "字体颜色")}</div>
            <div className="qb-table-swatches">
              {FONT.map(c => {
                const on = (span0?.color ?? null) === c;
                return (
                  <button key={c ?? "none"} type="button" className="qb-table-swatch" data-on={on || undefined} data-font={c ?? "none"} aria-label={c ?? tr(e, "默认")}
                    onClick={() => color(on && c ? null : c, undefined)}>
                    <span className="qb-font"><Glyph t={c} b={null} size={22} text={14} /></span>
                  </button>
                );
              })}
            </div>
            <div className="qb-table-bgtitle">{tr(e, "背景颜色")}</div>
            <div className="qb-table-swatches">
              {HIGHLIGHT.map(c => {
                const on = (span0?.bg ?? null) === c;
                return (
                  <button key={c ?? "none"} type="button" className="qb-table-swatch" data-on={on || undefined} data-hl={c ?? "none"} aria-label={c ?? tr(e, "无")}
                    onClick={() => color(undefined, on && c ? null : c)}>
                    {c ? <span style={{ background: `var(--doc-highlight-${c})` }} /> : <span className="qb-none"><Icon name="editor/swatch-none" size={20} /></span>}
                  </button>
                );
              })}
            </div>
            <Button variant="outline" size="xs" className="qb-table-reset" onClick={() => color(null, null)}>{tr(e, "恢复默认")}</Button>
          </PopoverContent>
        </Popover>
      </span>
      {whole && <>
        {sep}
        <Tooltip label={tr(e, sel.kind === "cols" ? "删除列" : "删除行")}>
          <Button size="icon" data-tb="delete" className="qb-table-del" data-danger={ctl.danger || undefined}
            onPointerEnter={() => ctl.setDanger(true)} onPointerLeave={() => ctl.setDanger(false)}
            onClick={() => { ctl.setDanger(false); ctl.run({ op: "tableDelete" }) }}><Icon name="bin" /></Button>
        </Tooltip>
      </>}
    </div>,
    document.body,
  );
}
