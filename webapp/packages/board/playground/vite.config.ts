import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { quietBoardAssets } from "../vite.ts";

// The board playground: fixtures come from the repository (crates/core/tests/fixtures, shared-mock).
// React pinned to one copy (this package's 19): the workspace root has hoisted an 18 that jotai
// (Excalidraw's) would otherwise import; the lead's root package.json should hoist 19 instead.
const repo = fileURLToPath(new URL("../../../..", import.meta.url));
const own = (p: string) => fileURLToPath(new URL(`../node_modules/${p}`, import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react(), tailwind(), quietBoardAssets()],
  resolve: { alias: [{ find: /^react$/, replacement: own("react/index.js") }, { find: /^react\/(.*)$/, replacement: own("react/$1") }, { find: /^react-dom$/, replacement: own("react-dom/index.js") }, { find: /^react-dom\/(.*)$/, replacement: own("react-dom/$1") }] },
  server: { port: 5297, fs: { allow: [repo] } },
  build: { target: "es2022" },
});
