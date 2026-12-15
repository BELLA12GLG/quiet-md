// 数据表 in the browser's engine, in Node: the Worker's build (quiet_library) reads and writes .sqlite
// files with SQLite compiled to wasm (rusqlite on sqlite-wasm-rs, crates/core/src/table/sqlite_vfs.rs)
// over the in-memory file system; the page's build (quiet_core) holds the base, edits and queries it.
// The guides' examples (shared-mock/guides) open, change and save; what is written reads back the same
// (and, with QUIET_BIN, through the desktop's `quiet` CLI: tests/roundtrip.sh).
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const repo = here("../../../../");
const lib = await import("../../core/wasm/quiet_library.js");
await lib.default({ module_or_path: readFileSync(here("../../core/wasm/quiet_library_bg.wasm")) });
const page = await import("../../core/wasm/quiet_core.js");
await page.default({ module_or_path: readFileSync(here("../../core/wasm/quiet_core_bg.wasm")) });

const dec = new TextDecoder();
const call = (op, path, q = {}, body = new Uint8Array()) => lib.tableCall(op, path, JSON.stringify(q), body);

// the guides' two tables, as a library has them
const files = { "/lib/Databases/Reading list.sqlite": "shared-mock/guides/src/07a-reading-list.sqlite", "/lib/Databases/Guide index.sqlite": "shared-mock/guides/src/07b-guide-index.sqlite", "/lib/数据库/阅读清单.sqlite": "shared-mock/guides/src/zh/07a-reading-list.sqlite" };
for (const [p, src] of Object.entries(files)) lib.vfsSeed(p, readFileSync(repo + src));

const t0 = performance.now();
for (const p of Object.keys(files)) {
  assert.equal(call("is", p).status, 200, `${p} is a table file`);
  const r = call("load", p);
  assert.equal(r.status, 200, r.error);
  const s = page.TableSession.open(r.body);
  const base = JSON.parse(s.base());
  assert.ok(base.tables.length >= 1 && base.tables[0].count > 0, p);
  const tb = base.tables[0], vw = tb.views[0];
  const shown = JSON.parse(s.view(tb.id, vw.id));
  const recs = JSON.parse(s.records(tb.id, Float64Array.from(shown.records.slice(0, 3)), new Float64Array()));
  console.log(`${p}: ${base.tables.map(t => `${t.name} ${t.count} 条, ${t.fields.length} 字段, ${t.views.length} 视图`).join("; ")}; 第一行 ${tb.fields[0].name}=${recs[0].cells[tb.fields[0].id].d}`);
  s.free();
}
console.log(`load ×3: ${(performance.now() - t0).toFixed(0)} ms`);

// edit and save: a cell, a new record, a new field, a view's filter; the stamp guards the write
const P = "/lib/Databases/Reading list.sqlite";
let r = call("load", P); const stamp0 = dec.decode(call("stamp", P).body);
const s = page.TableSession.open(r.body);
let base = JSON.parse(s.base()); const tb = base.tables[0]; const prim = tb.fields[0];
const first = JSON.parse(s.view(tb.id, tb.views[0].id)).records[0];
const ex = (a) => JSON.parse(s.exec(JSON.stringify({ t: tb.id, ...a })));
assert.ok(ex({ op: "setText", r: first, f: prim.id, text: "网页里改的标题" }).changed);
const added = ex({ op: "addRecords", n: 1, with: [[prim.id, { Text: "网页新加的一条" }]] }).ids[0];
const nf = ex({ op: "addField", ty: "single_select", name: "网页字段" }).id;
assert.ok(ex({ op: "setText", r: added, f: nf, text: "新选项" }).changed);
assert.ok(ex({ op: "undo" }).changed && ex({ op: "redo" }).changed);
const save = s.takeSave();
r = call("save", P, { base: stamp0 }, save);
assert.equal(r.status, 200, r.error);
assert.ok(r.stamp && r.stamp !== stamp0);
// a write over a stale stamp is refused (409), as the agent panel's
assert.equal(call("save", P, { base: stamp0 }, save).status, 409);

