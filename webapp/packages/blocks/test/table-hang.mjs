// Where the table's floating pieces go (useHang, floating-ui): the toolbar over selected cells and the
// 填充选项 button, with the table at the window's top and bottom (and on a phone its right), desktop and
// phone, light and dark. Each stays inside the window and never covers the cells it is for.
// usage: node test/table-hang.mjs [shots dir]   (the gallery on :5192: npm run gallery -- --port 5192)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
let failed = 0;
const check = (name, ok, got) => { if (!ok) { failed++; console.error(`✗ ${name}`, got ?? "") } else console.log(`✓ ${name}`) };
const inside = (r, vw, vh, pad = 7.5) => r.left >= pad && r.top >= pad && r.right <= vw - pad && r.bottom <= vh - pad;
const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
const str = r => r ? `[${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.right)},${Math.round(r.bottom)}]` : "none";

for (const phone of [false, true]) for (const theme of ["light", "dark"]) {
  const [w, h] = phone ? [390, 844] : [1440, 900];
  const tag = `${w}-${theme}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  const page = await ctx.newPage();
  page.on("pageerror", e => { failed++; console.error("pageerror", String(e)) });
  await page.goto(`http://localhost:5192/?theme=${theme}&only=table`);
  await page.waitForSelector("[data-table]", { timeout: 15000 });
  // room above and below the table, to bring it to either edge
  await page.evaluate(() => { document.body.style.paddingTop = "1500px"; document.body.style.paddingBottom = "1500px" });
  await page.waitForTimeout(300);
  const m = page.mouse;
  const box = sel => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }, sel);
  const cell = (r, c) => `.qb-table-cell[data-r='${r}'][data-c='${c}']`;
  const center = async sel => { const b = await box(sel); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2] };
  // the table's top (or bottom) at y
  const place = async (y, bottom) => { for (let i = 0; i < 4; i++) { await page.evaluate(([y, bottom]) => { const r = document.querySelector("[data-table]").getBoundingClientRect(); scrollBy(0, (bottom ? r.bottom : r.top) - y) }, [y, bottom]); await page.waitForTimeout(80) } };
  const shot = async name => { if (out) await page.screenshot({ path: `${out}/editor-${name}-${tag}.png` }) };
  const clear = async () => { await page.keyboard.press("Escape"); await m.click(w / 2, 4); await page.waitForTimeout(150) };
  const rows = await page.evaluate(() => { const h = window.__host; const id = h.session.roots().find(r => h.session.block(r).kind.t === "table"); return h.session.block(id).kind.rows.length });

  // the toolbar: cells of the first row with the table at the top (no room above: below them), of the
  // last row with it at the bottom (above them)
  for (const [name, r, y, bottom] of [["table-toolbar-top", 0, 12, false], ["table-toolbar-bottom", rows - 1, h - 12, true]]) {
    await place(y, bottom);
    const [ax, ay] = await center(cell(r, 0)), [bx, by] = await center(cell(r, 1));
    await m.move(ax, ay); await m.down(); await m.move((ax + bx) / 2, ay, { steps: 3 }); await m.move(bx, by, { steps: 5 }); await m.up();
    await page.waitForTimeout(300);
    const bar = await box(".qb-table-toolbar"), cells = [await box(cell(r, 0)), await box(cell(r, 1))];
    check(`${tag} ${name}: toolbar ${str(bar)} inside, clear of the cells ${cells.map(str).join(" ")}`, bar && inside(bar, w, h) && cells.every(c => !overlap(bar, c)));
    await shot(name);
    await clear();
  }

  // 填充选项: fill down from a cell of the last column, the table at the bottom (and on a phone the
  // column at the window's right): the button stays inside, off the cells
  await place(h - 12, true);
  const c = await page.evaluate(() => { const h = window.__host; const id = h.session.roots().find(r => h.session.block(r).kind.t === "table"); return h.session.block(id).kind.rows[0].length - 1 });
  const r0 = rows - 3;
  if (phone) await page.evaluate(sel => { const e = document.querySelector(sel); const sc = e.closest("[data-table]")?.querySelector(".qb-table-scroll") ?? e.parentElement; let p = e.parentElement; while (p && !(p.scrollWidth > p.clientWidth + 1)) p = p.parentElement; if (p) p.scrollLeft = p.scrollWidth }, cell(r0, c));
  await page.waitForTimeout(150);
  await page.evaluate(([r0, c]) => { const h = window.__host; const id = h.session.roots().find(r => h.session.block(r).kind.t === "table"); const b = h.session.block(id).kind.rows[r0][c].blocks[0]; h.exec({ op: "replaceInBlock", block: b, from: 0, to: 0, text: "1" }) }, [r0, c]);
  await page.locator(cell(r0, c)).click({ position: { x: 3, y: 10 } });
  await page.waitForTimeout(200);
  const k = await box("[data-knob]"), last = await box(cell(rows - 1, c));
  if (!k || !last) { check(`${tag} fill: the knob`, false, str(k)); await ctx.close(); continue }
  await m.move(k.left + 4, k.top + 4); await m.down(); await m.move(k.left + 4, (last.top + last.bottom) / 2, { steps: 8 }); await m.up();
  await page.waitForTimeout(300);
  const btn = await box(".qb-table-fillopts"), cells = await page.evaluate(([r0, n, c]) => Array.from({ length: n - r0 }, (_, i) => { const r = document.querySelector(`.qb-table-cell[data-r='${r0 + i}'][data-c='${c}']`).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }), [r0, rows, c]);
  check(`${tag} table-fill: button ${str(btn)} inside, clear of the filled cells`, btn && inside(btn, w, h) && cells.every(x => !overlap(btn, x)));
  await shot("table-fill");
  await page.click("[data-fillopts]"); await page.waitForTimeout(250);
  const menu = await box("[role=menu]");
  check(`${tag} table-fill menu ${str(menu)} inside, clear of its button`, menu && inside(menu, w, h) && !overlap(menu, btn));
  await shot("table-fill-menu");
  await ctx.close();
}
await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
