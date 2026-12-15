// The file block ↔ inline chip through the toolbars (fileToInline / inlineToFile).
import { chromium } from "playwright";
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = []; p.on("pageerror", e => errs.push(String(e))); p.on("console", m => m.type() === "warning" && errs.push(m.text()));
await p.goto("http://localhost:5192/?doc=extra&only=file"); await p.waitForSelector(".qb-file-card"); await p.waitForTimeout(1000);
const count = () => p.evaluate(() => [document.querySelectorAll(".qb-file").length, document.querySelectorAll(".qb-file-chip").length]);
console.log("before", await count());
await p.locator(".qb-file-card").first().click();
await p.locator('.qb-file-bar [aria-label="文本视图"]').click(); await p.waitForTimeout(400);
console.log("after fileToInline", await count());
await p.goto("http://localhost:5192/?doc=extra&only=file"); await p.waitForSelector(".qb-file-chip"); await p.waitForTimeout(800);
await p.locator(".qb-file-chip").first().hover(); await p.waitForTimeout(600);
await p.locator('.qb-file-bar [aria-label="卡片视图"]').click(); await p.waitForTimeout(400);
console.log("after inlineToFile", await count());
console.log(errs.length ? "ERRORS " + errs.join(" | ") : "no errors");
await b.close();
