import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

// The 数据库 playground: `npm run playground -w @quiet/table` (http://localhost:5192). The guides'
// tables (shared-mock) in a Worker running SQLite in wasm, as the library Worker will.
const repo = fileURLToPath(new URL("../../../..", import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react(), tailwind()],
  assetsInclude: ["**/*.sqlite"],
  worker: { format: "es" },
  build: { target: "es2022" },
  server: { port: 5192, strictPort: false, fs: { allow: [repo] } },
});
