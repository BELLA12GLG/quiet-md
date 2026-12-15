// The browser backend's demo and test page (npm run demo): a stand-in shell over WebBackend, served
// with the site's `/v1` and `/auth` proxied to a cloud: a local `wrangler dev` (cloud/README.md:
// `npm run dev` + `npm run dev:web`, the web Worker on :8788) by default, or QUIET_DEV_CLOUD (e.g.
// https://staging.app.quiet.md). The proxy says it comes from the cloud's own origin, as the page
// would be were it served there (the api checks Origin against PUBLIC_WEB), so the session cookie
// it sets is this page's.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { quietOffline } from "../src/offline/vite";

const target = process.env.QUIET_DEV_CLOUD ?? "http://localhost:8788";
const cloud = {
  target, changeOrigin: true, ws: true, secure: true,
  configure: (proxy: any) => {
    proxy.on("proxyReq", (req: any) => { if (req.getHeader("origin")) req.setHeader("origin", target); req.removeHeader?.("sec-fetch-site"); });
    proxy.on("proxyReqWs", (req: any) => req.setHeader("origin", target));
    // An https cloud's `__Host-` cookie, Secure, is kept by the browser for http://localhost too.
  },
};
const proxy = { "^/(v1|auth)(/.*)?$": cloud, "/terms": cloud, "/privacy": cloud };

export default defineConfig({
  root: __dirname,
  plugins: [react(), tailwind(), quietOffline()],
  build: { target: "es2022", outDir: "dist", emptyOutDir: true },
  worker: { format: "es" },
  server: { port: Number(process.env.PORT ?? 5186), strictPort: true, proxy },
  preview: { port: Number(process.env.PORT ?? 5187), strictPort: true, proxy },
});
