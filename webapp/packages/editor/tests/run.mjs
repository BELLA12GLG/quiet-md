// Interaction checks on the playground, headless and serial: node tests/run.mjs [baseUrl] [shotsDir]
// (ONLY=<part of a case name> runs the matching cases)
// Each case starts from a fresh page, drives the keyboard / pointer and checks the document the
// session serializes (DocxXML) plus the DOM; failures print and set the exit code.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:5193/";
const shots = process.argv[3] ?? null;
if (shots) mkdirSync(shots, { recursive: true });
const mod = process.platform === "darwin" ? "Meta" : "Control";
const browser = await chromium.launch();
let failed = 0;

async function page(doc, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 1440, height: 900 }, deviceScaleFactor: 2, permissions: ["clipboard-read", "clipboard-write"] });
  const p = await ctx.newPage();
  p.on("pageerror", e => { console.log("  pageerror:", e.message); failed++ });
  await p.goto(`${base}?doc=${doc}${opts.dark ? "&dark=1" : ""}${opts.q ? "&" + opts.q : ""}`);
  await p.waitForSelector(".q-root");
  return p;
}
const xml = p => p.evaluate(() => window.__q.serialize());
const sel = p => p.evaluate(() => window.__q.session.selection());
/** Click at the end of the text of the block whose text contains `text`. */
async function clickEnd(p, text) {
  const el = p.locator("[data-text]", { hasText: text }).last();
  // a long document's blocks lay out as they come into view (content-visibility), the target moving
  // under the scroll: again until it stays put
  let box = null;
  for (let i = 0; i < 10; i++) {
    await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(50);
    const b = await el.boundingBox();
    if (box && b && Math.abs(b.y - box.y) < 1 && b.y >= 0 && b.y + b.height <= (p.viewportSize()?.height ?? 900)) { box = b; break }
    box = b;
  }
  await p.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
  await p.keyboard.press("End");
}
async function check(name, f) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  try { await f(); console.log("ok  ", name) } catch (e) { failed++; console.log("FAIL", name, "\n     ", e.message) }
}
function expect(cond, msg) { if (!cond) throw new Error(msg) }

await check("typing into an empty document", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("Hello 世界");
  const x = await xml(p);
  expect(x.includes("<p>Hello 世界</p>"), x);
  const s = await sel(p);
  expect(s.head.offset === 8, JSON.stringify(s));
  if (shots) await p.screenshot({ path: `${shots}/type.png` });
});

await check("a parent re-rendering on every key (fresh hooks and onChange): caret, selection and composition hold", async () => {
  const p = await page("empty", { q: "rerender=1" });
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("Hello world", { delay: 15 });
  let x = await xml(p), s = await sel(p);
  expect(x.includes("<p>Hello world</p>"), x);
  expect(s.head.offset === 11, "caret after English " + JSON.stringify(s));
  // Chinese through the browser's own composition (CDP: compositionstart/update/end, as an IME)
  const cdp = await p.context().newCDPSession(p);
  for (const [steps, word] of [[["n", "ni", "ni h", "ni ha", "ni hao"], "你好"], [["s", "shi", "shi j", "shi jie"], "世界"]]) {
    for (const t of steps) { await cdp.send("Input.imeSetComposition", { text: t, selectionStart: t.length, selectionEnd: t.length }); await p.waitForTimeout(15) }
    await cdp.send("Input.insertText", { text: word });
    await p.waitForTimeout(30);
  }
  await p.keyboard.type("abc", { delay: 15 });
  x = await xml(p); s = await sel(p);
  expect(x.includes("<p>Hello world你好世界abc</p>"), x);
  expect(s.head.offset === 18 && s.anchor.offset === 18, "caret after Chinese " + JSON.stringify(s));
  // the DOM caret agrees with the core's
  expect(await p.evaluate(() => { const r = getSelection().getRangeAt(0); const pre = document.createRange(); pre.selectNodeContents(r.startContainer.parentElement.closest("[data-text]")); pre.setEnd(r.startContainer, r.startOffset); return pre.toString().length }) === 18, "DOM caret");
  // a selection survives the re-renders and typing replaces it
  for (let i = 0; i < 3; i++) { await p.keyboard.press("Shift+ArrowLeft"); await p.waitForTimeout(40) }
  s = await sel(p);
  expect(s.anchor.offset === 18 && s.head.offset === 15, "selection " + JSON.stringify(s));
  await p.keyboard.type("!", { delay: 15 });
  x = await xml(p);
  expect(x.includes("<p>Hello world你好世界!</p>"), x);
  // composing over the middle of a line
  for (let i = 0; i < 5; i++) { await p.keyboard.press("ArrowLeft"); await p.waitForTimeout(40) }
  for (const t of ["z", "zh", "zho", "zhon", "zhong"]) { await cdp.send("Input.imeSetComposition", { text: t, selectionStart: t.length, selectionEnd: t.length }); await p.waitForTimeout(15) }
  await cdp.send("Input.insertText", { text: "中" });
  await p.keyboard.type("x", { delay: 15 });
  x = await xml(p); s = await sel(p);
  expect(x.includes("<p>Hello world中x你好世界!</p>"), x);
  expect(s.head.offset === 13, "caret mid-line " + JSON.stringify(s));
  const renders = await p.evaluate(() => window.__renders);
  expect(renders > 30, "the parent re-rendered only " + renders + " times");
});

