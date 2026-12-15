// Where the editor's floating pieces go (design::hang through floating-ui): the slash menu, the block
// menu and its submenus, the selection's toolbar and the link field, opened near the window's edges
// on a desktop (1440) and a phone (390), light and dark. Each must stay 8 inside the window, never
// cover what it hangs on (the caret, the handle, the selected text) and a submenu never its menu.
// usage: node tests/menus.mjs http://localhost:5193 [shots dir]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5193";
const shots = process.argv[3];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
let failed = 0;
const expect = (ok, msg) => { if (!ok) { failed++; console.log(`FAIL ${msg}`) } else console.log(`ok   ${msg}`) };
const mod = process.platform === "darwin" ? "Meta" : "Control";

const inside = (r, vw, vh) => r.left >= 7.5 && r.top >= 7.5 && r.right <= vw - 7.5 && r.bottom <= vh - 7.5;
const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
const str = r => r ? `[${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.right)},${Math.round(r.bottom)}]` : "none";

for (const [w, h, phone] of [[1440, 900, false], [390, 844, true]]) for (const dark of [false, true]) {
  const tag = `${w}-${dark ? "dark" : "light"}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  const p = await ctx.newPage();
  p.on("pageerror", e => { failed++; console.log("  pageerror:", e.message) });
  await p.goto(`${base}?doc=long${dark ? "&dark=1" : ""}${phone ? "&keybar=1" : ""}`);
  await p.waitForSelector(".q-root");
  const vh = phone ? await p.evaluate(() => { const k = document.querySelector("[data-keybar]"); return k ? k.getBoundingClientRect().top : innerHeight }) : h;
  const rect = sel => p.evaluate(s => { const e = typeof s === "string" ? document.querySelector(s) : null; if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }, sel);
  const caret = () => p.evaluate(() => { const s = getSelection(); if (!s?.rangeCount) return null; const rs = [...s.getRangeAt(0).getClientRects()]; const r = rs.length ? rs : [s.getRangeAt(0).getBoundingClientRect()]; return r.map(x => ({ left: x.left, top: x.top, right: x.right, bottom: x.bottom })) });
  const shot = async name => { if (shots) await p.screenshot({ path: `${shots}/editor-${name}-${tag}.png` }) };
  const close = async () => { await p.keyboard.press("Escape"); await p.waitForTimeout(80) };
  // block n's text with its top (in the window's upper half) or its bottom (lower half) at y (the long document lays out as it scrolls: again until it holds)
  const place = async (n, y) => {
    for (let i = 0; i < 12; i++) {
      const d = await p.evaluate(([n, y]) => { const e = [...document.querySelectorAll("[data-text]")].find(e => e.textContent.includes(`lazy dog ${n}.`)); const r = e.getBoundingClientRect(); const d = (y < innerHeight / 2 ? r.top : r.bottom) - y; if (Math.abs(d) > 1) scrollBy(0, d); return d }, [n, y]);
      await p.waitForTimeout(60);
      if (Math.abs(d) <= 1) break;
    }
    return p.locator("[data-text]", { hasText: `The quick brown fox jumps over the lazy dog ${n}.` }).last();
  };
  const endOf = async loc => { const b = await loc.boundingBox(); await p.mouse.click(b.x + b.width - 2, b.y + b.height / 2); await p.keyboard.press("End") };

  // the slash menu, at the bottom (above the caret), at the top (below it)
  for (const [name, n, y] of [["slash-bottom", 300, vh - 60], ["slash-top", 310, 40]]) {
    await endOf(await place(n, y));
    await p.keyboard.type(" /"); await p.waitForSelector(".q-slash"); await p.waitForTimeout(150); // after a space, as view.rs maybe_open_slash
    const m = await rect(".q-slash"), c = (await caret())?.[0];
    expect(m && inside(m, w, vh) && c && !overlap(m, c), `${tag} ${name}: menu ${str(m)} inside, clear of the caret ${str(c)}`);
    await shot(name);
    await close(); await p.keyboard.press("Backspace"); await p.keyboard.press("Backspace");
  }

  // the slash menu at the window's right: a line ending near the right edge (a phone's column is the window)
  if (phone) {
    const loc = await place(320, 300);
    await endOf(loc);
    await p.keyboard.type(" xxxxxxxxxx", { delay: 0 });
    for (let i = 0; i < 40; i++) { const c = (await caret())?.[0]; if (c && c.right > w - 60) break; await p.keyboard.type("x") }
    await p.keyboard.type(" /"); await p.waitForSelector(".q-slash"); await p.waitForTimeout(150); // after a space, as view.rs maybe_open_slash
    const m = await rect(".q-slash"), c = (await caret())?.[0];
    expect(m && inside(m, w, vh) && c && !overlap(m, c), `${tag} slash-right: menu ${str(m)} inside, clear of the caret ${str(c)}`);
    await shot("slash-right");
    await close();
  }

  // the block menu: from the handle on a desktop, from the key bar on a phone; then a submenu
  for (const [name, n, y] of [["blockmenu-bottom", 330, vh - 70], ["blockmenu-top", 340, 30]]) {
    const loc = await place(n, y);
    let anchor;
    if (!phone) {
      const b = await loc.boundingBox();
      await p.mouse.move(b.x + 40, b.y + b.height / 2); await p.waitForSelector(".q-handle");
      anchor = await rect(".q-handle");
      await p.click(".q-handle");
    } else {
      await endOf(loc);
      anchor = (await caret())?.[0];
      await p.getByRole("button", { name: "块菜单" }).click();
    }
    await p.waitForTimeout(200);
    const m = await rect(".q-editor-portal .q-pop");
    expect(m && inside(m, w, vh) && anchor && !overlap(m, anchor), `${tag} ${name}: menu ${str(m)} inside, clear of its anchor ${str(anchor)}`);
    await shot(name);
    // the submenu (在下方添加): beside the menu on a desktop, in its place on a phone
    const row = p.locator(".q-mi", { hasText: "在下方添加" }).first();
    if (!phone) {
      await row.hover(); await p.waitForSelector(".q-sub-pop"); await p.waitForTimeout(150);
      const s = await rect(".q-sub-pop"), parent = await p.evaluate(() => { const r = [...document.querySelectorAll(".q-editor-portal .q-pop")].find(e => !e.classList.contains("q-sub-pop")).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } });
      expect(s && inside(s, w, vh) && !overlap(s, parent), `${tag} ${name} submenu ${str(s)} inside, clear of its menu ${str(parent)}`);
      // the pointer crossing the gap into it keeps it open
      await p.mouse.move(s.left + 20, s.top + 20, { steps: 6 }); await p.waitForTimeout(300);
      expect(await p.locator(".q-sub-pop").count() === 1, `${tag} ${name}: the submenu stays open as the pointer moves into it`);
    } else {
      await row.tap(); await p.waitForTimeout(200);
      const s = await rect(".q-editor-portal .q-pop");
      expect(await p.locator(".q-mi-back").count() === 1 && await p.locator(".q-sub-pop").count() === 0 && s && inside(s, w, vh), `${tag} ${name}: no room beside it, the submenu in the menu's place ${str(s)}`);
    }
    await shot(`${name}-sub`);
    await close(); await close();
  }

  // the selection's toolbar: below a selection at the top, above one at the bottom, never over it
  for (const [name, n, y] of [["formatbar-top", 350, 14], ["formatbar-bottom", 360, vh - 40]]) {
    const loc = await place(n, y);
    const b = await loc.boundingBox();
    // a word on its last line at the bottom, on its first at the top
    await p.mouse.dblclick(b.x + 30, y < vh / 2 ? b.y + 10 : b.y + b.height - 10); await p.waitForTimeout(250);
    const bar = await rect(".q-toolbar"), sel = await caret();
    expect(bar && inside(bar, w, vh) && sel?.length && sel.every(r => !overlap(bar, r)), `${tag} ${name}: toolbar ${str(bar)} inside, clear of the selection ${sel?.map(str).join(" ")}`);
    await shot(name);
    // the link field from it (⌘K), hung below / above the selection the same way
    await p.keyboard.press(`${mod}+k`); await p.waitForTimeout(200);
    const lf = await rect(".q-editor-portal .q-pop"), sel2 = await caret();
    expect(lf && inside(lf, w, vh) && sel2?.every(r => !overlap(lf, r)), `${tag} ${name.replace("formatbar", "link")}: field ${str(lf)} inside, clear of the selection`);
    await shot(name.replace("formatbar", "link"));
    await close(); await p.mouse.click(5, vh - 5); await p.waitForTimeout(80);
  }
  await ctx.close();
}

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
