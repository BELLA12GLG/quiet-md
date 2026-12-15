// 表格 driven headless in the gallery (:5192): select cells, the menus, insert, merge, resize, move,
// fill; a screenshot of each state, desktop and phone, light and dark for the main ones. Also checks
// the engine's table after each op. usage: node test/table-shots.mjs <out dir>
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const out = process.argv[2] ?? "table-shots";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
let failed = 0;
const check = (name, ok, got) => { if (!ok) { failed++; console.error(`✗ ${name}`, got ?? "") } else console.log(`✓ ${name}`) };

async function open(theme, phone) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 800 }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => m.type() === "error" && errors.push(m.text()));
  await page.goto(`http://localhost:5192/?theme=${theme}&only=table`);
  await page.waitForSelector("[data-table]", { timeout: 15000 });
  await page.waitForTimeout(500);
  const T = async () => page.evaluate(() => { const h = window.__host; const id = h.session.roots().find(r => h.session.block(r).kind.t === "table"); return { id, k: h.session.block(id).kind, extra: h.session.extra?.() } });
  const shot = async (name, full) => {
    const box = await page.locator("[data-table]").boundingBox();
    const file = `${out}/${name}.png`;
    if (full || !box) await page.screenshot({ path: file });
    else await page.screenshot({ path: file, clip: { x: Math.max(box.x - 40, 0), y: Math.max(box.y - 90, 0), width: Math.min(box.width + 80, page.viewportSize().width - Math.max(box.x - 40, 0)), height: box.height + 150 } });
    console.log(file, errors.length ? "ERRORS: " + errors.splice(0).join(" | ") : "");
  };
  const center = async sel => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] };
  return { ctx, page, T, shot, center };
}