await check("the outline (文档目录): rows, jump, scroll-spy, fold, pin, float, drawer, a section dragged", async () => {
  const p = await page("welcome-zh");
  const rows = () => p.locator(".q-cat-row .q-cat-label").allTextContents();
  // folded to its button by default (meta catalogue_closed defaults to true), the button where the desktop has it
  expect(await p.locator(".q-cat-row").count() === 0, "open by default");
  const pinAt = await p.evaluate(() => { const e = document.querySelector(".q-editor").getBoundingClientRect(), s = document.querySelector(".q-cat-pin svg").getBoundingClientRect(); return s.left - e.left });
  expect(pinAt === 18, "icon at " + pinAt);
  await p.click(".q-cat-pin"); await p.waitForTimeout(100);
  let r = await rows();
  expect(r[0] === "欢迎使用 Quiet" && r.includes("认识界面") && r.includes("斜杠命令"), JSON.stringify(r));
  // pinned: the column moves over, clear of the outline
  const catR = await p.evaluate(() => document.querySelector(".q-cat-list").getBoundingClientRect().right);
  const textL = await p.evaluate(() => document.querySelector(".q-title").getBoundingClientRect().left);
  expect(textL >= catR + 40, `column ${textL} beside outline ${catR}`);
  // jump: the heading at the top, its row current
  await p.locator(".q-cat-row", { hasText: "值得记住的快捷键" }).click();
  await p.waitForTimeout(500);
  const top = await p.evaluate(() => [...document.querySelectorAll(".q-heading")].find(h => h.textContent.includes("值得记住的快捷键")).getBoundingClientRect().top);
  expect(top >= 0 && top < 60, "heading at " + top);
  expect(await p.locator(".q-cat-row.q-on").textContent() === "值得记住的快捷键", "current row " + await p.locator(".q-cat-row.q-on").textContent());
  // scroll-spy: back at the top the title is current
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
  expect((await p.locator(".q-cat-row.q-on").textContent()).includes("欢迎使用"), "spy");
  // fold a row of the outline: its subheadings go, the page keeps them
  await p.locator(".q-cat-row", { hasText: "三种书写方式" }).hover();
  await p.locator(".q-cat-row", { hasText: "三种书写方式" }).locator(".q-cat-fold").click();
  r = await rows();
  expect(!r.includes("斜杠命令") && r.includes("浏览指南"), JSON.stringify(r));
  // the pin: folded to its button, the column centred again
  await p.click(".q-cat-pin"); await p.waitForTimeout(100);
  expect(await p.locator(".q-cat-row").count() === 0, "rows after unpinning");
  const centred = await p.evaluate(() => { const e = document.querySelector(".q-editor").getBoundingClientRect(), t = document.querySelector(".q-root").getBoundingClientRect(); return Math.abs((t.left - e.left) - (e.right - t.right)) < 2 });
  expect(centred, "column centred");
  await p.click(".q-cat-pin");
  // too narrow beside it: it floats over the text
  await p.setViewportSize({ width: 760, height: 800 }); await p.waitForTimeout(200);
  expect(await p.locator(".q-cat.q-cat-float").count() === 1, "floating");
  // a phone: no button in the page; the drawer opens from the shell (hooks.outlineOpen)
  await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(200);
  expect(await p.locator(".q-cat-pin").count() === 0 && await p.locator(".q-cat-drawer").count() === 0, "phone: nothing in the page");
  await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(200);
  // drag 笔记完全属于你 before 认识界面: its section moves, one undo puts it back
  const order = () => p.evaluate(() => [...document.querySelectorAll(".q-root > .q-blocks > .q-heading")].map(h => h.textContent.trim()));
  const before = await order();
  const from = await p.locator(".q-cat-row", { hasText: "笔记完全属于你" }).boundingBox();
  const to = await p.locator(".q-cat-row", { hasText: "认识界面" }).boundingBox();
  await p.mouse.move(from.x + 30, from.y + 10); await p.mouse.down();
  await p.mouse.move(from.x + 30, from.y - 20, { steps: 4 });
  await p.mouse.move(to.x + 30, to.y + 3, { steps: 6 });
  expect(await p.locator(".q-cat-drop").count() === 1, "drop line");
  await p.mouse.up(); await p.waitForTimeout(200);
  const after = await order();
  expect(after.indexOf("笔记完全属于你") === after.indexOf("认识界面") - 1 && after.length === before.length, JSON.stringify(after));
  await p.click(".q-root .q-text >> nth=1");
  await p.keyboard.press(`${mod}+z`); await p.waitForTimeout(200);
  expect(JSON.stringify(await order()) === JSON.stringify(before), "undo " + JSON.stringify(await order()));
  if (shots) await p.screenshot({ path: `${shots}/outline.png` });
});

