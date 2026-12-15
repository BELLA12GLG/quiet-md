// Serve Excalidraw's runtime files (fonts; dist/prod as shipped) under `<base>excalidraw/` in dev
// and copy them there in a build, so boards load nothing from a CDN (src/assets.ts). Add to the
// host's Vite config: `plugins: [quietBoardAssets()]`. It also fills in what Excalidraw's zh-CN
// leaves out (src/locale-zh.ts), as the locale's chunk is built or served, and the extra tools' "Generate",
// written in rather than translated, becomes what the board sets (`__quietBoardGenerate`, excalidraw-view.tsx).
import type { Plugin } from "vite";
import { createRequire } from "node:module";
import { cpSync, existsSync, statSync, createReadStream } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { ZH_CN } from "./src/locale-zh.ts";

// fill `o`'s missing or empty strings from `x`, its nesting followed (run in the locale's chunk)
const fill = `function fill(o, x) { for (const k in x) { if (typeof x[k] === "object") fill(o[k] ??= {}, x[k]); else if (!o[k]) o[k] = x[k] } }`;

export function quietBoardAssets(dir = "excalidraw"): Plugin {
  const req = createRequire(import.meta.url);
  const dist = dirname(req.resolve("@excalidraw/excalidraw"));
  let out = "dist", base = "/";
  return {
    name: "quiet-board-assets",
    configResolved(c) { out = join(c.root, c.build.outDir); base = c.base },
    configureServer(server) {
      server.middlewares.use((rq, rs, next) => {
        const prefix = `${base.replace(/\/?$/, "/")}${dir}/`;
        const url = (rq.url ?? "").split("?")[0]!;
        if (!url.startsWith(prefix)) return next();
        const f = normalize(join(dist, decodeURIComponent(url.slice(prefix.length))));
        if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) return next();
        rs.setHeader("Content-Type", f.endsWith(".woff2") ? "font/woff2" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream");
        rs.setHeader("Cache-Control", "max-age=31536000, immutable");
        createReadStream(f).pipe(rs);
      });
    },
    // the zh-CN chunk (dist/{prod,dev}/locales/zh-CN-<hash>.js, or its copy in .vite/deps) ends in an export with `<name> as default`
    transform(code, id) {
      if (/excalidraw/.test(id) && /children:\s*"Generate"/.test(code))
        return { code: code.replace(/children:(\s*)"Generate"/g, 'children:$1(globalThis.__quietBoardGenerate ?? "Generate")'), map: null };
      if (!/[\\/]zh-CN-[A-Z0-9]{8}[^\\/]*\.js$/.test(id.split("?")[0]!) || !/excalidraw|\.vite[\\/]deps/.test(id)) return;
      const m = /export\s*\{[^}]*?([\w$]+)\s+as\s+default\b[^}]*\}/.exec(code);
      if (!m) return;
      return { code: code.slice(0, m.index) + `;(${fill})(${m[1]}, ${JSON.stringify(ZH_CN)});\n` + code.slice(m.index), map: null };
    },
    // the extra tools' "Generate" is written in, not translated: what the board sets (excalidraw-view.tsx, as
    // the desktop's toolbar.rs `tr("生成", "Generate")`)
    closeBundle() { cpSync(join(dist, "fonts"), join(out, dir, "fonts"), { recursive: true }) },
  };
}
