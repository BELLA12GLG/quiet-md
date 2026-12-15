// 表格 (BlockKind::Table): table.tsx draws it; toolbar.tsx and menus.tsx act on its cells.
import type { Registry } from "../host";
import { Table } from "./table";

export { TableMenuItems } from "./menus";

export function register(r: Registry) {
  r.registerBlock("table", Table);
}