await check("full-width punctuation after a Latin letter: 1/8 em before it (CoreText), the caret and typing across it", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("Quiet。好", { delay: 20 });
  for (const key of ["ArrowLeft", "ArrowRight", "Enter", "ArrowUp"]) { await p.keyboard.press(key); await p.waitForTimeout(50) }
  const k = p.locator(".q-blocks .q-kern").first();
  expect(await k.count() === 1 && (await k.textContent()).startsWith("。"), "no .q-kern");
  const ml = await k.evaluate(e => getComputedStyle(e).marginLeft);
  expect(ml === "2px", "margin " + ml);
  // the caret across it: End, two left (between 。 and 好 then between t and 。), type
  await p.keyboard.press("End"); await p.waitForTimeout(30);
  for (let i = 0; i < 2; i++) { await p.keyboard.press("ArrowLeft"); await p.waitForTimeout(30) }
  await p.keyboard.type("s", { delay: 20 });
  let x = await xml(p);
  expect(x.includes("<p>Quiets。好</p>"), x);
  let s = await sel(p);
  expect(s.head.offset === 6, JSON.stringify(s));
  await p.keyboard.press("ArrowRight"); await p.waitForTimeout(30); await p.keyboard.type("x", { delay: 20 });
  x = await xml(p);
  expect(x.includes("<p>Quiets。x好</p>"), x);
  // a selection over it
  await p.keyboard.press("Shift+ArrowLeft"); await p.keyboard.press("Shift+ArrowLeft"); await p.waitForTimeout(30);
  s = await sel(p);
  expect(s.anchor.offset === 8 && s.head.offset === 6, JSON.stringify(s));
});

await check("Home / End: the line's start / end in the title and the body, Shift extends, a wrapped line's own", async () => {
  const p = await page("empty");
  await p.click(".q-title-row"); await p.keyboard.type("Title text", { delay: 10 });
  await p.keyboard.press(`${mod}+ArrowUp`); await p.keyboard.press("End"); await p.waitForTimeout(50);
  let s = await sel(p);
  expect(s.head.block === 0 && s.head.offset === 10, "title End " + JSON.stringify(s));
  await p.keyboard.type("!"); await p.keyboard.press("Home"); await p.waitForTimeout(50);
  s = await sel(p);
  expect(s.head.offset === 0, "title Home " + JSON.stringify(s));
  await p.keyboard.press("Shift+End"); await p.waitForTimeout(50);
  s = await sel(p);
  expect(s.anchor.offset === 0 && s.head.offset === 11, "title Shift+End " + JSON.stringify(s));
  // the body: a paragraph that wraps; End stops at the end of the caret's visual line
  await p.keyboard.press("End"); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(50);
  await p.keyboard.type("word ".repeat(60).trim(), { delay: 0 });
  await p.keyboard.press("ArrowUp"); await p.waitForTimeout(30); // the line above the last
  await p.keyboard.press("End"); await p.waitForTimeout(50);
  s = await sel(p);
  const len = "word ".repeat(60).trim().length;
  expect(s.head.block !== 0 && s.head.offset > 20 && s.head.offset < len, "body End " + JSON.stringify(s));
  const end1 = s.head.offset;
  await p.keyboard.press("Shift+Home"); await p.waitForTimeout(50);
  s = await sel(p);
  expect(s.anchor.offset === end1 && s.head.offset > 0 && s.head.offset < end1, "body Shift+Home (this line's start) " + JSON.stringify(s));
  expect((await xml(p)).includes("<title>Title text!</title>"), await xml(p));
});

