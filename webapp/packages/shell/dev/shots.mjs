// The web shell's screenshots, the same states as dev/desktop's (L5): headless Chromium, one page at
// a time, desktop 1440×900 and phone 390×844, light and dark. The dev server must be up (port 5195).
// usage: node shots.mjs <out dir> [name filter]
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
// 设置: a phone's 设置 row; a wider window has it in the account's menu, ⌘, signed out (sidebar.tsx Footer)
const toSettings = async (p) => { const r = p.getByTestId("open-settings"); if (await r.isVisible().catch(() => false)) await r.click(); else await p.keyboard.press("ControlOrMeta+Comma"); };

const [, , out = "/tmp/l5-web", only = ""] = process.argv;
mkdirSync(out, { recursive: true });
const URL = "http://localhost:5195";
const wait = (p, ms = 500) => p.waitForTimeout(ms);
const row = (p, text) => p.locator("[data-testid=sidebar] [data-row-path], [data-testid=sidebar] button, [data-testid=settings-nav] button").filter({ hasText: text }).first();

const desktop = {
  home: async () => {},
  "home-tree": async (p) => { await row(p, "文档").click(); await wait(p, 700); },
  "sidebar-menu": async (p) => { await row(p, "文档").click(); await wait(p, 500); await row(p, "文档").click({ button: "right" }); await wait(p); },
  doc: async (p) => { await row(p, "欢迎使用 Quiet").click(); await wait(p, 1500); },
  docmenu: async (p) => { await row(p, "欢迎使用 Quiet").click(); await wait(p, 1200); await p.getByTestId("doc-more").click(); await wait(p); },
  docinfo: async (p) => { await row(p, "欢迎使用 Quiet").click(); await wait(p, 1200); await p.getByTestId("doc-more").click(); await wait(p, 300); await p.getByRole("menuitem", { name: "文档信息" }).click(); await wait(p, 900); },
  history: async (p) => { await row(p, "欢迎使用 Quiet").click(); await wait(p, 1200); await p.getByTestId("doc-more").click(); await wait(p, 300); await p.getByRole("menuitem", { name: "版本历史" }).click(); await wait(p, 1500); },
  search: async (p) => { await p.keyboard.press("Meta+j"); await wait(p, 700); },
  "search-pinyin": async (p) => { await p.keyboard.press("Meta+j"); await wait(p, 400); await p.keyboard.type("bj"); await wait(p, 900); },
  "folder-list": async (p) => { await row(p, "文档").click(); await wait(p, 500); await p.getByTestId("folder-view").click(); await wait(p, 300); await p.getByRole("menuitemcheckbox", { name: "列表" }).click(); await wait(p, 600); },
  "new-menu": async (p) => { await p.getByTestId("folder-new").click(); await wait(p); },
  tabs: async (p) => {
    await row(p, "欢迎使用 Quiet").click({ modifiers: ["Meta"] }); await wait(p, 600);
    await row(p, "文档").click({ modifiers: ["Meta"] }); await wait(p, 600);
    await p.keyboard.press("Meta+\\"); await wait(p, 1500);
  },
  ...Object.fromEntries(["general", "appearance", "editing", "shortcuts", "sync", "changelog", "about"].map((k) => [`settings-${k}`, async (p) => { await toSettings(p); await wait(p, 500); await p.getByTestId(`settings-${k}`).click(); await wait(p, 900); }])),
  comments: async (p) => { await p.goto(`${URL}/comments/Quiet%20Notes`); await wait(p, 2500); },
  assets: async (p) => { await p.goto(`${URL}/assets/Quiet%20Notes`); await wait(p, 2500); },
  templates: async (p) => { await p.goto(`${URL}/templates`); await wait(p, 1500); },
  trash: async (p) => { await toSettings(p); await wait(p, 400); await p.getByTestId("settings-trash").click(); await wait(p, 900); },
};
const phone = {
  "phone-home": async () => {},
  "phone-drawer": async (p) => { await p.getByTestId("open-sidebar").click(); await wait(p, 600); },
  "phone-doc": async (p) => { await p.getByTestId("open-sidebar").click(); await wait(p, 500); await row(p, "欢迎使用 Quiet").click(); await wait(p, 1500); },
  "phone-search": async (p) => { await p.getByTestId("open-search").click(); await wait(p, 400); await p.keyboard.type("bj"); await wait(p, 900); },
};

const b = await chromium.launch();
for (const look of ["light", "dark"]) {
  for (const [set, size] of [[desktop, { width: 1440, height: 900 }], [phone, { width: 390, height: 844 }]]) {
    for (const [name, act] of Object.entries(set)) {
      if (only && !name.includes(only)) continue;
      const ctx = await b.newContext({ viewport: size, deviceScaleFactor: 2, colorScheme: look, isMobile: size.width < 500, hasTouch: size.width < 500 });
      const p = await ctx.newPage();
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      await p.goto(`${URL}/?fresh=1&look=${look}`);
      await p.getByTestId("tree").or(p.getByTestId("top-bar")).first().waitFor();
      await wait(p, 1800);
      try { await act(p); await p.screenshot({ path: `${out}/${name}-${look}.png` }); }
      catch (e) { console.log(`${name}-${look}: ${e.message.split("\n")[0]}`); }
      if (errors.length) console.log(`${name}-${look}: ${errors.slice(0, 3).join(" | ")}`);
      await ctx.close();
    }
  }
}
await b.close();
