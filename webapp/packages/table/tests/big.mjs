// A big 数据库 in the browser's engine, in Node: N rows (default 20000, `ROWS=100000 node tests/big.mjs`)
// made from CSV, written by SQLite in the Worker's build, loaded, shown, edited and saved; prints the
// time each step takes and how much memory each wasm instance holds afterwards (wasm memory never
// shrinks, so these are the peaks).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const lib = await import("../../core/wasm/quiet_library.js");
const li = await lib.default({ module_or_path: readFileSync(here("../../core/wasm/quiet_library_bg.wasm")) });
const page = await import("../../core/wasm/quiet_core.js");
const pi = await page.default({ module_or_path: readFileSync(here("../../core/wasm/quiet_core_bg.wasm")) });

const N = Number(process.env.ROWS ?? 20000);
const call = (op, path, q = {}, body = new Uint8Array()) => lib.tableCall(op, path, JSON.stringify(q), body);
const mb = (m) => `${(m.buffer.byteLength / 1048576).toFixed(0)} MB`;
const times = [];
const step = (name, f) => { const t = performance.now(); const v = f(); times.push(`${name} ${(performance.now() - t).toFixed(0)} ms`); return v };

const city = ["上海", "北京", "深圳", "杭州", "成都", "Berlin", "Tokyo"];
const csv = step("CSV", () => ["名称,城市,数量,金额,日期,完成,备注,链接",
  ...Array.from({ length: N }, (_, i) => `第 ${i} 条,${city[i % 7]},${i % 97},${(i * 3.7).toFixed(2)},2026-${String(1 + i % 12).padStart(2, "0")}-${String(1 + i % 28).padStart(2, "0")},${i % 3 ? "否" : "是"},"一段备注，第 ${i} 行",https://quiet.md/${i}`)].join("\n"));
const P = "/lib/大表.sqlite";
const made = step("tableFromCsv", () => page.tableFromCsv("大表", csv));
assert.equal(step("create (SQLite)", () => call("create", P, {}, made)).status, 200);
const r = step("load (SQLite)", () => call("load", P));
assert.equal(r.status, 200, r.error);
const s = step("TableSession.open", () => page.TableSession.open(r.body));
const tb = JSON.parse(s.base()).tables[0];
assert.equal(tb.count, N);
const v = tb.views[0];
const shown = step("view", () => JSON.parse(s.view(tb.id, v.id)));
assert.equal(shown.records.length, N);
const f = (name) => tb.fields.find((x) => x.name === name).id;
step("records ×60", () => s.records(tb.id, Float64Array.from(shown.records.slice(0, 60)), new Float64Array()));
const ex = (a) => JSON.parse(s.exec(JSON.stringify({ t: tb.id, ...a })));
step("sort by 金额", () => ex({ op: "setView", view: { ...v, sort: [{ field: f("金额"), desc: true }] } }));
step("view sorted", () => s.view(tb.id, v.id));
step("find", () => s.find(tb.id, v.id, "第 19999"));
step("setText", () => ex({ op: "setText", r: shown.records[N - 1], f: f("名称"), text: "改过的最后一条" }));
const body = step("takeSave", () => s.takeSave());
assert.equal(step("save (SQLite)", () => call("save", P, { base: "*" }, body)).status, 200);
const back = page.TableSession.open(call("load", P).body);
const last = JSON.parse(back.records(tb.id, Float64Array.from([shown.records[N - 1]]), new Float64Array()))[0];
assert.equal(last.cells[f("名称")].d, "改过的最后一条");
console.log(`big: ${N} 条 × ${tb.fields.length} 字段, file ${(lib.vfsRead(P).length / 1048576).toFixed(1)} MB; ${times.join(", ")}`);
console.log(`big: memory: Worker wasm ${mb(li.memory)}, page wasm ${mb(pi.memory)}`);
