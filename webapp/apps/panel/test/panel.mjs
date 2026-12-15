// The panel end to end in a stand-in host (host.mjs) under MCP Apps' CSP: the build (dist/panel.html)
// read through `quiet mcp --app` on a temporary library, every call through tools/call; a page opened,
// typed into and saved to disk; a change made with `quiet insert` (the agent) shown; the agent naming a
// document (open_quiet's path) opening it; the open page handed to the model as context; light and dark,
// a wide and a narrow panel. Also what the CSP let the page do (csp.ts), written to SHOTS/csp-*.json.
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
quiet("new", "读书笔记", "--md", "读完了第三章。\n");
quiet("new", "旅行计划", "--md", "去海边。\n");

let failed = 0;
const ok = (c, what) => { console.log(`${c ? "✓" : "✗"} ${what}`); if (!c) failed++; };
const until = async (f, ms = 20000, step = 200) => { const end = Date.now() + ms; for (;;) { try { const v = await f(); if (v) return v; } catch {} if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, step)); } };

const b = await chromium.launch();
for (const [name, csp] of [["apps-default-no-wasm", appsCsp({ wasm: false })], ["claude-desktop", claudeCsp()], ["apps-default-wasm", appsCsp()]]) {
  const h = await startHost({ bin: BIN, library: lib, web: join(here, "../dist"), csp });
  const ctx = await b.newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log("  [pageerror]", e.message.slice(0, 200)));
  p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(`  [${m.type()}]`, m.text().slice(0, 200)); });
  await p.goto(h.url);
  const f = p.frameLocator("#app");
  const rep = await until(() => h.report(), 20000);
  writeFileSync(`${SHOTS}/csp-${name}.json`, JSON.stringify(rep, null, 2));
  console.log(`  [${name}] wasm: ${rep?.tries?.wasm}; violations: ${rep?.violations?.map((v) => v.directive).join(", ") || "none"}`);
  const listed = await until(() => f.getByTestId("page").count(), 20000);
  if (name === "apps-default-no-wasm") {
    ok(rep?.tries?.wasm?.startsWith("blocked") , "without 'wasm-unsafe-eval' the CSP stops WebAssembly (as reported)");
    await p.screenshot({ path: `${SHOTS}/00-no-wasm.png` });
    await ctx.close(); h.close(); continue;
  }
  ok(rep?.tries?.wasm === "ok", `${name}: the CSP lets WebAssembly run`);
  if (name === "claude-desktop") {
    ok(listed >= 3 && !rep?.violations?.length, `claude-desktop: the panel loads with no violation (${rep?.violations?.map((v) => v.directive).join(", ") || "none"})`);
    await ctx.close(); h.close(); continue;
  }
  ok(listed >= 3, `the library's pages listed (${listed})`);
  ok(h.calls.includes("boot") && h.calls.includes("list"), `data through tools/call only (${[...new Set(h.calls)].join(", ")})`);
  await p.screenshot({ path: `${SHOTS}/01-list-light.png` });

  // Open, type, saved to disk.
  await f.getByTestId("page").filter({ hasText: "周会纪要" }).click();
  const para = f.locator("[data-testid=doc]").getByText("讨论了面板的新做法。");
  await para.waitFor({ timeout: 15000 });
  ok(true, "a page opens in the editor");
  await para.click();
  await p.keyboard.press("End");
  await p.keyboard.type(" 面板里打的字。");
  const saved = await until(() => quiet("read", "周会纪要", "--as", "md").includes("面板里打的字"), 8000);
  ok(saved, "typing in the panel is saved to the file");
  ok(await until(() => h.contexts.some((c) => JSON.stringify(c).includes("周会纪要"))), "the open page goes to the model's context");
  await p.screenshot({ path: `${SHOTS}/02-doc-light.png` });

  // The agent writes with `quiet`: the panel shows it.
  await p.waitForTimeout(2500);
  quiet("insert", "周会纪要", "--end", "--md", "Agent 加的一段。");
  ok(await until(() => f.locator("[data-testid=doc]").getByText("Agent 加的一段。").count(), 10000), "a change made with `quiet insert` shows in the panel");
  console.log("  calls:", h.calls.slice(-12).join(" "));
  console.log("  disk:", quiet("read", "周会纪要", "--as", "md").replace(/\n/g, " | ").slice(0, 300));
  console.log("  panel:", (await f.locator("[data-testid=doc]").innerText()).replace(/\n/g, " | ").slice(0, 300));

  // Both at once: typing here while the agent writes; neither is lost.
  await f.locator("[data-testid=doc]").getByText("Agent 加的一段。").click();
  await p.keyboard.press("End");
  await p.keyboard.type(" 同时在面板里写");
  quiet("insert", "周会纪要", "--end", "--md", "Agent 同时写的。");
  await p.keyboard.type("的字。");
  const both = await until(() => { const t = quiet("read", "周会纪要", "--as", "md"); return t.includes("同时在面板里写的字。") && t.includes("Agent 同时写的。"); }, 12000);
  ok(both, "typing here while the agent writes: both are in the file");
  ok(await until(() => f.locator("[data-testid=doc]").getByText("Agent 同时写的。").count(), 8000), "and both show in the panel");

  // The agent names a document (open_quiet): it opens.
  await p.evaluate(() => window.hostTool({ path: "旅行计划" }));
  ok(await until(() => f.locator("[data-testid=doc]").getByText("去海边。").count(), 10000), "open_quiet's path opens that document");

  // Dark, then a narrow panel.
  await p.evaluate(() => window.hostTheme("dark"));
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${SHOTS}/03-doc-dark.png` });
  await p.setViewportSize({ width: 420, height: 760 });
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${SHOTS}/04-narrow-dark.png` });
  await f.getByRole("button", { name: "全部页面" }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${SHOTS}/05-narrow-list-dark.png` });
  await p.evaluate(() => window.hostTheme("light"));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${SHOTS}/06-narrow-list-light.png` });
  await ctx.close(); h.close();
}
await b.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
