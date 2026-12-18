// The phone's page (L9): served to the simulator or emulator by `tauri ios|android dev`, built into
// dist/ for a release. The shell is the web client's own (@quiet/shell, packages/shell).
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwind()],
  clearScreen: false,
  build: { target: ["es2022", "safari17"], outDir: "dist", emptyOutDir: true },
  worker: { format: "es" },
  server: { port: 5191, strictPort: true, host: host || false, hmr: host ? { protocol: "ws", host, port: 5192 } : undefined, watch: { ignored: ["**/src-tauri/**"] } },
});
