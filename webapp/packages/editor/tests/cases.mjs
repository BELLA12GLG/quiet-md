// The e2e case list (e2e-cases-draft.md, taken from the desktop) for the editor's areas, one check per
// case id, each against what the desktop does: node tests/cases.mjs [baseUrl]
// (ONLY=<id prefix or part of a title> runs the matching ones). The playground serves the real core
// (wasm) with the blocks, the board and comments installed.
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:5193/";
const mod = process.platform === "darwin" ? "Meta" : "Control";
const browser = await chromium.launch();
let failed = 0, passed = 0;
const errors = [];
const fails = [];

async function page(doc = "empty", opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 1440, height: 900 }, deviceScaleFactor: 1, permissions: ["clipboard-read", "clipboard-write"] });
  const p = await ctx.newPage();
  p.on("pageerror", e => errors.push(e.message));
  await p.goto(`${base}?doc=${doc}${opts.q ? "&" + opts.q : ""}`);
  await p.waitForSelector(".q-root");
  if (doc === "empty" && !opts.noFocus) { await p.click(".q-blocks [data-text]"); await p.waitForTimeout(30) }
  return p;
}
const xml = p => p.evaluate(() => window.__q.serialize());
const sel = p => p.evaluate(() => window.__q.session.selection());
const body = async p => (await xml(p)).replace(/^<title>[^]*?<\/title>\n?/, "").trim();
const key = async (p, ...ks) => { for (const k of ks) { await p.keyboard.press(k); await p.waitForTimeout(25) } };
const type = (p, t) => p.keyboard.type(t, { delay: 8 });
async function check(id, title, f) {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(o => id.startsWith(o) || title.includes(o))) return;
  let p;
  errors.length = 0;
  try { await f(x => (p = x)); if (errors.length) throw new Error("pageerror: " + errors.join(" | ")); passed++; console.log(`ok   ${id} ${title}`) }
  catch (e) { failed++; fails.push(id); console.log(`FAIL ${id} ${title}\n      ${String(e.message).split("\n").slice(0, +(process.env.LINES || 4)).join("\n      ")}`) }
  finally { await p?.context().close().catch(() => {}) }
}
function expect(cond, msg) { if (!cond) throw new Error(msg) }
const has = async (p, s) => { const x = await xml(p); expect(x.includes(s), `wanted ${s}\n${x}`) };
const hasNot = async (p, s) => { const x = await xml(p); expect(!x.includes(s), `unwanted ${s}\n${x}`) };
/** Select the words `t` in the document (a DOM selection the editor reads back). */
async function select(p, t) {
  await p.evaluate(t => {
    const w = document.createTreeWalker(document.querySelector(".q-root"), NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { const i = n.data.indexOf(t); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + t.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return } }
    throw new Error("no text " + t);
  }, t);
  await p.waitForTimeout(60);
}
const slash = async (p, q) => { await type(p, "/" + q); await p.waitForSelector(".q-slash"); await p.waitForTimeout(60); await key(p, "Enter"); await p.waitForTimeout(120) };

