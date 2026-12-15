// Full-page gallery shots of the image and file blocks (for side by side with the desktop's).
import { chromium } from "playwright";
const out = process.argv[2]; const b = await chromium.launch();
for (const [name, q] of [["image", "only=image,grid"], ["file", "doc=extra&only=file"]])
  for (const [vw, w, h, m] of [["desktop", 1440, 900, false], ["phone", 390, 844, true]])
    for (const theme of ["light", "dark"]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: m, hasTouch: m });
      const p = await ctx.newPage();
      await p.goto(`http://localhost:5192/?theme=${theme}&${q}`); await p.waitForSelector("[data-block]");
      await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise(r => setTimeout(r, 100)) } scrollTo(0, 0) });
      await p.waitForTimeout(2500);
      await p.screenshot({ path: `${out}/web-${name}-${vw}-${theme}.png`, fullPage: true }); await ctx.close();
    }
await b.close();
