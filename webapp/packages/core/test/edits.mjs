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
