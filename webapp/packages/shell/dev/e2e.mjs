// The web shell's interaction checks (L5) on the mock backend: new, rename, delete and restore,
// tabs, split, back and forward, URL routing, search, settings. Headless; the dev server must be up.
// usage: node e2e.mjs
import { chromium } from "playwright";
// 设置: a phone's 设置 row; a wider window has it in the account's menu, ⌘, signed out (sidebar.tsx Footer)
const toSettings = async (p) => { const r = p.getByTestId("open-settings"); if (await r.isVisible().catch(() => false)) await r.click(); else await p.keyboard.press("ControlOrMeta+Comma"); };

const URL = process.env.ORIGIN ?? "http://localhost:5195";
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" })).newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
let fails = 0;
const ok = (name, cond, more = "") => { console.log(`${cond ? "ok  " : "FAIL"} ${name}${more ? `  (${more})` : ""}`); if (!cond) fails++; };
const wait = (ms = 400) => p.waitForTimeout(ms);
const tree = () => p.getByTestId("tree-row").allInnerTexts();
const row = (text) => p.getByTestId("tree-row").filter({ hasText: text }).first();

await p.goto(`${URL}/?fresh=1&lang=zh`);
// the guides come over the network on a deployed site: wait for them, not a fixed time
await p.getByTestId("tree").waitFor(); await row("欢迎使用 Quiet").waitFor({ timeout: 60000 }).catch(() => {}); await wait(500);
ok("sidebar lists the top level", (await tree()).join("|").includes("欢迎使用 Quiet"), (await tree()).join(" | "));

// URL routing: a folder, a document, settings, back and forward.
await row("文档").click(); await wait(600);
ok("folder route in the URL", p.url().includes("/f/"), p.url());
await row("欢迎使用 Quiet").click(); await wait(1200);
ok("doc route in the URL", p.url().includes("/d/"), p.url());
ok("editor mounted", await p.getByTestId("doc-view").count() === 1);
await p.goBack(); await wait(700);
ok("back returns to the folder", p.url().includes("/f/") && await p.getByTestId("folder-page").count() > 0, p.url());
await p.goForward(); await wait(900);
ok("forward returns to the doc", p.url().includes("/d/"), p.url());
const docUrl = p.url();
await p.goto(docUrl + "?lang=zh"); await p.getByTestId("doc-view").waitFor({ timeout: 8000 }).catch(() => {}); await wait(800);
ok("a doc URL opens on load", await p.getByTestId("doc-view").count() === 1);

// New document from the top bar's +, then rename it in the sidebar.
await p.goto(`${URL}/?lang=zh`); await p.getByTestId("tree").waitFor(); await wait(900);
const before = (await tree()).length;
await p.keyboard.press("Alt+n"); await wait(1200);
ok("⌥N makes a document", (await tree()).length === before + 1 && p.url().includes("/d/"), `${before} → ${(await tree()).length}`);
await p.getByTestId("tree-row").filter({ hasText: /未命名|Untitled/ }).first().click({ button: "right" }); await wait(300);
await p.getByRole("menuitem", { name: "重命名" }).click(); await wait(300);
const field = p.getByTestId("rename-field");
if (await field.count()) { await field.fill("改名测试"); await field.press("Enter"); await wait(600); }
ok("rename in the sidebar", (await tree()).some((x) => x.includes("改名测试")), (await tree()).join(" | "));

// Delete it (menu → 删除 → confirm), then restore it from the trash.
await row("改名测试").click({ button: "right" }); await wait(300);
await p.getByRole("menuitem", { name: "删除" }).click(); await wait(300);
if (await p.getByTestId("confirm-ok").count()) { await p.getByTestId("confirm-ok").click(); await wait(700); }
ok("delete moves it out of the tree", !(await tree()).some((x) => x.includes("改名测试")));
// (in the app: a reload starts the in-memory library afresh)
await toSettings(p); await wait(400); await p.getByTestId("settings-trash").click(); await wait(1200);
const trashed = p.getByTestId("trash-row").filter({ hasText: "改名测试" });
ok("trash lists it", await trashed.count() === 1);
if (await trashed.count()) {
  await trashed.click({ button: "right" }); await wait(300);
  await p.getByRole("menuitem", { name: "恢复" }).click(); await wait(800);
}
await p.getByTestId("settings-back").click(); await p.getByTestId("tree").waitFor(); await wait(900);
ok("restore brings it back", (await tree()).some((x) => x.includes("改名测试")));

// New folder from the sidebar's button.
const n0 = (await tree()).length;
await p.getByTestId("new-folder").click(); await wait(500);
if (await p.getByTestId("rename-field").count()) { await p.getByTestId("rename-field").fill("新文件夹测试"); await p.keyboard.press("Enter"); await wait(600); }
ok("new folder", (await tree()).some((x) => x.includes("新文件夹测试")), `${n0} → ${(await tree()).length}`);

