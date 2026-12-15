// A quick look: open the demo in headless Chromium, print the console, take a screenshot.
// usage: node test/probe.mjs <url> <out.png> [width height] [wait ms]
import { chromium } from "playwright";
const [url, out, w = "1440", h = "900", wait = "6000"] = process.argv.slice(2);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
p.on("console", (m) => console.log(`[${m.type()}]`, m.text().slice(0, 400)));
p.on("pageerror", (e) => console.log("[pageerror]", e.message));
await p.goto(url);
await p.waitForTimeout(+wait);
await p.screenshot({ path: out });
await b.close();
