#!/usr/bin/env node
// The webapp's layers (Feature-Sliced Design, settled 2026-12-18 in 「代码架构与依赖矩阵 · 12-18」):
// a package uses only packages of a lower layer, never one of its own layer or above, so the
// features stay apart and nothing goes round in a circle. `npm run typecheck` runs this first.
//
//   apps      web, panel, mobile          what people open
//   widgets   shell, backend-web          each puts features together for the apps: shell the app's frame
//                                         (sidebar, folder pages, tabs, settings; still apps/web/src/shell,
//                                         the panel and the phone reach it as `@quiet/shell`), backend-web
//                                         the browser's Backend (OPFS, the Worker, sync, sign-in)
//   features  editor, blocks, board, table   each a part of a page, unaware of the others;
//                                         they meet only through the editor's slots, which an app fills
//   shared    core, backend, ui           the engine, the contract, the design system
//
// Checked: each package's `dependencies` / `peerDependencies`, and every import in its shipped
// code. A package's harnesses (playground/, gallery/, tests/) put several features together, as an
// app does: they may use any feature or shared package (declared in `devDependencies`), never an
// app or a widget.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const LAYERS = [
  ["shared", ["core", "backend", "ui"]],
  ["features", ["editor", "blocks", "board", "table"]],
  ["widgets", ["shell", "backend-web"]],
  ["apps", ["web", "panel", "mobile"]],
];
const rank = new Map(LAYERS.flatMap(([, ps], i) => ps.map((p) => [`@quiet/${p}`, i])));
const layerOf = (pkg) => LAYERS[rank.get(pkg)][0];
const HARNESS = /^(playground|gallery|tests|e2e)(\/|$)/;
const SOURCE = /\.(m?[jt]sx?|css)$/;

const root = new URL("..", import.meta.url).pathname;
const errors = [];

// an import of another @quiet package, in code or CSS (`@import`), not in a comment line
const IMPORT = /(?:from\s*|import\s*\(?\s*|@import\s+|require\s*\(\s*)["'](@quiet\/[a-z-]+)/g;
function importsOf(text) {
  const out = new Set();
  for (const line of text.split("\n")) {
    const l = line.trim();
    if (l.startsWith("//") || l.startsWith("*") || l.startsWith("/*")) continue;
    for (const m of l.matchAll(IMPORT)) out.add(m[1]);
  }
  return out;
}

function* files(dir) {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === "dist" || n.startsWith(".")) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (SOURCE.test(n)) yield p;
  }
}

// the shell has no package.json yet: checked as its own package, with @quiet/web's dependencies
const SHELL = "apps/web/src/shell";
const units = [];
for (const group of ["packages", "apps"]) {
  for (const dir of readdirSync(join(root, group))) {
    try { units.push({ path: `${group}/${dir}`, pkg: JSON.parse(readFileSync(join(root, group, dir, "package.json"), "utf8")) }) } catch {}
  }
}
const web = units.find((u) => u.path === "apps/web");
if (web) {
  const lower = (deps) => Object.fromEntries(Object.entries(deps ?? {}).filter(([d]) => !rank.has(d) || rank.get(d) < rank.get("@quiet/shell")));
  units.push({ path: SHELL, pkg: { name: "@quiet/shell", dependencies: lower(web.pkg.dependencies), devDependencies: {} } });
}
// reached by an alias (vite resolve.alias, tsconfig paths), not a package.json entry
const ALIASED = new Set(["@quiet/shell"]);

for (const { path, pkg } of units) {
  {
    const [group, dir] = [path.split("/")[0], path.slice(path.indexOf("/") + 1)];
    const at = join(root, path);
    const me = pkg.name;
    if (!rank.has(me)) { errors.push(`${group}/${dir}: ${me} has no layer: add it to LAYERS in tools/layers.mjs`); continue }
    const mine = rank.get(me);
    const below = (dep) => rank.has(dep) && rank.get(dep) < mine;
    for (const field of ["dependencies", "peerDependencies"]) {
      for (const dep of Object.keys(pkg[field] ?? {})) {
        if (!dep.startsWith("@quiet/") || dep === me) continue;
        if (!below(dep)) errors.push(`${group}/${dir}/package.json ${field}: ${me} (${layerOf(me)}) on ${dep} (${rank.has(dep) ? layerOf(dep) : "no layer"}); only a lower layer`);
      }
    }
    const declared = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.peerDependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]);
    for (const f of files(at)) {
      const rel = relative(at, f);
      if (path === "apps/web" && f.startsWith(join(root, SHELL) + "/")) continue;
      const harness = HARNESS.test(rel);
      for (const dep of importsOf(readFileSync(f, "utf8"))) {
        if (dep === me) continue;
        const where = `${group}/${dir}/${rel}`;
        if (!rank.has(dep)) { errors.push(`${where}: ${dep} has no layer`); continue }
        if (harness) {
          if (rank.get(dep) > 1) errors.push(`${where}: a harness on ${dep} (${layerOf(dep)}); harnesses use features and shared only`);
          else if (!declared.has(dep)) errors.push(`${where}: ${dep} is not in ${me}'s package.json`);
        } else if (!below(dep)) errors.push(`${where}: ${me} (${layerOf(me)}) imports ${dep} (${layerOf(dep)}); only a lower layer`);
        else if (!declared.has(dep) && !ALIASED.has(dep)) errors.push(`${where}: ${dep} is not in ${me}'s dependencies`);
      }
    }
  }
}

if (errors.length) {
  console.error(`webapp layers: ${errors.length} problem(s) (see tools/layers.mjs)\n` + errors.map((e) => "  " + e).join("\n"));
  process.exit(1);
}
console.log("webapp layers: ok");
