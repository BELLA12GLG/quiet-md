// Drives the image block in the gallery (headless): hover, select, presets, resize, crop, caption,
// viewer, in desktop and phone, light and dark. usage: node test/image-shots.mjs <out dir>
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const out = process.argv[2] ?? "shots/image"; mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const errs = [];
async function run(theme, phone) {
  const ctx = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push(String(e)));
  const tag = `${phone ? "phone" : "desktop"}-${theme}`;
  const shot = async n => { await p.waitForTimeout(250); await p.screenshot({ path: `${out}/${n}-${tag}.png` }); console.log(n, tag) };
  await p.goto(`http://localhost:5192/?theme=${theme}&only=image,grid`);
  await p.waitForSelector(".qb-image-box"); await p.waitForTimeout(1500);
  const box = p.locator(".qb-image-box").nth(2);
  await box.scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -120));
  await shot("states");
  const tap = async l => (phone ? l.tap() : l.click());
  const btn = n => p.locator(`.qb-image-bar [aria-label="${n}"]`);
  if (!phone) { await box.hover(); await shot("hover"); await box.click(); }
  else { const r = await box.boundingBox(); await p.mouse.move(r.x + 50, r.y + 50); await box.dispatchEvent("pointerdown", { pointerType: "touch", button: 0, clientX: r.x + 50, clientY: r.y + 50 }); await p.waitForTimeout(600); await box.dispatchEvent("pointerup", { pointerType: "touch", button: 0, clientX: r.x + 50, clientY: r.y + 50 }); }
  await shot("selected");
  await tap(btn("页宽的 50%")); await shot("preset50");
  if (!phone) {
    const h = p.locator(".qb-image-handle:not([data-left]):not([data-top])").first();
    const r = await h.boundingBox();
    await p.mouse.move(r.x + 10, r.y + 10); await p.mouse.down(); await p.mouse.move(r.x - 90, r.y + 10, { steps: 5 });
    await shot("resizing"); await p.mouse.up(); await shot("resized");
  }
  await tap(btn("裁剪")); await shot("crop");
  const g = p.locator(".qb-crop-grab").nth(1); const gr = await g.boundingBox();
  await p.mouse.move(gr.x + 5, gr.y + 5); await p.mouse.down(); await p.mouse.move(gr.x + 70, gr.y + 50, { steps: 5 }); await p.mouse.up();
  await shot("crop-dragged");
  await tap(btn("保存裁剪")); await shot("cropped");
  await tap(btn("添加描述")); await p.keyboard.type("示例图片描述"); await p.keyboard.press("Enter"); await shot("caption");
  console.log("kind", await p.evaluate(() => { const id = +document.querySelectorAll(".qb-image")[2].closest("[data-block]").dataset.block; return JSON.stringify(window.__host.session.block(id).kind) }));
  // the viewer: a click on the selected picture (desktop), a tap (phone)
  if (phone) await box.tap(); else await box.click();
  await p.waitForSelector(".qb-viewer-pic"); await shot("viewer");
  if (!phone) { await p.locator('.qb-viewer-pill [aria-label="放大"]').click(); await p.locator('.qb-viewer-pill [aria-label="放大"]').click(); await shot("viewer-zoom"); }
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  const row = p.locator(".qb-image-box").nth(3); await row.scrollIntoViewIfNeeded();
  if (!phone) await row.click(); else await row.tap();
  if (phone) await p.keyboard.press("Escape");
  await shot("row");
  await ctx.close();
}
for (const [t, ph] of [["light", false], ["dark", false], ["light", true], ["dark", true]]) await run(t, ph);
console.log(errs.length ? "ERRORS " + errs.join("\n") : "no errors");
await b.close();
