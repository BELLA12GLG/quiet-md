// End to end against a local cloud (cloud/: `npm run dev` + `npm run dev:web`) and the demo
// (`npm run demo`): two browser contexts signed in to one account (dev sign-in `dev:<email>`, or
// staging's `test:<secret>:<email>` with QUIET_TEST_TOKEN), A's edit reaching B over the live feed,
// an edit made offline syncing once back, a reload opening from OPFS, the guides on a first visit
// signed out, a picture as a blob: URL. Screenshots into SHOTS.
// usage: [BASE=http://localhost:5186] [SHOTS=dir] node test/e2e.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:5186";
const SHOTS = process.env.SHOTS ?? "/tmp/claude-501/l6-shots";
mkdirSync(SHOTS, { recursive: true });
const email = process.env.EMAIL ?? `l6-${Date.now()}@test.local`;
const token = process.env.QUIET_TEST_TOKEN ? `${process.env.QUIET_TEST_TOKEN}${email}` : `dev:${email}`;
let failed = 0;
const ok = (c, what) => { console.log(`${c ? "✓" : "✗"} ${what}`); if (!c) failed++; };
const until = async (f, ms = 20000, step = 250) => { const end = Date.now() + ms; for (;;) { try { const v = await f(); if (v) return v; } catch {} if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, step)); } };

const b = await chromium.launch();
const mk = async (w = 1440, h = 900) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log("  [pageerror]", e.message));
  p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(`  [${m.type()}]`, m.text().slice(0, 300)); });
  return { ctx, p };
};
const ready = (p) => p.waitForFunction(() => window.quiet?.state?.started, null, { timeout: 30000 });
const roots = (p) => p.evaluate(() => window.quiet.roots());
const pageText = (p, root, title) => p.evaluate(async ([root, title]) => {
  const e = (await window.quiet.list(root)).find((x) => x.title === title);
  if (!e) return null;
  const o = await window.quiet.open(e.path);
  return new TextDecoder().decode(o.bytes);
}, [root, title]);

// ---- 1. A first visit, signed out: the guides, in this browser only; a picture; an edit kept over a reload.
const A = await mk();
await A.p.goto(`${BASE}/`);
await ready(A.p);
const guide = await until(async () => (await roots(A.p)).find((r) => r.kind === "local"));
ok(guide?.name === "Quiet 指南", `signed out: the guides in this browser (${guide?.name})`);
ok((await A.p.evaluate(() => window.quiet.sync())).signedIn === false, "signed out: SyncState says so");
await A.p.getByTestId("page").filter({ hasText: "图片、附件与封面" }).click();
const pic = await until(() => A.p.getByTestId("picture").first().getAttribute("src"));
ok(pic?.startsWith("blob:"), `a picture as a blob: URL (${pic?.slice(0, 30)})`);
await A.p.screenshot({ path: `${SHOTS}/01-guides-signed-out.png` });
await A.p.getByTestId("page").filter({ hasText: "欢迎使用 Quiet" }).click();
await A.p.getByTestId("append").fill("本地离线写下的一段");
await A.p.getByTestId("append").press("Enter");
await A.p.waitForTimeout(1500);
await A.p.reload(); await ready(A.p);
const kept = await until(async () => (await pageText(A.p, guide.path, "欢迎使用 Quiet"))?.includes("本地离线写下的一段"));
ok(kept, "an edit in a folder of this browser is there after a reload (OPFS)");

// ---- 2. Sign in (A): the guides go, a cloud folder made, a page written.
await A.p.goto(`${BASE}/#sign-in`);
await A.p.waitForTimeout(800);
await A.p.screenshot({ path: `${SHOTS}/02-sign-in.png` });
await A.p.evaluate((t) => window.quiet.testSignIn(t), token);
await A.p.waitForLoadState("load"); await ready(A.p);
const user = await until(() => A.p.evaluate(() => window.quiet.state.user?.email));
ok(user === email, `signed in as ${user}`);
ok(!(await until(async () => !(await roots(A.p)).some((r) => r.kind === "local"), 8000) === null), "signed in: the guides left this browser");
await A.p.evaluate(() => window.quiet.newCloudFolder("笔记"));
const cloudA = await until(async () => (await roots(A.p)).find((r) => r.kind === "cloud" && r.name === "笔记"), 30000);
ok(!!cloudA, "a new cloud folder opens here");
await A.p.evaluate(async (root) => { const e = await window.quiet.create(root, "同步测试", "doc"); window.__made = e.path; }, cloudA.path);
await A.p.evaluate(async () => {
  const q = window.quiet, eng = window.quietEngine, path = window.__made;
  const o = await q.open(path), d = eng.open(o.bytes, "xml", "x");
  const u = d.units(), last = u[u.length - 1];
  d.exec({ op: "select", selection: { anchor: { block: last, offset: 0 }, head: { block: last, offset: 0 } } });
  d.exec({ op: "insertText", text: "A 写的第一段" });
  await q.save(path, new TextEncoder().encode(d.docxml()), o.gen);
});
const synced = await until(async () => (await A.p.evaluate(() => window.quiet.sync().status)) === "idle" && Object.values(await A.p.evaluate(() => window.quiet.state.states)).every((s) => s.state === "synced"), 30000);
ok(!!synced, "A: synced");