// ———————————————————————————— 编辑器各类 block ————————————————————————————
await check("BK-001", "标题输入，Enter 到正文首段", async P => {
  const p = P(await page("empty", { noFocus: true }));
  await p.click(".q-title-row"); await type(p, "新标题测试"); await key(p, "Enter"); await type(p, "首段正文");
  const x = await xml(p);
  expect(x.startsWith("<title>新标题测试</title>") && /<p>首段正文<\/p>/.test(x), x);
});
await check("BK-002", "Enter 分段、Shift+Enter 软换行、行首 Backspace 合并", async P => {
  const p = P(await page());
  await type(p, "第一行"); await key(p, "Shift+Enter"); await type(p, "软换行"); await key(p, "Enter"); await type(p, "第二段");
  await has(p, "<p>第一行<br/>软换行</p>\n<p>第二段</p>");
  await key(p, "Home", "Backspace");
  await has(p, "<p>第一行<br/>软换行第二段</p>");
});
await check("BK-003", "撤销 ⌘Z、重做 ⌘⇧Z 与 ⌘Y", async P => {
  const p = P(await page());
  await type(p, "第一段内容"); await p.waitForTimeout(600); await key(p, "Enter"); await type(p, "第二段");
  await key(p, `${mod}+z`); await hasNot(p, "第二段");
  await key(p, `${mod}+Shift+z`); await has(p, "第二段");
  await key(p, `${mod}+z`); await hasNot(p, "第二段");
  await key(p, `${mod}+y`); await has(p, "第二段");
});
await check("BK-004", "对齐 ⌘⇧E / ⌘⇧R / ⌘⇧L", async P => {
  const p = P(await page());
  await type(p, "对齐");
  await key(p, `${mod}+Shift+e`); await has(p, `<p align="center">对齐</p>`);
  await key(p, `${mod}+Shift+r`); await has(p, `<p align="right">对齐</p>`);
  await key(p, `${mod}+Shift+l`); await has(p, `<p>对齐</p>`);
});
await check("BK-005", "Tab 缩进为子块、Shift+Tab 还原", async P => {
  const p = P(await page());
  await type(p, "甲"); await key(p, "Enter"); await type(p, "乙"); await key(p, "Tab");
  expect(/<p>甲\s*<p>乙<\/p>\s*<\/p>/.test(await body(p)), await body(p));
  await key(p, "Shift+Tab"); await has(p, "<p>甲</p>\n<p>乙</p>");
});
await check("BK-006", "⌘B ⌘I ⌘U ⌘⇧X ⌘⌃C 叠加与取消", async P => {
  const p = P(await page());
  await type(p, "样式测试"); await key(p, "Shift+Home");
  await key(p, `${mod}+b`, `${mod}+i`, `${mod}+u`, `${mod}+Shift+x`);
  const x = await body(p);
  expect(["<b>", "<em>", "<u>", "<del>"].every(t => x.includes(t)), x);
  await key(p, `${mod}+b`, `${mod}+i`, `${mod}+u`, `${mod}+Shift+x`);
  await has(p, "<p>样式测试</p>");
  await key(p, `${mod}+Control+c`); await has(p, "<code>样式测试</code>");
  await key(p, `${mod}+Control+c`); await has(p, "<p>样式测试</p>");
});
await check("BK-007", "浮动工具栏：文字颜色、高亮背景、恢复默认", async P => {
  const p = P(await page());
  await type(p, "彩色文字"); await key(p, "Shift+Home"); await p.waitForSelector(".q-toolbar");
  await p.getByRole("button", { name: "颜色" }).click(); await p.locator(".q-swatch[title=红色]").first().click();
  await p.getByRole("button", { name: "颜色" }).click(); await p.getByTestId("color-bg").locator(".q-swatch[title=黄色]").first().click();
  await has(p, `text-color="red"`); await has(p, `background-color="light-yellow"`);
  await p.getByRole("button", { name: "颜色" }).click(); await p.getByText("恢复默认").click();
  await has(p, "<p>彩色文字</p>");
});
await check("BK-008", "⌘K 插入链接，悬停可编辑、复制、移除", async P => {
  const p = P(await page());
  await type(p, "去官网看看"); await select(p, "官网");
  await key(p, `${mod}+k`); await p.waitForTimeout(100); await type(p, "https://quiet.md"); await key(p, "Enter");
  await has(p, `<a href="https://quiet.md">官网</a>`);
  // link.rs link_card: after a second's hover, above the link; 移除链接 takes the mark off its whole run
  await p.locator("a.q-a").hover(); await p.waitForTimeout(400);
  expect(await p.locator(".q-link-card").count() === 0, "card before the delay");
  await p.waitForSelector(".q-link-card", { timeout: 1500 });
  const [c, a] = await Promise.all([p.locator(".q-link-card").boundingBox(), p.locator("a.q-a").boundingBox()]);
  expect(c.y + c.height <= a.y - 6, `card not above: ${c.y + c.height} vs ${a.y}`);
  expect((await p.locator(".q-link-card-url").innerText()) === "https://quiet.md", "url");
  // 编辑链接: the field opens on the link with its address; a new one replaces it over the whole run
  await p.getByRole("button", { name: "编辑链接" }).click();
  await p.waitForSelector(".q-link-input");
  expect(await p.locator(".q-link-input").inputValue() === "https://quiet.md", "field value " + await p.locator(".q-link-input").inputValue());
  await p.locator(".q-link-input").fill("example.com"); await key(p, "Enter");
  await has(p, `<a href="https://example.com">官网</a>`);
  await p.mouse.move(5, 5); await p.waitForTimeout(1200); await p.locator("a.q-a").hover(); await p.waitForSelector(".q-link-card", { timeout: 2000 });
  await p.getByRole("button", { name: "移除链接" }).click();
  await has(p, "<p>去官网看看</p>");
});
await check("BK-009", "输入网址后空格自动成链接", async P => {
  const p = P(await page());
  await type(p, "见 https://quiet.md "); await p.waitForTimeout(80);
  await has(p, `<a href="https://quiet.md">https://quiet.md</a>`);
});
await check("BK-010", "⌘⌥1~9 标题与 ⌘⌥0 正文", async P => {
  const p = P(await page());
  await type(p, "标题");
  for (const [k, t] of [["1", "h1"], ["2", "h2"], ["3", "h3"], ["6", "h6"], ["9", "h9"]]) { await key(p, `${mod}+Alt+${k}`); await has(p, `<${t}>标题</${t}>`) }
  await key(p, `${mod}+Alt+0`); await has(p, "<p>标题</p>");
});
await check("BK-011", "标题行首输入「1. 」开启自动编号", async P => {
  const p = P(await page());
  await key(p, `${mod}+Alt+1`); await type(p, "第一章"); await key(p, "Enter"); await key(p, `${mod}+Alt+2`); await type(p, "小节");
  await key(p, "ArrowUp", "Home"); await type(p, "1. ");
  await has(p, `<h1 seq="auto">第一章</h1>`);
  expect(/1\.?\s*$/.test((await p.locator(".q-heading").first().locator(".q-num, [data-num], .q-seq").first().textContent().catch(() => "")) ?? "") || (await p.locator(".q-heading").first().textContent()).startsWith("1"), "no number shown: " + await p.locator(".q-heading").first().textContent());
});
await check("BK-012", "标题折叠与展开", async P => {
  const p = P(await page());
  await key(p, `${mod}+Alt+1`); await type(p, "标题"); await key(p, "Enter"); await type(p, "下属段落");
  const h = p.locator("[data-text]", { hasText: "标题" }).first(); await h.hover();
  await p.locator(".q-fold").first().click();
  await has(p, `<h1 folded="true">标题</h1>`);
  expect(!(await p.locator("[data-text]", { hasText: "下属段落" }).isVisible()), "still shown");
  await h.hover(); await p.locator(".q-fold").first().click();
  await has(p, `<h1>标题</h1>`);
});
await check("BK-014", "无序列表 ⌘⇧8：回车延续、Tab 嵌套、空项回车退出", async P => {
  const p = P(await page());
  await key(p, `${mod}+Shift+8`); await type(p, "项1"); await key(p, "Enter"); await type(p, "项2"); await key(p, "Tab");
  expect(/<ul>\s*<li>项1\s*<ul>\s*<li>项2<\/li>/.test(await body(p)), await body(p));
  await key(p, "Enter", "Enter", "Enter"); await type(p, "正文");
  expect(/<\/ul>\s*<p>正文<\/p>$/.test(await body(p)), await body(p));
});
await check("BK-015", "有序列表 ⌘⇧7：编号递增、嵌套", async P => {
  const p = P(await page());
  await key(p, `${mod}+Shift+7`); await type(p, "一"); await key(p, "Enter"); await type(p, "二"); await key(p, "Enter"); await type(p, "三"); await key(p, "Tab");
  expect(/<ol>\s*<li>一<\/li>\s*<li>二\s*<ol>\s*<li>三<\/li>/.test(await body(p)), await body(p));
  const marks = await p.locator(".q-ordered .q-marker, .q-ordered [data-marker], .q-list-marker").allTextContents();
  expect(marks.length >= 3 && marks[0].startsWith("1") && marks[1].startsWith("2") && !/^\d/.test(marks[2]), "markers " + JSON.stringify(marks));
});
await check("BK-016", "待办 ⌘⌥T：点复选框与 ⌘Enter 切换", async P => {
  const p = P(await page());
  await key(p, `${mod}+Alt+t`); await type(p, "买牛奶");
  await has(p, `<checkbox done="false">买牛奶</checkbox>`);
  await p.locator(".q-todo .q-check, .q-todo input[type=checkbox], .q-todo [role=checkbox]").first().click();
  await has(p, `<checkbox done="true">买牛奶</checkbox>`);
  expect(await p.locator(".q-done").count() > 0, "no .q-done");
  await p.click("[data-text] >> text=买牛奶"); await key(p, `${mod}+Enter`);
  await has(p, `<checkbox done="false">买牛奶</checkbox>`);
});
await check("BK-017", "代码块 ⌘⌥C：多行、Tab 缩进、换语言", async P => {
  const p = P(await page());
  await key(p, `${mod}+Alt+c`); await type(p, "const a = 1;"); await key(p, "Enter", "Tab"); await type(p, "b");
  const x = await body(p);
  expect(/<pre[^>]*><code>const a = 1;\n {4}b<\/code><\/pre>/.test(x), x);
  // the new line keeps the indentation; Shift+Tab takes it back
  await key(p, "Enter"); await type(p, "c"); await key(p, "Shift+Tab");
  expect(/<code>const a = 1;\n {4}b\nc<\/code>/.test(await body(p)), await body(p));
  await p.locator(".qb-code-lang, [data-code-lang], button:has-text('Plain'), button:has-text('纯文本')").first().click();
  await type(p, "typescript"); await key(p, "Enter"); await p.waitForTimeout(100);
  await has(p, `lang="typescript"`);
});
await check("BK-018", "代码块自动换行与复制", async P => {
  const p = P(await page());
  await key(p, `${mod}+Alt+c`); await type(p, "x = 1");
  await p.locator(".q-code, .qb-code").first().hover();
  await p.getByRole("button", { name: /自动换行/ }).first().click(); await has(p, `wrap="true"`);
  await p.getByRole("button", { name: /^复制/ }).first().click(); await p.waitForTimeout(100);
  expect(await p.evaluate(() => navigator.clipboard.readText()) === "x = 1", "clipboard " + await p.evaluate(() => navigator.clipboard.readText()));
});
await check("BK-019", "代码块折叠", async P => {
  const p = P(await page());
  await key(p, `${mod}+Alt+c`); await type(p, "x = 1");
  await p.locator(".q-code, .qb-code").first().hover();
  await p.getByRole("button", { name: /折叠|收起/ }).first().click(); await has(p, `folded="true"`);
});
await check("BK-035", "Mermaid：隐藏/显示图表不丢代码，图表块不被当成删光", async P => {
  const p = P(await page("tables-zh"));
  const before = await body(p);
  const blk = p.locator('.qb-code[data-lang="Mermaid"]').first();
  await blk.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
  await blk.hover(); await blk.getByRole("button", { name: "隐藏图表" }).click(); await p.waitForTimeout(200);
  expect((await blk.locator(".qb-code-edit").textContent()).startsWith("flowchart LR"), "code shown");
  await blk.getByRole("button", { name: "显示图表" }).click(); await p.waitForTimeout(200);
  expect((await body(p)) === before, "every block's text kept");
});
await check("BK-035b", "Mermaid：空块里打字，代码留在原处，光标不跳走", async P => {
  const p = P(await page());
  await type(p, "```mermaid "); await type(p, "graph LR"); await key(p, "Enter"); await type(p, "A-->B");
  await has(p, "<code>graph LR\nA--&gt;B</code>");
  const s = await sel(p); expect(s.head.offset === 14, JSON.stringify(s));
});
await check("BK-020", "代码块里 ⌘B 无效", async P => {
  const p = P(await page());
  await key(p, `${mod}+Alt+c`); await type(p, "code"); await key(p, "Shift+Home", `${mod}+b`);
  await hasNot(p, "<b>");
});
await check("BK-021", "JSON 代码块 ⌥⇧M 格式化、⌥⇧N 压缩", async P => {
  const p = P(await page());
  await type(p, "```json "); await type(p, `{"a":1,"b":[2,3]}`);
  await key(p, "Alt+Shift+m"); await p.waitForTimeout(100);
  expect((await body(p)).includes(`{\n  "a": 1,`), await body(p));
  await key(p, "Alt+Shift+n"); await p.waitForTimeout(100);
  await has(p, `<code>{"a":1,"b":[2,3]}</code>`);
  // one undo step brings the pretty form back; bad JSON stays as it is
  await key(p, `${mod}+z`); expect((await body(p)).includes(`{\n  "a": 1,`), await body(p));
});
await check("BK-021b", "JSON 有误：不改（桌面提示行列）", async P => {
  const q = P(await page()); await type(q, "```json "); await type(q, `{"a":}`); await key(q, "Alt+Shift+m"); await q.waitForTimeout(100);
  await has(q, `<code>{"a":}</code>`);
});
await check("BK-021c", "跨段落选中的 JSON ⌥⇧N 压缩成一段（format_json_selection）", async P => {
  const p = P(await page());
  await type(p, `{"a": 1,`); await key(p, "Enter"); await type(p, `"b": 2}`);
  // from the end of the second paragraph back to the start of the first
  await key(p, "Shift+ArrowUp"); await key(p, "Shift+Home"); await p.waitForTimeout(50);
  await key(p, "Alt+Shift+n"); await p.waitForTimeout(150);
  await has(p, `<p>{"a":1,"b":2}</p>`);
});
await check("BK-022", "引用块 ⌘⇧>：多段", async P => {
  const p = P(await page());
  await key(p, `${mod}+Shift+Period`); await type(p, "第一段"); await key(p, "Enter"); await type(p, "第二段");
  expect(/<blockquote>\s*<p>第一段<\/p>\s*<p>第二段<\/p>\s*<\/blockquote>/.test(await body(p)), await body(p));
});
await check("BK-023", "高亮块：插入、换图标、换配色", async P => {
  const p = P(await page());
  await slash(p, "高亮块"); await type(p, "提示");
  await has(p, "<callout"); expect(await p.locator(".q-callout").count() === 1, "no .q-callout");
  await p.locator(".q-callout .q-emoji").first().click(); await p.waitForTimeout(200);
  expect(await p.locator(".q-emoji-picker").count() === 1, "no emoji picker");
  // a search and Enter: the first result is the callout's (emoji_picker.rs on_emoji_field Submit)
  await p.keyboard.type("猫"); await p.waitForTimeout(150); await key(p, "Enter"); await p.waitForTimeout(200);
  expect(await p.locator(".q-emoji-picker").count() === 0, "the picker stays after a pick");
  expect(await p.locator(".q-callout .q-emoji").first().textContent() === "🐱", `emoji ${await p.locator(".q-callout .q-emoji").first().textContent()}`);
  await has(p, "🐱");
});
await check("BK-024", "分隔线 ⌘⌥S", async P => {
  const p = P(await page());
  await type(p, "上"); await key(p, `${mod}+Alt+s`); await has(p, "<hr/>");
  expect(await p.locator(".q-divider").count() === 1, "no .q-divider");
});
await check("BK-025", "分栏：插入两栏", async P => {
  const p = P(await page());
  await slash(p, "分栏"); await p.waitForTimeout(200);
  await has(p, "<grid>"); expect((await body(p)).match(/<column/g)?.length >= 2, await body(p));
  expect(await p.locator(".q-grid .q-col, .q-grid .q-column").count() >= 2, "no .q-grid columns");
});
await check("BK-033", "行内公式 $E=mc^2$ 渲染，点击可编辑", async P => {
  const p = P(await page());
  await type(p, "质能 $E=mc^2$ "); await p.waitForTimeout(150);
  await has(p, "<latex>E=mc^2</latex>");
  const m = p.locator(".q-root .katex, .q-root [data-latex], .q-root .qb-math").first();
  expect(await m.count() === 1, "not rendered"); await m.click(); await p.waitForTimeout(200);
  expect(await p.locator("textarea, .qb-math-editor").count() > 0, "no editor on click");
});
await check("BK-034", "块级公式（斜杠「公式」）", async P => {
  const p = P(await page());
  // view.rs Formula: an inline equation, its editor open at once (the field has the keys)
  await slash(p, "公式"); await p.waitForSelector(".qb-math-input", { timeout: 1500 });
  await type(p, "\\frac{N}{2}"); await key(p, "Escape"); await p.waitForTimeout(400);
  expect((await body(p)).includes("\\frac{N}{2}"), await body(p));
  expect(await p.locator(".q-root .katex .mfrac").count() > 0, "no fraction drawn");
});
await check("BK-038", "倒计时（斜杠）", async P => {
  const p = P(await page()); await slash(p, "倒计时"); await p.waitForTimeout(200);
  expect(/countdown|<sheet|<block[^>]*countdown/i.test(await body(p)) || await p.locator("[class*=cd]").count() > 0, await body(p));
});
await check("BK-039", "日期提醒 ⌘⌥W", async P => {
  const p = P(await page()); await type(p, "截止 "); await key(p, `${mod}+Alt+w`); await p.waitForTimeout(200);
  expect(/<reminder|<time|<cite type="date|remind/i.test(await body(p)), await body(p));
  // tomorrow, at this half hour, its editor open (reminder.rs default_reminder, insert_new_reminder)
  await p.waitForSelector(".qb-inline-reminder[data-open]", { timeout: 2000 });
  const chip = (await p.locator(".qb-inline-reminder").innerText()).trim();
  expect(/明天|Tomorrow/.test(chip), chip);
});
await check("BK-040", "按钮（斜杠）", async P => {
  const p = P(await page()); await slash(p, "按钮"); await p.waitForTimeout(200);
  expect(/<button/i.test(await body(p)), await body(p));
});
await check("BK-043", "块手柄菜单：转换为一级标题、删除", async P => {
  const p = P(await page());
  await type(p, "块一"); await key(p, "Enter"); await type(p, "块二");
  const b = p.locator("[data-text]", { hasText: "块一" }); await b.hover(); await p.waitForSelector(".q-handle"); await p.click(".q-handle");
  await p.locator(".q-turn[title=一级标题]").click(); await has(p, "<h1>块一</h1>");
  await p.locator("[data-text]", { hasText: "块二" }).hover(); await p.waitForSelector(".q-handle"); await p.click(".q-handle");
  await p.locator(".q-mi", { hasText: "删除" }).click(); await hasNot(p, "块二");
});
await check("BK-044", "⌃⇧↑ / ⌃⇧↓ 上下移块", async P => {
  const p = P(await page());
  await type(p, "A"); await key(p, "Enter"); await type(p, "B");
  await key(p, "Control+Shift+ArrowUp"); await has(p, "<p>B</p>\n<p>A</p>");
  await key(p, "Control+Shift+ArrowDown"); await has(p, "<p>A</p>\n<p>B</p>");
});
await check("BK-045", "@ 提及文档", async P => {
  const p = P(await page());
  await type(p, "见 @"); await p.waitForTimeout(250);
  // the most recently opened first; top-level folders last
  const rows = p.locator(".q-mention .q-mention-row");
  expect((await rows.first().textContent()).includes("入门指南"), await rows.first().textContent());
  expect((await rows.last().textContent()).includes("工作"), await rows.last().textContent());
  // the query filters, ↓ moves, Enter puts the link in place of 「@…」
  await type(p, "笔"); await p.waitForTimeout(150);
  expect(await rows.count() === 1, `${await rows.count()} rows`);
  await key(p, "Backspace"); await type(p, "会"); await p.waitForTimeout(150);
  await key(p, "Enter"); await p.waitForTimeout(150);
  expect(await p.locator(".q-mention").count() === 0, "panel stays");
  await has(p, `<cite type="doc"`);
  expect(!(await body(p)).includes("@"), await body(p));
  expect((await p.locator(".q-root .qb-inline-mention").first().textContent()).includes("会议纪要"), "no mention shown");
  // Escape closes, 「@」 stays as typed
  await type(p, " @"); await p.waitForTimeout(250); await key(p, "Escape"); await p.waitForTimeout(100);
  expect(await p.locator(".q-mention").count() === 0, "Escape");
  expect((await body(p)).includes("@"), await body(p));
});
await check("BK-046", "行内算式 12+34= 出结果（开启时，同桌面默认关）", async P => {
  const p = P(await page()); await p.evaluate(() => window.__q.session.setTyping({ calc: true })); await type(p, "12+34="); await p.waitForTimeout(100);
  await has(p, "12+34=46");
});

// ———————————————————————————— Markdown 快捷输入 ————————————————————————————
const md = (id, title, input, want, pre) => check(id, title, async P => {
  const p = P(await page()); if (pre) await pre(p); await type(p, input); await p.waitForTimeout(80);
  const x = await body(p); expect(typeof want === "string" ? x.includes(want) : want.test(x), x);
});
await md("MD-001", "「# 」一级标题", "# 一级标题", "<h1>一级标题</h1>");
await check("MD-002", "「## 」~「###### 」", async P => {
  const p = P(await page());
  for (const n of [2, 3, 4, 5, 6]) { await type(p, "#".repeat(n) + " 标" + n); await key(p, "Enter") }
  for (const n of [2, 3, 4, 5, 6]) await has(p, `<h${n}>标${n}</h${n}>`);
});
await check("MD-003", "「- 」「* 」「+ 」无序列表", async P => {
  for (const c of ["-", "*", "+"]) { const p = P(await page()); await type(p, c + " 项"); await has(p, "<ul>\n  <li>项</li>"); await p.context().close() }
});
await check("MD-004", "「1. 」与「5. 」有序列表", async P => {
  let p = P(await page()); await type(p, "1. 第一"); await has(p, "<ol>\n  <li>第一</li>"); await p.context().close();
  p = P(await page()); await type(p, "5. 第五"); await has(p, `<li seq="5">第五</li>`);
});
await md("MD-005", "「[] 」待办", "[] 待办项", `<checkbox done="false">待办项</checkbox>`);
await check("MD-005b", "「[ ] 」待办", async P => { const p = P(await page()); await type(p, "[ ] 待办项"); await has(p, `<checkbox done="false">待办项</checkbox>`) });
// core.rs: "[x] " stays literal (its own test says so); the draft's case is not the desktop's
await md("MD-006", "「[x] 」保持原样（同桌面）", "[x] 已做完", "<p>[x] 已做完</p>");
await md("MD-007", "「> 」引用", "> 一句引用", /<blockquote>\s*<p>一句引用<\/p>/);
await md("MD-008", "「```js 」代码块", "```js x", /<pre lang="javascript"><code>x<\/code><\/pre>/);
await check("MD-009", "「---」分隔线", async P => {
  const p = P(await page()); await type(p, "---"); await type(p, "下文"); // core.rs markdown_divider: on the third dash
  expect(/<hr\/>\s*<p>下文<\/p>/.test(await body(p)), await body(p));
});
await md("MD-010", "**粗体**", "这是 **粗体** 测试", "这是 <b>粗体</b> 测试");
await md("MD-011", "*斜体*", "这是 *斜体* 测试", "这是 <em>斜体</em> 测试");
await md("MD-012", "***粗斜体***", "***粗斜体***", /<b><em>粗斜体<\/em><\/b>|<em><b>粗斜体<\/b><\/em>/);
await md("MD-013", "~~删除线~~", "~~已删除~~", "<del>已删除</del>");
await md("MD-014", "~下划线~", "前 ~下划线~ 后", "前 <u>下划线</u> 后");
await md("MD-015", "`行内代码`", "执行 `npm test` 命令", "执行 <code>npm test</code> 命令");
await md("MD-016", "$x^2$ 行内公式", "面积为 $x^2$ 平方", "<latex>x^2</latex>");
await md("MD-017a", "全角「＃ 」标题", "＃ 标题", "<h1>标题</h1>");
await md("MD-017b", "全角「－ 」列表", "－ 列表", "<li>列表</li>");
await md("MD-017c", "「——」列表", "—— 列表", "<li>列表</li>");
await md("MD-018a", "「【】」待办", "【】 买菜", `<checkbox done="false">买菜</checkbox>`);
await md("MD-018b", "「＞ 」引用", "＞ 引用", /<blockquote>\s*<p>引用<\/p>/);
await md("MD-018c", "「》 」引用", "》 引用", /<blockquote>\s*<p>引用<\/p>/);
// the markers want their space, as the half-width ones (core.rs block_trigger, ascii_marker)
await md("MD-019a", "「1。 」有序列表", "1。 第一项", "<li>第一项</li>");
await md("MD-019b", "「1． 」有序列表", "1． 第一项", "<li>第一项</li>");
await md("MD-019c", "「··· 」代码块", "··· x", /<pre[^>]*><code>x<\/code>/);
await md("MD-019d", "「···rust 」代码块带语言", "···rust x", /<pre lang="rust"><code>x<\/code>/);
await check("MD-022", "括号引号自动配对（开启时）", async P => {
  const p = P(await page()); await p.evaluate(() => window.__q.session.setTyping({ autoPair: true }));
  await type(p, "("); await has(p, "<p>()</p>"); expect((await sel(p)).head.offset === 1, "caret not between");
});
await check("MD-023", "中英文之间自动加空格（开启时）", async P => {
  const p = P(await page()); await p.evaluate(() => window.__q.session.setTyping({ cjkSpacing: true }));
  await type(p, "使用Quiet写笔记"); await has(p, "<p>使用 Quiet 写笔记</p>");
});
await check("MD-020", "转换后 ⌘Z 退回原符号", async P => {
  const p = P(await page()); await type(p, "**粗体**"); await has(p, "<b>粗体</b>");
  await key(p, `${mod}+z`); await has(p, "<p>**粗体**</p>");
});
await md("MD-021", "中文逗号后 **重点**", "请注意，**重点**内容", "请注意，<b>重点</b>内容");

// ———————————————————————————— 斜杠菜单 ————————————————————————————
await check("SL-001", "「/」弹出菜单，Esc 关闭保留「/」", async P => {
  const p = P(await page()); await type(p, "/"); await p.waitForSelector(".q-slash");
  const t = await p.locator(".q-slash").evaluate(e => e.innerText + " " + [...e.querySelectorAll("[title]")].map(x => x.getAttribute("title")).join(" "));
  expect(["一级标题", "任务", "代码块", "引用", "高亮块", "表格"].every(w => t.includes(w)), t.slice(0, 300));
  await key(p, "Escape"); expect(await p.locator(".q-slash").count() === 0, "still open"); await has(p, "<p>/</p>");
});
await check("SL-002", "「、」弹出菜单；字后不弹", async P => {
  const p = P(await page()); await type(p, "、"); await p.waitForTimeout(150); expect(await p.locator(".q-slash").count() === 1, "no menu");
  await key(p, "Escape"); await type(p, "a/"); await p.waitForTimeout(150); expect(await p.locator(".q-slash").count() === 0, "menu after a letter");
  await type(p, " /"); await p.waitForTimeout(150); expect(await p.locator(".q-slash").count() === 1, "no menu after a space");
});
await check("SL-003", "/code 回车插入代码块并清掉「/code」", async P => { const p = P(await page()); await slash(p, "code"); expect(/^<pre[^>]*><code><\/code><\/pre>/.test(await body(p)), await body(p)) });
await check("SL-004", "/高亮 与 /gaoliang", async P => {
  let p = P(await page()); await slash(p, "高亮"); await has(p, "<callout"); await p.context().close();
  p = P(await page()); await slash(p, "gaoliang"); await has(p, "<callout");
});
await check("SL-005", "↓↓ 回车插入第三项", async P => {
  const p = P(await page()); await type(p, "/"); await p.waitForSelector(".q-slash");
  const items = await p.locator(".q-slash .q-mi, .q-slash .q-turn").evaluateAll(es => es.map(e => e.getAttribute("title") ?? e.textContent));
  await key(p, "ArrowDown", "ArrowDown");
  const on = await p.locator(".q-slash .q-mi-active, .q-slash .q-turn-on").first().evaluate(e => e.getAttribute("title") ?? e.textContent).catch(() => null);
  expect(on && on === items[2], `active ${on}, items ${JSON.stringify(items.slice(0, 4))}`);
  await key(p, "Enter"); expect((await body(p)) !== "<p></p>", await body(p));
});
await check("SL-006", "/标题 插入一级标题", async P => { const p = P(await page()); await slash(p, "一级标题"); await type(p, "章"); await has(p, "<h1>章</h1>") });
await check("SL-007", "斜杠插入引用与高亮块", async P => { const p = P(await page()); await slash(p, "引用"); await type(p, "q"); await key(p, "Enter", "Enter"); await slash(p, "高亮块"); expect(await p.locator(".q-quote").count() === 1 && await p.locator(".q-callout").count() === 1, await body(p)) });
await check("SL-008", "/表格 旁的尺寸网格选 3 行 4 列；分栏选 3 栏", async P => {
  const p = P(await page()); await type(p, "/表格"); await p.waitForSelector(".q-slash");
  const cell = p.locator("[data-grid-cell='3x4']");
  await cell.waitFor({ timeout: 1500 });
  await cell.hover(); expect((await p.locator(".q-size-count").innerText()) === "4 x 3", await p.locator(".q-size-count").innerText());
  await cell.click(); await p.waitForTimeout(150);
  const x = await body(p); expect((x.match(/<tr>/g) ?? []).length === 3 && (x.match(/<col /g) ?? []).length === 4, x);
  const q = P(await page()); await type(q, "/分栏"); await q.locator("[data-grid-cell='1x3']").click(); await q.waitForTimeout(150);
  expect(((await body(q)).match(/<column /g) ?? []).length === 3, await body(q));
});
await check("SL-009", "/分栏", async P => { const p = P(await page()); await slash(p, "分栏"); await has(p, "<grid>") });
await check("SL-010", "/分隔线", async P => { const p = P(await page()); await slash(p, "分隔线"); await has(p, "<hr/>") });
await check("SL-011", "/画板", async P => { const p = P(await page()); await slash(p, "画板"); await p.waitForTimeout(300); await has(p, "<whiteboard") });
await check("SL-012", "/数据库", async P => { const p = P(await page()); await slash(p, "数据库"); await p.waitForTimeout(300); await has(p, '<datatable src="Playground.assets/new.sqlite"') });
await check("SL-013", "/日期提醒 /倒计时 /按钮 /公式", async P => {
  const want = { 日期提醒: /<time /, 倒计时: /<countdown[^>]*\/>\n<p><\/p>/, 按钮: /<button /, 公式: /<latex|<equation|<math/ };
  for (const [w, re] of Object.entries(want)) {
    const p = P(await page()); await slash(p, w); await p.waitForTimeout(150);
    const x = await body(p); expect(re.test(x) && !x.includes("/" + w), w + ": " + x);
    // an object block leaves the caret in the line after it (core.rs ensure_paragraph_after)
    if (w === "倒计时") { await type(p, "后"); await has(p, "<p>后</p>") }
    await p.context().close();
  }
});
await check("SL-014", "空行左侧「+」打开插入面板", async P => {
  const p = P(await page()); await p.locator(".q-blocks [data-text]").first().hover(); await p.waitForSelector(".q-plus"); await p.click(".q-plus"); await p.waitForTimeout(150);
  expect(await p.locator(".q-slash").count() === 1, "no insert panel");
});
await check("SL-015", "无匹配不崩溃，退格后恢复候选", async P => {
  const p = P(await page()); await type(p, "/zzzznotexist"); await p.waitForTimeout(150);
  expect(await p.locator(".q-slash-none").count() === 1, "no 未能找到相关结果");
  for (let i = 0; i < 12; i++) await key(p, "Backspace");
  await p.waitForTimeout(150); expect(await p.locator(".q-slash .q-mi, .q-slash .q-turn").count() > 3, "no candidates again");
});
await check("SL-016", "代码块里「/」不弹菜单", async P => { const p = P(await page()); await key(p, `${mod}+Alt+c`); await type(p, "/"); await p.waitForTimeout(150); expect(await p.locator(".q-slash").count() === 0, "menu in code") });

// ———————————————————————————— keymap.rs 其余快捷键 ————————————————————————————
await check("KM-001", "⌘⌥H 上次用的颜色（初始黄色高亮）", async P => {
  const p = P(await page()); await type(p, "高亮这里"); await key(p, "Shift+Home"); await key(p, `${mod}+Alt+h`);
  await has(p, `background-color="light-yellow"`);
  await key(p, "End"); await key(p, "Enter"); await type(p, "再来"); await key(p, "Shift+Home");
  await p.waitForSelector(".q-toolbar"); await p.getByRole("button", { name: "颜色" }).click(); await p.locator(".q-swatch[title=红色]").first().click();
  await key(p, "End"); await key(p, "Enter"); await type(p, "第三"); await key(p, "Shift+Home"); await key(p, `${mod}+Alt+h`);
  expect(/<span text-color="red" background-color="light-yellow">第三<\/span>|<span background-color="light-yellow" text-color="red">第三<\/span>/.test(await body(p)), await body(p));
});
await check("KM-002", "⌘⌥A 插入 3×3 表格", async P => {
  const p = P(await page()); await key(p, `${mod}+Alt+a`); await p.waitForTimeout(150);
  const x = await body(p); expect((x.match(/<tr>/g) ?? []).length === 3 && (x.match(/<col width="100"\/>/g) ?? []).length === 3, x);
  // view.rs insert_table: the caret in the first cell, a line after the table
  await type(p, "A1"); expect(/<tr><td><p>A1<\/p><\/td>/.test(await body(p)) && /<\/table>\n<p><\/p>$/.test(await body(p)), await body(p));
});
await check("KM-006", "⌘A 先选中本块文字（core.rs select_all），选区画到页面上", async P => {
  const p = P(await page()); await type(p, "abc"); await key(p, `${mod}+a`);
  const s = await sel(p); expect(s.anchor.offset === 0 && s.head.offset === 3, JSON.stringify(s));
  expect(await p.evaluate(() => getSelection().toString()) === "abc", "DOM selection not drawn");
});
await check("TB-002", "单元格：Tab / Shift+Tab 换格，↑↓ 同列跨行，末格 Tab 加一行（core.rs cell_step）", async P => {
  const p = P(await page()); await key(p, `${mod}+Alt+a`); await p.waitForTimeout(150);
  await type(p, "A1"); await key(p, "Tab"); await type(p, "B1"); await key(p, "Shift+Tab"); await type(p, "x");
  await key(p, "Tab", "ArrowDown"); await type(p, "B2"); await key(p, "ArrowDown"); await type(p, "B3"); await key(p, "Tab"); await type(p, "C3"); await key(p, "Tab"); await type(p, "A4");
  const x = await body(p);
  expect(x.includes("<tr><td><p>A1x</p></td><td><p>B1</p></td>") && x.includes("<td><p>B2</p></td>") && x.includes("<td><p>B3</p></td><td><p>C3</p></td>") && x.includes("<tr><td><p>A4</p></td>"), x);
});
await check("TB-023", "单元格：⌘A 选格内文字、⌘C、Tab、⌘V 贴到下一格", async P => {
  const p = P(await page()); await key(p, `${mod}+Alt+a`); await p.waitForTimeout(150);
  await type(p, "源格"); await key(p, `${mod}+a`, `${mod}+c`, "Tab", `${mod}+v`); await p.waitForTimeout(80);
  const x = await body(p); expect(x.includes("<tr><td><p>源格</p></td><td><p>源格</p></td>"), x);
});
await check("TB-020", "单元格：Esc 选中本格、出填充柄，再 Esc 放掉（view.rs on_escape）", async P => {
  const p = P(await page()); await key(p, `${mod}+Alt+a`); await p.waitForTimeout(150);
  await type(p, "1"); await key(p, "Escape"); await p.waitForTimeout(60);
  const x = await p.evaluate(() => JSON.stringify(window.__q.session.extra?.() ?? null));
  expect(/"cells"/.test(x) && await p.locator(".qb-table-knob").count() === 1, x);
  await key(p, "Escape"); await p.waitForTimeout(60);
  expect(await p.locator(".qb-table-knob").count() === 0 && (await p.locator(".q-blocksel").count()) === 0, "second Esc");
});
await check("SC-007", "框选（view.rs Marquee）：页边空白处拖出框，选中所跨的块，退格删掉", async P => {
  const p = P(await page());
  await type(p, "框选一"); await key(p, "Enter"); await type(p, "框选二"); await key(p, "Enter"); await type(p, "框选三");
  const b = n => p.locator(".q-root > .q-blocks > [data-block]").nth(n).boundingBox();
  const b1 = await b(0), b2 = await b(1), b3 = await b(2);
  // from the right margin by the first block to the second
  await p.mouse.move(b1.x + b1.width + 40, b1.y + 4); await p.mouse.down();
  await p.mouse.move(b2.x + b2.width + 20, b2.y + b2.height - 2, { steps: 8 });
  expect(await p.locator(".q-marquee").count() === 1, "no box");
  await p.mouse.up();
  expect(await p.locator(".q-marquee").count() === 0, "box stays");
  expect(await p.locator(".q-block.q-selected").count() === 2, `${await p.locator(".q-block.q-selected").count()} selected`);
  await key(p, "Backspace"); await p.waitForTimeout(100);
  const x = await body(p); expect(!x.includes("框选一") && !x.includes("框选二") && x.includes("框选三"), x);
  // a click in the margin is no box: the caret, nothing selected
  await p.mouse.click(b3.x + b3.width + 40, (await b(0)).y + 4); await p.waitForTimeout(50);
  expect(await p.locator(".q-block.q-selected").count() === 0, "a click selected");
});
await check("SC-023", "点选图片后 ⌘C、下移、⌘V：复制出一张（光标留在图片上，不被浏览器选区拉回正文）", async P => {
  const p = P(await page());
  await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await type(p, "x");
  await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 400; c.height = 200; const g = c.getContext("2d"); g.fillStyle = "#88f"; g.fillRect(0, 0, 400, 200);
    window.__q.view.apply(window.__q.session.exec({ op: "insertBlocks", docxml: `<p>上</p><img href="${c.toDataURL()}" align="left"/><p>下</p>` })) });
  await p.waitForTimeout(300);
  // from the title, as a page just opened has it (e2e SC-023)
  { const t = await p.locator(".q-title").boundingBox(); await p.mouse.click(t.x + 4, t.y + t.height / 2) }
  const pic = p.locator("[data-kind=image] .qb-image-img").first(); await pic.waitFor({ state: "visible" });
  const bx = await pic.boundingBox();
  await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.waitForTimeout(50);
  await p.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.waitForTimeout(100);
  await key(p, `${mod}+c`); await key(p, "ArrowDown"); await key(p, `${mod}+v`); await p.waitForTimeout(300);
  expect(await p.locator("[data-kind=image]").count() === 2, `${await p.locator("[data-kind=image]").count()} images`);
});
await check("SC-008", "右键菜单（ctxmenu.rs）：选区不丢、行按桌面顺序；光标处「转换为」与键盘同一条路", async P => {
  const p = P(await page()); await type(p, "右键选区内容"); await key(p, `${mod}+a`);
  await p.locator(".q-blocks .q-block").first().click({ button: "right" }); await p.waitForTimeout(200);
  const rows = async () => (await p.getByRole("menuitem").allTextContents()).map(x => x.trim()).join(",");
  let r = await rows(); expect(r === "剪切,复制,粘贴,粘贴为纯文本,全选,插入链接,行内代码,评论,删除" || r === "剪切,复制,粘贴,粘贴为纯文本,全选,插入链接,行内代码,删除", r);
  const s = await sel(p); expect(s.anchor.offset === 0 && s.head.offset === 6, "selection lost " + JSON.stringify(s));
  await p.getByRole("menuitem", { name: "行内代码" }).click(); await p.waitForTimeout(80); await has(p, "<code>右键选区内容</code>");
  await key(p, "End", "Enter"); await type(p, "二");
  await p.locator(".q-blocks .q-block").nth(1).click({ button: "right" }); await p.waitForTimeout(200);
  r = await rows(); expect(r === "粘贴,粘贴为纯文本,全选,插入,转换为,对齐,上移块,下移块", r);
  await p.getByRole("menuitem", { name: "转换为" }).hover(); await p.waitForTimeout(200);
  await p.getByRole("menuitem", { name: "一级标题" }).click(); await p.waitForTimeout(80);
  await type(p, "!"); await has(p, "<h1>二!</h1>");
});
await check("KM-003", "⌘↑ / ⌘↓ 到文首文末", async P => {
  const p = P(await page("writing")); await p.locator(".q-blocks [data-text]").nth(3).click();
  await key(p, `${mod}+ArrowDown`); const u = await p.evaluate(() => window.__q.session.units()); expect((await sel(p)).head.block === u.at(-1), "not at the end");
  await key(p, `${mod}+ArrowUp`); expect([0, u[0]].includes((await sel(p)).head.block) && (await sel(p)).head.offset === 0, JSON.stringify(await sel(p)));
});
await check("KM-004", "⌘⌥0 转正文、⌘⇧7 有序、⌘⇧8 无序、⌘⌥T 待办、⌘↩ 勾选", async P => {
  const p = P(await page()); await type(p, "项");
  await key(p, `${mod}+Shift+7`); await has(p, "<ol>"); await key(p, `${mod}+Shift+8`); await has(p, "<ul>");
  await key(p, `${mod}+Alt+t`); await has(p, `<checkbox done="false">项</checkbox>`); await key(p, `${mod}+Enter`); await has(p, `<checkbox done="true">项</checkbox>`);
  await key(p, `${mod}+Alt+0`); await has(p, "<p>项</p>");
});
await check("KM-005", "⌘⇧L/E/R 对齐、⌃⇧↑↓ 移动块", async P => {
  const p = P(await page()); await type(p, "甲"); await key(p, "Enter"); await type(p, "乙");
  await key(p, `${mod}+Shift+e`); await has(p, `<p align="center">乙</p>`); await key(p, `${mod}+Shift+l`); await has(p, "<p>乙</p>");
  await key(p, "Control+Shift+ArrowUp"); expect(/<p>乙<\/p>\n<p>甲<\/p>/.test(await body(p)), await body(p));
});