// read back from the bytes SQLite wrote
const back = page.TableSession.open(call("load", P).body);
const tb2 = JSON.parse(back.base()).tables[0];
const recs2 = JSON.parse(back.records(tb2.id, Float64Array.from([first, added]), new Float64Array()));
assert.equal(recs2[0].cells[prim.id].d, "网页里改的标题");
assert.equal(recs2[1].cells[prim.id].d, "网页新加的一条");
assert.equal(recs2[1].cells[nf].d, "新选项");
assert.equal(tb2.count, tb.count + 1);
console.log(`edit / save / 409 / read back: pass (${tb2.count} 条)`);

// two writers of one file (two tabs, two devices): both read it; B saves first; A's save is refused
// (409), so A takes the file now and merges cell by cell, then writes over the new stamp
{
  const stampOf = () => dec.decode(call("stamp", P).body);
  const st = stampOf();
  const A = page.TableSession.open(call("load", P).body), B = page.TableSession.open(call("load", P).body);
  const t = JSON.parse(A.base()).tables[0], text = t.fields.find((f) => f.type === "text" && f.id !== t.fields[0].id) ?? t.fields[1];
  const row = JSON.parse(A.view(t.id, t.views[0].id)).records[1];
  const exA = (a) => JSON.parse(A.exec(JSON.stringify({ t: t.id, ...a }))), exB = (a) => JSON.parse(B.exec(JSON.stringify({ t: t.id, ...a })));
  assert.ok(exB({ op: "setText", r: row, f: t.fields[0].id, text: "B 改的标题" }).changed);
  const bAdded = exB({ op: "addRecords", n: 1, with: [[t.fields[0].id, { Text: "B 加的" }]] }).ids[0];
  assert.equal(call("save", P, { base: st }, B.takeSave()).status, 200); B.saved();
  assert.ok(exA({ op: "setText", r: row, f: text.id, text: "A 改的另一格" }).changed);
  const aAdded = exA({ op: "addRecords", n: 1, with: [[t.fields[0].id, { Text: "A 加的" }]] }).ids[0];
  assert.equal(call("save", P, { base: st }, A.takeSave()).status, 409);
  A.rebase(call("load", P).body);
  const st2 = stampOf();
  assert.equal(call("save", P, { base: st2 }, A.takeSave()).status, 200); A.saved();
  const back = page.TableSession.open(call("load", P).body);
  const got = JSON.parse(back.records(t.id, Float64Array.from([row, bAdded, aAdded]), new Float64Array()));
  assert.equal(got[0].cells[t.fields[0].id].d, "B 改的标题");
  assert.equal(got[0].cells[text.id].d, "A 改的另一格");
  assert.equal(got[1].cells[t.fields[0].id].d, "B 加的");
  assert.equal(got[2].cells[t.fields[0].id].d, "A 加的");
  assert.equal(JSON.parse(back.base()).tables[0].count, JSON.parse(A.base()).tables[0].count);
  for (const x of [A, B, back]) x.free();
  console.log("409: merged cell by cell through SQLite: pass");
}

// a new file (导入 CSV / 新建数据库)
const NEW = "/lib/Databases/新表.sqlite";
assert.equal(call("create", NEW, {}, page.tableBlank("表格", "名称")).status, 200);
assert.equal(call("is", NEW).status, 200);
// text the search index takes
assert.ok(dec.decode(call("text", P).body).includes("网页新加的一条"));

// the bytes written, for the desktop to read (tests/roundtrip.sh)
const out = process.env.TABLE_OUT;
if (out) { mkdirSync(out, { recursive: true }); writeFileSync(`${out}/Reading list.sqlite`, lib.vfsRead(P)); console.log(`written: ${out}/Reading list.sqlite`) }
console.log("engine: pass");
