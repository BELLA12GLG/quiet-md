// The built app offline (`npm run demo:build` + `vite preview --config demo/vite.config.ts`, local
// cloud as for e2e.mjs): the Service Worker takes the shell on the first visit; with the network
// gone a reload still opens the app from the cache and the folders from OPFS; an edit made offline
// reaches another browser once back online. Screenshots of the offline notice, phone and dark.
// usage: [BASE=http://localhost:5187] [SHOTS=dir] node test/offline.mjs
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:5187";
const SHOTS = process.env.SHOTS ?? "/tmp/claude-501/l6-shots";
mkdirSync(SHOTS, { recursive: true });
const email = `l6-off-${Date.now()}@test.local`;
const token = process.env.QUIET_TEST_TOKEN ? `${process.env.QUIET_TEST_TOKEN}${email}` : `dev:${email}`;
let failed = 0;
const ok = (c, what) => { console.log(`${c ? "✓" : "✗"} ${what}`); if (!c) failed++; };
const until = async (f, ms = 30000, step = 250) => { const end = Date.now() + ms; for (;;) { try { const v = await f(); if (v) return v; } catch {} if (Date.now() > end) return null; await new Promise((r) => setTimeout(r, step)); } };
const b = await chromium.launch();
const mk = async (w = 1440, h = 900) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log("  [pageerror]", e.message));
  return { ctx, p };
};
const ready = (p) => p.waitForFunction(() => window.quiet?.state?.started, null, { timeout: 30000 });
const text = (p, title) => p.evaluate(async (title) => {
  for (const r of await window.quiet.roots()) {
    const e = (await window.quiet.list(r.path)).find((x) => x.title === title);
    if (e) return new TextDecoder().decode((await window.quiet.open(e.path)).bytes);
  }
  return null;
}, title);

// A: signed in, a cloud folder with a page. B: the same account, the one that goes offline.
const A = await mk();
await A.p.goto(`${BASE}/`); await ready(A.p);
await A.p.evaluate((t) => window.quiet.testSignIn(t), token);
await A.p.waitForLoadState("load"); await ready(A.p);
await A.p.evaluate(() => window.quiet.newCloudFolder("离线"));
const root = await until(async () => (await A.p.evaluate(() => window.quiet.roots())).find((r) => r.name === "离线"));
await A.p.evaluate(async (root) => { await window.quiet.create(root.path, "路上", "doc"); }, root);
await until(async () => (await A.p.evaluate(() => window.quiet.sync())).status === "idle");

const B = await mk(390, 844);
await B.p.goto(`${BASE}/?theme=dark`); await ready(B.p);
await B.p.evaluate((t) => window.quiet.testSignIn(t), token);
await B.p.waitForLoadState("load"); await ready(B.p);
ok(await until(() => B.p.evaluate(() => navigator.serviceWorker.controller?.state === "activated" || !!navigator.serviceWorker.controller)), "the Service Worker controls the page");
ok(await until(async () => (await text(B.p, "路上")) !== null), "B: the folder came down");
await B.p.waitForTimeout(1500);

await B.ctx.setOffline(true);
await B.p.reload(); await ready(B.p);
ok(true, "offline: a reload opens the app from the Service Worker");
ok(await until(async () => (await B.p.evaluate(() => window.quiet.sync())).status === "offline"), "offline: SyncState offline");
ok(await until(async () => (await text(B.p, "路上")) !== null), "offline: the folder opens from OPFS");
await B.p.evaluate(async () => {
  const q = window.quiet, eng = window.quietEngine;
  const r = (await q.roots()).find((r) => r.name === "离线");
  const path = (await q.list(r.path)).find((x) => x.title === "路上").path;
  const o = await q.open(path), d = eng.open(o.bytes, "xml", "x");
  const u = d.units(), last = u[u.length - 1];
  d.exec({ op: "select", selection: { anchor: { block: last, offset: 0 }, head: { block: last, offset: 0 } } });
  d.exec({ op: "insertText", text: "地铁里没网时写的" });
  await q.save(path, new TextEncoder().encode(d.docxml()), o.gen);
}).catch((e) => console.log("  save:", e.message));
await B.p.getByTestId("page").filter({ hasText: "路上" }).click().catch(() => {});
await B.p.evaluate(() => (document.documentElement.dataset.theme = "dark"));
await B.p.waitForTimeout(500);
await B.p.screenshot({ path: `${SHOTS}/10-offline-phone-dark.png` });
await B.p.setViewportSize({ width: 1440, height: 900 });
await B.p.waitForTimeout(250);
await B.p.screenshot({ path: `${SHOTS}/10-offline-desktop-dark.png` });
await B.p.evaluate(() => (document.documentElement.dataset.theme = "light"));
await B.p.setViewportSize({ width: 390, height: 844 });
await B.p.waitForTimeout(250);
await B.p.screenshot({ path: `${SHOTS}/10-offline-phone-light.png` });

await B.ctx.setOffline(false);
ok(await until(async () => (await text(A.p, "路上"))?.includes("地铁里没网时写的"), 40000), "back online: B's offline edit reaches A");
await b.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
