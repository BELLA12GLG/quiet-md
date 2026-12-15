import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

// Mermaid's wasm (L3, packages/blocks/scripts/build-parts.sh) is optional here: unbuilt, its blocks show their error.
const optionalWasm = { name: "optional-wasm", enforce: "pre" as const,
  resolveId(id: string, importer?: string) { if (id.endsWith("/quiet_mermaid.js") && importer && !existsSync(resolve(dirname(importer), id))) return "\0no-mermaid"; },
  load(id: string) { if (id === "\0no-mermaid") return "export default async () => { throw new Error('Mermaid isn\\'t built here') }; export const diagram = () => '';"; } };

// The shell's dev page: the guides' bundles in ./public (built by L6's scripts/build-guides.mjs).
const repo = fileURLToPath(new URL("../../../../../..", import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [optionalWasm, react(), tailwind()],
  server: { port: 5195, strictPort: true, fs: { allow: [repo] } },
  build: { target: "es2022" },
  optimizeDeps: { exclude: ["@quiet/core"] },
});
