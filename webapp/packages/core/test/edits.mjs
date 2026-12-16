// The edit scripts of edits.json on the wasm build, held to what the desktop's Core gives for them
// (edits.expected.json, written by `UPDATE_EDITS=1 cargo test -p quiet_web_core edit_scripts`,
// which checks the native build against it too). Then the contract's shapes: UTF-16 offsets,
// Change, RenderBlock, copy, strings.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { engine } from "./load.mjs";

const cases = JSON.parse(readFileSync(new URL("./edits.json", import.meta.url), "utf8"));
const want = JSON.parse(readFileSync(new URL("./edits.expected.json", import.meta.url), "utf8"));
const enc = new TextEncoder(), dec = new TextDecoder();

function run(c) {
  const s = engine.open(enc.encode(c.doc), "xml", "t");
  const resolve = (v) => {
    if (typeof v === "string" && /^[ur]\d+$/.test(v)) return (v[0] === "u" ? s.units() : s.roots())[Number(v.slice(1))];
    if (Array.isArray(v)) return v.map(resolve);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "op" || k === "text" ? x : resolve(x)]));
    return v;
  };
  for (const op of c.ops) s.exec(resolve(op));
  const units = s.units(), sel = s.selection();
  const at = (p) => ({ offset: p.offset, unit: units.indexOf(p.block) === -1 ? null : units.indexOf(p.block) });
  const out = { anchor: at(sel.anchor), docxml: dec.decode(s.serialize()), head: at(sel.head), name: c.name };
  s.dispose();
  return out;
}

let n = 0;
cases.forEach((c, i) => { assert.deepEqual(run(c), want[i], c.name); n++; });

// UTF-16 at the boundary: after 中文😀 the caret is at 4.
const s = engine.open(enc.encode("<title>T</title><p>中文😀</p>"), "xml", "t");
const p = s.roots()[0];
let ch = s.exec({ op: "select", selection: { anchor: { block: p, offset: 4 }, head: { block: p, offset: 4 } } });
assert.equal(ch.selection.head.offset, 4);
ch = s.exec({ op: "insertText", text: "x" });
assert.deepEqual(ch.blocks, [p]);
assert.equal(ch.structure, false);
assert.equal(ch.selection.head.offset, 5);
assert.equal(s.block(p).spans[0].text, "中文😀x");
// Half an emoji rounds down to its start.
s.exec({ op: "select", selection: { anchor: { block: p, offset: 3 }, head: { block: p, offset: 3 } } });
assert.equal(s.selection().head.offset, 2);
ch = s.exec({ op: "enter" });
assert.equal(ch.structure, true);
assert.equal(s.roots().length, 2);
s.exec({ op: "undo" });
assert.equal(s.roots().length, 1);
s.exec({ op: "selectAll" });
assert.ok(s.copy().docxml.includes("中文"));
assert.ok(Array.isArray(s.wordAt(p, 0)));
s.dispose();

// Strings: Japanese, with English under what it lacks.
// strings come from the app (@quiet/ui/i18n's `strings`), fetched once per language
const { loadEngine } = await import("../src/engine.ts");
const e2 = await loadEngine({ l10n: async (lang) => (lang === "ja" ? { "新建文档": "新規ドキュメント" } : {}) });
await e2.loadStrings("ja");
assert.equal(e2.strings("ja")["新建文档"], "新規ドキュメント");
assert.deepEqual(engine.strings("zh"), {});

// Boards and exports.
const fixture = readFileSync(new URL("../../../../crates/core/tests/fixtures/all-blocks.xml", import.meta.url));
const md = engine.wasm.toMarkdown(fixture, "xml", "");
assert.ok(md.includes("被折叠的段落"));
console.log(`edits: ${n} scripts match the desktop's Core; contract checks pass`);

// 文档属性 through the page build: the props functions and setProps (web-core tests.rs has the rest)
{
  const yaml = "tags: [a]\ncount: 4.50\n";
  assert.deepEqual(engine.propsParse(yaml), [{ key: "tags", kind: "list", value: ["a"] }, { key: "count", kind: "number", value: "4.50" }]);
  const next = engine.propsSet(yaml, engine.propsFreeKey(yaml, "tags"), { kind: "checkbox", value: true });
  assert.equal(engine.propsParse(next)[2].key, "tags 1");
  assert.throws(() => engine.propsSet(yaml, "x", { kind: "nope", value: 1 }));
  const s = engine.open(new TextEncoder().encode(`---\n${yaml}---\n# T\n`), "md", "Note");
  const ch = s.exec({ op: "setProps", yaml: engine.propsMove(next, "count", 0) });
  assert.equal(ch.props, true);
  assert.equal(engine.propsParse(s.props())[0].key, "count");
  s.exec({ op: "undo" });
  assert.equal(s.props(), yaml);
  console.log("edits: 文档属性 pass");
}

// Vim and 代码块自动换行 through the page build (web-core tests.rs has the rest)
{
  const s = engine.open(new TextEncoder().encode("<title>T</title><p>hello</p>"), "xml", "t");
  const b = s.roots()[0];
  s.exec({ op: "select", selection: { anchor: { block: b, offset: 0 }, head: { block: b, offset: 0 } } });
  assert.equal(s.exec({ op: "vim", key: { ch: "x" } }).vim.consumed, false, "off");
  s.setTyping({ vim: true });
  const c = s.exec({ op: "vim", key: { ch: "x" } });
  assert.equal(c.vim.consumed, true);
  assert.equal(c.vim.mode, "normal");
  assert.ok(c.blocks.includes(b));
  assert.equal(s.exec({ op: "vim", key: { ch: "v" } }).vim.mode, "visual");
  assert.deepEqual(s.vimVisualRange(b), [0, 1]);
  assert.equal(s.exec({ op: "vim", key: { named: "escape" } }).vim.badge.length > 0, true);
  // 代码块自动换行: a new code block wraps
  s.setTyping({ codeWrap: true });
  const w = engine.open(new TextEncoder().encode("<title>T</title><p>x</p>"), "xml", "t");
  w.exec({ op: "select", selection: { anchor: { block: w.roots()[0], offset: 1 }, head: { block: w.roots()[0], offset: 1 } } });
  w.exec({ op: "turnInto", kind: "code" });
  assert.equal(w.block(w.roots()[0]).kind.wrap, true, w.docxml());
  s.setTyping({ codeWrap: false });
  console.log("edits: vim / codeWrap pass");
}

// a 搜索 hit opened: its block and range (the desktop's reveal_body_hit)
{
  const s = engine.open(new TextEncoder().encode("<title>T</title><p>一个苹果</p><p>big 苹果</p>"), "xml", "t");
  const at = s.bodyHit("苹果", "big 苹果", 0);
  assert.deepEqual([at.start, at.end], [4, 6]);
  assert.equal(s.block(at.block).spans[0].text, "big 苹果");
  assert.equal(s.bodyHit("苹果").start, 2);
  assert.equal(s.bodyHit("梨"), null);
  console.log("edits: bodyHit pass");
}

// 文档信息's counts of an open page; the colour panels' swatches
{
  const s = engine.open(new TextEncoder().encode("<title>T</title><p>one two</p>"), "xml", "t");
  assert.deepEqual(s.stats(), { words: 3, chars: 7, created: null });
  const p = engine.colorPalette();
  assert.deepEqual([p.text.length, p.highlight.length, p.text[0].name, p.recentMax, p.presetMax], [8, 16, null, 8, 8]);
  assert.equal(engine.customColor("#37F"), "#3377ff");
  assert.equal(engine.customColor("nope"), null);
  console.log("edits: stats / colorPalette pass");
}
