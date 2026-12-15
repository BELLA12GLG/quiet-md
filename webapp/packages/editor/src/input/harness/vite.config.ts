import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { appendFileSync, writeFileSync } from "node:fs";
import type { Plugin } from "vite";

// `?report=1` pages (a simulator, an emulator: no console to read) post their model and event trace
// here; they land in $INPUT_REPORT (default: report.jsonl beside this file).
const report = (): Plugin => ({
  name: "input-report",
  configureServer(server) {
    const file = process.env.INPUT_REPORT ?? fileURLToPath(new URL("report.jsonl", import.meta.url));
    server.middlewares.use("/__report", (req, res) => {
      let body = "";
      req.on("data", c => (body += c));
      req.on("end", () => { if (req.url?.includes("reset")) writeFileSync(file, ""); else appendFileSync(file, body + "\n"); res.end("ok") });
    });
  },
});

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  plugins: [react(), tailwind(), report()],
  // The input layer's own files sit outside this folder: their bare imports resolve here.
  resolve: { alias: [
    { find: "@quiet/core", replacement: here("../../../../core/src/index.ts") },
    { find: /^(react|react-dom)(\/.*)?$/, replacement: here("node_modules") + "/$1$2" },
  ], dedupe: ["react", "react-dom"] },
  server: { port: 5191, host: true, fs: { allow: [here("../../../../../..")] } },
});