await check("SR-012", "⌘F 查找：计数、↵/⇧↵ 前后跳、高亮、Esc 关闭并选中当前一处", async P => {
  const p = P(await page()); await type(p, "苹果 香蕉 苹果"); await key(p, "Enter"); await type(p, "又一个苹果");
  await key(p, `${mod}+f`); await p.waitForTimeout(150);
  const f = p.getByTestId("find-input"); expect(await f.evaluate(e => e === document.activeElement), "find field focused");
  await f.fill("苹果"); await p.waitForTimeout(120);
  const count = () => p.locator(".q-find-count").textContent();
  expect(/\d \/ 3/.test(await count()), await count());
  const c0 = await count(); await f.press("Enter"); await p.waitForTimeout(60); const c1 = await count(); expect(c0 !== c1, `${c0} → ${c1}`);
  await f.press("Shift+Enter"); await p.waitForTimeout(60); expect(await count() === c0, await count());
  expect(await p.evaluate(() => CSS.highlights.get("q-find")?.size === 2 && CSS.highlights.get("q-find-current")?.size === 1), "highlights");
  await f.fill("没有"); await p.waitForTimeout(80); expect(await count() === "0 / 0", await count());
  await f.fill("香蕉"); await p.waitForTimeout(80);
  await f.press("Escape"); await p.waitForTimeout(80);
  expect(await p.locator(".q-find").count() === 0, "closed");
  const s = await sel(p); expect(s.anchor.offset === 3 && s.head.offset === 5, JSON.stringify(s));
  expect(await p.evaluate(() => !CSS.highlights.get("q-find")), "highlights cleared");
});
await check("SR-013", "「.*」正则：计数、写错提示、分组替换", async P => {
  const p = P(await page()); await type(p, "abc123 def456");
  await key(p, `${mod}+Shift+h`); await p.waitForTimeout(150);
  const regex = p.getByRole("button", { name: "正则表达式" });
  if (await regex.getAttribute("aria-pressed") !== "true") await regex.click();
  await p.getByTestId("find-input").fill("[0-9]+"); await p.waitForTimeout(100);
  expect(/1 \/ 2/.test(await p.locator(".q-find-count").textContent()), await p.locator(".q-find-count").textContent());
  await p.getByTestId("find-input").fill("([a-z]+)(\\d+"); await p.waitForTimeout(100);
  expect((await p.locator(".q-find-count").textContent()) === "正则有误", "invalid");
  await p.getByTestId("find-input").fill("([a-z]+)(?<n>\\d+)"); await p.getByTestId("replace-input").fill("${n}-$1$$");
  await p.getByRole("button", { name: "全部替换" }).click(); await p.waitForTimeout(100);
  await has(p, "123-abc$ 456-def$");
  await regex.click();
});
await check("SR-014", "⌘⇧H 替换一处，当前移到下一处；每次替换一步撤销", async P => {
  const p = P(await page()); await type(p, "苹果 香蕉 苹果");
  await key(p, "Home");
  await key(p, `${mod}+Shift+h`); await p.waitForTimeout(150);
  await p.getByTestId("find-input").fill("苹果"); await p.getByTestId("replace-input").fill("橘子");
  await p.getByRole("button", { name: "替换", exact: true }).click(); await p.waitForTimeout(100);
  await has(p, "橘子 香蕉 苹果");
  expect(/1 \/ 1/.test(await p.locator(".q-find-count").textContent()), await p.locator(".q-find-count").textContent());
  await p.getByRole("button", { name: "替换", exact: true }).click(); await p.waitForTimeout(100);
  await has(p, "橘子 香蕉 橘子");
  await key(p, "Escape"); await key(p, `${mod}+z`); await p.waitForTimeout(80); await has(p, "橘子 香蕉 苹果");
  await key(p, `${mod}+z`); await p.waitForTimeout(80); await has(p, "苹果 香蕉 苹果");
});
await check("SR-015", "全部替换跨段落，⌘Z 一次撤销全部", async P => {
  const p = P(await page()); await type(p, "苹果 香蕉 苹果"); await key(p, "Enter"); await type(p, "苹果派");
  await key(p, `${mod}+Shift+h`); await p.waitForTimeout(150);
  await p.getByTestId("find-input").fill("苹果"); await p.getByTestId("replace-input").fill("梨子");
  await p.getByRole("button", { name: "全部替换" }).click(); await p.waitForTimeout(100);
  await has(p, "梨子 香蕉 梨子"); await has(p, "梨子派");
  expect((await p.locator(".q-find-count").textContent()) === "0 / 0", "no hits left");
  await key(p, "Escape"); await key(p, `${mod}+z`); await p.waitForTimeout(80);
  await has(p, "苹果 香蕉 苹果"); await has(p, "苹果派");
});

