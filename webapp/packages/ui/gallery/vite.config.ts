import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

// The 组件库 page: `npm run gallery -w @quiet/ui` (http://localhost:5190).
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react(), tailwind()],
  build: { target: "es2022", outDir: "dist" },
  server: { port: 5190, strictPort: false },
});
