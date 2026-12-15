// A screenshot of the playground: node test/shot.mjs <url> <out.png> [w h] — headless Chromium, console errors printed.
import { chromium } from "playwright";
const [url, out, w = 1440, h = 900] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
p.on("console", m => { if (m.type() === "error" || m.type() === "warning") console.log(`[${m.type()}]`, m.text().slice(0, 300)) });
p.on("pageerror", e => console.log("[pageerror]", e.message));
await p.goto(url);
await p.waitForTimeout(+(process.env.WAIT ?? 3000));
await p.screenshot({ path: out });
await b.close();
