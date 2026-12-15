// The panel's build: one HTML page with everything in it (scripts, styles, fonts, the engine's wasm as
// base64), dist/panel.html, which `quiet mcp --app` hands the host as its `ui://quiet/panel` resource:
// a host's CSP lets the page load nothing from anywhere (crates/cli/src/panel/mod.rs).
// `npm run dev`: the page in a browser, its calls passed to a `quiet mcp --app` started here
// (QUIET_BIN, default the workspace's target/quick/quiet; QUIET_PANEL_LIBRARY, a folder to use as the
// library, else the app's own list of folders) at /__mcp.
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const here = import.meta.dirname;
const repo = resolve(here, "../../..");

/** `virtual:quiet-wasm/<name>`: a wasm of the workspace as a base64 string (the page passes the bytes to its glue). */
function wasmText(): Plugin {
  const files: Record<string, string> = { core: "webapp/packages/core/wasm/quiet_core_bg.wasm", mermaid: "webapp/packages/blocks/wasm/quiet_mermaid_bg.wasm" };
  return {
    name: "quiet-panel-wasm",
    resolveId(id) { return id.startsWith("virtual:quiet-wasm/") ? "\0" + id : null; },
    load(id) {
      if (!id.startsWith("\0virtual:quiet-wasm/")) return null;
      const f = resolve(repo, files[id.slice("\0virtual:quiet-wasm/".length)]!);
      this.addWatchFile(f);
      return `export default ${JSON.stringify(readFileSync(f).toString("base64"))};`;
    },
  };
}

/** The build in one page, panel.html: its script and styles gzipped into it (a third of the size: the page
 *  goes to the host over stdio each time the panel opens) and unpacked by a few lines of inline script
 *  (DecompressionStream, then an inline <style> and <script type="module">: what a CSP allowing inline
 *  scripts allows; nothing is fetched). QUIET_PANEL_PLAIN=1 inlines them as they are (to read the page). */
function inline(): Plugin {
  return {
    name: "quiet-panel-inline",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const html = Object.values(bundle).find((f) => f.type === "asset" && f.fileName === "index.html");
      if (!html || html.type !== "asset") throw new Error("no index.html in the build");
      let page = String(html.source);
      const take = (name: string) => { const f = bundle[name]; delete bundle[name]; return f; };
      const scripts: string[] = [], styles: string[] = [];
      page = page.replace(/<script type="module" crossorigin src="\/?([^"]+)"><\/script>\s*/g, (_, name: string) => {
        const f = take(name);
        if (!f || f.type !== "chunk") throw new Error(`script ${name} not in the build`);
        // A dynamic import (the blocks' and the board's parts loaded when used) keeps its preload list's placeholder:
        // Vite fills it in a later step of its own, after this one has taken the code. One file has nothing to preload:
        // what Vite writes then (left in, `__VITE_PRELOAD__…` is not defined and the page goes blank on such a page).
        scripts.push(f.code.replace(/__VITE_PRELOAD__[0-9a-f]+/g, "void 0"));
        return "";
      });
      page = page.replace(/<link rel="stylesheet" crossorigin href="\/?([^"]+)">\s*/g, (_, name: string) => {
        const f = take(name);
        if (!f || f.type !== "asset") throw new Error(`style ${name} not in the build`);
        styles.push(String(f.source));
        return "";
      });
      page = page.replace(/<link rel="modulepreload"[^>]*>/g, "");
      for (const k of Object.keys(bundle)) delete bundle[k];
      const css = styles.join("\n"), js = scripts.join("\n");
      if (/__VITE_PRELOAD__|__VITE_IS_MODERN__/.test(js)) throw new Error("a Vite placeholder left in the panel's script");
      let body: string;
      if (process.env.QUIET_PANEL_PLAIN) body = `<style>${css.replace(/<\/style/gi, "<\\/style")}</style><script type="module">${js.replace(/<\/script/gi, "<\\/script")}</script>`;
      else {
        const gz = (s: string) => gzipSync(Buffer.from(s), { level: 9 }).toString("base64");
        body = `<script type="module">
const unpack = async (b64) => new Response(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
const [css, js] = await Promise.all([unpack(${JSON.stringify(gz(css))}), unpack(${JSON.stringify(gz(js))})]);
const st = document.createElement("style"); st.textContent = css; document.head.append(st);
const sc = document.createElement("script"); sc.type = "module"; sc.textContent = js; document.body.append(sc);
</script>`;
      }
      page = page.replace("</body>", `${body}\n</body>`);
      this.emitFile({ type: "asset", fileName: "panel.html", source: page });
    },
  };
}

/** `npm run dev`: /__mcp takes `{ method, params }` and answers as `quiet mcp --app` does. */
function devMcp(): Plugin {
  let q: ChildProcessWithoutNullStreams | null = null;
  const waiting = new Map<number, (m: unknown) => void>();
  let next = 1;
  const start = () => {
    const bin = process.env.QUIET_BIN ?? resolve(repo, "target/quick/quiet");
    const lib = process.env.QUIET_PANEL_LIBRARY;
    q = spawn(bin, ["mcp", "--app", ...(lib ? ["--library", lib] : [])], { env: { ...process.env, QUIET_WEB_DIR: resolve(here, "dist") } });
    createInterface({ input: q.stdout }).on("line", (l) => { try { const m = JSON.parse(l); waiting.get(m.id)?.(m); waiting.delete(m.id); } catch { /* not ours */ } });
    q.stderr.on("data", (d) => process.stderr.write(`[quiet] ${d}`));
    q.on("exit", () => { q = null; });
    q.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "quiet-panel-dev", version: "1" } } }) + "\n");
  };
  return {
    name: "quiet-panel-dev-mcp",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__mcp", (req, res) => {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          if (!q) start();
          const { method, params } = JSON.parse(body);
          const id = next++;
          waiting.set(id, (m) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(m)); });
          q!.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
        });
      });
      server.httpServer?.on("close", () => q?.kill());
    },
  };
}

export default defineConfig({
  root: here,
  plugins: [react(), tailwind(), wasmText(), devMcp(), inline()],
  // the web app's shell (L5), the same one the site and the phone run
  resolve: { alias: { "@quiet/shell": resolve(here, "../web/src/shell") } },
  build: {
    target: "es2022", outDir: "dist", emptyOutDir: true,
    // Fonts and pictures as data: URLs; the wasm the glue would fetch is dropped (the page passes its bytes).
    assetsInlineLimit: (file) => !file.endsWith(".wasm"),
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { output: { codeSplitting: false } },
  },
  server: { port: Number(process.env.PORT ?? 5195), strictPort: true },
});
