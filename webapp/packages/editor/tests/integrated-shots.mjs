// Full-page shots of the playground on the real engine with L3's blocks: desktop 1440×900 and phone
// 390×844, light and dark. node tests/integrated-shots.mjs <dir> [baseUrl]
import { chromium } from "playwright";
const out = process.argv[2], base = process.argv[3] ?? "http://localhost:5193/";
const b = await chromium.launch();
for (const [name, vp, mobile] of [["desktop", { width: 1440, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]])
  for (const dark of [false, true])
    for (const doc of ["all-blocks&unfold=1", "tables-zh"]) {
      const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
      const p = await ctx.newPage();
      await p.goto(`${base}?doc=${doc}${dark ? "&dark=1" : ""}`); await p.waitForTimeout(1500);
      await p.addStyleTag({ content: "#bar{display:none} .q-block{content-visibility:visible!important}" });
      // scrolled through so lazy pictures load
      const h = await p.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < h; y += 600) { await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(120) }
      await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(800);
      await p.screenshot({ path: `${out}/${name}-${doc.split("&")[0]}-${dark ? "dark" : "light"}.png`, fullPage: true });
      await ctx.close();
    }
await b.close();
