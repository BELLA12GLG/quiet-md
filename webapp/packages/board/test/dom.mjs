// Dump the board chrome's DOM (classes, test ids, titles) for styling: node test/dom.mjs <url> [selector] [w h]
import { chromium } from "playwright";
const [url, sel = ".excalidraw", w = 1440, h = 900] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h } });
await p.goto(url); await p.waitForTimeout(+(process.env.WAIT ?? 5000));
if (process.env.CLICK) { await p.click(process.env.CLICK); await p.waitForTimeout(800) }
console.log(await p.evaluate((sel) => {
  const out = [];
  const walk = (e, d) => {
    if (d > 14 || e.tagName === "svg" || e.tagName === "CANVAS") { if (e.tagName === "svg") out.push("  ".repeat(d) + "<svg>"); return }
    const a = [e.tagName.toLowerCase(), e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).join(".") : "", e.dataset.testid ? `[testid=${e.dataset.testid}]` : "", e.title ? `[title=${e.title}]` : "", e.getAttribute("aria-label") ? `[aria=${e.getAttribute("aria-label")}]` : ""].join("");
    const txt = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(" ");
    out.push("  ".repeat(d) + a + (txt ? ` "${txt.slice(0, 40)}"` : ""));
    for (const c of e.children) walk(c, d + 1);
  };
  for (const e of document.querySelectorAll(sel)) walk(e, 0);
  return out.join("\n");
}, sel));
await b.close();
