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

// A first visit opens on the guides once the library worker has its wasm (3 MB) and them (1.4 MB):
// index.html makes that worker itself, before the app script (1.4 MB) has loaded, and tells it the
// browser's language (`warm`, library.worker.ts), so all of them come at once; main.tsx takes it
// over. The editor's wasm (2 MB) is preloaded for the same reason. The sync worker comes after.
const earlyLibrary = { name: "early-library", apply: "build" as const,
  transformIndexHtml: { order: "post" as const, handler(_html: string, ctx: { bundle?: Record<string, { fileName: string }> }) {
    const files = Object.values(ctx.bundle ?? {}).map((a) => a.fileName);
    const worker = files.find((f) => /\/library\.worker-[^/]+\.js$/.test(f)), core = files.find((f) => /\/quiet_core_bg-[^/]+\.wasm$/.test(f));
    if (!worker || !core) throw new Error("early-library: no library worker or editor wasm in the build");
    // shell/prefs.ts `savedLang`, else the browser's
    const lang = `(()=>{try{const l=JSON.parse(localStorage.getItem("quiet.shell.prefs")||"{}").lang;if(l)return l}catch{}return navigator.language})()`;
    return [
      { tag: "script", children: `window.quietLibrary=new Worker("/${worker}",{type:"module",name:"quiet-library"});quietLibrary.postMessage({id:0,m:"warm",a:[{lang:${lang},guides:"/guides/{lang}.bin"}]})`, injectTo: "head" as const },
      { tag: "link", attrs: { rel: "preload", as: "fetch", type: "application/wasm", crossorigin: "anonymous", href: `/${core}` }, injectTo: "head" as const },
    ];
  } } };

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
  plugins: [optionalWasm, earlyLibrary, react(), tailwind(), quietOffline(), quietBoardAssets()],
  build: { target: "es2022" },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@quiet/core"] },
  server: { port: Number(process.env.PORT ?? 5181), strictPort: true, proxy, fs: { allow: [repo] } },
  preview: { port: Number(process.env.PORT ?? 5182), strictPort: true, proxy },
});
