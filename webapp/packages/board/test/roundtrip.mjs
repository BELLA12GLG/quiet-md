// The format round trips (playground/roundtrip.ts) in headless Chromium against the playground's
// dev server: node test/roundtrip.mjs [base url]. Exits 1 on any failure.
import { chromium } from "playwright";
const base = process.argv[2] ?? "http://localhost:5297/";
const b = await chromium.launch();
const p = await b.newPage();
p.on("pageerror", e => console.log("[pageerror]", e.message));
await p.goto(`${base}?test=roundtrip`);
await p.waitForFunction(() => (window).__roundtrip, null, { timeout: 120000 });
const r = await p.evaluate(() => (window).__roundtrip);
await b.close();
if (r.error) { console.log(r.error); process.exit(1) }
console.log(r.all.join("\n"));
for (const f of r.failed) console.log(`\n✗ ${f.name}\n  ${f.detail ?? ""}`);
console.log(`\n${r.passed} passed, ${r.failed.length} failed`);
process.exit(r.ok ? 0 : 1);
