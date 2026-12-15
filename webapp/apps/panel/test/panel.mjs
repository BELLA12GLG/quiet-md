// The panel end to end in a stand-in host (host.mjs): the build (dist/panel.html) read through
// `quiet mcp --app` on a temporary library, every call through tools/call, the web app's shell (L5) in
// its narrow layout. Under Claude desktop's CSP (the one that matters: no local address, fonts as data:):
// a page opened from the folder, typed into and saved to disk; a change made with `quiet insert` (the
// agent) shown; both at once; a 数据库 page and a board opened; the agent naming a document (open_quiet's
// path) opening it; the open page handed to the model as context; light and dark, the drawer. Then that
// MCP Apps' default CSP without 'wasm-unsafe-eval' stops the engine (as reported) and with it the page
// loads. What each CSP let the page do (csp.ts) goes to SHOTS/csp-*.json.
// usage: [QUIET_BIN=…] [SHOTS=dir] node test/panel.mjs   (after `npm run build`)
import { chromium } from "playwright";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { startHost, appsCsp, claudeCsp } from "./host.mjs";

const here = import.meta.dirname, repo = resolve(here, "../../../..");
const BIN = process.env.QUIET_BIN ?? join(repo, "target/quick/quiet");
const SHOTS = process.env.SHOTS ?? "/tmp/claude-501/panel-shots";
mkdirSync(SHOTS, { recursive: true });
const lib = mkdtempSync(join(tmpdir(), "quiet-panel-lib-"));
const quiet = (...a) => execFileSync(BIN, [...a, "--library", lib], { encoding: "utf8", env: { ...process.env, QUIET_MD_HOME: lib } });
quiet("new", "周会纪要", "--md", "# 周会纪要\n\n讨论了面板的新做法。\n\n- 数据走 tools/call\n- 一个 HTML 文件\n");
quiet("new", "旅行计划", "--md", "去海边。\n");
quiet("new", "书单", "--kind", "table", "--fields", "书名,作者");
quiet("table", "add", "书单", "--set", "书名=三体", "--set", "作者=刘慈欣");
quiet("new", "架构图", "--kind", "board");

let failed = 0;
const ok = (c, what) => { console.log(`${c ? "✓" : "✗"} ${what}`); if (!c) failed++; };
const until = async (f, ms = 20000, step = 200) => { const end = Date.now() + ms; for (;;) { try { const v = await f(); if (v) return v; } catch {} if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, step)); } };
const quiet_ = /probe|data:text|blob:|violates the following|Fetch API cannot load|sandboxing|decode downloaded font|OTS parsing/;

const b = await chromium.launch();
const start = async (csp, theme = "light") => {
  const h = await startHost({ bin: BIN, library: lib, web: join(here, "../dist"), csp, theme, hostName: "Claude" });
  const ctx = await b.newContext({ viewport: { width: 520, height: 860 }, deviceScaleFactor: 2, locale: "zh-CN" });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => { errors.push(e.message); console.log("  [pageerror]", e.message.slice(0, 200)); });
  p.on("console", (m) => { if (m.type() === "error" && !quiet_.test(m.text())) console.log("  [error]", m.text().slice(0, 200)); });
  await p.goto(h.url);
  return { h, ctx, p, f: p.frameLocator("#app"), errors };
};
const drawer = async (f, p) => { await f.getByTestId("open-sidebar").first().click(); await p.waitForTimeout(350); };
const row = (f, title) => f.getByTestId("drawer").getByTestId("tree-row").filter({ hasText: title }).first();