for (const theme of ["light", "dark"]) {
  const { ctx, page, T, shot, center } = await open(theme, false);
  const m = page.mouse;
  await shot(`d-${theme}-0-rest`);
  // hover: the bars come up
  await m.move(...await center(".qb-table-cell[data-r='3'][data-c='1']"));
  await page.waitForTimeout(200);
  await shot(`d-${theme}-1-hover`);
  // drag across cells: a range, and its toolbar
  const [ax, ay] = await center(".qb-table-cell[data-r='0'][data-c='0']");
  const [bx, by] = await center(".qb-table-cell[data-r='0'][data-c='1']");
  await m.move(ax, ay); await m.down(); await m.move((ax + bx) / 2, ay, { steps: 3 }); await m.move(bx, by, { steps: 5 }); await m.up();
  await page.waitForTimeout(250);
  let t = await T();
  check(`${theme}: drag selects a range`, JSON.stringify(t.extra?.cells?.cols) === "[0,1]" && JSON.stringify(t.extra?.cells?.rows) === "[0,0]", t.extra);
  await shot(`d-${theme}-2-range`, true);
  if (theme === "light") {
    // merge from the toolbar
    await page.click("[data-tb=merge]");
    await page.waitForTimeout(200);
    t = await T();
    check("merge: A spans two", t.k.rows[0][0].colspan === 2 && t.k.rows[0][1].colspan === 0, t.k.rows[0]);
    await shot(`d-${theme}-3-merged`, true);
    await page.click("[data-tb=split]");
    await page.waitForTimeout(200);
    t = await T();
    check("split: back to two", t.k.rows[0][0].colspan === 1 && t.k.rows[0][1].colspan === 1);
    // cell background panel
    await page.click("[data-tb=bg]");
    await page.waitForTimeout(250);
    await shot(`d-${theme}-4-bgpanel`, true);
    await page.click("[data-swatch=light-blue]");
    await page.waitForTimeout(200);
    t = await T();
    check("cell bg", t.k.rows[0][0].bg === "light-blue" && t.k.rows[0][1].bg === "light-blue", [t.k.rows[0][0].bg, t.k.rows[0][1].bg]);
    // align menu
    await page.click("[data-tb=align]");
    await page.waitForTimeout(250);
    await shot(`d-${theme}-5-align`, true);
    await page.getByRole("menuitem", { name: "垂直居中" }).click();
    await page.waitForTimeout(200);
    t = await T();
    check("valign middle", t.k.rows[0][0].valign === "middle", t.k.rows[0][0].valign);
    const spans0 = async () => page.evaluate(() => { const h = window.__host; const id = h.session.roots().find(r => h.session.block(r).kind.t === "table"); return h.session.block(h.session.block(id).kind.rows[0][0].blocks[0]).spans });
    await page.click("[data-tb=bold]");
    await page.waitForTimeout(200);
    check("bold on the selected cells", (await spans0()).every(x => x.marks.bold), await spans0());
    await shot(`d-${theme}-5b-bold`, true);
    await page.click("[data-tb=color]");
    await page.waitForTimeout(200);
    check("A: the last colours (yellow highlight)", (await spans0()).every(x => x.marks.bg === "light-yellow"), await spans0());
    await page.click("[data-tb=color-more]");
    await page.waitForTimeout(250);
    await shot(`d-${theme}-5c-colorpanel`, true);
    await page.click("[data-font=red]");
    await page.waitForTimeout(200);
    check("font colour red", (await spans0()).every(x => x.marks.color === "red"), await spans0());
    await page.keyboard.press("Escape");
    await page.click("[data-tb=turn]");
    await page.waitForTimeout(250);
    await shot(`d-${theme}-5d-turn`, true);
    await page.getByRole("menuitem", { name: "二级标题" }).click();
    await page.waitForTimeout(200);
    const k0 = await page.evaluate(() => { const h = window.__host; const id = h.session.roots().find(r => h.session.block(r).kind.t === "table"); return h.session.block(h.session.block(id).kind.rows[0][0].blocks[0]).kind });
    check("转换为 二级标题", k0.t === "heading" && k0.level === 2, k0);
    await shot(`d-${theme}-5e-turned`, true);
    await page.evaluate(() => window.__host.exec({ op: "undo" }));
    // (an undo from outside drops the cell selection, as the engine does: select A:B again)
    const [ax2, ay2] = await center(".qb-table-cell[data-r='0'][data-c='0']"), [bx2, by2] = await center(".qb-table-cell[data-r='0'][data-c='1']");
    await m.move(ax2, ay2); await m.down(); await m.move(bx2, by2, { steps: 5 }); await m.up();
    await page.waitForTimeout(200);
    await page.click("[data-tb=equation]");
    await page.waitForTimeout(200);
    const eq = await spans0();
    check("转为公式", eq.some(x => x.marks.inline?.t === "equation"), eq);
    await page.evaluate(() => { window.__host.exec({ op: "undo" }); window.__host.exec({ op: "undo" }); window.__host.exec({ op: "undo" }) });
  }
  // right-click a cell: the cell menu
  await page.click(".qb-table-cell[data-r='3'][data-c='2']", { button: "right" });
  await page.waitForTimeout(300);
  await shot(`d-${theme}-6-cellmenu`, true);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  // a row bar: whole row selected, the toolbar with 删除行; hovering it turns the row red
  await m.move(...await center(".qb-table-cell[data-r='3'][data-c='1']"));
  await page.locator("[data-bar=r3]").click({ position: { x: 5, y: 4 } });
  await page.waitForTimeout(250);
  t = await T();
  check(`${theme}: row bar selects the row`, JSON.stringify(t.extra?.cells?.rows) === "[3,3]" && JSON.stringify(t.extra?.cells?.cols) === "[0,2]", t.extra);
  await shot(`d-${theme}-7-rowbar`, true);
  await page.hover("[data-tb=delete]");
  await page.waitForTimeout(200);
  await shot(`d-${theme}-8-danger`, true);
  await page.keyboard.press("Escape");
  if (theme === "light") {
    // insert pin between rows 1 and 2… the boundary under row 0
    await m.move(...await center(".qb-table-cell[data-r='0'][data-c='0']"));
    await page.waitForTimeout(100);
    const z = await page.locator("[data-insert=r1]").boundingBox();
    await m.move(z.x + z.width / 2, z.y + z.height / 2);
    await page.waitForTimeout(250);
    await shot(`d-${theme}-9-insert-hover`);
    const rows0 = (await T()).k.rows.length;
    await m.down(); await m.up();
    await page.waitForTimeout(250);
    t = await T();
    check("insert row", t.k.rows.length === rows0 + 1, t.k.rows.length);
    await shot(`d-${theme}-10-inserted`);
    // column insert pin on the right edge
    const zc = await page.locator("[data-insert=c3]").boundingBox();
    await m.move(zc.x + zc.width / 2, zc.y + zc.height / 2);
    await page.waitForTimeout(250);
    await shot(`d-${theme}-11-colpin`);
    await m.down(); await m.up();
    await page.waitForTimeout(200);
    t = await T();
    check("insert column", t.k.colWidths.length === 4, t.k.colWidths);
    // resize column 0 by its border
    const rz = await page.locator("[data-resizer='0']").boundingBox();
    const w0 = t.k.colWidths[0];
    await m.move(rz.x + 7, rz.y + 30); await m.down(); await m.move(rz.x + 47, rz.y + 30, { steps: 6 });
    await page.waitForTimeout(150);
    await shot(`d-${theme}-12-resizing`);
    await m.up();
    await page.waitForTimeout(200);
    t = await T();
    check("resize column 0 by 40", Math.abs(t.k.colWidths[0] - (w0 + 40)) <= 1, [w0, t.k.colWidths[0]]);
    // move row 4 (格内待办) above row 1 by its grip
    await m.move(...await center(".qb-table-cell[data-r='4'][data-c='1']"));
    await page.waitForTimeout(100);
    await m.move(...await center("[data-bar=r4]"));
    await page.waitForTimeout(150);
    const g = await page.locator("[data-grip=r4]").boundingBox();
    const tgt = await page.locator("[data-bar=r1]").boundingBox();
    await m.move(g.x + g.width / 2, g.y + g.height / 2); await m.down();
    await m.move(g.x + g.width / 2, tgt.y + 2, { steps: 10 });
    await page.waitForTimeout(150);
    await shot(`d-${theme}-13-moving`);
    await m.up();
    await page.waitForTimeout(200);
    t = await T();
    const firstText = id => page.evaluate(i => window.__host.session.block(i).spans.map(s => s.text).join(""), id);
    check("move row: 格内待办 is row 1", (await firstText(t.k.rows[1][0].blocks[0])) === "格内待办", await firstText(t.k.rows[1][0].blocks[0]));
    // 填充柄: select a cell, drag its corner down two rows
    // a 1 in row 2's new cell, then that cell selected by a press in its left padding
    await page.evaluate(() => { const h = window.__host; const id = h.session.roots().find(r => h.session.block(r).kind.t === "table"); const b = h.session.block(id).kind.rows[2][3].blocks[0]; h.exec({ op: "replaceInBlock", block: b, from: 0, to: 0, text: "1" }) });
    await page.locator(".qb-table-cell[data-r='2'][data-c='3']").click({ position: { x: 3, y: 10 } });
    await page.waitForTimeout(200);
    const k = await page.locator("[data-knob]").boundingBox();
    const r5 = await page.locator("[data-bar=r4]").boundingBox();
    await m.move(k.x + 4, k.y + 4); await m.down(); await m.move(k.x + 4, r5.y + r5.height / 2, { steps: 8 });
    await page.waitForTimeout(150);
    await shot(`d-${theme}-14-filling`);
    await m.up();
    await page.waitForTimeout(250);
    t = await T();
    check("fill extends the selection to row 4", JSON.stringify(t.extra?.cells?.rows) === "[2,4]", t.extra);
    check("fill series 1, 2, 3", (await firstText(t.k.rows[4][3].blocks[0])) === "3", await firstText(t.k.rows[4][3].blocks[0]));
    await shot(`d-${theme}-15-filled`);
    await page.click("[data-fillopts]");
    await page.waitForTimeout(250);
    await shot(`d-${theme}-15b-fillopts`, true);
    await page.getByRole("menuitem", { name: "复制单元格" }).click();
    await page.waitForTimeout(250);
    t = await T();
    check("填充选项 › 复制单元格: 1, 1, 1", (await firstText(t.k.rows[4][3].blocks[0])) === "1", await firstText(t.k.rows[4][3].blocks[0]));
    // the corner: the table menu
    await page.click("[data-corner]");
    await page.waitForTimeout(250);
    await shot(`d-${theme}-16-tablemenu`, true);
    await page.getByRole("menuitem", { name: "标题列" }).click();
    await page.waitForTimeout(200);
    t = await T();
    check("header column on", t.k.headerCol === true);
    await page.keyboard.press("Escape");
    // 表格菜单 › 编辑标题: the 表注 field, typed in, Enter
    await page.click("[data-corner]");
    await page.waitForTimeout(250);
    await page.click("[data-menu=caption]");
    await page.waitForTimeout(250);
    await page.fill("[data-caption]", "新表注 $a+b$");
    await shot(`d-${theme}-16b-caption-edit`);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    t = await T();
    check("表注 set through setBlock", t.k.caption === "新表注 $a+b$" && t.k.rows.length === 5, [t.k.caption, t.k.rows.length]);
    await shot(`d-${theme}-16c-caption`);
    await page.mouse.click(5, 5);
    await page.waitForTimeout(200);
    await shot(`d-${theme}-17-after`);
    // a nowrap column through the cell menu
    await page.click(".qb-table-cell[data-r='2'][data-c='0']", { button: "right" });
    await page.getByRole("menuitem", { name: "自动换行" }).click();
    await page.waitForTimeout(200);
    t = await T();
    check("自动换行 off for column 0", Array.isArray(t.k.nowrap) && t.k.nowrap[0] === true, t.k.nowrap);
    await page.keyboard.press("Escape");
  }
  await ctx.close();
}

// Phone: scroll sideways, tap a bar, the toolbar.
for (const theme of ["light", "dark"]) {
  const { ctx, page, T, shot } = await open(theme, true);
  // widen it so it scrolls: a column of 400
  await page.evaluate(() => { const h = window.__host; const id = h.session.roots().find(r => h.session.block(r).kind.t === "table"); h.exec({ op: "tableWidth", table: id, col: 2, width: 300, avail: 358 }) });
  await page.waitForTimeout(200);
  await page.locator(".qb-table-cell[data-r='3'][data-c='0']").tap();
  await page.waitForTimeout(200);
  await shot(`p-${theme}-0-active`, true);
  await page.locator("[data-bar=c1]").tap();
  await page.waitForTimeout(300);
  const t = await T();
  check(`phone ${theme}: tap on column bar selects it`, JSON.stringify(t.extra?.cells?.cols) === "[1,1]", t.extra);
  await shot(`p-${theme}-1-colbar`, true);
  await page.locator(".qb-table-scroll").evaluate(e => { e.scrollLeft = 200 });
  await page.waitForTimeout(200);
  await shot(`p-${theme}-2-scrolled`, true);
  await ctx.close();
}
await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
