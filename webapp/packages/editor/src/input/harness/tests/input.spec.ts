// The input layer's matrix in three engines. Real keyboard and IME events where the engine lets a
// test send them (Chromium: CDP Input.imeSetComposition / insertText), scripted event sequences in
// each engine's own order where it does not (WebKit, Firefox). Every test checks the core's text
// and that the DOM shows the same (no doubled syllables, nothing lost).
import { test, expect } from "@playwright/test";
import { open, caret, replaced, external, texts, domTexts, cdpCompose, fakeCompose, iosKoreanReplace, mod, type Order } from "./helpers";

const orderOf = (name: string): Order => name === "webkit" ? "safari" : name === "firefox" ? "firefox" : "chrome";

test.beforeEach(async ({ page }) => { await open(page, "doc=empty&debug=1") });

async function same(page: import("@playwright/test").Page) {
  expect(await domTexts(page)).toEqual(await texts(page));
}

test("typing, Enter, Backspace inside and at a block's start", async ({ page }) => {
  await caret(page, 1, 0);
  await page.keyboard.type("hello world");
  await page.keyboard.press("Enter");
  await page.keyboard.type("second");
  expect(await texts(page)).toEqual(["hello world", "second"]);
  await page.keyboard.press("Backspace");
  expect(await texts(page)).toEqual(["hello world", "secon"]);
  await caret(page, 2, 0);
  await page.keyboard.press("Backspace");
  expect(await texts(page)).toEqual(["hello worldsecon"]);
  await same(page);
});

test("emoji: inserted whole, deleted as one grapheme", async ({ page }) => {
  await caret(page, 1, 0);
  await page.keyboard.insertText("ok👍🏽");
  expect(await texts(page)).toEqual(["ok👍🏽"]);
  await page.keyboard.press("Backspace");
  expect(await texts(page)).toEqual(["ok"]);
  await page.keyboard.insertText("👨‍👩‍👧");
  await page.keyboard.press("Backspace");
  expect(await texts(page)).toEqual(["ok"]);
  await same(page);
});

test("a selection across blocks replaced by typing", async ({ page }) => {
  await caret(page, 1, 0);
  await page.keyboard.type("abc");
  await page.keyboard.press("Enter");
  await page.keyboard.type("def");
  await caret(page, 1, 1, 2, 2);
  await page.keyboard.type("X");
  expect(await texts(page)).toEqual(["aXf"]);
  await same(page);
});

test("undo and redo", async ({ page }) => {
  const m = await mod(page);
  await caret(page, 1, 0);
  await page.keyboard.type("one");
  await page.keyboard.press("Enter");
  await page.keyboard.press(`${m}+z`);
  expect(await texts(page)).toEqual(["one"]);
  await page.keyboard.press(`${m}+Shift+z`);
  expect(await texts(page)).toEqual(["one", ""]);
});

test("bold at a caret: the next typed text is bold", async ({ page }) => {
  const m = await mod(page);
  await caret(page, 1, 0);
  await page.keyboard.type("a");
  await page.keyboard.press(`${m}+b`);
  await page.keyboard.type("bc");
  const spans = await page.evaluate(() => window.__q.session.block(window.__q.session.roots()[0]!).spans);
  expect(spans).toEqual([{ text: "a", marks: {} }, { text: "bc", marks: { bold: true } }]);
  await same(page);
});

