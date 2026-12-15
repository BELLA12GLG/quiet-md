// Drives the file block and chip in the gallery (headless): card, previews, toolbar, view switch,
// video and audio playing, the inline chip's card. usage: node test/file-shots.mjs <out dir>
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const out = process.argv[2] ?? "shots/file"; mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const errs = [];
async function run(theme, phone) {
  const ctx = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone });
  const p = await ctx.newPage();
  p.on("pageerror", e => errs.push(String(e)));
  p.on("console", m => m.type() === "warning" && console.log("warn", m.text().slice(0, 120)));
  const tag = `${phone ? "phone" : "desktop"}-${theme}`;
  const shot = async (n, full) => { await p.waitForTimeout(300); await p.screenshot({ path: `${out}/${n}-${tag}.png`, fullPage: !!full }); console.log(n, tag) };
  await p.goto(`http://localhost:5192/?theme=${theme}&doc=extra&only=file`);
  await p.waitForSelector(".qb-file"); await p.waitForTimeout(1500);
  await shot("states", true);
  const tap = l => (phone ? l.tap() : l.click());
  const card = p.locator(".qb-file-card").first();
  await tap(card); await shot("card-selected");
  await tap(p.locator('.qb-file-bar [aria-label="预览视图"]').first()).catch(() => console.log("no preview toggle (pdf)"));
  await shot("card-to-preview", true);
  // the video: select, then play
  const v = p.locator(".qb-file-video").first(); await v.scrollIntoViewIfNeeded();
  await tap(p.locator(".qb-file-preview.video .qb-file-foot").first()); await shot("video-selected");
  await v.evaluate(el => { el.muted = true; return el.play() }); await p.waitForTimeout(900); await v.evaluate(el => el.pause());
  console.log("video time", await v.evaluate(el => el.currentTime));
  await shot("video-played");
  const au = p.locator(".qb-file-audio").first(); await au.scrollIntoViewIfNeeded();
  await tap(au.locator('[aria-label="播放"]')); await p.waitForTimeout(1200); await tap(au.locator('[aria-label="暂停"]')).catch(() => {});
  console.log("audio time", await p.locator("audio").first().evaluate(el => el.currentTime));
  await shot("audio-played");
  await tap(p.locator(".qb-file-preview.video .qb-file-foot").first());
  await tap(p.locator('.qb-file-bar [aria-label="卡片视图"]').first()); await shot("video-as-card", true);
  // the inline chip
  await p.goto(`http://localhost:5192/?theme=${theme}&doc=extra&only=file`); await p.waitForSelector(".qb-file-chip"); await p.waitForTimeout(800);
  const chip = p.locator(".qb-file-chip").first();
  if (phone) await chip.tap(); else await chip.hover();
  await p.waitForTimeout(600); await shot("chip-card");
  await ctx.close();
}
for (const [t, ph] of [["light", false], ["dark", false], ["light", true], ["dark", true]]) await run(t, ph);
console.log(errs.length ? "ERRORS " + errs.join("\n") : "no errors");
await b.close();
