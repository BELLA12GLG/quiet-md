// The 数据库 cases of the web's end-to-end list (e2e-cases-draft.md, DB-001…DB-024), each against the
// desktop's behaviour, in the playground (`npm run playground`, then `node tests/cases.mjs`; BROWSER=webkit
// for Safari's engine). Every case opens a fresh page (the Worker seeded anew), so they stand alone.
// ONLY=DB-007,DB-011 runs some.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";

const url = process.env.URL ?? "http://localhost:5192/";
const kind = process.env.BROWSER === "webkit" ? webkit : chromium;
const only = (process.env.ONLY ?? "").split(",").filter(Boolean);
const browser = await kind.launch({ headless: true });
const MOD = process.platform === "darwin" ? "Meta" : "Control";
let passed = 0, failed = 0;
const READING = "?file=" + encodeURIComponent("数据库/阅读清单.sqlite");

async function open(query = READING, size = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, locale: "zh-CN", acceptDownloads: true });
  if (kind === chromium) await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  await page.goto(url + query);
  await page.waitForSelector("[data-testid=table-grid]");
  await page.waitForTimeout(300);
  return page;
}
async function pick(page, o) {
  const opt = page.getByRole("option", o);
  if (await opt.getAttribute("data-slot") === "select-item") { await opt.focus(); await page.keyboard.press("Enter") }
  else await opt.click();
}
const cell = (page, row, col) => page.locator(`.qt-c[data-ri="${row}"][data-fj="${col}"]`);
const left = async (page) => { await page.getByTestId("table-grid").first().evaluate(el => { el.scrollLeft = 0 }); await page.waitForTimeout(100) };
async function panelOf(page, k) {
  const pn = page.getByTestId(`panel-${k}`);
  if (!(await pn.isVisible())) await page.getByTestId(`tool-${k}`).click();
  await pn.waitFor();
  return pn;
}
const text = async (page, row, col) => (await cell(page, row, col).innerText()).trim();
const count = async (page) => Number((await page.locator(".qt-foot .qt-gut").innerText()).replace(/\D/g, ""));
const head = (page) => page.locator(".qt-c[data-head]");
/** The column a header named `name` is in (its data-fj), scrolled into sight. */
async function col(page, name) {
  const th = page.getByTestId(`th-${name}`);
  await th.evaluate(e => e.scrollIntoView({ inline: "center", block: "nearest" }));
  await page.waitForTimeout(100);
  const ths = page.locator(".qt-headrow > .qt-hc");
  const n = await ths.count();
  const names = []; for (let i = 0; i < n; i++) names.push((await ths.nth(i).getAttribute("data-testid"))?.slice(3));
  // drawn columns skip the ones scrolled past: find by the cells' own data-fj under the header's x
  const b = await th.boundingBox(), cells = page.locator(".qt-c[data-ri='0']");
  for (let i = 0; i < await cells.count(); i++) { const c = cells.nth(i), cb = await c.boundingBox(); if (cb && Math.abs(cb.x - b.x) < 2) return Number(await c.getAttribute("data-fj")) }
  throw new Error(`no column ${name} (${names.join(",")})`);
}
async function fieldMenu(page, name) {
  await page.getByTestId(`th-${name}`).click({ button: "right" });
  await page.getByRole("menu").waitFor();
}
async function addField(page, name, ty, more) {
  await page.getByTestId("add-field").click();
  await page.getByTestId("field-name").fill(name);
  await page.getByTestId("field-type").click();
  await pick(page, { name: ty, exact: true });
  if (more) await more(page.getByTestId("field-form"));
  await page.getByTestId("field-ok").click();
  await page.waitForTimeout(200);
}
const base = (page) => page.evaluate(() => window.__t.base?.());