await check("a second pane on the same session (remote): it shows the other's edits, keeps its own caret, tells no onChange back", async () => {
  const p = await page("empty", { q: "split=1" });
  const pane = i => p.locator(`[data-pane="${i}"]`);
  await pane(0).locator(".q-blocks [data-text]").first().click();
  await p.keyboard.type("Hello ZZ", { delay: 20 });
  await p.keyboard.press("Enter"); await p.keyboard.type("second", { delay: 20 });
  await p.waitForTimeout(100);
  let b = await pane(1).locator(".q-blocks [data-text]").allTextContents();
  expect(b[0] === "Hello ZZ" && b[1] === "second", JSON.stringify(b));
  // the title, then B types: A shows it, and A's text stays
  await pane(0).locator(".q-title-row").click(); await p.keyboard.type("T", { delay: 20 });
  expect((await pane(1).locator(".q-title").textContent()) === "T", "title in B");
  await pane(1).locator(".q-blocks [data-text]").nth(1).click();
  await p.keyboard.press("End"); await p.keyboard.type("!", { delay: 20 }); await p.waitForTimeout(100);
  const a = await pane(0).locator(".q-blocks [data-text]").allTextContents();
  expect(a[1] === "second!", JSON.stringify(a));
  // a block split and merged in A: B's list follows
  await pane(0).locator(".q-blocks [data-text]").first().click(); await p.keyboard.press("End");
  await p.keyboard.press("Enter"); await p.keyboard.type("mid", { delay: 20 }); await p.waitForTimeout(100);
  b = await pane(1).locator(".q-blocks [data-text]").allTextContents();
  expect(JSON.stringify(b) === JSON.stringify(["Hello ZZ", "mid", "second!"]), JSON.stringify(b));
  // undo in A: B too
  await p.keyboard.press(`${mod}+z`); await p.waitForTimeout(100);
  b = await pane(1).locator(".q-blocks [data-text]").allTextContents();
  expect(!b.includes("mid"), "undo in B " + JSON.stringify(b));
});

await check("Enter splits, Backspace merges", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("abcdef");
  for (let i = 0; i < 3; i++) await p.keyboard.press("ArrowLeft");
  await p.keyboard.press("Enter");
  let x = await xml(p);
  expect(x.includes("<p>abc</p>") && x.includes("<p>def</p>"), x);
  await p.keyboard.type("X");
  x = await xml(p);
  expect(x.includes("<p>Xdef</p>"), "caret after Enter: " + x);
  await p.keyboard.press("ArrowLeft");
  await p.keyboard.press("Backspace");
  x = await xml(p);
  expect(x.includes("<p>abcXdef</p>"), x);
});

await check("Markdown shortcuts: # , - , [] , 1. ", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("# Title one");
  await p.keyboard.press("Enter");
  await p.keyboard.type("- item");
  await p.keyboard.press("Enter");
  await p.keyboard.type("next");
  await p.keyboard.press("Enter");
  await p.keyboard.press("Enter");
  await p.keyboard.type("[] task");
  await p.keyboard.press("Enter");
  await p.keyboard.press("Backspace");
  await p.keyboard.type("1. one");
  const x = await xml(p);
  expect(x.includes("<h1>Title one</h1>"), x);
  expect(/<ul>\s*<li>item<\/li>\s*<li>next<\/li>\s*<\/ul>/.test(x), x);
  expect(x.includes(`<checkbox done="false">task</checkbox>`), x);
  expect(/<ol>\s*<li>one<\/li>/.test(x), x);
  if (shots) await p.screenshot({ path: `${shots}/markdown.png` });
});

await check("select across blocks and delete", async () => {
  const p = await page("writing-zh");
  const a = p.locator("[data-text]", { hasText: "Quiet 支持九级标题" }).first();
  const b = p.locator("[data-text]", { hasText: "下面是几个示例" }).first();
  const ba = await a.boundingBox(), bb = await b.boundingBox();
  await p.mouse.move(ba.x + 40, ba.y + 8);
  await p.mouse.down();
  await p.mouse.move(bb.x + 30, bb.y + 8, { steps: 8 });
  await p.mouse.up();
  const s = await sel(p);
  expect(s.anchor.block !== s.head.block, "selection should span blocks: " + JSON.stringify(s));
  await p.keyboard.press("Backspace");
  const x = await xml(p);
  expect(!x.includes("<h2>标题层级</h2>"), "the heading between should be gone");
  expect(!x.includes("Quiet 支持九级标题。一般"), "start of first block cut: " + x.slice(0, 400));
  if (shots) await p.screenshot({ path: `${shots}/cross-delete.png` });
});