// ---- 3. B signs in to the same account: the folder and the page come down.
const B = await mk();
await B.p.goto(`${BASE}/`); await ready(B.p);
await B.p.evaluate((t) => window.quiet.testSignIn(t), token);
await B.p.waitForLoadState("load"); await ready(B.p);
const cloudB = await until(async () => (await roots(B.p)).find((r) => r.kind === "cloud" && r.name === "笔记"), 40000);
ok(!!cloudB, "B: the folder came down");
const first = await until(async () => (await pageText(B.p, cloudB.path, "同步测试"))?.includes("A 写的第一段"), 40000);
ok(first, "B: A's page and its text");

// ---- 4. Live: A edits, B (with the page open) takes it in.
await B.p.screenshot({ path: `${SHOTS}/dbg-b.png` });
await B.p.getByTestId("root").filter({ hasText: "笔记" }).click({ timeout: 8000 });
await B.p.getByTestId("page").filter({ hasText: "同步测试" }).click();
await A.p.getByTestId("root").filter({ hasText: "笔记" }).click();
await A.p.getByTestId("page").filter({ hasText: "同步测试" }).click();
const t0 = Date.now();
await A.p.getByTestId("append").fill("A 的第二段（实时）");
await A.p.getByTestId("append").press("Enter");
const live = await until(() => B.p.getByTestId("doc").textContent().then((t) => t.includes("A 的第二段（实时）")), 30000);
ok(live, `B sees A's edit live (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
await B.p.screenshot({ path: `${SHOTS}/03-b-received.png` });

// ---- 5. Offline: B edits with the network off, nothing goes; back online, A has it.
await B.ctx.setOffline(true);
await B.p.evaluate(() => window.dispatchEvent(new Event("offline")));
await until(() => B.p.getByTestId("offline-notice").isVisible(), 5000);
await B.p.getByTestId("append").fill("B 离线时写的");
await B.p.getByTestId("append").press("Enter");
await B.p.waitForTimeout(3000);
await B.p.screenshot({ path: `${SHOTS}/04-offline-desktop.png` });
ok((await B.p.evaluate(() => window.quiet.sync().status)) === "offline", "B: offline status");
ok(!(await pageText(A.p, cloudA.path, "同步测试"))?.includes("B 离线时写的"), "A: nothing yet while B is offline");
await B.ctx.setOffline(false);
await B.p.evaluate(() => window.dispatchEvent(new Event("online")));
const back = await until(async () => (await pageText(A.p, cloudA.path, "同步测试"))?.includes("B 离线时写的"), 40000);
ok(back, "back online: B's offline edit reaches A");

// ---- 6. Settings › Sync, both themes, desktop and phone.
for (const theme of ["light", "dark"]) {
  for (const [w, h, tag] of [[1440, 900, "desktop"], [390, 844, "phone"]]) {
    const v = await mk(w, h);
    await v.ctx.addCookies(await A.ctx.cookies());
    await v.p.goto(`${BASE}/?theme=${theme}#settings`); await ready(v.p);
    await until(() => v.p.evaluate(() => window.quiet.state.devices.length > 0), 15000);
    await v.p.waitForTimeout(1500);
    await v.p.screenshot({ path: `${SHOTS}/05-settings-${tag}-${theme}.png`, fullPage: true });
    const s = await mk(w, h);
    await s.p.goto(`${BASE}/?theme=${theme}#sign-in`); await ready(s.p); await s.p.waitForTimeout(500);
    await s.p.screenshot({ path: `${SHOTS}/02-sign-in-${tag}-${theme}.png` });
    await s.ctx.close(); await v.ctx.close();
  }
}

console.log(failed ? `${failed} failed` : "all passed");
await b.close();
process.exit(failed ? 1 : 0);