const CASES = {
  "DB-001": async () => {
    const page = await open();
    assert.equal(await count(page), 20);
    for (const f of ["书名", "作者", "状态", "类别", "评分", "进度"]) assert.ok(await page.getByTestId(`th-${f}`).count(), f);
    assert.equal(await text(page, 0, 0), "思考，快与慢");
  },
  "DB-003": async () => {
    const page = await open();
    await page.getByTestId("add-record").click();
    await page.waitForTimeout(150);
    await page.keyboard.type("工具栏加的");
    await page.keyboard.press("Enter");
    assert.equal(await count(page), 21);
    // and the row at the bottom (＋ under the last record)
    await page.getByTestId("add-record-row").first().click();
    await page.waitForTimeout(150);
    await page.keyboard.type("底部加的");
    await page.keyboard.press("Enter");
    assert.equal(await count(page), 22);
    const all = await page.locator('.qt-c[data-fj="0"]').allInnerTexts();
    assert.ok(all.some(s => s.includes("工具栏加的")) && all.some(s => s.includes("底部加的")));
  },
  "DB-004": async () => {
    const page = await open();
    await cell(page, 0, 0).dblclick();
    await page.keyboard.press(`${MOD}+a`);
    await page.keyboard.type("测试书名");
    await page.keyboard.press("Enter");
    await page.evaluate(() => window.__t.flush());
    // what the Worker's SQLite holds, opened again
    const back = await page.evaluate(async () => { const s = await window.__t.reopen("数据库/阅读清单.sqlite"); return s });
    assert.equal(back, "测试书名");
  },
  "DB-005": async () => {
    const page = await open();
    for (const [n, ty] of [["数字列", "数字"], ["单选列", "单选"], ["日期列", "日期"], ["勾选列", "复选框"]]) {
      await addField(page, n, ty);
      assert.ok(await page.getByTestId(`th-${n}`).isVisible(), n);
    }
    const j = await col(page, "勾选列");
    assert.ok(await cell(page, 0, j).locator("[role=checkbox], button").count() > 0, "a checkbox in every row");
  },
  "DB-006": async () => {
    const page = await open();
    await fieldMenu(page, "进度");
    await page.getByRole("menuitem", { name: "修改字段/列" }).click();
    await page.getByTestId("field-name").fill("完成度");
    await page.getByTestId("field-type").click();
    await pick(page, { name: "数字", exact: true });
    await page.getByTestId("field-ok").click();
    await page.waitForTimeout(200);
    assert.ok(await page.getByTestId("th-完成度").isVisible());
    assert.equal(await page.getByTestId("th-进度").count(), 0);
    const j = await col(page, "完成度");
    assert.match(await text(page, 0, j), /^\d/, "the value kept as a number");
  },
  "DB-007": async () => {
    const page = await open();
    await addField(page, "临时列", "文本");
    const j = await col(page, "临时列");
    await cell(page, 0, j).click();
    await page.keyboard.type("留着的值");
    await page.keyboard.press("Enter");
    await fieldMenu(page, "临时列");
    await page.getByRole("menuitem", { name: "删除字段/列" }).click();
    // asked first, as the desktop's (the field's data in every record goes)
    const ask = page.getByTestId("delete-ask");
    assert.match(await ask.innerText(), /将删除该字段在 20 条记录中的数据/);
    await ask.getByRole("button", { name: "删除", exact: true }).click();
    await page.waitForTimeout(200);
    assert.equal(await page.getByTestId("th-临时列").count(), 0);
    await left(page);
    await cell(page, 0, 0).click();
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(200);
    assert.ok(await page.getByTestId("th-临时列").count());
    assert.equal(await text(page, 0, await col(page, "临时列")), "留着的值");
  },
  "DB-008": async () => {
    const page = await open();
    await addField(page, "已买", "复选框");
    const j = await col(page, "已买");
    const box = cell(page, 1, j).locator("[role=checkbox]");
    await box.click();
    assert.equal(await box.getAttribute("aria-checked"), "true");
    await box.click();
    assert.equal(await box.getAttribute("aria-checked"), "false");
    // Space on the selected cell
    await cell(page, 2, j).click({ position: { x: 4, y: 4 } });
    await page.keyboard.press(" ");
    await page.waitForTimeout(100);
    assert.equal(await cell(page, 2, j).locator("[role=checkbox]").getAttribute("aria-checked"), "true");
    await page.keyboard.press(" ");
    await page.waitForTimeout(100);
    assert.equal(await cell(page, 2, j).locator("[role=checkbox]").getAttribute("aria-checked"), "false");
  },
  "DB-009": async () => {
    const page = await open();
    // 类别 is a multiple select: an option there, then a new one
    const j = await col(page, "类别");
    await cell(page, 2, j).dblclick();
    const pop = page.locator("[cmdk-root]");
    await pop.waitFor();
    await pop.locator("input").fill("心理学");
    await page.getByRole("option", { name: "心理学", exact: true }).click();
    await pop.locator("input").fill("网页新类别");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const t = await text(page, 2, j);
    assert.ok(t.includes("心理学") && t.includes("网页新类别"), t);
    assert.ok(await cell(page, 2, j).locator("[data-slot=badge]").count() >= 2, "drawn as chips");
  },
  "DB-010": async () => {
    const page = await open();
    // 评分: stars; 进度: a bar; a currency and a date of our own
    assert.ok(await cell(page, 0, await col(page, "评分")).locator("svg").count() >= 5);
    assert.ok(await cell(page, 0, await col(page, "进度")).locator(".qt-progress").count());
    await addField(page, "价格", "货币");
    let j = await col(page, "价格");
    await cell(page, 0, j).click();
    await page.keyboard.type("12.5");
    await page.keyboard.press("Enter");
    assert.match(await text(page, 0, j), /¥\s?12\.50/);
    await addField(page, "读完那天", "日期");
    // a date is picked, as the desktop's (a calendar under the cell; typing doesn't enter one)
    j = await col(page, "读完那天");
    await cell(page, 0, j).dblclick();
    await page.getByRole("button", { name: "今天" }).click();
    await page.waitForTimeout(150);
    const d = new Date(), pad = (n) => String(n).padStart(2, "0");
    assert.equal(await text(page, 0, j), `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`);
  },
  "DB-011": async () => {
    const page = await open();
    await addField(page, "单价", "数字");
    await addField(page, "数量", "数字");
    for (const [name, v] of [["单价", "3"], ["数量", "4"]]) { const j = await col(page, name); await cell(page, 0, j).click(); await page.keyboard.type(v); await page.keyboard.press("Enter") }
    await addField(page, "总价", "公式", async (form) => {
      await form.getByTestId("formula").fill("{单价} * {数量}");
      await page.waitForTimeout(200);
    });
    const j = await col(page, "总价");
    assert.equal(await text(page, 0, j), "12");
    const ju = await col(page, "单价");
    await cell(page, 0, ju).click(); await page.keyboard.type("5"); await page.keyboard.press("Enter");
    await page.waitForTimeout(150);
    assert.equal(await text(page, 0, await col(page, "总价")), "20");
  },
  "DB-013": async () => {
    const page = await open();
    await panelOf(page, "filter");
    await page.getByTestId("add-cond").click();
    const panel = page.getByTestId("panel-filter");
    await panel.locator("button[role=combobox]").first().click();
    await pick(page, { name: "书名", exact: true });
    await panel.locator("input").last().fill("之");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    const n = await count(page);
    assert.ok(n > 0 && n < 20, `${n}`);
    for (const s of await page.locator('.qt-c[data-fj="0"]').allInnerTexts()) assert.ok(s.includes("之"), s);
    await (await panelOf(page, "filter")).getByRole("button", { name: "删除" }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    assert.equal(await count(page), 20);
  },
  "DB-014": async () => {
    const page = await open();
    await fieldMenu(page, "书名");
    await page.getByRole("menuitem", { name: "按 A 到 Z 排序" }).click();
    await page.waitForTimeout(200);
    const up = await page.locator('.qt-c[data-fj="0"]').allInnerTexts();
    await fieldMenu(page, "书名");
    await page.getByRole("menuitem", { name: "按 Z 到 A 排序" }).click();
    await page.waitForTimeout(200);
    const down = await page.locator('.qt-c[data-fj="0"]').allInnerTexts();
    assert.deepEqual(down, [...up].reverse());
    assert.notEqual(up[0], down[0]);
  },
  "DB-015": async () => {
    const page = await open();
    await fieldMenu(page, "状态");
    await page.getByRole("menuitem", { name: "按此字段分组" }).click();
    await page.waitForTimeout(200);
    const groups = page.getByTestId("group-head");
    assert.ok(await groups.count() >= 4);
    const g = await groups.first().innerText();
    assert.match(g, /\d/, "the group's count");
    const before = await page.locator(".qt-c[data-ri]").count();
    await groups.first().locator("button, [role=button], svg").first().click();
    await page.waitForTimeout(200);
    assert.ok(await page.locator(".qt-c[data-ri]").count() < before, "folded");
  },
  "DB-016": async () => {
    const page = await open();
    await fieldMenu(page, "作者");
    await page.getByRole("menuitem", { name: "隐藏字段/列" }).click();
    await page.waitForTimeout(150);
    assert.equal(await page.getByTestId("th-作者").count(), 0);
    const h0 = (await cell(page, 0, 0).boundingBox()).height;
    await page.getByTestId("tool-height").click();
    await page.getByTestId("panel-height").getByText("高", { exact: true }).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.ok((await cell(page, 0, 0).boundingBox()).height > h0);
    // and shown again from 字段配置
    await page.getByTestId("tool-fields").click();
    await page.getByTestId("panel-fields").getByRole("switch").nth(1).click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.ok(await page.getByTestId("th-作者").count());
  },
  "DB-017": async () => {
    const page = await open();
    await cell(page, 0, 0).click();
    await page.keyboard.press(`${MOD}+f`);
    await page.getByTestId("find-bar").locator("input").waitFor();
    await page.keyboard.type("沙丘");
    await page.waitForTimeout(200);
    assert.equal(await page.locator(".qt-c[data-found]").count(), 1);
    assert.ok((await page.locator(".qt-c[data-found]").innerText()).includes("沙丘"));
  },
  "DB-018": async () => {
    const page = await open();
    const name1 = await text(page, 1, 0);
    await cell(page, 1, 0).click({ button: "right" });
    await page.getByRole("menuitem", { name: "向下插入 1 行" }).click();
    await page.waitForTimeout(150);
    assert.equal(await count(page), 21, "inserted");
    assert.equal(await text(page, 2, 0), "");
    await page.keyboard.press("Escape");
    await cell(page, 0, 0).click({ button: "right" });
    await page.getByRole("menuitem", { name: "删除记录" }).click();
    await page.waitForTimeout(150);
    assert.equal(await count(page), 20, "deleted");
    assert.equal(await text(page, 0, 0), name1);
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(150);
    assert.equal(await count(page), 21, "the delete undone");
    assert.equal(await text(page, 0, 0), "思考，快与慢");
    await page.keyboard.press(`${MOD}+z`);
    await page.waitForTimeout(150);
    assert.equal(await count(page), 20, "the insert undone");
  },
  "DB-019": async () => {
    const page = await open();
    await cell(page, 3, 0).click({ button: "right" });
    await page.getByRole("menuitem", { name: "查看详情" }).click();
    const panel = page.getByTestId("record-panel");
    await panel.waitFor();
    for (const f of ["作者", "状态", "评分", "进度"]) assert.ok(await panel.getByText(f, { exact: true }).count(), f);
    const title = page.getByTestId("record-title");
    await title.fill("详情里改的");
    await title.press("Enter");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.equal(await panel.count(), 0);
    assert.equal(await text(page, 3, 0), "详情里改的");
  },
  "DB-020": async () => {
    const page = await open();
    // two rows × two columns copied, pasted four rows down
    await cell(page, 0, 0).click();
    await cell(page, 1, 1).click({ modifiers: ["Shift"] });
    const tsv = await page.evaluate(() => new Promise(ok => {
      const el = document.querySelector("[data-testid=grid-keys]");
      el.addEventListener("copy", e => setTimeout(() => ok(e.clipboardData.getData("text/plain"))), { once: true });
      el.dispatchEvent(new ClipboardEvent("copy", { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }));
    }));
    assert.equal(tsv.split("\n").filter(Boolean).length, 2);
    assert.equal(tsv.split("\n")[0].split("\t").length, 2);
    await cell(page, 4, 0).click();
    await page.evaluate((text) => {
      const d = new DataTransfer(); d.setData("text/plain", text);
      document.querySelector("[data-testid=grid-keys]").dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
    }, tsv);
    await page.waitForTimeout(150);
    assert.equal(await text(page, 4, 0), await text(page, 0, 0));
    assert.equal(await text(page, 5, 1), await text(page, 1, 1));
  },
  "DB-021": async () => {
    const page = await open();
    await page.getByTestId("table-more").click();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "导出为 CSV" }).click()]);
    assert.equal(dl.suggestedFilename(), "阅读清单.csv");
    const csv = await (async () => { const s = await dl.createReadStream(); const parts = []; for await (const c of s) parts.push(c); return Buffer.concat(parts).toString("utf8") })();
    assert.ok(csv.includes("书名") && csv.includes("思考，快与慢"));
    assert.equal(csv.replace(/^﻿/, "").split(/\r?\n/).filter(Boolean).length, 21);
    await page.evaluate(() => { window.__copied = null; const w = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = (s) => { window.__copied = s; return w(s).catch(() => {}) } });
    await page.getByRole("menu").waitFor({ state: "detached" }).catch(() => {});
    await page.getByTestId("table-more").click();
    await page.getByRole("menuitem", { name: "复制为 Markdown 表格" }).click();
    await page.waitForTimeout(200);
    const md = await page.evaluate(() => window.__copied);
    assert.ok(md.startsWith("| 书名 |"), md.slice(0, 80));
    assert.ok(md.split("\n")[1].startsWith("| --- |"));
    assert.equal(md.split("\n").length, 22);
  },
  "DB-022": async () => {
    const page = await open();
    await cell(page, 0, 0).click();
    const at = async () => [Number(await head(page).getAttribute("data-ri")), Number(await head(page).getAttribute("data-fj"))];
    await page.keyboard.press("ArrowDown"); assert.deepEqual(await at(), [1, 0]);
    await page.keyboard.press("ArrowRight"); assert.deepEqual(await at(), [1, 1]);
    await page.keyboard.press("Tab"); assert.deepEqual(await at(), [1, 2]);
    await page.keyboard.press("Shift+Tab"); await page.keyboard.press("ArrowUp"); assert.deepEqual(await at(), [0, 1]);
    await page.keyboard.press("Enter"); assert.deepEqual(await at(), [1, 1]);
    // Enter on a text cell edits it after F2; Delete clears
    await page.keyboard.press("F2");
    await page.keyboard.press("End");
    await page.keyboard.type("·加");
    await page.keyboard.press("Enter");
    assert.ok((await text(page, 1, 1)).endsWith("·加"));
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Delete");
    await page.waitForTimeout(100);
    assert.equal(await text(page, 1, 1), "");
  },
  "DB-023": async () => {
    const page = await open("?view=doc");
    const block = page.getByTestId("table-inline-head").first();
    await block.hover();
    await page.getByTestId("table-expand").first().click();
    await page.waitForTimeout(300);
    const grid = page.getByTestId("table-full").getByTestId("table-grid");
    const b = await grid.boundingBox();
    assert.ok(b.height > 600 && b.width > 1200, JSON.stringify(b));
    await page.getByTestId("table-full").getByRole("button", { name: "退出全屏" }).click();
    await page.waitForTimeout(300);
    assert.equal(await page.getByTestId("table-full").count(), 0);
    // Esc: the table's first (a cell's selection, then 搜索), then out; the focus back on 全屏
    await block.hover();
    await page.getByTestId("table-expand").first().click();
    await page.waitForTimeout(300);
    const full = page.getByTestId("table-full");
    await full.getByTestId("table-grid").locator(".qt-c[data-ri=\"0\"][data-fj=\"0\"]").click();
    await page.keyboard.press("ControlOrMeta+f");
    await page.waitForTimeout(150);
    assert.equal(await full.getByTestId("find-bar").count(), 1, "搜索 open");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.equal(await full.getByTestId("find-bar").count(), 0, "Esc shut 搜索 first");
    assert.equal(await full.count(), 1, "the full view stays");
    await full.getByTestId("table-grid").locator(".qt-c[data-ri=\"0\"][data-fj=\"0\"]").click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.equal(await full.count(), 1, "Esc cleared the selection, the full view stays");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    assert.equal(await full.count(), 0, "with nothing left, Esc leaves");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), "table-expand", "the focus is back on 全屏");
  },
};

for (const [id, run] of Object.entries(CASES)) {
  if (only.length && !only.includes(id)) continue;
  try { await run(); passed++; console.log(`  ✓ ${id}`) }
  catch (e) { failed++; console.log(`  ✗ ${id}: ${e.message.split("\n").slice(0, 3).join(" ")}`) }
}
await browser.close();
console.log(`cases (${process.env.BROWSER ?? "chromium"}): ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
