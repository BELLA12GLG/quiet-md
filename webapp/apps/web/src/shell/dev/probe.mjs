// A quick look at the dev page: node probe.mjs <path> <out.png> [w h] [look]
import { chromium } from "playwright";
const [, , path = "/", out = "/tmp/probe.png", w = "1440", h = "900", look = "light"] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
p.on("console", (m) => (m.type() === "error" || m.type() === "warning") && logs.push(`${m.type()}: ${m.text()}`));
p.on("pageerror", (e) => logs.push(`pageerror: ${e.message}`));
await p.goto(`${process.env.ORIGIN ?? "http://localhost:5195"}${path}${path.includes("?") ? "&" : "?"}fresh=1&look=${look}`);
await p.waitForTimeout(2500);
await p.screenshot({ path: out });
console.log(logs.slice(0, 20).join("\n"));
await b.close();
