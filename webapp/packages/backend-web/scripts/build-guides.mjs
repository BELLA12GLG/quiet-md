#!/usr/bin/env node
// The 开始指南 as two bundles for the web client's first visit (signed out, nothing here): the
// library worker unpacks one into /Local/<Quiet Guide | Quiet 指南> (library.worker.ts `unpack`).
// Built from shared-mock/guides by its build.py (en, and zh with the English library's pictures).
// Format: u32 LE header length, JSON [[path, size]…], then the bytes in order.
// usage: node scripts/build-guides.mjs <out dir>     → <out>/en.bin, <out>/zh.bin
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const out = process.argv[2] ?? join(repo, "webapp/packages/backend-web/demo/public/guides");
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "quiet-guides-"));
const walk = (d, acc = []) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p, acc) : acc.push(p); } return acc; };
// The guides' pictures (screenshots, a photo) as WebP for the web: about a third of the JPEG, and
// most of the first visit's download. The pages point at the new names; fdl_core reads WebP
// (data_images.rs). Kept as they are when cwebp isn't installed (brew install webp / apt install webp).
let cwebp = true;
try { execFileSync("cwebp", ["-version"], { stdio: "ignore" }); } catch { cwebp = false; console.warn("cwebp not found: the guides keep their JPEGs"); }
function webp(files) {
  if (!cwebp) return;
  const moved = new Map();
  for (const f of files) {
    const [p, b] = f;
    if (!/^\.assets\/.*\.jpg$/.test(p)) continue;
    const src = join(tmp, "pic.jpg"), dst = join(tmp, "pic.webp");
    writeFileSync(src, b);
    execFileSync("cwebp", ["-quiet", "-q", "80", "-m", "6", src, "-o", dst]);
    const to = p.replace(/\.jpg$/, ".webp");
    f[0] = to; f[1] = readFileSync(dst);
    moved.set(p.slice(1), to.slice(1)); // assets/guides/x.jpg, as the pages write it (and with the dot)
  }
  for (const f of files) {
    if (!/\.(xml|md|json|excalidraw)$/.test(f[0])) continue;
    let t = f[1].toString("utf8"), was = t;
    for (const [a, b] of moved) t = t.split(a).join(b);
    if (t !== was) f[1] = Buffer.from(t);
  }
}
try {
  for (const lang of ["en", "zh"]) {
    const dir = join(tmp, lang);
    execFileSync("python3", [join(repo, "shared-mock/guides/build.py"), ...(lang === "zh" ? ["--lang", "zh"] : []), dir], { stdio: "ignore" });
    const files = walk(dir).map((p) => [relative(dir, p), readFileSync(p)]);
    if (lang === "zh") for (const p of walk(join(tmp, "en", ".assets"))) files.push([relative(join(tmp, "en"), p), readFileSync(p)]);
    webp(files);
    const head = Buffer.from(JSON.stringify(files.map(([p, b]) => [p, b.length])));
    const n = Buffer.alloc(4); n.writeUInt32LE(head.length);
    writeFileSync(join(out, `${lang}.bin`), Buffer.concat([n, head, ...files.map(([, b]) => b)]));
    console.log(`${lang}.bin: ${files.length} files`);
  }
} finally { rmSync(tmp, { recursive: true, force: true }); }
