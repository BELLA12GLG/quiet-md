// The emoji data and logic (src/emoji.ts) against the desktop's own tests (src/editor/emoji.rs `tests`).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const { loadEmoji, EMOJI_URL, CATEGORIES } = await import("../src/emoji.ts");
const e = await loadEmoji(async () => JSON.parse(readFileSync(fileURLToPath(EMOJI_URL), "utf8")));
const chars = (v) => v.map(x => x.char).join("");
// data
assert.equal(e.all.length, 1578);
assert.equal(e.category(0)[0].id, "grinning");
assert.equal(e.category(6).length, 219);
assert.equal(CATEGORIES.length, 7);
assert.equal(e.byId("heart").char.replace(/️$/, ""), "❤");
assert.equal(e.byId("nope"), null);
// search_like_feishu
assert.equal(chars(e.search("猫")), "🐱🦉🐈🐯😹😽😾🐾😸😼🙀😺🐈‍⬛😿😻");
assert.equal(e.search("cat")[0].char, "🐱");
assert.deepEqual(e.search("zzzz"), []);
assert.deepEqual(e.search("  "), []);
assert.equal(e.search("猫", new Set(["cat"]))[0].char, "🦉", "what the fonts can't draw is left out");
// default_frequent_row, then picks
let saved = 0; const save = () => saved++;
const st = {};
assert.equal(chars(e.frequent(st, save)), "👍😀😘😍😆😜😅😂😱😞😒");
e.addFrequent(st, "cat", save);
assert.equal(st.last, "cat");
const row = e.frequent(st, save);
assert.equal(row.length, 11);
assert.ok(row.some(x => x.id === "cat"), "the last pick stays in the row");
for (let i = 0; i < 12; i++) e.addFrequent(st, "dog", save);  // past 👍, which starts at 11
assert.equal(e.frequent(st, save)[0].id, "dog", "most picked first");
// random_avoids_blocklist
for (let i = 0; i < 200; i++) assert.notEqual(e.randomPick().id, "-1");
let k = 0; const seq = [0, 0.5]; const r = e.randomPick(() => seq[k++ % 2]);
assert.equal(r.id, "grinning");
assert.ok(await loadEmoji() === e, "fetched once");
console.log("emoji: data / search / 最近 / 随机 pass");
