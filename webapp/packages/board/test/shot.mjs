// A screenshot of the playground: node test/shot.mjs <url> <out.png> [w h] — headless Chromium, console errors printed.
// CLICK="sel1;sel2" clicks those selectors (in order) before the shot; MOBILE=1 emulates a touch phone.
import { chromium } from "playwright";
const [url, out, w = 1440, h = 900] = process.argv.slice(2);
const b = await chromium.launch();
const mobile = !!process.env.MOBILE;
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: mobile ? 3 : 2, isMobile: mobile, hasTouch: mobile });
p.on("console", m => { if ((m.type() === "error" || m.type() === "warning") && !/unload/.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 300)) });
p.on("pageerror", e => console.log("[pageerror]", e.message));
await p.goto(url);
await p.waitForTimeout(+(process.env.WAIT ?? 3000));
for (const sel of (process.env.CLICK ?? "").split(";").filter(Boolean)) { await p.locator(sel).first().click(); await p.waitForTimeout(500) }
await p.screenshot({ path: out });
await b.close();
