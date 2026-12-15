// The phone's page (L9): served to the simulator or emulator by `tauri ios|android dev`, built into
// dist/ for a release. The shell is the web client's own (apps/web/src/shell, L5): until it lands
// on this branch, `@quiet/shell` is src/interim.tsx, a plain list of the folders and their pages.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const shell = fileURLToPath(new URL("../web/src/shell/index.ts", import.meta.url));
const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwind()],
  resolve: { alias: { "@quiet/shell": existsSync(shell) ? fileURLToPath(new URL("../web/src/shell", import.meta.url)) : fileURLToPath(new URL("./src/interim", import.meta.url)) } },
  clearScreen: false,
  build: { target: ["es2022", "safari17"], outDir: "dist", emptyOutDir: true },
  worker: { format: "es" },
  server: { port: 5191, strictPort: true, host: host || false, hmr: host ? { protocol: "ws", host, port: 5192 } : undefined, watch: { ignored: ["**/src-tauri/**"] } },
});
