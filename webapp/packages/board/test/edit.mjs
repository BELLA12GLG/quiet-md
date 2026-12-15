// Edit and save end to end: open the boards guide's board, draw a rectangle (mouse on a desktop
// viewport, a finger on a phone one), close it, check the document's board block holds one more
// rectangle, open again and see it there. node test/edit.mjs [url]
import { chromium } from "playwright";
const base = process.argv[2] ?? "http://localhost:5297/";
const b = await chromium.launch();
let bad = 0;
const ok = (what, cond) => { console.log(`${cond ? "✓" : "✗"} ${what}`); if (!cond) bad++ };
const rects = async p => p.evaluate(() => (window.__q.serialize().match(/\\?"type\\?":\\?"rectangle\\?"/g) ?? []).length);

for (const phone of [false, true]) {
  const name = phone ? "phone" : "desktop";
  const p = await b.newPage(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : { viewport: { width: 1440, height: 900 } });
  p.on("pageerror", e => console.log("[pageerror]", e.message));
  await p.goto(base + "?doc=boards");
  await p.waitForFunction(() => window.__q, null, { timeout: 15000 });
  await p.waitForTimeout(1500);
  const before = await rects(p);
  const block = p.locator(".qb-block").first();
  await block.scrollIntoViewIfNeeded();
  await block.dblclick();
  await p.waitForSelector(".qb-excalidraw .excalidraw-canvas-wrapper, .qb-excalidraw canvas.interactive", { timeout: 20000 });
  await p.waitForTimeout(1500);
  if (phone) ok(`${name}: Excalidraw's phone layout`, await p.locator(".excalidraw.excalidraw--mobile, .excalidraw .App-bottom-bar, .excalidraw .mobile-misc-tools-container").count() > 0);
  await p.locator('[data-testid="toolbar-rectangle"]').first().click();
  const box = await p.locator(".qb-excalidraw canvas.interactive").boundingBox();
  const x = box.x + box.width * 0.2, y = box.y + box.height * 0.65;
  if (phone) {
    const cdp = await p.context().newCDPSession(p);
    const t = (type, px, py) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: px, y: py }] });
    await t("touchStart", x, y);
    for (let i = 1; i <= 8; i++) await t("touchMove", x + i * 10, y + i * 6);
    await t("touchEnd");
  } else {
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 60, y + 40, { steps: 6 }); await p.mouse.move(x + 100, y + 60, { steps: 6 }); await p.mouse.up();
  }
  await p.waitForTimeout(300);
  await p.locator(".qb-back").click();
  await p.waitForTimeout(800);
  const after = await rects(p);
  ok(`${name}: the drawn rectangle is in the document (${before} → ${after})`, after === before + 1);
  await block.dblclick();
  await p.waitForTimeout(2500);
  const shown = await p.evaluate(() => document.querySelector(".qb-excalidraw")?.__api?.getSceneElements().filter(e => e.type === "rectangle").length ?? -1);
  ok(`${name}: reopened, the board shows it (${shown})`, shown === after);
  if (phone) {
    // two fingers spread apart: the board zooms in
    const z0 = await p.evaluate(() => document.querySelector(".qb-excalidraw").__api.getAppState().zoom.value);
    const cdp = await p.context().newCDPSession(p);
    const c = await p.locator(".qb-excalidraw canvas.interactive").boundingBox();
    const cx = c.x + c.width / 2, cy = c.y + c.height / 2;
    const two = (type, d) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }] });
    await p.locator('[data-testid="toolbar-hand"], [data-testid="toolbar-selection"]').first().click().catch(() => {});
    await two("touchStart", 30);
    for (let d = 40; d <= 120; d += 10) await two("touchMove", d);
    await two("touchEnd");
    await p.waitForTimeout(300);
    const z1 = await p.evaluate(() => document.querySelector(".qb-excalidraw").__api.getAppState().zoom.value);
    ok(`${name}: a pinch zooms in (${z0.toFixed(2)} → ${z1.toFixed(2)})`, z1 > z0 * 1.5);
    await p.screenshot({ path: process.env.PHONE_SHOT ?? "test-results/phone-board.png" });
  }
  await p.close();
}
await b.close();
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
