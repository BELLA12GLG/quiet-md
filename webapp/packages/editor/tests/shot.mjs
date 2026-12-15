// node tests/shot.mjs <url> <out.png> [width] [height] [full]: one headless screenshot, console errors printed.
import { chromium } from "playwright";
const [url, out, w = "1440", h = "900", full] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.DPR ?? 2) });
p.on("console", m => { if (m.type() === "error" || m.type() === "warning") console.log("console:", m.type(), m.text()) });
p.on("pageerror", e => console.log("pageerror:", e.message));
await p.goto(url);
await p.waitForTimeout(800);
if (full) { await p.evaluate(h => document.documentElement.style.setProperty("--q-cover-h", `${Math.min(h * 0.27, 400)}px`), +h); const H = await p.evaluate(() => document.documentElement.scrollHeight); await p.setViewportSize({ width: +w, height: H }); await p.waitForTimeout(400) }
await p.screenshot({ path: out, fullPage: !!full });
await b.close();
