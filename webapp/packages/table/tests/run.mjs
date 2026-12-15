// The 数据库 page in a headless browser (the playground: `npm run playground`, then `node tests/run.mjs`):
// keys and clicks as a person would, every edit landing in the file the Worker holds (SQLite in wasm);
// at the end those bytes are read back by the desktop's `quiet` CLI (QUIET, `quiet` on the PATH).
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const url = process.env.URL ?? "http://localhost:5192/";
// BROWSER=webkit: Safari's engine (what iOS runs every browser on)
const kind = process.env.BROWSER === "webkit" ? webkit : chromium;
const browser = await kind.launch({ headless: true });
const errors = [];
let passed = 0;
const ok = (name) => { passed++; console.log(`  ✓ ${name}`) };

async function open(query = "", size = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, locale: "zh-CN" });
  if (kind === chromium) await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()) });
  await page.goto(url + query);
  await page.waitForSelector("[data-testid=table-grid]");
  await page.waitForTimeout(300);
  return { ctx, page };
}
/** An option: clicked, or for a Select's whose last options sit under its scroll arrow (WebKit),
 *  focused and chosen by keyboard. */
async function pick(page, o) {
  const opt = page.getByRole("option", o);
  if (await opt.getAttribute("data-slot") === "select-item") { await opt.focus(); await page.keyboard.press("Enter") }
  else await opt.click();
}
const cell = (page, row, col) => page.locator(`.qt-c[data-ri="${row}"][data-fj="${col}"]`);
const text = async (page, row, col) => (await cell(page, row, col).innerText()).trim();
/** A tool's panel, opened (pressing its button again would shut it). */
async function panelOf(page, k) {
  const pn = page.getByTestId(`panel-${k}`);
  if (!(await pn.isVisible())) await page.getByTestId(`tool-${k}`).click();
  await pn.waitFor();
  return pn;
}
async function closePanels(page) { for (let i = 0; i < 3 && await page.locator("[data-testid^=panel-]").count(); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(80) } }
/** A click by the pointer where the element is (Playwright's own click scrolls the grid first, and its columns are drawn as they come in sight). */
async function press(loc) { const b = await loc.boundingBox(); await loc.page().mouse.click(b.x + b.width / 2, b.y + b.height / 2) }
const saved = async (page) => { await page.evaluate(() => window.__t.flush()); await page.waitForTimeout(100) };

const { page } = await open("?file=" + encodeURIComponent("数据库/阅读清单.sqlite"));

// typing on a selected cell replaces it; Enter writes it and moves down
await cell(page, 0, 0).click();
await page.keyboard.type("网页里改的书名");
await page.keyboard.press("Enter");
assert.equal(await text(page, 0, 0), "网页里改的书名");
assert.equal(await page.locator(".qt-c[data-head]").getAttribute("data-ri"), "1");
ok("type into a cell, Enter moves down");

// F2 edits what is there; Esc drops the change
await cell(page, 1, 1).click();
await page.keyboard.press("F2");
await page.keyboard.type("（改）");
await page.keyboard.press("Escape");
assert.equal(await text(page, 1, 1), "唐纳德·诺曼");
await cell(page, 1, 1).dblclick();
await page.keyboard.press("End");
await page.keyboard.type("（改）");
await page.keyboard.press("Tab");
assert.equal(await text(page, 1, 1), "唐纳德·诺曼（改）");
ok("F2 / double click edit, Esc drops, Tab writes");

// ⌘Z / ⇧⌘Z
await page.keyboard.press("ControlOrMeta+z");
assert.equal(await text(page, 1, 1), "唐纳德·诺曼");
await page.keyboard.press("ControlOrMeta+Shift+z");
assert.equal(await text(page, 1, 1), "唐纳德·诺曼（改）");
ok("undo / redo");

// a single select: the options list, a new option typed
await cell(page, 3, 2).dblclick();
await page.getByPlaceholder("搜索或新建选项").fill("暂停");
await page.getByText("新建选项").click();
await page.waitForTimeout(100);
assert.match(await text(page, 3, 2), /暂停/);
ok("single select: a new option");

// the checkbox and stars take clicks
const fields = await page.locator(".qt-hc[data-testid^=th-]").allInnerTexts();
const col = (name) => fields.findIndex(f => f.trim() === name);
const owned = col("已购买");
if (owned >= 0) {
  await page.locator(".qt-scroll").evaluate((el, x) => { el.scrollLeft = x }, 2000);
  await page.waitForTimeout(150);
  await press(cell(page, 3, owned).locator("[role=checkbox]"));
  assert.equal(await cell(page, 3, owned).locator("[role=checkbox]").getAttribute("data-state"), "checked");
  ok("checkbox click");
}
await page.locator(".qt-scroll").evaluate(el => { el.scrollLeft = 0 });
await page.waitForTimeout(150);
const rating = col("评分");
await cell(page, 3, rating).hover();
await press(cell(page, 3, rating).locator(".qt-stars > span").nth(3));
assert.equal(await cell(page, 3, rating).locator(".qt-stars > span:not([data-off])").count(), 4);
ok("stars click");

