import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { quietBoardAssets } from "../vite.ts";

// The board playground: fixtures come from the repository (crates/core/tests/fixtures, shared-mock).
const repo = fileURLToPath(new URL("../../../..", import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react(), tailwind(), quietBoardAssets()],
  server: { port: 5297, fs: { allow: [repo] } },
  build: { target: "es2022" },
});
