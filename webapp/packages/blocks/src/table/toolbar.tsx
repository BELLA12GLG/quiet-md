// The toolbar over selected cells (overlays.rs `table_toolbar`): no text toolbar and no context menu
// show then, so this bar carries the cell operations — 合并 / 拆分, 单元格背景颜色, 对齐 (the three
// alignments and the vertical ones), the five marks, and 删除行 / 删除列 for whole lines (its hover
// turns what would go red). It sits 15 above the selection (22 above the table when the selection
// starts at the first row), below it when there is no room, centred, kept 12 inside the window.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { tr } from "../host";
import { Button, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Popover, PopoverContent, PopoverTrigger, Tooltip } from "../ui";
import { Icon } from "../ui/icon";
import { cellsIn, mergedAt } from "./geom";
import type { TableCtl } from "./table";

/** `CELL_BG_COLORS`: no colour, the light tints, then the strong ones (crates/core/src/palette.rs). */
const CELL_BG = [null, "light-gray", "light-red", "light-orange", "light-yellow", "light-green", "light-blue", "light-purple",
  "medium-gray", "gray", "red", "orange", "yellow", "green", "blue", "purple"] as const;

// The desktop bar also has the five marks, 转为公式, 转换为 and A▾ here; the web engine's toggleMark /
// setColor / turnInto don't act on a cell selection yet (they take the text selection), so they wait.

export function TableToolbar({ ctl, colSegs, rowSegs }: { ctl: TableCtl; colSegs: RefObject<(HTMLDivElement | null)[]>; rowSegs: RefObject<(HTMLDivElement | null)[]> }) {
  const { t, editor: e, range, sel } = ctl;
  const bar = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [tick, setTick] = useState(0);
  // Gone with its pointer still on 删除: what would go isn't red any more.
  useEffect(() => () => ctl.setDanger(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const on = () => setTick(x => x + 1);
    addEventListener("scroll", on, true); addEventListener("resize", on);
    return () => { removeEventListener("scroll", on, true); removeEventListener("resize", on) };
  }, []);
  useLayoutEffect(() => {
    if (!range || !bar.current) return;
    const cs = colSegs.current, rs = rowSegs.current;
    const [l, r, top, bot, head] = [cs[range.left], cs[range.right], rs[range.top], rs[range.bottom], cs[0]].map(x => x?.getBoundingClientRect());
    if (!l || !r || !top || !bot || !head) return;
    const w = bar.current.offsetWidth, h = bar.current.offsetHeight;
    const cx = (l.left + r.right) / 2;
    const x = Math.max(12, Math.min(cx - w / 2, innerWidth - 12 - w));
    const bottom = range.top === 0 ? head.bottom - 22 : top.top - 15;
    const y = bottom - h >= 0 ? bottom - h : bot.bottom + 15;
    setPos(p => (p && p.x === x && p.y === y ? p : { x, y }));
  });
  if (!range || !sel) return null;
  void tick;

  const n = cellsIn(t, range).length;
  const merged = mergedAt(t, range);
  const first = t.rows[range.top]?.[range.left];
  const firstBlock = first?.blocks[0] != null ? (() => { try { return e.session.block(first.blocks[0]) } catch { return null } })() : null;
  const align = firstBlock?.align ?? "left";
  const valign = first?.valign ?? null;
  const whole = sel.kind !== "range";
  const keep = ctl.sel?.kind;
  const sep = <span className="qb-table-tsep" />;

  return createPortal(
    <div ref={bar} className="qb-table-toolbar" style={{ left: pos?.x ?? -9999, top: pos?.y ?? -9999 }} onPointerDown={ev => ev.stopPropagation()}>
      {merged ? (
        <Tooltip label={tr(e, "拆分单元格")}><Button size="icon" data-tb="split" onClick={() => ctl.run({ op: "tableUnmerge" })}><Icon name="editor/split-cells" /></Button></Tooltip>
      ) : (
        <Tooltip label={tr(e, "合并单元格")}><Button size="icon" data-tb="merge" disabled={n < 2} onClick={() => ctl.run({ op: "tableMerge" })}><Icon name="editor/merge-cells" /></Button></Tooltip>
      )}
      {sep}
      <Popover>
        <Tooltip label={tr(e, "单元格背景颜色")}>
          <PopoverTrigger asChild><Button size="icon" data-tb="bg"><Icon name="editor/palette" /></Button></PopoverTrigger>
        </Tooltip>
        <PopoverContent className="qb-table-bgpanel">
          <div className="qb-table-bgtitle">{tr(e, "单元格背景颜色")}</div>
          <div className="qb-table-swatches">
            {CELL_BG.map(c => (
              <button key={c ?? "none"} type="button" className="qb-table-swatch" data-on={(first?.bg ?? null) === c || undefined} data-swatch={c ?? "none"} aria-label={c ?? tr(e, "无")}
                onClick={() => ctl.run({ op: "tableCellBg", bg: c }, keep)}>
                {c ? <span style={{ background: `var(--p-swatch-${c})` }} /> : <span className="qb-none"><Icon name="editor/swatch-none" size={20} /></span>}
              </button>
            ))}
          </div>
          <Button variant="outline" size="xs" className="qb-table-reset" onClick={() => ctl.run({ op: "tableCellBg", bg: null }, keep)}>{tr(e, "恢复默认")}</Button>
        </PopoverContent>
      </Popover>
      {sep}
      <Menu modal={false}>
        <MenuTrigger asChild>
          <Button data-tb="align" className="qb-table-drop"><Icon name={`editor/align-${align === "justify" ? "left" : align}`} /><Icon name="chevron-down" size={14} /></Button>
        </MenuTrigger>
        <MenuContent>
          {(["left", "center", "right"] as const).map(a => (
            <MenuItem key={a} icon={<Icon name={`editor/align-${a}`} />} selected={align === a} onSelect={() => ctl.run({ op: "setAlign", align: a }, keep)}>
              {tr(e, a === "left" ? "左对齐" : a === "center" ? "居中对齐" : "右对齐")}
            </MenuItem>
          ))}
          <MenuSeparator />
          {([["top", "顶部对齐"], ["middle", "垂直居中"], ["bottom", "底部对齐"]] as const).map(([v, label]) => (
            <MenuItem key={v} icon={<Icon name={`editor/valign-${v}`} />} selected={(valign ?? "top") === v} onSelect={() => ctl.run({ op: "tableValign", valign: v }, keep)}>{tr(e, label)}</MenuItem>
          ))}
        </MenuContent>
      </Menu>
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