// 添加记录 (the bar): a new row, its title being edited
await page.getByTestId("add-record").click();
await page.waitForTimeout(200);
await page.keyboard.type("网页新加的一条");
await page.keyboard.press("Enter");
await page.waitForTimeout(100);
assert.equal(await page.locator(".qt-foot .qt-gut").innerText(), "21 条");
ok("add a record");

// 添加字段: the form, a single select field
await page.getByTestId("add-field").click();
await page.getByTestId("field-name").fill("网页字段");
await page.getByTestId("field-type").click();
await pick(page, { name: "单选" });
await page.getByTestId("field-ok").click();
await page.waitForTimeout(200);
assert.ok(await page.getByTestId("th-网页字段").isVisible());
ok("add a field");

// 筛选: 状态 is 在读
await panelOf(page, "filter");
await page.getByTestId("add-cond").click();
const panel = page.getByTestId("panel-filter");
await panel.locator("button[role=combobox]").first().click();
await pick(page, { name: "状态", exact: true });
await panel.getByText("请选择选项").click();
await pick(page, { name: "在读" });
await closePanels(page);
await page.waitForTimeout(200);
const reading = await page.locator(".qt-foot .qt-gut").innerText();
assert.equal(reading, "5 条", reading);
ok("filter");
// clear it again
await panelOf(page, "filter");
await page.getByTestId("panel-filter").getByRole("button", { name: "删除" }).click();
await closePanels(page);
await page.waitForTimeout(100);
assert.equal(await page.locator(".qt-foot .qt-gut").innerText(), "21 条");

// 分组 by 状态, fold one group
await panelOf(page, "group");
await page.getByTestId("panel-group").getByRole("button", { name: "添加条件" }).click();
await page.getByTestId("panel-group").locator("button[role=combobox]").first().click();
await pick(page, { name: "状态", exact: true });
await closePanels(page);
await page.waitForTimeout(200);
const groups = await page.getByTestId("group-head").count();
assert.ok(groups >= 4, `groups ${groups}`);
ok(`group (${groups} groups)`);

// 排序 by 页数 descending
await panelOf(page, "sort");
await page.getByTestId("panel-sort").getByRole("button", { name: "添加条件" }).click();
await page.getByTestId("panel-sort").locator("button[role=combobox]").first().click();
await pick(page, { name: "页数", exact: true });
await page.getByTestId("panel-sort").getByText("9 → 0").click();
await closePanels(page);
ok("sort");

// 行高 and 填色
await panelOf(page, "height");
await page.getByTestId("panel-height").getByText("高", { exact: true }).click();
await closePanels(page);
await panelOf(page, "color");
await page.getByTestId("panel-color").getByRole("button", { name: "添加条件" }).click();
await closePanels(page);
ok("row height, colour rule");

// 搜索
await page.getByTestId("find").click();
await page.getByTestId("find-bar").locator("input").fill("心理学");
await page.waitForTimeout(150);
assert.ok(await page.locator(".qt-c[data-found]").count() > 0);
await page.keyboard.press("Escape");
ok("find");

// 记录详情
if (process.env.DEBUG_SHOT) await page.screenshot({ path: process.env.DEBUG_SHOT });
await page.locator(".qt-scroll").evaluate(el => { el.scrollLeft = 0 });
await page.waitForTimeout(150);
const first = page.locator('.qt-c[data-fj="0"]').first();
await first.hover();
await first.getByTestId("open-record").click();
await page.getByTestId("record-panel").waitFor();
assert.ok((await page.getByTestId("record-title").inputValue()).length > 0);
await page.getByTestId("record-panel").getByRole("button", { name: "关闭" }).click();
ok("record panel");

// what the Worker wrote: read by the desktop
await saved(page);
const bytes = await page.evaluate(() => window.__t.read("数据库/阅读清单.sqlite"));
const dir = mkdtempSync(path.join(tmpdir(), "quiet-web-table-"));
mkdirSync(path.join(dir, "数据库"));
writeFileSync(path.join(dir, "数据库", "阅读清单.sqlite"), Buffer.from(bytes));
const out = execFileSync(process.env.QUIET ?? "quiet", ["table", "数据库/阅读清单"], { env: { ...process.env, QUIET_MD_HOME: dir }, encoding: "utf8" });
rmSync(dir, { recursive: true, force: true });
for (const want of ["(21 rows)", "| 网页里改的书名 |", "唐纳德·诺曼（改）", "网页新加的一条", "网页字段: single_select", "暂停"]) assert.ok(out.includes(want), `quiet table lacks ${want}:\n${out.slice(0, 1500)}`);
assert.match(out, /views: .*\(grid\)/);
ok("the desktop's quiet CLI reads every edit back");

await browser.close();
if (errors.length) { console.error("page errors:\n" + errors.join("\n")); process.exit(1) }
console.log(`e2e: ${passed} passed`);
