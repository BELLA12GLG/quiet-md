// The whole app, end to end (apps/web on the browser backend, `npm run dev` up on 5181): home, a
// folder, a long document, a 数据库, a board, Settings › 同步, sign-in; desktop 1440×900 and phone
// 390×844, light and dark. Headless, one page at a time.
// usage: node app-shots.mjs <out dir> [name filter]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const [, , out = "/tmp/l5-app", only = ""] = process.argv;
const URL = process.env.ORIGIN ?? "http://localhost:5181";
mkdirSync(out, { recursive: true });
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const row = (p, text) => p.getByTestId("tree-row").filter({ hasText: text }).first();
const phone = (p) => p.viewportSize().width < 500;
const side = async (p) => { if (phone(p)) { await p.getByTestId("open-sidebar").click(); await wait(p, 500); } };
const open = async (p, ...names) => { for (const n of names) { await side(p); await row(p, n).click(); await wait(p, 700); } };

const SCENES = {
  home: async () => {},
  folder: async (p) => { await open(p, "文档"); await wait(p, 1200); },
  "long-doc": async (p) => { await open(p, "文档", "书写：文字、列表与高亮块"); await wait(p, 2500); },
  table: async (p) => { await open(p, "数据库", "阅读清单"); await wait(p, 3500); },
  board: async (p) => { await open(p, "画板", "规划一次旅行"); await wait(p, 4500); },
  sync: async (p) => { await p.goto(`${URL}/settings/sync`); await wait(p, 2500); },
  "sign-in": async (p) => { await p.goto(`${URL}/sign-in`); await wait(p, 1500); },
};

const b = await chromium.launch();
for (const look of ["light", "dark"]) for (const [dev, size] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  for (const [name, act] of Object.entries(SCENES)) {
    const id = `${dev}-${name}-${look}`;
    if (only && !id.includes(only)) continue;
    const ctx = await b.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme: look, locale: "zh-CN", isMobile: size.width < 500, hasTouch: size.width < 500 });
    const p = await ctx.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await p.goto(`${URL}/`);
    await p.getByTestId("shell").waitFor({ timeout: 20000 });
    await wait(p, 2000);
    try { await act(p); await p.screenshot({ path: `${out}/${id}.png` }); }
    catch (e) { console.log(`${id}: ${e.message.split("\n")[0]}`); }
    if (errors.length) console.log(`${id}: ${errors.slice(0, 3).join(" | ")}`);
    await ctx.close();
  }
}
await b.close();
