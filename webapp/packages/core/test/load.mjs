// The engine for Node tests: src/engine.ts (Node strips its types) over the built wasm.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const { loadEngine } = await import("../src/engine.ts");
export const engine = await loadEngine({
  wasm: readFileSync(here("../wasm/quiet_core_bg.wasm")),
  l10n: async (lang) => JSON.parse(readFileSync(here(`../wasm/l10n/${lang}.json`), "utf8")),
});
export const repo = here("../../../../");
