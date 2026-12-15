// The table's menus. The cell menu is src/editor/ctxmenu.rs `CtxKind::Cell`: right-click (or a long
// press) on a cell, its wording and order. The table menu is the handle menu's table part
// (overlays.rs `table_block_menu`: 标题行 / 标题列 switches, 均分列宽); the editor's block handle owns
// that menu, so `TableMenuItems` is exported for it, and the grid's corner opens the same items.
import { useRef, useState, type ReactNode } from "react";
import { tr } from "../host";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../ui";
import { Icon } from "../ui/icon";
import { cellsIn, contains, nowrapAt } from "./geom";
import type { TableCtl } from "./table";

const Switch = ({ on }: { on: boolean }) => <span className="qb-table-switch" data-on={on || undefined}><span /></span>;

/** Right-click on a cell: insert rows and columns round it, 自动换行, merge / split, 清空内容, delete. */
export function CellMenu({ ctl, children, off }: { ctl: TableCtl; children: ReactNode; /** Read-only: no menu, the browser's own. */ off?: boolean }) {
  if (off) return <>{children}</>;
  return <CellMenuOn ctl={ctl}>{children}</CellMenuOn>;
}
function CellMenuOn({ ctl, children }: { ctl: TableCtl; children: ReactNode }) {
  const [at, setAt] = useState<[number, number] | null>(null);
  const atRef = useRef(at);
  const { t, editor: e, id, range } = ctl;
  const pick = (ev: React.MouseEvent) => {
    const el = (ev.target as Element).closest?.("[data-r]") as HTMLElement | null;
    const v: [number, number] | null = el ? [+el.dataset.r!, +el.dataset.c!] : null;
    atRef.current = v; setAt(v);
    if (!v) ev.preventDefault();
  };
  const cell = at ? t.rows[at[0]]?.[at[1]] : null;
  const [row, col] = at ?? [0, 0];
  // 合并 needs the selection the user made, with this cell in it; right-clicking leaves it alone.
  const merge = !!range && !!at && contains(range, row, col) && cellsIn(t, range).length >= 2;
  const split = !!cell && (cell.colspan > 1 || cell.rowspan > 1);
  // 自动换行: this column's, or every selected column's when it is among them.
  const cols: [number, number] = range && at && col >= range.left && col <= range.right ? [range.left, range.right + 1] : [col, col + 1];
  const wraps = !nowrapAt(t, col);
  const one = (k: "range" | "rows" | "cols") => ({ anchor: [k === "cols" ? 0 : row, k === "rows" ? 0 : col] as [number, number], head: [k === "cols" ? 0 : row, k === "rows" ? 0 : col] as [number, number], kind: k });
  return (
    <ContextMenu onOpenChange={o => { if (!o) setAt(null) }}>
      <ContextMenuTrigger asChild onContextMenu={pick}>{children}</ContextMenuTrigger>
      {at && (
        <ContextMenuContent>
          <ContextMenuItem icon={<Icon name="editor/row-insert-above" />} onSelect={() => ctl.run({ op: "tableInsert", table: id, cols: false, at: row })}>{tr(e, "上方插入行")}</ContextMenuItem>
          <ContextMenuItem icon={<Icon name="editor/row-insert-below" />} onSelect={() => ctl.run({ op: "tableInsert", table: id, cols: false, at: row + 1 })}>{tr(e, "下方插入行")}</ContextMenuItem>
          <ContextMenuItem icon={<Icon name="editor/col-insert-left" />} onSelect={() => ctl.run({ op: "tableInsert", table: id, cols: true, at: col })}>{tr(e, "左侧插入列")}</ContextMenuItem>
          <ContextMenuItem icon={<Icon name="editor/col-insert-right" />} onSelect={() => ctl.run({ op: "tableInsert", table: id, cols: true, at: col + 1 })}>{tr(e, "右侧插入列")}</ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem icon={<Icon name="editor/wrap-text" />} onSelect={ev => { ev.preventDefault(); ctl.run({ op: "tableNowrap", table: id, cols, nowrap: wraps }) }}>
            {tr(e, "自动换行")}<Switch on={wraps} />
          </ContextMenuItem>
          <ContextMenuSeparator />
          {merge && <ContextMenuItem icon={<Icon name="editor/merge-cells" />} onSelect={() => ctl.run({ op: "tableMerge" })}>{tr(e, "合并单元格")}</ContextMenuItem>}
          {split && <ContextMenuItem icon={<Icon name="editor/split-cells" />} onSelect={() => { ctl.select(one("range")); ctl.run({ op: "tableUnmerge" }) }}>{tr(e, "拆分单元格")}</ContextMenuItem>}
          <ContextMenuItem icon={<Icon name="editor/minus" />} onSelect={() => {
            // The engine moves the selection into the cell it clears: the one before comes back.
            const before = ctl.sel;
            ctl.select(one("range")); ctl.run({ op: "tableClear" });
            if (before) ctl.select(before);
          }}>{tr(e, "清空内容")}</ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem destructive icon={<Icon name="editor/trash-2" />} onSelect={() => { ctl.select(one("rows")); ctl.run({ op: "tableDelete" }) }}>{tr(e, "删除行")}</ContextMenuItem>
          <ContextMenuItem destructive icon={<Icon name="editor/trash-2" />} onSelect={() => { ctl.select(one("cols")); ctl.run({ op: "tableDelete" }) }}>{tr(e, "删除列")}</ContextMenuItem>
          <ContextMenuItem destructive icon={<Icon name="editor/trash-2" />} onSelect={() => ctl.editor.exec({ op: "deleteBlock", block: id })}>{tr(e, "删除表格")}</ContextMenuItem>
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}

/** Asks a table (event detail: its id) to open its 表注 field. */
export const CAPTION_EVENT = "quiet:table-caption";

/** The table part of the block handle's menu (`table_block_menu`), for the editor's handle menu. */
export function TableMenuItems({ ctl }: { ctl: Pick<TableCtl, "id" | "t" | "editor" | "run"> }) {
  const { id, t, editor: e } = ctl;
  return (
    <>
      <MenuItem icon={<Icon name="editor/header-row" />} onSelect={ev => { ev.preventDefault(); ctl.run({ op: "tableHeaderRow", table: id }) }}>{tr(e, "标题行")}<Switch on={t.headerRows > 0} /></MenuItem>
      <MenuItem icon={<Icon name="editor/header-col" />} onSelect={ev => { ev.preventDefault(); ctl.run({ op: "tableHeaderCol", table: id }) }}>{tr(e, "标题列")}<Switch on={t.headerCol} /></MenuItem>
      <MenuItem icon={<Icon name="editor/distribute-cols" />} onSelect={() => ctl.run({ op: "tableDistribute", table: id })}>{tr(e, "均分列宽")}</MenuItem>
      <MenuItem icon={<Icon name="editor/caption" />} data-menu="caption" onSelect={() => setTimeout(() => dispatchEvent(new CustomEvent(CAPTION_EVENT, { detail: id })))}>{tr(e, t.caption?.trim() ? "编辑标题" : "添加标题")}</MenuItem>
    </>
  );
}

/** The grid's corner, where the bars meet: the table menu, hung off it. */
export function TableCorner({ ctl }: { ctl: TableCtl }) {
  const e = ctl.editor;
  return (
    <Menu modal={false}>
      <MenuTrigger asChild>
        <button type="button" className="qb-table-corner" aria-label={tr(e, "表格")} data-corner onPointerDown={ev => ev.stopPropagation()} />
      </MenuTrigger>
      <MenuContent>
        <TableMenuItems ctl={ctl} />
        <MenuSeparator />
        <MenuItem destructive icon={<Icon name="editor/trash-2" />} onSelect={() => e.exec({ op: "deleteBlock", block: ctl.id })}>{tr(e, "删除")}</MenuItem>
      </MenuContent>
    </Menu>
  );
}
