// Screenshots of the 组件库 page (gallery/), headless and one at a time: every page, light and dark,
// at a desktop browser's size (1440×900) and a phone's (390×844), plus the floating pieces opened
// (a menu with its submenu, a select, a dialog, a tooltip, toasts). Start the gallery first
// (`npm run gallery`), then `node scripts/shots.mjs <out dir> [url]`.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const out = process.argv[2] ?? "shots";
const url = process.argv[3] ?? "http://localhost:5190/";
fs.mkdirSync(out, { recursive: true });
const errors = [];
// ONLY=all,pages,pair,open runs just those groups
const want = (k) => !process.env.ONLY || process.env.ONLY.split(",").includes(k);
const browser = await chromium.launch({ headless: true });
const sizes = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };

async function open(size, look, query, mobile = false) {
  const ctx = await browser.newContext({ viewport: sizes[size], deviceScaleFactor: 2, colorScheme: look === "dark" ? "dark" : "light", isMobile: mobile, hasTouch: mobile, locale: "zh-CN" });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${size}/${look}/${query}: ${m.text()}`) });
  page.on("pageerror", (e) => errors.push(`${size}/${look}/${query}: ${e.message}`));
  await page.goto(`${url}?look=${look}&${query}`);
  await page.waitForSelector("[data-page]");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  return { ctx, page };
}

if (want("all")) for (const size of Object.keys(sizes)) {
  for (const look of ["light", "dark"]) {
    // every page, one after another
    const { ctx, page } = await open(size, look, "all=1", size === "phone");
    await page.screenshot({ path: path.join(out, `all-${size}-${look}.png`), fullPage: true });
    await ctx.close();
  }
}
// each page on its own, the desktop's size (to set beside the desktop 组件库's: tools/web-tokens/compare.py)
const pages = process.env.PAGES ? process.env.PAGES.split(",") : ["按钮", "输入", "选择控件", "标签", "菜单", "对话框", "卡片", "提示", "工具栏", "日历与命令", "状态", "图标", "文案", "Token"];
if (want("pages")) for (const look of ["light", "dark"]) {
  for (const name of pages) {
    const { ctx, page } = await open("desktop", look, `page=${encodeURIComponent(name)}`);
    await page.screenshot({ path: path.join(out, `page-${name}-${look}.png`) });
    await ctx.close();
  }
}
// side by side, light and dark, on a desktop
if (want("pair")) {
  const { ctx, page } = await open("desktop", "pair", "all=1");
  await page.screenshot({ path: path.join(out, `all-desktop-pair.png`), fullPage: true });
  await ctx.close();
}

// the floating pieces, opened
if (want("open")) for (const size of Object.keys(sizes)) {
  for (const look of ["light", "dark"]) {
    const shot = async (name, page) => page.screenshot({ path: path.join(out, `open-${name}-${size}-${look}.png`) });
    let { ctx, page } = await open(size, look, "page=菜单", size === "phone");
    await page.getByRole("button", { name: "更多" }).first().click();
    await page.getByRole("menuitem", { name: "导出为" }).hover();
    await page.waitForTimeout(400);
    await page.getByRole("menuitem", { name: "导出为" }).click();
    await page.waitForTimeout(300);
    await shot("menu", page);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
    await page.getByText("在这里右键").click({ button: "right", position: { x: 60, y: 30 } });
    await page.waitForTimeout(300);
    await shot("context-menu", page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "筛选" }).click();
    await page.waitForTimeout(300);
    await shot("popover", page);
    await ctx.close();

    ({ ctx, page } = await open(size, look, "page=输入", size === "phone"));
    await page.locator("[data-slot=select-trigger]").first().click(); // not the phone gallery's own page picker (a native select)
    await page.waitForTimeout(300);
    await shot("select", page);
    await ctx.close();

    ({ ctx, page } = await open(size, look, "page=对话框", size === "phone"));
    await page.getByRole("button", { name: "新增字段…" }).click();
    await page.waitForTimeout(400);
    await shot("dialog", page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "删除…" }).click();
    await page.waitForTimeout(400);
    await shot("alert", page);
    await ctx.close();

    ({ ctx, page } = await open(size, look, "page=提示", size === "phone"));
    await page.getByRole("button", { name: "新建" }).hover();
    await page.waitForTimeout(300);
    await shot("tooltip", page);
    for (const b of ["成功", "出错", "带操作"]) { await page.getByRole("button", { name: b, exact: true }).click(); await page.waitForTimeout(150) }
    await page.waitForTimeout(500);
    await shot("toasts", page);
    await ctx.close();

    ({ ctx, page } = await open(size, look, "page=工具栏", size === "phone"));
    await page.getByRole("toolbar").getByRole("button").first().click();
    await page.waitForTimeout(300);
    await shot("toolbar-menu", page);
    await ctx.close();
  }
}
await browser.close();
if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1 }
console.log(`shots in ${out}`);
