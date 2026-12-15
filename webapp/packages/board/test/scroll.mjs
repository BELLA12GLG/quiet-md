import { chromium } from "playwright";
const [url, out] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
p.on("console", m => { if (m.type() === "error" || m.type() === "warning") console.log(`[${m.type()}]`, m.text().slice(0, 300)) });
p.on("pageerror", e => console.log("[pageerror]", e.message));
await p.goto(url); await p.waitForTimeout(3000);
const n = await p.locator("[data-board-block]").count(); console.log("boards", n);
if (n) { console.log(await p.evaluate(() => [...document.querySelectorAll("[data-board-block]")].map(e => { e.scrollIntoView({block:"center"}); const r = e.getBoundingClientRect(); return [r.x,r.y,r.width,r.height, e.parentElement.className, getComputedStyle(e).display] }))); await p.waitForTimeout(1500) }
await p.screenshot({ path: out });
await b.close();
