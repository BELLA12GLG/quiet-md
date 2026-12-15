// src/table/geom.ts against crates/core/src/model.rs `Table` (widths_in, origin, expand) and table.rs's
// fill and drop rules, on the fixture's table. node --experimental-strip-types test/table.test.ts
import { canDrop, cellsIn, expand, fillRegion, fillTarget, mergedAt, origin, widthsIn, type TableKind } from "../src/table/geom.ts";

let failed = 0;
function eq(name: string, got: unknown, want: unknown) {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g !== w) { failed++; console.error(`✗ ${name}\n  got  ${g}\n  want ${w}`) }
}
const cell = (colspan = 1, rowspan = 1) => ({ blocks: [], bg: null, valign: null, colspan, rowspan });
// all-blocks.xml: rows 1–2 × columns 0–1 merged
const t: TableKind = { t: "table", colWidths: [120, 80, 100], headerRows: 1, headerCol: false, caption: null, nowrap: [false, true, false],
  rows: [[cell(), cell(), cell()], [cell(2, 2), cell(0, 0), cell()], [cell(0, 0), cell(0, 0), cell()], [cell(), cell(), cell()]] };

eq("sized widths stay", widthsIn([120, 80, 100], 700), [120, 80, 100]);
eq("an unsized table fills the column", widthsIn([100, 100, 100], 700), [233, 233, 234]);
eq("never under the default", widthsIn([100, 100, 100], 250), [100, 100, 100]);
eq("origin of a covered slot", origin(t, 2, 1), [1, 0]);
eq("expand over the merge", expand(t, { top: 0, bottom: 1, left: 1, right: 1 }), { top: 0, bottom: 2, left: 0, right: 1 });
eq("cells in", cellsIn(t, { top: 1, bottom: 2, left: 0, right: 1 }), [[1, 0]]);
eq("merged", mergedAt(t, { top: 1, bottom: 2, left: 0, right: 1 }), [1, 0]);
eq("not merged", mergedAt(t, { top: 0, bottom: 0, left: 0, right: 0 }), null);
eq("fill down first on a tie", fillTarget({ top: 0, bottom: 0, left: 2, right: 2 }, 2, 0), [2, 2]);
eq("fill left", fillTarget({ top: 0, bottom: 0, left: 2, right: 2 }, 1, 0), [0, 0]);
eq("over the range", fillTarget({ top: 0, bottom: 1, left: 0, right: 0 }, 1, 0), null);
eq("fill region", fillRegion({ top: 0, bottom: 0, left: 2, right: 2 }, [3, 2]), { top: 1, bottom: 3, left: 2, right: 2 });
eq("beside itself: no move", canDrop(t, false, 3, 3, 4), false);
eq("into a merge: no", canDrop(t, false, 3, 3, 2), false);
eq("above it: yes", canDrop(t, false, 3, 3, 1), true);
eq("columns into a merge: no", canDrop(t, true, 2, 2, 1), false);
eq("columns to the start", canDrop(t, true, 2, 2, 0), true);
console.log(failed ? `${failed} failed` : "table: all passed");
process.exit(failed ? 1 : 0);