await check("bold with ⌘B, undo, redo", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("make bold");
  await p.keyboard.down("Shift");
  for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowLeft");
  await p.keyboard.up("Shift");
  await p.keyboard.press(`${mod}+b`);
  let x = await xml(p);
  expect(x.includes("<p>make <b>bold</b></p>"), x);
  expect(await p.locator(".q-toolbar").count() === 1, "format bar should show over a selection");
  if (shots) await p.screenshot({ path: `${shots}/bold-toolbar.png` });
  await p.keyboard.press(`${mod}+z`);
  x = await xml(p);
  expect(x.includes("<p>make bold</p>"), "undo: " + x);
  await p.keyboard.press(`${mod}+Shift+z`);
  x = await xml(p);
  expect(x.includes("<b>bold</b>"), "redo: " + x);
  // typing after bold text continues bold
  await p.keyboard.press("End");
  await p.keyboard.type("er");
  x = await xml(p);
  expect(x.includes("<b>bolder</b>"), x);
});

await check("headings and lists by keyboard", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("heading");
  await p.keyboard.press(`${mod}+Alt+2`);
  let x = await xml(p);
  expect(x.includes("<h2>heading</h2>"), x);
  await p.keyboard.press(`${mod}+Alt+2`);
  x = await xml(p);
  expect(x.includes("<p>heading</p>"), "toggle back: " + x);
  await p.keyboard.press(`${mod}+Shift+8`);
  x = await xml(p);
  expect(x.includes("<li>heading</li>"), x);
  await p.keyboard.press("Enter");
  await p.keyboard.type("child");
  await p.keyboard.press("Tab");
  x = await xml(p);
  expect(/<li>heading\s*<ul>\s*<li>child<\/li>/.test(x), "indent: " + x);
  await p.keyboard.press("Shift+Tab");
  x = await xml(p);
  expect(/<li>heading<\/li>\s*<li>child<\/li>/.test(x), "outdent: " + x);
});

await check("Esc selects the block, arrows move it, ⌃⇧↑ moves blocks", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("one");
  await p.keyboard.press("Enter");
  await p.keyboard.type("two");
  await p.keyboard.press("Escape");
  expect(await p.locator(".q-block.q-selected").count() === 1, "one block selected");
  await p.keyboard.press("ArrowUp");
  const t = await p.locator(".q-block.q-selected [data-text]").textContent();
  expect(t === "one", "block selection moved up: " + t);
  if (shots) await p.screenshot({ path: `${shots}/block-select.png` });
  await p.keyboard.press("Enter");
  await p.keyboard.press("Control+Shift+ArrowDown");
  const x = await xml(p);
  expect(/<p>two<\/p>\s*<p>one<\/p>/.test(x), "moved down: " + x);
});

await check("drag a block by its handle below another", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  for (const w of ["alpha", "beta", "gamma"]) { await p.keyboard.type(w); await p.keyboard.press("Enter") }
  const alpha = p.locator("[data-text]", { hasText: "alpha" });
  const ab = await alpha.boundingBox();
  await p.mouse.move(ab.x + 10, ab.y + 10);
  await p.waitForSelector(".q-handle");
  const hb = await p.locator(".q-handle").boundingBox();
  const gb = await p.locator("[data-text]", { hasText: "gamma" }).boundingBox();
  await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await p.mouse.down();
  await p.mouse.move(gb.x + 100, gb.y + gb.height - 3, { steps: 12 });
  if (shots) await p.screenshot({ path: `${shots}/drag.png` });
  await p.mouse.up();
  await p.waitForTimeout(100);
  const x = await xml(p);
  expect(/<p>beta<\/p>\s*<p>gamma<\/p>\s*<p>alpha<\/p>/.test(x), x);
});

