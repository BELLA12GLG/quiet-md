// Screenshots of every 数据库 view, desktop (1440×900) and phone (390×844), light and dark, from the playground
// (`npm run playground` first). OUT picks the folder (default ./shots).
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const url = process.env.URL ?? "http://localhost:5192/";
const out = process.env.OUT ?? "shots";
mkdirSync(out, { recursive: true });
const file = "?file=" + encodeURIComponent("数据库/阅读清单.sqlite");
const browser = await chromium.launch({ headless: true });
const errors = [];

/** Opens a tool panel by its button, or on a phone the toolbar's overflow first. */
async function tool(page, k) {
  const b = page.getByTestId(`tool-${k}`);
  if (await b.isVisible()) await b.click();
  else { await page.getByTestId("table-more").click(); await page.getByTestId(`tool-${k}`).click() }
  await page.getByTestId(`panel-${k}`).waitFor();
}

const scenes = {
  grid: async () => {},
  "field-menu": async (page) => { await page.locator(".qt-hc").nth(2).click({ button: "right" }) },
  "field-form": async (page) => { await page.getByTestId("add-field").click(); await page.getByTestId("field-type").click(); await page.getByRole("option", { name: "单选" }).click() },
  "cell-select": async (page) => { await page.locator('.qt-c[data-ri="2"][data-fj="2"]').dblclick() },
  "cell-date": async (page) => { await page.locator('.qt-scroll').evaluate(el => { el.scrollLeft = 900 }); await page.waitForTimeout(100); await page.locator('.qt-c[data-ri="2"][data-fj="7"]').dblclick() },
  "cell-menu": async (page) => { await page.locator('.qt-c[data-ri="3"][data-fj="1"]').click({ button: "right" }) },
  filter: async (page) => {
    await tool(page, "filter"); await page.getByTestId("add-cond").click();
    const pn = page.getByTestId("panel-filter");
    await pn.locator("button[role=combobox]").first().click(); await page.getByRole("option", { name: "状态", exact: true }).click();
    await pn.getByText("请选择选项").click(); await page.getByRole("option", { name: "在读" }).click(); await page.keyboard.press("Escape");
  },
  group: async (page) => {
    await tool(page, "group"); await page.getByTestId("panel-group").getByRole("button", { name: "添加条件" }).click();
    await page.getByTestId("panel-group").locator("button[role=combobox]").first().click(); await page.getByRole("option", { name: "状态", exact: true }).click();
    await page.keyboard.press("Escape"); await page.waitForTimeout(80); await page.keyboard.press("Escape");
  },
  sort: async (page) => {
    await tool(page, "sort"); await page.getByTestId("panel-sort").getByRole("button", { name: "添加条件" }).click();
    await page.getByTestId("panel-sort").locator("button[role=combobox]").first().click(); await page.getByRole("option", { name: "页数", exact: true }).click();
  },
  fields: async (page) => { await tool(page, "fields") },
  height: async (page) => { await tool(page, "height"); await page.getByTestId("panel-height").getByText("高", { exact: true }).click() },
  color: async (page) => { await tool(page, "color"); await page.getByTestId("panel-color").getByRole("button", { name: "添加条件" }).click() },
  find: async (page) => { await page.getByTestId("find").click(); await page.getByTestId("find-bar").locator("input").fill("心理学"); await page.waitForTimeout(150) },
  record: async (page) => { const c = page.locator('.qt-c[data-ri="1"][data-fj="0"]'); await c.hover(); await c.getByTestId("open-record").click(); await page.getByTestId("record-panel").waitFor() },
  doc: null,
  "doc-full": null,
};

for (const [size, vp] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  for (const theme of ["light", "dark"]) {
    for (const [name, act] of Object.entries(scenes)) {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, locale: "zh-CN", hasTouch: size === "phone", isMobile: size === "phone" });
      const page = await ctx.newPage();
      page.on("pageerror", e => errors.push(`${size}/${theme}/${name}: ${e.message}`));
      const q = name.startsWith("doc") ? "?view=doc" : file;
      await page.goto(url + q + "&theme=" + theme);
      await page.waitForSelector("[data-testid=table-grid]");
      await page.waitForTimeout(400);
      try {
        if (name === "doc") await page.getByTestId("table-inline").scrollIntoViewIfNeeded();
        else if (name === "doc-full") { await page.getByTestId("table-inline").hover(); await page.getByTestId("table-expand").click(); await page.getByTestId("table-page").waitFor() }
        else await act(page);
        await page.waitForTimeout(350);
        if (name === "doc") await page.evaluate(() => window.scrollBy(0, -120));
        await page.screenshot({ path: `${out}/${size}-${theme}-${name}.png` });
      } catch (e) { errors.push(`${size}/${theme}/${name}: ${e.message.split("\n")[0]}`) }
      await ctx.close();
    }
  }
}
await browser.close();
if (errors.length) { console.error(errors.join("\n")); process.exit(1) }
console.log(`shots in ${out}`);
