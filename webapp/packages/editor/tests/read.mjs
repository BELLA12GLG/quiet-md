// The reading view (src/read.tsx, @quiet/editor/read): its module graph holds none of the editing
// machinery, and playground/read.html draws a document from JSON, read-only.
// node tests/read.mjs http://localhost:5193 [shotsDir]
import { build } from "vite";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:5193";
const shots = process.argv[3];
let failed = 0;
const check = async (name, f) => { try { await f(); console.log("ok  ", name) } catch (e) { failed++; console.log("FAIL", name, "\n     ", e.message) } };
const expect = (c, m) => { if (!c) throw new Error(m) };

await check("@quiet/editor/read bundles no input layer, overlays, keymap, drag or Editor", async () => {
  const out = await build({ logLevel: "silent", configFile: false, build: { write: false, lib: { entry: fileURLToPath(new URL("../src/read-entry.ts", import.meta.url)), formats: ["es"] }, rollupOptions: { external: id => !id.startsWith(".") && !id.startsWith("/") } } });
  const ids = [out].flat().flatMap(o => o.output).flatMap(c => c.moduleIds ?? Object.keys(c.modules ?? {})).filter(id => id.includes("/packages/editor/src/"));
  const names = ids.map(id => id.split("/packages/editor/src/")[1]);
  const bad = names.filter(n => /^(input\/|overlays\/)|^(Editor|keymap|drag|clipboard|positions)\./.test(n));
  expect(names.length > 3, "no modules: " + names.join(" "));
  expect(!bad.length, "editing modules in the reading view: " + bad.join(" "));
  console.log("      modules:", names.join(" "));
});

const b = await chromium.launch();
for (const dark of [false, true]) for (const [w, h, name] of [[1440, 900, "desktop"], [390, 844, "phone"]]) {
  await check(`read.html ${name} ${dark ? "dark" : "light"}: drawn from JSON, nothing editable`, async () => {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    const errs = []; p.on("pageerror", e => errs.push(e.message));
    await p.goto(`${base}/read.html?doc=all-blocks&unfold=1${dark ? "&dark=1" : ""}`);
    await p.waitForSelector(".q-read .q-block", { timeout: 20000 });
    await p.waitForTimeout(1500);
    expect(await p.evaluate(() => window.__snapshotBytes > 1000), "no snapshot");
    expect(await p.locator(".q-read [contenteditable=true], .q-read [contenteditable='']").count() === 0, "something is editable");
    expect(await p.locator(".q-read input:not([type=checkbox])").count() === 0, "an input field");
    expect(await p.locator(".q-handle, .q-plus, .qb-table-grip, .qb-table-resizer").count() === 0, "editing chrome");
    expect(await p.locator(".q-read [data-kind=table]").count() > 0 && await p.locator(".q-read .qb-code, .q-read .q-code-slot").count() > 0, "tables or code missing");
    if (shots) {
      await p.addStyleTag({ content: ".q-block{content-visibility:visible!important}" });
      await p.screenshot({ path: `${shots}/read-${name}-${dark ? "dark" : "light"}.png`, fullPage: true });
    }
    // a to-do does not tick; a fold is the reader's own
    const todo = p.locator(".q-read .q-todo:not(.q-hidden) .q-check").first();
    const before = await todo.getAttribute("aria-checked");
    await todo.dispatchEvent("mousedown");
    await p.waitForTimeout(100);
    expect(await todo.getAttribute("aria-checked") === before, "the to-do ticked");
    if (!dark && name === "desktop") {
      const folded = await p.locator(".q-read .q-folded").count();
      const fold = p.locator(".q-read .q-fold").first();
      if (await fold.count()) { await fold.dispatchEvent("mousedown"); await p.waitForTimeout(100); expect(await p.locator(".q-read .q-folded").count() !== folded, "fold did nothing") }
    }
    expect(!errs.length, errs.join("\n"));
    await p.close();
  });
}
await b.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
