// E2EE end to end against a local cloud whose api has a TEST_AUTH_SECRET (`wrangler dev … --var
// TEST_AUTH_SECRET:…`), with the `quiet` CLI as the device that holds the keys:
//  1. the CLI sets E2EE up and syncs an encrypted folder; the browser signs in to the same account,
//     asks to be let in (QR + 「重新请求」), the CLI allows it (`quiet sync e2ee allow`), both show the
//     same four digits, and the browser opens the encrypted folder and reads its page;
//  2. another account: the browser joins with the recovery code the CLI's setup printed.
// usage: QUIET_CLOUD_TEST_SECRET=… [BASE=http://localhost:5186] [SHOTS=dir] node test/e2ee.mjs
import { chromium } from "playwright";
import { mkdirSync, rmSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";

const BASE = process.env.BASE ?? "http://localhost:5186";
const SHOTS = process.env.SHOTS ?? "/tmp/claude-501/l6-shots";
const SECRET = process.env.QUIET_CLOUD_TEST_SECRET;
if (!SECRET) throw new Error("QUIET_CLOUD_TEST_SECRET");
const WORK = process.env.WORK ?? "/tmp/claude-501/l6-e2ee";
mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const ok = (c, what) => { console.log(`${c ? "✓" : "✗"} ${what}`); if (!c) failed++; };
const until = async (f, ms = 30000, step = 250) => { const end = Date.now() + ms; for (;;) { try { const v = await f(); if (v) return v; } catch {} if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, step)); } };

// A CLI device of its own (temporary library and cloud home) signed in as `email`.
const device = (name, email) => {
  const dir = `${WORK}/${name}`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(`${dir}/lib`, { recursive: true }); mkdirSync(`${dir}/cloud`);
  const env = { ...process.env, QUIET_MD_HOME: `${dir}/lib`, QUIET_CLOUD_HOME: `${dir}/cloud`, QUIET_CLOUD_API: process.env.QUIET_CLOUD_API ?? "http://localhost:8787", QUIET_CLOUD_TEST_EMAIL: email };
  const run = (...a) => { const r = spawnSync("quiet", a, { env, encoding: "utf8" }); if (r.status) throw new Error(`quiet ${a.join(" ")}: ${r.stderr}`); return r.stdout; };
  return { env, run };
};
const keysUp = (d, title, text) => {
  d.run("sync", "login");
  const setup = JSON.parse(d.run("sync", "e2ee", "setup", "--json")).recovery_key;
  d.run("new", title, "--md", text);
  d.run("sync", "on", "lib"); d.run("sync", "now");
  return setup;
};

const b = await chromium.launch();
const mk = async (w = 1440, h = 900) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log("  [pageerror]", e.message));
  p.on("console", (m) => { if (m.type() === "error") console.log(`  [${m.type()}]`, m.text().slice(0, 300)); });
  return { ctx, p };
};
const ready = (p) => p.waitForFunction(() => window.quiet?.state?.started, null, { timeout: 30000 });
const signIn = async (p, email) => {
  await p.goto(`${BASE}/`); await ready(p);
  await p.evaluate((t) => window.quiet.testSignIn(t), `test:${SECRET}:${email}`);
  await p.waitForLoadState("load"); await ready(p);
};
// Four shots of what's on screen now: desktop and phone, light and dark, without reloading.
const shots = async (p, name, sel) => {
  for (const [w, h, size] of [[1440, 900, "desktop"], [390, 844, "phone"]]) for (const th of ["light", "dark"]) {
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate((th) => (document.documentElement.dataset.theme = th), th);
    await p.waitForTimeout(250);
    if (sel) await p.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {});
    await p.screenshot({ path: `${SHOTS}/${name}-${size}-${th}.png` });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.evaluate(() => (document.documentElement.dataset.theme = "light"));
};
const pageText = (p, title) => p.evaluate(async (title) => {
  for (const r of await window.quiet.roots()) {
    const e = (await window.quiet.list(r.path)).find((x) => x.title === title);
    if (e) return new TextDecoder().decode((await window.quiet.open(e.path)).bytes);
  }
  return null;
}, title);

