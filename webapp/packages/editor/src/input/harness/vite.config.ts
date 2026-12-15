import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  plugins: [react(), tailwind()],
  // The input layer's own files sit outside this folder: their bare imports resolve here.
  resolve: { alias: [
    { find: "@quiet/core", replacement: here("../../../../core/src/index.ts") },
    { find: /^(react|react-dom|@radix-ui\/react-popover)(\/.*)?$/, replacement: here("node_modules") + "/$1$2" },
  ], dedupe: ["react", "react-dom"] },
  server: { port: 5191, host: true, fs: { allow: [here("../../../../../..")] } },
});