await check("SR-061", "搜索命中打开：选中命中所在行的那一处并滚到中间（revealHit）；不在正文里什么都不做", async P => {
  const p = P(await page("long", { noFocus: true }));
  const hit = a => p.evaluate(a => { window.__cmds.revealHit(a) }, a);
  const picked = () => p.evaluate(() => ({ s: window.__q.session.selection(), text: String(getSelection()) }));
  await hit({ term: "第 200 节", line: "第 200 节", nth: 0 }); await p.waitForTimeout(150);
  let r = await picked();
  expect(r.text === "第 200 节", `selected ${JSON.stringify(r)}`);
  expect(r.s.anchor.offset === 0 && r.s.head.offset === 7, JSON.stringify(r.s));
  const mid = await p.evaluate(() => { const b = getSelection().getRangeAt(0).getBoundingClientRect(); return b.top + b.height / 2 - innerHeight / 2 });
  expect(Math.abs(mid) < 80, `off the middle by ${mid}`);
  // the nth on its line: 「待办 37」's 「3」 is its first, 「7」 none; the 2nd 「7」 on 「待办 77」
  await hit({ term: "7", line: "待办 77", nth: 1 }); await p.waitForTimeout(150);
  r = await picked();
  const blockText = await p.evaluate(b => window.__q.session.block(b).text ?? null, r.s.anchor.block);
  expect(r.text === "7" && r.s.anchor.offset === 4, `2nd 7 on 待办 77: ${JSON.stringify(r)} ${blockText}`);
  // not in the text: the selection stays
  const before = JSON.stringify((await picked()).s);
  await hit({ term: "不存在的词", line: "", nth: 0 }); await p.waitForTimeout(100);
  expect(JSON.stringify((await picked()).s) === before, "moved for a term not there");
});

await browser.close();
console.log(`${passed} passed, ${failed} failed${fails.length ? ": " + fails.join(" ") : ""}`);
process.exit(failed ? 1 : 0);
