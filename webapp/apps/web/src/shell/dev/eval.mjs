// node eval.mjs '<js expression>' [path]: run in the dev page after it loads.
import { chromium } from "playwright";
const [, , expr, path = "/"] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
p.on("console", (m) => logs.push(`${m.type()}: ${m.text()}`));
await p.goto(`http://localhost:5195${path}`);
await p.waitForTimeout(2500);
console.log(JSON.stringify(await p.evaluate(expr), null, 1));
console.log(logs.filter((l) => !l.startsWith("debug")).slice(0, 15).join("\n"));
await b.close();
