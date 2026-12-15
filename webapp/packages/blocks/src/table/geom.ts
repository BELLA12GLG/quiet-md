// The grid arithmetic of crates/core/src/model.rs `Table` the view needs between ops (widths_in,
// origin, expand) and src/editor/table.rs's drop rule for moving lines. Pure: tested by test/table.test.ts.

export interface Cell { blocks: number[]; bg: string | null; valign: string | null; colspan: number; rowspan: number }
export interface TableKind { t: "table"; colWidths: number[]; headerRows: number; headerCol: boolean; caption: string | null; nowrap: boolean[] | boolean; rows: Cell[][] }
/** Rows `top..=bottom`, columns `left..=right`. */
export interface Range { top: number; bottom: number; left: number; right: number }

/** `Table::DEFAULT_WIDTH` / `MIN_WIDTH` (crates/core/src/model.rs:460-461). */
export const DEFAULT_WIDTH = 100, MIN_WIDTH = 50;

// ---- The table's geometry with no theme token. (Those with one are read from CSS: --table-bar,
// --table-cell-edge, --table-sticky-top, --doc-cell-px/-pt/-pb.)
/** The reach left of the text column for the bars and the row pins, and right for the last column's
 *  pin (src/editor/table.rs:1065 `(bl.max(26.), br.max(12.))`). */
export const REACH = 26, REACH_R = 12;
/** Longer tables draw only the rows near the page (src/editor/table_rows.rs:12 `LONG`). */
export const LONG = 100;
/** How far beyond the page rows are still drawn: the web's own (the desktop draws a page's height
 *  past it, src/editor/table.rs:715). */
export const OVERSCAN = 800;
/** A row not measured yet: one line, 22 + the Feishu padding 8 + 9 + its 1px line. */
export const ROW_GUESS = 40;
/** The toolbar: 15 over the selection, 22 over the table when the selection starts at its first row,
 *  15 under it when there is no room (src/editor/overlays.rs:1917-1918), 12 from the window's sides. */
export const TOOLBAR_GAP = 15, TOOLBAR_GAP_TOP = 22, TOOLBAR_MARGIN = 12;
/** 表注: 13 / 20, light (src/editor/caption.rs:250), 6 above the table (src/editor/table.rs:1107). */
export const CAPTION = { size: 13, lineHeight: 20, weight: 300, gap: 6 } as const;

/** The `--doc-bg-*` a cell colour is painted with: the strong hues are stored bare and painted as
 *  their `medium-` tint (`bg_canon`, crates/core/src/palette.rs:129). */
export const docBg = (name: string) => `var(--doc-bg-${/^(red|orange|yellow|green|blue|purple)$/.test(name) ? "medium-" + name : name})`;

/** `Table::widths_in`: a table nobody has sized (every column at the default) shares the text column
 *  in whole points, the last taking what is left, never under the default; any other keeps its own. */
export function widthsIn(w: number[], avail: number): number[] {
  const n = w.length;
  const fits = n > 0 && w.every(x => x === DEFAULT_WIDTH);
  if (!fits || Math.floor(avail) <= n * DEFAULT_WIDTH) return w.slice();
  const each = Math.floor(avail / n);
  const out = Array(n).fill(each);
  out[n - 1] = Math.floor(avail) - each * (n - 1);
  return out;
}

/** `Table::nowrap(c)`; the engine sends one per column, empty when all wrap. */
export const nowrapAt = (t: TableKind, c: number) => Array.isArray(t.nowrap) ? t.nowrap[c] === true : false;

/** `Table::origin`: the visible cell whose span covers slot (r, c). */
export function origin(t: TableKind, r: number, c: number): [number, number] {
  for (let or = r; or >= 0; or--)
    for (let oc = c; oc >= 0; oc--) {
      const cell = t.rows[or]?.[oc];
      if (cell && cell.colspan > 0 && or + cell.rowspan > r && oc + cell.colspan > c) return [or, oc];
    }
  return [r, c];
}

export const span = (a: [number, number], b: [number, number]): Range =>
  ({ top: Math.min(a[0], b[0]), bottom: Math.max(a[0], b[0]), left: Math.min(a[1], b[1]), right: Math.max(a[1], b[1]) });
export const contains = (g: Range, r: number, c: number) => r >= g.top && r <= g.bottom && c >= g.left && c <= g.right;

/** `Table::expand`: grown till no merged cell sticks out of it. */
export function expand(t: TableKind, r: Range): Range {
  for (;;) {
    const g = { ...r };
    for (let row = r.top; row <= r.bottom; row++)
      for (let col = r.left; col <= r.right; col++) {
        const [or, oc] = origin(t, row, col);
        const cell = t.rows[or]![oc]!;
        g.top = Math.min(g.top, or); g.left = Math.min(g.left, oc);
        g.bottom = Math.max(g.bottom, or + Math.max(cell.rowspan, 1) - 1);
        g.right = Math.max(g.right, oc + Math.max(cell.colspan, 1) - 1);
      }
    if (g.top === r.top && g.bottom === r.bottom && g.left === r.left && g.right === r.right) return r;
    r = g;
  }
}

/** Visible cells (origins) inside `g`. */
export function cellsIn(t: TableKind, g: Range): [number, number][] {
  const out: [number, number][] = [];
  t.rows.forEach((row, r) => row.forEach((cell, c) => { if (cell.colspan > 0 && contains(g, r, c)) out.push([r, c]) }));
  return out;
}

/** The one merged cell `g` is, for 拆分单元格 (`Core::merged_selected`). */
export function mergedAt(t: TableKind, g: Range): [number, number] | null {
  const cs = cellsIn(t, g);
  if (cs.length !== 1) return null;
  const [r, c] = cs[0]!, cell = t.rows[r]![c]!;
  return cell.colspan > 1 || cell.rowspan > 1 ? [r, c] : null;
}

/** Where a 填充柄 drag to slot (r, c) fills to (`fill_target`): the axis the pointer went further out
 *  along, rows first on a tie, the range's far edge kept on the other; null over the range. */
export function fillTarget(g: Range, r: number, c: number): [number, number] | null {
  const dr = r > g.bottom ? r - g.bottom : Math.max(g.top - r, 0);
  const dc = c > g.right ? c - g.right : Math.max(g.left - c, 0);
  if (!dr && !dc) return null;
  return dr >= dc ? [r, g.right] : [g.bottom, c];
}

/** The cells such a drag writes, beside `g` (`fill_region`). */
export function fillRegion(g: Range, to: [number, number]): Range | null {
  const [r, c] = to;
  if (r > g.bottom) return { ...g, top: g.bottom + 1, bottom: r };
  if (r < g.top) return { ...g, top: r, bottom: g.top - 1 };
  if (c > g.right) return { ...g, left: g.right + 1, right: c };
  if (c < g.left) return { ...g, left: c, right: g.left - 1 };
  return null;
}

/** Lines `a..=b` dropped at boundary `to`: false when that is beside them or splits a merged cell
 *  (`table_drop_at`'s `stays` and `checkCanDrop`). */
export function canDrop(t: TableKind, cols: boolean, a: number, b: number, to: number): boolean {
  if (to >= a && to <= b + 1) return false;
  const n = cols ? t.colWidths.length : t.rows.length;
  if (to <= 0 || to >= n) return true;
  const across = cols ? t.rows.length : t.colWidths.length;
  for (let k = 0; k < across; k++) if (cols ? origin(t, k, to)[1] !== to : origin(t, to, k)[0] !== to) return false;
  return true;
}
