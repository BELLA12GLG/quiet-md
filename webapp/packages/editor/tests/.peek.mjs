import { chromium } from "playwright";
const b = await chromium.launch(); const p = await b.newPage();
const errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("console", m => m.type() === "error" && errs.push(m.text()));
await p.goto("http://localhost:5193/?doc=all-blocks&unfold=1"); await p.waitForTimeout(4000);
console.log(await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-kind]")].map(e => e.dataset.kind))].join(" ")));
console.log(errs.slice(0,5).join("\n")); await b.close();