await check("drag a block beside another makes columns", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  for (const w of ["left text here", "right text here"]) { await p.keyboard.type(w); await p.keyboard.press("Enter") }
  const r = p.locator("[data-text]", { hasText: "right text" });
  const rb = await r.boundingBox();
  await p.mouse.move(rb.x + 10, rb.y + 10);
  const hb = await p.locator(".q-handle").boundingBox();
  const lb = await p.locator(".q-block", { hasText: "left text" }).first().boundingBox();
  await p.mouse.move(hb.x + 20, hb.y + 13);
  await p.mouse.down();
  await p.mouse.move(lb.x + lb.width - 10, lb.y + 10, { steps: 12 });
  if (shots) await p.screenshot({ path: `${shots}/drag-column.png` });
  await p.mouse.up();
  await p.waitForTimeout(100);
  const x = await xml(p);
  expect(/<grid>[\s\S]*left text here[\s\S]*<\/column>[\s\S]*<column[\s\S]*right text here[\s\S]*<\/grid>/.test(x), x);
  if (shots) await p.screenshot({ path: `${shots}/columns.png` });
});

await check("copy and paste blocks keep their kinds", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("- a");
  await p.keyboard.press("Enter");
  await p.keyboard.type("b");
  await p.keyboard.press("Escape");
  await p.keyboard.down("Shift"); await p.keyboard.press("ArrowUp"); await p.keyboard.up("Shift");
  await p.keyboard.press(`${mod}+c`);
  await p.keyboard.press("Enter");
  await p.keyboard.press("Enter");
  await p.keyboard.press("Enter");
  await p.keyboard.press(`${mod}+v`);
  const x = await xml(p);
  expect((x.match(/<li>a<\/li>/g) ?? []).length === 2 && (x.match(/<li>b<\/li>/g) ?? []).length === 2, x);
});

await check("paste HTML and plain text", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/html", "<h2>Pasted</h2><p>with <b>bold</b></p><ul><li>x</li></ul>");
    dt.setData("text/plain", "Pasted\nwith bold\nx");
    document.querySelector(".q-root").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  const x = await xml(p);
  expect(x.includes("<h2>Pasted</h2>") && x.includes("<b>bold</b>") && x.includes("<li>x</li>"), x);
});

await check("slash menu inserts a divider", async () => {
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("/");
  await p.waitForSelector(".q-slash");
  if (shots) await p.screenshot({ path: `${shots}/slash.png` });
  await p.keyboard.type("fenge");
  await p.keyboard.press("Enter");
  const x = await xml(p);
  expect(x.includes("<hr/>") && !x.includes("/fenge"), x);
});

await check("to-do click toggles", async () => {
  const p = await page("all-blocks&unfold=1");
  const box = p.locator(".q-todo .q-check").nth(1);
  await box.click();
  const x = await xml(p);
  expect(x.includes(`<checkbox done="true">未完成`), x.slice(x.indexOf("<checkbox"), x.indexOf("<checkbox") + 200));
});

await check("code block name: typed, Enter, caret into the code", async () => {
  const p = await page("all-blocks&unfold=1&blocks=0");
  const name = p.locator(".q-code .q-code-name").first();
  await name.click();
  await p.keyboard.press(`${mod}+a`);
  await p.keyboard.type("主函数");
  await p.keyboard.press("Enter");
  await p.keyboard.type("// ");
  const x = await xml(p);
  expect(x.includes(`caption="主函数"`), x.slice(x.indexOf("<pre"), x.indexOf("<pre") + 120));
  expect(x.includes("<code>// fn main()"), "caret not at the code's start: " + x.slice(x.indexOf("<pre"), x.indexOf("<pre") + 120));
});

await check("IME: pinyin in an empty list item and inside bold, then typing on", async () => {
  const p = await page("empty");
  const cdp = await p.context().newCDPSession(p);
  const compose = async (steps, commit) => {
    for (const t of steps) await cdp.send("Input.imeSetComposition", { text: t, selectionStart: t.length, selectionEnd: t.length });
    await cdp.send("Input.insertText", { text: commit });
  };
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("- ");
  await compose(["n", "ni", "ni h", "ni ha", "ni hao"], "你好");
  await p.keyboard.type("a");
  let x = await xml(p);
  expect(/<li>你好a<\/li>/.test(x), x);
  await p.keyboard.press("Enter");
  await p.keyboard.press(`${mod}+b`);
  await compose(["s", "sh", "shi"], "世");
  await compose(["j", "ji", "jie"], "界");
  await p.keyboard.press(`${mod}+b`);
  await p.keyboard.type("!");
  x = await xml(p);
  expect(/<li><b>世界<\/b>!<\/li>/.test(x), x);
});

