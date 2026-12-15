// Documents through the wasm engine: open → serialize. all-blocks.xml byte for byte; with
// directories given (test/roundtrip.sh makes them), every page of a built guide library as the
// desktop's engine writes it (`WEB_ROUNDTRIP_OUT` of the native test), Markdown byte for byte.
// usage: node test/roundtrip.mjs [<library> <native output>]...
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { engine, repo } from "./load.mjs";

const dec = new TextDecoder();
const fixture = readFileSync(join(repo, "crates/core/tests/fixtures/all-blocks.xml"));
let s = engine.open(fixture, "xml", "all-blocks");
assert.equal(dec.decode(s.serialize()), dec.decode(fixture), "all-blocks.xml");
s.dispose();
let n = 1;

function walk(d, out = []) {
  for (const name of readdirSync(d)) {
    if (name.startsWith(".")) continue;
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p, out); else if (/\.(xml|md)$/.test(name)) out.push(p);
  }
  return out;
}

const args = process.argv.slice(2);
for (let i = 0; i + 1 < args.length; i += 2) {
  const [lib, native] = [args[i], args[i + 1]];
  for (const f of walk(lib)) {
    const md = f.endsWith(".md");
    const bytes = readFileSync(f);
    const name = f.split("/").pop().replace(/\.(xml|md)$/, "");
    const doc = engine.open(bytes, md ? "md" : "xml", name);
    const out = dec.decode(doc.serialize());
    doc.dispose();
    const want = readFileSync(join(native, relative(lib, f)), "utf8");
    assert.equal(out, want, f);
    if (md) assert.equal(out, dec.decode(bytes), `${f} byte for byte`);
    n++;
  }
}
console.log(`roundtrip: ${n} documents as the desktop writes them`);
