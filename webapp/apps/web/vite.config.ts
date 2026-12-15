// The web app (app.quiet.md): the shell (src/shell) over the browser backend (@quiet/backend-web),
// the site's `/v1` and `/auth` proxied in dev to a cloud: a local `wrangler dev` (the web Worker on
// :8788) by default, or QUIET_DEV_CLOUD (e.g. https://staging.app.quiet.md). The guides' bundles
// go in ./public/guides (`npm run guides`).
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
// by path, not the package name: so the config bundles it (Node would load the package's .ts as it is)
import { quietOffline } from "../../packages/backend-web/src/offline/vite";
import { quietBoardAssets } from "../../packages/board/vite";

// Mermaid's wasm (packages/blocks/scripts/build-parts.sh) is optional in dev: unbuilt, its blocks show their error.
const optionalWasm = { name: "optional-wasm", enforce: "pre" as const,
  resolveId(id: string, importer?: string) { if (id.endsWith("/quiet_mermaid.js") && importer && !existsSync(resolve(dirname(importer), id))) return "\0no-mermaid"; },
  load(id: string) { if (id === "\0no-mermaid") return "export default async () => { throw new Error('Mermaid isn\\'t built here') }; export const diagram = () => '';"; } };

const target = process.env.QUIET_DEV_CLOUD ?? "http://localhost:8788";
const cloud = {
  target, changeOrigin: true, ws: true, secure: true,
  configure: (proxy: any) => {
    proxy.on("proxyReq", (req: any) => { if (req.getHeader("origin")) req.setHeader("origin", target); req.removeHeader?.("sec-fetch-site"); });
    proxy.on("proxyReqWs", (req: any) => req.setHeader("origin", target));
  },
};
const proxy = { "^/(v1|auth)(/.*)?$": cloud, "/terms": cloud, "/privacy": cloud };
// the shell reads the repo's assets/ (release notes, illustrations, the app icon)
const repo = fileURLToPath(new URL("../../..", import.meta.url));

export default defineConfig({
  plugins: [optionalWasm, react(), tailwind(), quietOffline(), quietBoardAssets()],
  build: { target: "es2022" },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@quiet/core"] },
  server: { port: Number(process.env.PORT ?? 5181), strictPort: true, proxy, fs: { allow: [repo] } },
  preview: { port: Number(process.env.PORT ?? 5182), strictPort: true, proxy },
});