test("paste of several lines makes blocks", async ({ page, browserName }) => {
  await caret(page, 1, 0);
  await page.evaluate(() => {
    const dt = new DataTransfer(); dt.setData("text/plain", "l1\nl2\nl3");
    window.__q.view.root.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  test.skip(browserName === "webkit" && (await texts(page))[0] === "", "WebKit drops clipboardData on a synthetic ClipboardEvent");
  expect(await texts(page)).toEqual(["l1", "l2", "l3"]);
});

test("a list item: Enter continues, Enter on empty turns it into text, Backspace at start turns it into text", async ({ page }) => {
  test.skip(external, "the bench's doc=list");
  await open(page, "doc=list");
  await caret(page, 2, 1);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  const kinds = await page.evaluate(() => window.__q.session.roots().map(id => window.__q.session.block(id).kind.t));
  expect(kinds).toEqual(["bullet", "bullet", "text"]);
  await caret(page, 1, 0);
  await page.keyboard.press("Backspace");
  expect(await page.evaluate(() => window.__q.session.block(window.__q.session.roots()[0]!).kind.t)).toBe("text");
});

test("autocorrect (insertReplacementText) replaces the word in place", async ({ page }) => {
  await caret(page, 1, 0);
  await page.keyboard.type("teh cat");
  await page.evaluate(() => {
    // The first block's first text node (an editor may wrap it, and number its title 0).
    const el = window.__q.view.root.querySelector('[data-text]:not([data-text="0"])')!;
    const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode() as Text;
    const r = new StaticRange({ startContainer: t, startOffset: 0, endContainer: t, endOffset: 3 });
    const root = window.__q.view.root;
    if (root.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertReplacementText", data: "the", targetRanges: [r] }))) {
      t.replaceData(0, 3, "the");
      root.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: "the" }));
    }
  });
  expect(await texts(page)).toEqual(["the cat"]);
  await same(page);
});

// ── IME ──────────────────────────────────────────────────────────────────────────────────────

test("Chinese pinyin: compose and pick a word", async ({ page, browserName }) => {
  await caret(page, 1, 0);
  if (browserName === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    await cdpCompose(cdp, ["n", "ni", "ni h", "ni ha", "ni hao"], "你好");
    await cdpCompose(cdp, ["s", "sh", "shi", "shij", "shijie"], "世界");
  } else {
    await fakeCompose(page, ["n", "ni", "ni h", "ni hao"], "你好", orderOf(browserName));
    await fakeCompose(page, ["s", "shi", "shijie"], "世界", orderOf(browserName));
  }
  expect(await texts(page)).toEqual(["你好世界"]);
  await same(page);
  // One undo step per committed word at most, never a half-composed pinyin in the core.
  const log = await replaced(page);
  expect(log.every(t => !/[a-z]/.test(t))).toBe(true);
});

test("iOS 26 order: the pick deleted and inserted before compositionend, Return confirming kana", async ({ page }) => {
  await caret(page, 1, 0);
  await fakeCompose(page, ["n", "ni", "ni hao"], "你好", "ios26");
  await fakeCompose(page, ["か", "かん", "かんじ"], "感じ", "ios26");
  await fakeCompose(page, ["を"], "を", "ios26");
  expect(await texts(page)).toEqual(["你好感じを"]);
  await same(page);
  const log = await replaced(page);
  expect(log.every(t => !/[a-zぁ-ん]{2}/.test(t) || t === "を")).toBe(true);
});

test("Japanese: kana composed, converted to kanji", async ({ page, browserName }) => {
  await caret(page, 1, 0);
  if (browserName === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    await cdpCompose(cdp, ["k", "か", "かn", "かん", "かんj", "かんじ", "漢字"], "漢字");
    await cdpCompose(cdp, ["w", "を"], "を");
  } else {
    await fakeCompose(page, ["k", "か", "かん", "かんじ", "漢字"], "漢字", orderOf(browserName));
    await fakeCompose(page, ["w", "を"], "を", orderOf(browserName));
  }
  expect(await texts(page)).toEqual(["漢字を"]);
  await same(page);
});

test("Korean 2-set: consecutive syllables are never doubled (#748)", async ({ page, browserName }) => {
  await caret(page, 1, 0);
  const word: [string[], string][] = [[["ㅇ", "아", "안"], "안"], [["ㄴ", "녀", "녕"], "녕"], [["ㅎ", "하"], "하"], [["ㅅ", "세"], "세"], [["ㅇ", "요"], "요"]];
  if (browserName === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    // Chrome on macOS: the next jamo that cannot join ends one syllable (insertText) and starts the
    // next composition in the same keystroke.
    for (const [steps, commit] of word) await cdpCompose(cdp, steps, commit);
  } else {
    for (const [steps, commit] of word) await fakeCompose(page, steps, commit, orderOf(browserName));
  }
  await page.keyboard.insertText(" ");
  expect(await texts(page)).toEqual(["안녕하세요 "]);
  await same(page);
});