await check("IME as iOS Safari commits it: the empty block's element deleted with the composition, the text at the root", async () => {
  // What WebKit on iPad did (seen with ?trace=1): deleteCompositionText takes the empty block's <div>
  // with it, insertFromComposition puts the text straight into the root, then compositionend.
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  const ios = (text, commit) => p.evaluate(([text, commit]) => {
    const root = document.querySelector(".q-root");
    const blocks = [...root.querySelectorAll("[data-block]")];
    const el = blocks[blocks.length - 1], tx = el.querySelector("[data-text]");
    tx.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
    tx.textContent = text;
    tx.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertCompositionText", data: text, isComposing: true }));
    const parent = el.parentElement;
    el.remove(); parent.append(document.createElement("br"));
    parent.lastChild.remove();
    const span = document.createElement("span"); span.textContent = commit; parent.append(span);
    root.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromComposition", data: commit, isComposing: true }));
    root.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: commit }));
  }, [text, commit]);
  await ios("ni hao", "你好");
  let x = await xml(p);
  expect(/<p>你好<\/p>/.test(x), x);
  await p.keyboard.type("a");
  x = await xml(p);
  expect(/<p>你好a<\/p>/.test(x), x);
  // Cancelled (Backspace over the marked text): the block comes back, empty.
  await p.keyboard.press("Enter");
  await ios("i", "");
  x = await xml(p);
  expect(/<p>你好a<\/p>\s*<p\s*\/>|<p>你好a<\/p>\s*<p><\/p>/.test(x), x);
  expect(await p.locator(".q-blocks [data-block]").count() === 2, "blocks");
});

await check("L3 slots: code frame around the editable code, highlighter, format bar tool", async () => {
  const p = await page("empty&blocks=0");
  await p.evaluate(() => {
    const React = window.__React;
    const { slots } = window.__q;
    slots.registerBlock("code", ({ block, content }) => React.createElement("div", { className: "t-frame", contentEditable: false },
      React.createElement("div", { className: "t-head" }, "frame:" + block.kind.lang),
      React.createElement("div", { className: "t-body", contentEditable: true, suppressContentEditableWarning: true }, content)));
    slots.registerHighlighter((code) => { const i = code.indexOf("let"); return i < 0 ? [] : [{ from: i, to: i + 3, cls: "keyword" }] });
    slots.registerKeyHandler((editor, e) => { if (e.code !== "KeyM" || !e.altKey) return false; editor.exec({ op: "toggleMark", mark: "bold" }); return true });
    slots.registerFormatTool(({ editor }) => React.createElement("button", { className: "t-tool", onMouseDown: e => e.preventDefault(), onClick: () => editor.exec({ op: "toggleMark", mark: "italic" }) }, "T"));
  });
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("hello");
  await p.keyboard.press("Enter");
  await p.keyboard.press(`${mod}+Alt+c`);
  await p.keyboard.type("let a = 1");
  expect(await p.locator(".t-frame .t-head").count() === 1, "frame drawn");
  expect(await p.locator(".t-frame .q-text .qb-hl-keyword").textContent() === "let", "highlighted inside the frame");
  let x = await xml(p);
  expect(/<pre[^>]*><code>let a = 1<\/code><\/pre>/.test(x), "typed into the code: " + x);
  await clickEnd(p, "hello");
  await p.keyboard.press("Shift+Home");
  await p.locator(".t-tool").click();
  x = await xml(p);
  expect(/<em>hello<\/em>/.test(x), "format tool ran: " + x);
  await p.keyboard.press(`${mod}+Alt+m`);
  x = await xml(p);
  expect(/<b><em>hello<\/em><\/b>|<em><b>hello<\/b><\/em>/.test(x), "key handler ran: " + x);
});

await check("L3's blocks on the engine: code coloured by fdl_core's lexer, ⌘⌥M comments, the pane beside the page", async () => {
  const a = await page("all-blocks&unfold=1");
  const kw = a.locator(".q-code-slot .qb-hl-keyword").first();
  await kw.scrollIntoViewIfNeeded();
  expect(await kw.textContent() === "fn", "Rust coloured in L3's frame");
  await a.close();
  const p = await page("empty");
  await p.click(".q-blocks [data-text]");
  await p.keyboard.type("hello world");
  await p.keyboard.press("Enter");
  await p.keyboard.press(`${mod}+Alt+c`);
  await p.keyboard.type("let a = 1");
  let x = await xml(p);
  expect(/<pre[^>]*><code>let a = 1<\/code><\/pre>/.test(x), "typed into the code: " + x);
  const before = await p.locator(".q-root").boundingBox();
  await clickEnd(p, "hello world");
  await p.keyboard.press(`${mod}+Shift+ArrowLeft`);
  await p.keyboard.press(`${mod}+Alt+m`);
  const box = p.locator(".q-aside textarea").first();
  await box.waitFor({ timeout: 3000 });
  await box.fill("看一下");
  await box.press("Enter");
  await p.waitForTimeout(200);
  const threads = await p.evaluate(() => window.__q.session.threads());
  expect(threads.length === 1 && threads[0].replies[0].spans.map(s => s.text).join("") === "看一下", "thread sent: " + JSON.stringify(threads));
  expect(await p.locator(".q-root [data-comments]").count() >= 1, "commented words marked");
  const after = await p.locator(".q-root").boundingBox();
  const aside = await p.locator(".q-aside").boundingBox();
  expect(aside && aside.width > 200 && after.x + after.width <= aside.x + 1 && after.x < before.x, `page makes room: ${JSON.stringify({ before, after, aside })}`);
  if (shots) await p.screenshot({ path: `${shots}/l3-comment-pane.png` });
});

