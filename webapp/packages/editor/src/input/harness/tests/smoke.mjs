import { chromium } from "playwright";
const b = await chromium.launch(); const p = await b.newPage();
p.on("console", m => console.log("console:", m.text())); p.on("pageerror", e => console.log("err:", e.message));
await p.goto("http://localhost:5191/"); await p.waitForTimeout(800);
await p.click("[data-block='2'] [data-text]"); await p.keyboard.press("End"); await p.keyboard.type("abc");
await p.keyboard.press("Enter"); await p.keyboard.type("新行");
console.log(await p.evaluate(() => window.__q.texts()));
await p.screenshot({ path: "/private/tmp/claude-501/s/895771953166/scratchpad/smoke.png" });
await b.close();