test("Korean: an IME that unmarks a syllable and sends it again as insertText (#748)", async ({ page }) => {
  await caret(page, 1, 0);
  for (const [steps, commit] of [[["ㅇ", "아", "안"], "안"], [["ㄴ", "녀", "녕"], "녕"], [["ㅎ", "하"], "하"], [["ㅅ", "세"], "세"], [["ㅇ", "요"], "요"]] as [string[], string][])
    await fakeCompose(page, steps, commit, "unmark");
  await page.keyboard.insertText(" ");
  expect(await texts(page)).toEqual(["안녕하세요 "]);
  await same(page);
});

test("Korean typed twice on purpose: the same syllable composed again is kept", async ({ page, browserName }) => {
  await caret(page, 1, 0);
  for (let i = 0; i < 2; i++) await fakeCompose(page, ["ㅇ", "아", "안"], "안", browserName === "webkit" ? "safari" : "chrome");
  expect(await texts(page)).toEqual(["안안"]);
  await same(page);
});

test("Korean as iOS sends it without composition (replacement per jamo, #748)", async ({ page }) => {
  await caret(page, 1, 0);
  await iosKoreanReplace(page, [["ㅎ", "하", "한"], ["ㄱ", "그", "글"]]);
  expect(await texts(page)).toEqual(["한글"]);
  await same(page);
});

test("composition inside bold text keeps the mark", async ({ page, browserName }) => {
  const m = await mod(page);
  await caret(page, 1, 0);
  await page.keyboard.press(`${m}+b`);
  await page.keyboard.type("ab");
  await caret(page, 1, 1);
  if (browserName === "chromium") { const cdp = await page.context().newCDPSession(page); await cdpCompose(cdp, ["z", "zh", "zhong"], "中") }
  else await fakeCompose(page, ["z", "zhong"], "中", orderOf(browserName));
  expect(await texts(page)).toEqual(["a中b"]);
  expect(await page.evaluate(() => window.__q.session.block(window.__q.session.roots()[0]!).spans)).toEqual([{ text: "a中b", marks: { bold: true } }]);
  await same(page);
});

test("composition over a selection across blocks deletes it through the core first", async ({ page, browserName }) => {
  await caret(page, 1, 0);
  await page.keyboard.type("abc");
  await page.keyboard.press("Enter");
  await page.keyboard.type("def");
  await caret(page, 1, 1, 2, 2);
  if (browserName === "chromium") { const cdp = await page.context().newCDPSession(page); await cdpCompose(cdp, ["h", "hao"], "好") }
  else await fakeCompose(page, ["h", "hao"], "好", orderOf(browserName));
  expect(await texts(page)).toEqual(["a好f"]);
  await same(page);
});

test("another device's edit arriving mid-composition is kept and the composed text rebased", async ({ page, browserName }) => {
  test.skip(external, "receive() here takes the bench mock's JSON");
  await caret(page, 1, 0);
  await page.keyboard.type("xy");
  await caret(page, 1, 2);
  const remote = () => page.evaluate(() => {
    const c = window.__q.session.receive(new TextEncoder().encode(JSON.stringify({ block: 1, offset: 0, text: "R" })));
    window.__q.view.apply(c, { keepSelection: true });
  });
  if (browserName === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    await cdpCompose(cdp, ["d", "da"], null);
    await remote();
    await cdp.send("Input.insertText", { text: "大" });
  } else {
    // Mid-composition in a scripted run: start, receive, then finish.
    await fakeCompose(page, ["d"], "d", orderOf(browserName));
    await remote();
    await fakeCompose(page, ["d", "da"], "大", orderOf(browserName));
  }
  const t = (await texts(page))[0]!;
  expect(t.startsWith("R")).toBe(true);
  expect(t.endsWith("大")).toBe(true);
  await same(page);
});

test("an empty block: composing into the filler line", async ({ page, browserName }) => {
  await caret(page, 1, 0);
  if (browserName === "chromium") { const cdp = await page.context().newCDPSession(page); await cdpCompose(cdp, ["ㄱ", "가"], "가") }
  else await fakeCompose(page, ["ㄱ", "가"], "가", orderOf(browserName));
  expect(await texts(page)).toEqual(["가"]);
  await same(page);
});