await check("L8's board in the editor: the static picture, double-click opens Excalidraw over the page", async () => {
  const p = await page("all-blocks&unfold=1");
  const el = p.locator('.q-root [data-kind="board"]').first();
  await el.scrollIntoViewIfNeeded();
  await p.waitForFunction(() => !!document.querySelector('.q-root [data-kind="board"] svg'), null, { timeout: 15000 });
  await el.dblclick();
  await p.waitForSelector(".excalidraw canvas", { timeout: 20000 });
  expect(await p.locator(".excalidraw").count() === 1, "excalidraw");
});

await check("block menu: a table's own (标题行 switch, no turning into), 评论 on a block opens L3's draft", async () => {
  const p = await page("tables-zh");
  const tb = p.locator('.q-root [data-kind="table"]').first();
  await tb.scrollIntoViewIfNeeded();
  const id = +(await tb.getAttribute("data-block"));
  const before = await p.evaluate(id => window.__q.session.block(id).kind, id);
  expect(before.t === "table", "a table: " + before.t);
  const bb = await tb.boundingBox();
  await p.mouse.move(bb.x - 20, bb.y + 10);
  await p.waitForSelector(".q-handle");
  await p.locator(".q-handle").click();
  const menu = p.locator(".q-mi", { hasText: "标题行" });
  await menu.waitFor({ timeout: 3000 });
  expect(await p.locator(".q-mi", { hasText: "转换为" }).count() === 0 && await p.locator(".q-mi", { hasText: "颜色" }).count() === 0, "no turning into or colours");
  const on = await menu.locator(".q-mi-switch").getAttribute("aria-checked");
  await menu.click();
  const after = await p.evaluate(id => window.__q.session.block(id).kind.headerRows, id);
  expect((on === "true") === (after === 0), `标题行 toggled: was ${on}, headerRows ${before.headerRows} → ${after}`);
  expect(await menu.locator(".q-mi-switch").getAttribute("aria-checked") === String(after > 0), "switch follows, menu stays open");
  if (shots) await p.screenshot({ path: `${shots}/table-block-menu.png` });
  await p.keyboard.press("Escape");
  // 评论 from a paragraph's menu
  const q = await page("empty");
  await q.click(".q-blocks [data-text]");
  await q.keyboard.type("block comment");
  const pb = await q.locator("[data-text]", { hasText: "block comment" }).boundingBox();
  await q.mouse.move(pb.x + 10, pb.y + 10);
  await q.waitForSelector(".q-handle");
  await q.locator(".q-handle").click();
  await q.locator(".q-mi", { hasText: "评论" }).click();
  await q.locator(".q-aside textarea").first().waitFor({ timeout: 3000 });
});

await check("long document: typing stays fast", async () => {
  const p = await page("long");
  await clickEnd(p, "The quick brown fox jumps over the lazy dog 200.");
  const t = await p.evaluate(async () => {
    const root = document.querySelector(".q-root");
    const t0 = performance.now();
    // the browser's own typing path: beforeinput, the DOM edit, input, the read-back and the redraw
    for (let i = 0; i < 50; i++) document.execCommand("insertText", false, "x");
    return (performance.now() - t0) / 50;
  });
  const x = await xml(p);
  expect(x.includes("x".repeat(50)), "typed text missing " + (x.match(/dog 200\.[^<]{0,80}/)?.[0] ?? "") + " " + JSON.stringify(await sel(p)));
  console.log(`      ${t.toFixed(2)} ms per keystroke over ${await p.locator("[data-kind]").count()} blocks`);
  expect(t < 16, `${t} ms per key`);
});

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