// ---- 1. Pairing.
const e1 = `l6-pair-${Date.now()}@test.local`;
const cli = device("pair", e1);
keysUp(cli, "密信", "这一页是端到端加密的。");
ok(/end-to-end encrypted/.test(cli.run("sync", "list-remote")), "CLI: the folder is end-to-end encrypted in the cloud");
const A = await mk();
await signIn(A.p, e1);
const asking = await until(() => A.p.evaluate(() => window.quiet.state.unlock?.state === "asking" && window.quiet.state.unlock.pairing));
ok(asking, "browser: asks to be let in, with a pairing id");
ok(await A.p.getByTestId("e2ee-asking").locator("svg, canvas, img").count() > 0, "browser: the QR is drawn");
ok((await A.p.evaluate(() => window.quiet.sync())).status === "locked", "SyncState: locked");
await shots(A.p, "06-e2ee-waiting", '[data-testid="e2ee-asking"]');
// The CLI lets it in; it answers its own question about the digits once we have seen them on both sides.
let cliOut = "";
const allow = spawn("quiet", ["sync", "e2ee", "allow", "--wait", "60"], { env: cli.env });
allow.stdout.on("data", (d) => (cliOut += d)); allow.stderr.on("data", (d) => (cliOut += d));
const digits = await until(() => A.p.getByTestId("e2ee-digits").textContent(), 40000);
ok(/^\d{4}$/.test(digits ?? ""), `browser: four digits (${digits})`);
const cliDigits = await until(() => cliOut.match(/\b(\d{4})\b/)?.[1], 15000);
ok(cliDigits && cliDigits === digits, `CLI shows the same digits (${cliDigits})`);
await shots(A.p, "07-e2ee-digits", '[data-testid="e2ee-digits"]');
allow.stdin.write("y\n");
const code = await new Promise((r) => allow.on("exit", r));
ok(code === 0, `CLI: allowed (${cliOut.trim().split("\n").pop()})`);
ok(await until(() => A.p.evaluate(() => window.quiet.state.unlock?.state === "ready"), 30000), "browser: has the keys");
ok(await until(async () => (await pageText(A.p, "密信"))?.includes("端到端加密"), 30000), "browser: opens the encrypted folder and reads its page");
await A.p.screenshot({ path: `${SHOTS}/08-e2ee-unlocked.png` });
// The keys survive a reload (IndexedDB, wrapped with a key that can't be exported).
await A.p.reload(); await ready(A.p);
ok(await until(async () => (await pageText(A.p, "密信"))?.includes("端到端加密"), 30000), "after a reload: still unlocked, no pairing again");
ok(await A.p.evaluate(async () => { const k = await new Promise((r) => { const q = indexedDB.open("quiet-keys"); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); return !!k && k.objectStoreNames.length > 0; }), "the keys are in IndexedDB (quiet-keys)");
await A.ctx.close();

// ---- 2. Recovery code.
const e2 = `l6-recover-${Date.now()}@test.local`;
const cli2 = device("recover", e2);
const rc = keysUp(cli2, "备忘", "用恢复码打开。");
ok(!!rc, "CLI: setup printed a recovery code");
const B = await mk();
await signIn(B.p, e2);
await until(() => B.p.evaluate(() => window.quiet.state.unlock?.state === "asking"));
await B.p.getByRole("button", { name: "输入恢复码…" }).click();
await B.p.locator("#qr-code").fill("ABCD-EFGH-JKLM-NPQR");
await B.p.getByRole("button", { name: "找回" }).click();
ok(await until(() => B.p.evaluate(() => window.quiet.state.recoverError), 20000), "a wrong recovery code is refused");
await shots(B.p, "09-e2ee-recovery-wrong", "#qr-code");
await B.p.locator("#qr-code").fill(rc);
await B.p.getByRole("button", { name: "找回" }).click();
ok(await until(() => B.p.evaluate(() => window.quiet.state.unlock?.state === "ready"), 40000), "recovery code: the browser has the keys");
ok(await until(async () => (await pageText(B.p, "备忘"))?.includes("恢复码"), 30000), "recovery code: the encrypted page opens");
await B.ctx.close();

await b.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
