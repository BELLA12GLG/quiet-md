// Bench screenshots for the shared notes: desktop 1440×900 and phone 390×844, light and dark, after
// a pinyin composition (CDP) and Enter. node tests/shots.mjs <out-dir>   (vite on 5191 running)
import { chromium } from "playwright";
const out = process.argv[2];
const b = await chromium.launch();
for (const [name, vp, extra] of [["desktop", { width: 1440, height: 900 }, ""], ["phone", { width: 390, height: 844 }, "&bar=1"]]) {
  for (const theme of ["light", "dark"]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, hasTouch: name === "phone", isMobile: name === "phone" });
    const p = await ctx.newPage();
    await p.goto(`http://localhost:5191/?doc=default&theme=${theme}${extra}`);
    await p.waitForFunction(() => !!window.__q);
    await p.evaluate(() => { const q = window.__q, ids = q.session.roots(), id = ids[ids.length - 1]; q.view.root.focus(); const t = q.session.text(id); const pos = q.view.domFromPos({ block: id, offset: t.length }); document.getSelection().setBaseAndExtent(pos.node, pos.offset, pos.node, pos.offset) });
    const cdp = await ctx.newCDPSession(p);
    for (const s of ["n", "ni", "ni hao"]) await cdp.send("Input.imeSetComposition", { text: s, selectionStart: s.length, selectionEnd: s.length });
    await cdp.send("Input.insertText", { text: "你好" });
    await p.keyboard.press("Enter");
    for (const s of ["안", "안녕"]) await cdp.send("Input.imeSetComposition", { text: s, selectionStart: s.length, selectionEnd: s.length });
    await cdp.send("Input.insertText", { text: "안녕" });
    await p.waitForTimeout(300);
    const ok = await p.evaluate(() => JSON.stringify(window.__q.texts().slice(-2)));
    await p.screenshot({ path: `${out}/bench-${name}-${theme}.png` });
    console.log(name, theme, ok);
    await ctx.close();
  }
}
await b.close();
