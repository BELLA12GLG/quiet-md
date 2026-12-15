// Screenshots of the gallery, headless and one at a time: desktop 1440×900 and phone 390×844,
// light and dark. usage: node gallery/shots.mjs <out dir> [name=query …]   (gallery on :5192)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const [out = "shots", ...pages] = process.argv.slice(2);
const list = pages.length ? pages.map(p => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]) : [["all", ""], ["extra", "doc=extra"]];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
for (const [name, query] of list)
  for (const [vw, w, h, mobile] of [["desktop", 1440, 900, false], ["phone", 390, 844, true]])
    for (const theme of ["light", "dark"]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, colorScheme: theme });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(String(e)));
      page.on("console", m => m.type() === "error" && errors.push(m.text()));
      await page.goto(`http://localhost:5192/?theme=${theme}&${query}`);
      await page.waitForSelector("[data-block]", { timeout: 15000 });
      await page.waitForTimeout(1500);
      const file = `${out}/${name}-${vw}-${theme}.png`;
      await page.screenshot({ path: file, fullPage: true });
      console.log(file, errors.length ? "ERRORS: " + errors.join(" | ") : "");
      await ctx.close();
    }
await browser.close();