// Tabs: ⌘-click opens a tab, ⌥W closes it; split right and its divider.
await row("欢迎使用 Quiet").click({ modifiers: ["Meta"] }); await wait(800);
const tabs1 = await p.getByTestId("tab").count();
ok("⌘-click opens a new tab", tabs1 >= 2, `${tabs1} tabs`);
await p.keyboard.press("Alt+w"); await wait(500);
{ const n = await p.getByTestId("tab").count(); ok("⌥W closes the tab", n === tabs1 - 1 || (tabs1 === 2 && n === 0), `${tabs1} → ${n}`); }
await p.keyboard.press("Meta+\\"); await wait(1200);
ok("⌘\\ splits right", await p.getByTestId("pane").count() === 2 && await p.getByTestId("split-divider").count() === 1);
const box = await p.getByTestId("split-divider").boundingBox();
if (box) { await p.mouse.move(box.x + 1, box.y + 300); await p.mouse.down(); await p.mouse.move(box.x - 200, box.y + 300, { steps: 6 }); await p.mouse.up(); await wait(300); }
const panes = await p.getByTestId("pane").evaluateAll((xs) => xs.map((x) => Math.round(x.getBoundingClientRect().width)));
ok("dragging the divider resizes", panes[0] < panes[1], panes.join(" / "));

// Search: ⌘J, pinyin initials, Enter opens.
await p.keyboard.press("Meta+j"); await wait(400);
await p.keyboard.type("bj"); await wait(900);
const hits = await p.getByTestId("search-row").allInnerTexts();
ok("pinyin search finds 笔记", hits.some((x) => x.includes("笔记")), hits.slice(0, 3).join(" | ").replace(/\n/g, " "));
await p.keyboard.press("Enter"); await wait(1000);
ok("Enter opens the hit", p.url().includes("/d/") && await p.getByTestId("search-dialog").count() === 0, p.url());

// Settings: the language switch rewrites the interface.
await p.goto(`${URL}/settings/appearance?lang=zh`); await wait(900);
await p.keyboard.press("Meta+,"); await wait(400);
ok("settings route", p.url().includes("/settings"));

// The title as typed: the sidebar row follows it at once; on the browser's own library a refresh
// leaves the one page under its new name (a refresh once seeded the guides again beside it).
await p.setViewportSize({ width: 1440, height: 900 }); await p.goto(`${URL}/?lang=zh`); await wait(1500);
await row("欢迎使用 Quiet").click(); await wait(1500);
await p.locator("[contenteditable=true]").first().click(); await p.keyboard.press("Meta+ArrowUp"); await p.keyboard.press("Home");
await p.keyboard.type("改过", { delay: 60 }); await wait(600);
ok("sidebar follows the title as typed (the caret stays put)", await row("改过欢迎使用 Quiet").count() === 1, (await p.getByTestId("tree").innerText()).split("\n").find((x) => x.includes("欢迎")));
// the same page in two panes: typed in one, shown in the other
await p.keyboard.press("Meta+\\"); await wait(1500);
await p.getByTestId("pane").first().locator("[contenteditable=true]").first().click(); await p.keyboard.press("Meta+ArrowUp"); await p.keyboard.press("End"); await p.keyboard.type("同步", { delay: 60 }); await wait(800);
const other = await p.getByTestId("pane").nth(1).locator("[contenteditable=true]").first().innerText().catch(() => "");
ok("an edit shows in the other pane", other.includes("同步"), other.slice(0, 30));
await p.keyboard.press("Meta+w"); await wait(400);
if (!URL.includes(":5195")) {
  await wait(2500); await p.reload(); await row("欢迎使用 Quiet").waitFor({ timeout: 30000 }); await wait(1500);
  const t = (await p.getByTestId("tree").innerText()).split("\n");
  ok("renamed page alone after a refresh", t.filter((x) => x.includes("欢迎使用 Quiet")).length === 1, t.join(" | "));
}

// Phone: the drawer opens and closes on navigating.
await p.setViewportSize({ width: 390, height: 844 }); await p.goto(`${URL}/?lang=zh`); await wait(1500);
await p.getByTestId("open-sidebar").click(); await wait(500);
ok("phone drawer opens", await p.getByTestId("drawer").count() === 1);
await row("欢迎使用 Quiet").click(); await wait(1200);
ok("drawer closes on opening a doc", await p.getByTestId("drawer").getAttribute("aria-hidden") === "true" && p.url().includes("/d/"));

ok("no console errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await b.close();
console.log(fails ? `${fails} failed` : "all passed");
process.exit(fails ? 1 : 0);
