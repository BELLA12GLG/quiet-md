// A 500-row table in the gallery (:5192): only the rows near the page are drawn, the header row stays
// pinned while the page scrolls (and follows the table's own horizontal scroll), merged cells and the
// cell selection survive rows coming and going. usage: node test/table-long.mjs <out dir>
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const out = process.argv[2] ?? "table-long";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
let failed = 0;
const check = (name, ok, got) => { if (!ok) { failed++; console.error(`✗ ${name}`, got ?? "") } else console.log(`✓ ${name}`) };
const ROWS = 500;

for (const phone of [false, true]) for (const theme of ["light", "dark"]) {
  const tag = `${phone ? "phone" : "desktop"} ${theme}`;
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1200, height: 800 }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(`http://localhost:5192/?theme=${theme}&only=table`);
  await page.waitForSelector("[data-table]", { timeout: 15000 });
  await page.waitForTimeout(400);
  // Grow the gallery's table to 500 rows, each numbered in its first column, a merge at 250–252.
  const t0 = Date.now();
  await page.evaluate(n => {
    const h = window.__host, s = h.session;
    const id = s.roots().find(r => s.block(r).kind.t === "table");
    let k = s.block(id).kind;
    while (k.rows.length < n) { h.exec({ op: "tableInsert", table: id, cols: false, at: k.rows.length }); k = s.block(id).kind }
    for (let r = 5; r < n; r++) h.exec({ op: "replaceInBlock", block: k.rows[r][0].blocks[0], from: 0, to: 0, text: `行 ${r}` });
    h.exec({ op: "select", selection: s.selection(), extra: { cells: { table: id, rows: [250, 252], cols: [1, 1], kind: "range" } } });
    h.exec({ op: "tableMerge" });
    h.exec({ op: "select", selection: s.selection() });
  }, ROWS);
  await page.waitForTimeout(600);
  const info = () => page.evaluate(() => {
    const cells = [...document.querySelectorAll("[data-table] .qb-table-cell")];
    const rows = [...new Set(cells.map(c => +c.dataset.r))].sort((a, b) => a - b);
    const head = document.querySelector(".qb-table-cell[data-r='0'][data-c='1']")?.getBoundingClientRect();
    const h = window.__host, id = h.session.roots().find(r => h.session.block(r).kind.t === "table");
    return { cells: cells.length, rows, headTop: head?.top, headLeft: head?.left, page: document.documentElement.scrollHeight, extra: h.session.extra?.(), n: h.session.block(id).kind.rows.length };
  });
  let i = await info();
  check(`${tag}: 500 rows, built in ${Date.now() - t0} ms`, i.n === ROWS, i.n);
  check(`${tag}: only the rows near the page drawn`, i.rows.length < 120 && i.rows.includes(0), [i.rows.length, i.rows.slice(0, 3), i.rows.slice(-3)]);
  const page0 = i.page;
  await page.screenshot({ path: `${out}/${phone ? "p" : "d"}-${theme}-0-top.png` });

  // Scroll to row 250: it and its neighbours drawn, the header pinned 26 under the top.
  const y250 = await page.evaluate(() => document.querySelector("[data-bar=r250]").getBoundingClientRect().top + scrollY - 300);
  await page.evaluate(y => scrollTo(0, y), y250);
  await page.waitForTimeout(400);
  i = await info();
  check(`${tag}: rows near 250 drawn`, i.rows.includes(250) && i.rows.includes(240) && !i.rows.includes(60), [i.rows.length, i.rows.slice(1, 4), i.rows.slice(-3)]);
  check(`${tag}: header pinned 26 under the top`, Math.abs(i.headTop - 26) < 1.5, i.headTop);
  const merged = await page.evaluate(() => {
    const c = document.querySelector(".qb-table-cell[data-r='250'][data-c='1']")?.getBoundingClientRect();
    const a = document.querySelector("[data-bar=r250]").getBoundingClientRect(), b = document.querySelector("[data-bar=r252]").getBoundingClientRect();
    return c && { h: c.height, want: b.bottom - a.top };
  });
  check(`${tag}: merged cell 250–252 whole`, merged && Math.abs(merged.h - merged.want) < 1.5, merged);
  check(`${tag}: page height kept (±3%)`, Math.abs(i.page - page0) / page0 < 0.03, [page0, i.page]);
  await page.screenshot({ path: `${out}/${phone ? "p" : "d"}-${theme}-1-pinned.png` });

  if (!phone) {
    // A drag across cells under the pinned header, then far away and back: the selection is the engine's.
    const at = async (r, c) => { const b = await page.locator(`.qb-table-cell[data-r='${r}'][data-c='${c}']`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] };
    const m = page.mouse;
    await m.move(...await at(247, 0)); await m.down(); await m.move(...await at(253, 2), { steps: 6 }); await m.up();
    await page.waitForTimeout(300);
    i = await info();
    const c = i.extra?.cells;
    if (!c) console.log(JSON.stringify(i.extra), await page.evaluate(() => [document.elementFromPoint(300, 300)?.className, scrollY]));
    check(`${tag}: drag selects 247–253 (merge kept whole)`, c && Math.min(...c.rows) === 247 && Math.max(...c.rows) === 253, c);
    await page.screenshot({ path: `${out}/d-${theme}-2-selected.png` });
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    await page.evaluate(y => scrollTo(0, y), y250);
    await page.waitForTimeout(300);
    i = await info();
    check(`${tag}: selection still there after scrolling away`, i.extra?.cells && Math.max(...i.extra.cells.rows) === 253 && (await page.locator(".qb-table-selbg").count()) > 5, i.extra);
    // Shift-click far below: 247..480, only the ends drawn.
    await page.evaluate(() => document.querySelector("[data-bar=r480]").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    const [x, y] = await at(480, 1);
    await page.keyboard.down("Shift"); await m.click(x, y); await page.keyboard.up("Shift");
    await page.waitForTimeout(300);
    i = await info();
    check(`${tag}: shift-click extends to 480`, i.extra?.cells && Math.max(...i.extra.cells.rows) === 480, i.extra);
    check(`${tag}: still only some rows drawn`, i.rows.length < 200, i.rows.length);
    await page.screenshot({ path: `${out}/d-${theme}-3-farsel.png` });
    // The host's offset.
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.documentElement.style.setProperty("--qb-sticky-top", "50px"));
    await page.evaluate(y => scrollTo(0, y + 1), y250);
    await page.waitForTimeout(300);
    i = await info();
    check(`${tag}: --qb-sticky-top 50 → header at 76`, Math.abs(i.headTop - 76) < 1.5, i.headTop);
    await page.evaluate(() => document.documentElement.style.removeProperty("--qb-sticky-top"));
  } else {
    // The table scrolled sideways: the pinned header goes with its column.
    await page.evaluate(() => { const s = document.querySelector(".qb-table-scroll"); s.scrollLeft = 120 });
    await page.waitForTimeout(300);
    const xs = await page.evaluate(() => [document.querySelector(".qb-table-cell[data-r='0'][data-c='2']").getBoundingClientRect().left, document.querySelector(".qb-table-cell[data-r='251'][data-c='2']")?.getBoundingClientRect().left ?? document.querySelector("[data-bar=c2]").getBoundingClientRect().left]);
    check(`${tag}: header follows the horizontal scroll`, Math.abs(xs[0] - xs[1]) < 1, xs);
    await page.screenshot({ path: `${out}/p-${theme}-2-sideways.png` });
    // A tap on a cell under the pinned header selects nothing odd.
  }
  // Back past the table's end: the header goes away with it.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const end = await page.evaluate(() => { const g = document.querySelector(".qb-table-grid").getBoundingClientRect(), h = document.querySelector(".qb-table-cell[data-r='0'][data-c='0']").getBoundingClientRect(); return [h.bottom, g.bottom] });
  check(`${tag}: header stops at the table's end`, end[0] <= end[1] + 0.5, end);
  check(`${tag}: no page errors`, errors.length === 0, errors);
  await ctx.close();
}
await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