// ---- Claude desktop's CSP
{
  const { h, ctx, p, f, errors } = await start(claudeCsp());
  const rep = await until(() => h.report(), 20000);
  writeFileSync(`${SHOTS}/csp-claude-desktop.json`, JSON.stringify(rep, null, 2));
  ok(rep?.tries?.wasm === "ok", "claude-desktop: the CSP lets WebAssembly run");
  const cards = await until(() => f.getByTestId("doc-card").count(), 20000);
  ok(cards >= 4, `the folder's pages shown (${cards})`);
  await p.screenshot({ path: `${SHOTS}/01-folder-light.png` });
  ok(h.calls.includes("boot") && h.calls.includes("list"), `data through tools/call only (${[...new Set(h.calls)].join(", ")})`);

  // Open from the folder, type, saved to disk.
  await f.getByTestId("doc-card").filter({ hasText: "周会纪要" }).first().click();
  const para = f.getByText("讨论了面板的新做法。").last();
  ok(!!(await until(() => para.count(), 15000)), "a page opens in the editor");
  await para.click();
  await p.keyboard.press("End");
  await p.keyboard.type(" 面板里打的字。");
  ok(!!(await until(() => quiet("read", "周会纪要", "--as", "md").includes("面板里打的字"), 10000)), "typing in the panel is saved to the file (quiet read)");
  ok(!!(await until(() => h.contexts.some((c) => JSON.stringify(c).includes("周会纪要")))), "the open page goes to the model's context");
  await p.screenshot({ path: `${SHOTS}/02-doc-light.png` });

  // The agent writes with `quiet`: the panel shows it.
  await p.waitForTimeout(2000);
  quiet("insert", "周会纪要", "--end", "--md", "Agent 加的一段。");
  ok(!!(await until(() => f.getByText("Agent 加的一段。").count(), 12000)), "a change made with `quiet insert` shows in the panel");

  // Both at once: typing here while the agent writes; neither is lost.
  await f.getByText("Agent 加的一段。").last().click();
  await p.keyboard.press("End");
  await p.keyboard.type(" 同时在面板里写");
  quiet("insert", "周会纪要", "--end", "--md", "Agent 同时写的。");
  await p.keyboard.type("的字。");
  ok(!!(await until(() => { const t = quiet("read", "周会纪要", "--as", "md"); return t.includes("同时在面板里写的字。") && t.includes("Agent 同时写的。"); }, 12000)), "typing here while the agent writes: both are in the file");
  ok(!!(await until(() => f.getByText("Agent 同时写的。").count(), 10000)), "and both show in the panel");

  // The drawer (the sidebar of a narrow window), then a 数据库 page and a board from it.
  await drawer(f, p);
  await p.screenshot({ path: `${SHOTS}/03-drawer-light.png` });
  await row(f, "书单").click();
  ok(!!(await until(() => f.getByText("刘慈欣").count(), 15000)), "a 数据库 page opens (its rows through quiet_panel's table)");
  await p.screenshot({ path: `${SHOTS}/04-table-light.png` });
  await drawer(f, p);
  await row(f, "架构图").click();
  ok(!!(await until(() => f.locator("[data-testid=file-view][data-kind=board] .excalidraw").count(), 20000)), "a board opens (Excalidraw)");
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${SHOTS}/05-board-light.png` });

  // The agent names a document (open_quiet): it opens.
  await p.evaluate(() => window.hostTool({ path: "旅行计划" }));
  ok(!!(await until(() => f.getByText("去海边。").count(), 12000)), "open_quiet's path opens that document");

  // The host turns dark.
  await p.evaluate(() => window.hostTheme("dark"));
  await p.waitForTimeout(500);
  ok(await p.frames()[1].evaluate(() => document.documentElement.dataset.theme) === "dark", "the host's dark is the panel's");
  await p.screenshot({ path: `${SHOTS}/06-doc-dark.png` });
  await drawer(f, p);
  await p.screenshot({ path: `${SHOTS}/07-drawer-dark.png` });
  const late = await until(() => h.report(), 2000);
  ok(!late?.violations?.length, `claude-desktop: no CSP violation (${late?.violations?.map((v) => v.directive).join(", ") || "none"})`);
  ok(!errors.length, `no page error (${errors.length})`);
  await ctx.close(); h.close();
}

// ---- MCP Apps' default CSP, without and with 'wasm-unsafe-eval'
for (const [name, csp] of [["apps-default-no-wasm", appsCsp({ wasm: false })], ["apps-default-wasm", appsCsp()]]) {
  const { h, ctx, p, f } = await start(csp);
  const rep = await until(() => h.report(), 20000);
  writeFileSync(`${SHOTS}/csp-${name}.json`, JSON.stringify(rep, null, 2));
  if (name === "apps-default-no-wasm") {
    ok(rep?.tries?.wasm?.startsWith("blocked"), "without 'wasm-unsafe-eval' the CSP stops WebAssembly (as reported)");
    await p.screenshot({ path: `${SHOTS}/00-no-wasm.png` });
  } else {
    ok(rep?.tries?.wasm === "ok", `${name}: the CSP lets WebAssembly run`);
    ok(!!(await until(() => f.getByTestId("doc-card").count(), 20000)), `${name}: the folder shows`);
  }
  await ctx.close(); h.close();
}
await b.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
