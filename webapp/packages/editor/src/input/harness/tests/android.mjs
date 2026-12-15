// IME scenarios on Chrome for Android (the `quiet-test` emulator), driven over its DevTools socket:
//   adb forward tcp:9333 localabstract:chrome_devtools_remote
//   node tests/android.mjs [url-base]       (default http://10.0.2.2:5191)
// Input.imeSetComposition / Input.insertText enter Chrome's renderer where Gboard's
// setComposingText / commitText do (ImeAdapter), with keyCode 229 key events, so this exercises the
// Android composition path without a Gboard language pack (they need a Google account to download).
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://10.0.2.2:5191";
const b = await chromium.connectOverCDP("http://localhost:9333");
const ctx = b.contexts()[0];
const page = ctx.pages().find(p => p.url().includes("5191")) ?? ctx.pages()[0];
const cdp = await ctx.newCDPSession(page);
const texts = () => page.evaluate(() => window.__q.texts());
const dom = () => page.evaluate(() => window.__q.session.roots().map(id => window.__q.view.readText(id)));
async function compose(steps, commit) {
  for (const s of steps) await cdp.send("Input.imeSetComposition", { text: s, selectionStart: s.length, selectionEnd: s.length });
  if (commit !== null) await cdp.send("Input.insertText", { text: commit });
}
async function caretEnd() {
  await page.evaluate(() => {
    const ids = window.__q.session.roots(); const id = ids[ids.length - 1];
    const v = window.__q.view; v.root.focus();
    const p = v.domFromPos({ block: id, offset: window.__q.session.text(id).length });
    document.getSelection().setBaseAndExtent(p.node, p.offset, p.node, p.offset);
  });
  await page.waitForTimeout(50);
}
const key = (type, k, code) => cdp.send("Input.dispatchKeyEvent", { type, key: k, code: k, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, ...(type === "char" && k === "Enter" ? { text: "\r", unmodifiedText: "\r" } : {}) });
// Gboard's Enter while composing: finishComposingText (commits what is underlined), then the key.

const results = [];
async function run(name, fn, want) {
  await page.goto(`${base}/?doc=empty&report=1`);
  await page.waitForFunction(() => !!window.__q);
  await caretEnd();
  try { await fn() } catch (e) { results.push({ name, ok: false, err: String(e) }); return }
  await page.waitForTimeout(150);
  const t = await texts(), d = await dom();
  const ok = JSON.stringify(t) === JSON.stringify(want) && JSON.stringify(d) === JSON.stringify(t);
  results.push({ name, ok, model: t, dom: d, trace: ok ? [] : await page.evaluate(() => window.__q.trace.slice()) });
}

await run("pinyin 你好世界", async () => { await compose(["n", "ni", "ni'h", "ni'hao"], "你好"); await compose(["s", "shi", "shi'jie"], "世界") }, ["你好世界"]);
await run("japanese 漢字を", async () => { await compose(["k", "か", "かん", "かんじ", "漢字"], "漢字"); await compose(["w", "を"], "を") }, ["漢字を"]);
await run("korean 안녕하세요 (#748)", async () => {
  for (const [s, c] of [[["ㅇ", "아", "안"], "안"], [["ㄴ", "녀", "녕"], "녕"], [["ㅎ", "하"], "하"], [["ㅅ", "세"], "세"], [["ㅇ", "요"], "요"]]) await compose(s, c);
}, ["안녕하세요"]);
await run("gboard word composition then space", async () => { await compose(["h", "he", "hel", "hell", "hello"], "hello"); await cdp.send("Input.insertText", { text: " " }); await compose(["w", "wo", "wor", "word"], "world") }, ["hello world"]);
await run("Enter mid-composition", async () => {
  await compose(["a", "ab", "abc"], "abc");
  await key("rawKeyDown", "Enter", 13); await key("char", "Enter", 13); await key("keyUp", "Enter", 13);
  await page.waitForTimeout(100);
  await compose(["d"], "d");
}, ["abc", "d"]);
await run("Backspace through a composition into the block before", async () => {
  await cdp.send("Input.insertText", { text: "xy" });
  await key("rawKeyDown", "Enter", 13); await key("char", "Enter", 13); await key("keyUp", "Enter", 13);
  await compose(["q"], null);
  await compose([""], "");
  for (let i = 0; i < 2; i++) { await key("rawKeyDown", "Backspace", 8); await key("keyUp", "Backspace", 8) }
}, ["x"]);
await run("emoji from the keyboard", async () => { await cdp.send("Input.insertText", { text: "ok👍🏽" }); await key("rawKeyDown", "Backspace", 8); await key("keyUp", "Backspace", 8) }, ["ok"]);

const only = process.argv[3];
for (const r of results) {
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  ${r.err ?? JSON.stringify(r.model)}${r.ok || r.err ? "" : "  dom=" + JSON.stringify(r.dom)}`);
  if (only && r.name.includes(only)) for (const t of r.trace ?? []) console.log("    " + t.slice(0, 220));
}
process.exit(results.every(r => r.ok) ? 0 : 1);
