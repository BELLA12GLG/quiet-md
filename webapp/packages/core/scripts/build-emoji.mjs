// The emoji pickers' data (crates/core/src/emoji.tsv, fdl_core::emoji::TSV) as wasm/emoji.json (not in
// git, beside the wasm): not compiled into the engine, fetched when a picker first opens (src/emoji.ts).
// Each row [category, id, emoji, 中文名, English name, search], the search string made as the desktop's
// (src/editor/emoji.rs `DATA`): `,id,name words,keywords,emoticons`, lowercase.
// usage: node scripts/build-emoji.mjs [out.json]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
const tsv = readFileSync(join(pkg, "../../../crates/core/src/emoji.tsv"), "utf8");
const out = process.argv[2] ?? join(pkg, "wasm/emoji.json");
const rows = [];
for (const line of tsv.split("\n")) {
  const f = line.split("\t");
  if (f.length !== 7) continue;
  const [cat, id, ch, name, en, keywords, emoticons] = f;
  const parts = [id.toLowerCase(), ...name.split(/[-|_ ]/).map(s => s.toLowerCase()), ...keywords.split(",").map(s => s.toLowerCase()), ...emoticons.split(",").map(s => s.toLowerCase())]
    .filter(p => p.trim() !== "");
  rows.push([Number.parseInt(cat, 10) || 0, id, ch, name, en, "," + parts.join(",")]);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(rows));
console.log(`emoji.json: ${rows.length} emoji, ${(JSON.stringify(rows).length / 1024).toFixed(0)} KiB`);
