// Serve Excalidraw's runtime files (fonts; dist/prod as shipped) under `<base>excalidraw/` in dev
// and copy them there in a build, so boards load nothing from a CDN (src/assets.ts). Add to the
// host's Vite config: `plugins: [quietBoardAssets()]`.
import type { Plugin } from "vite";
import { createRequire } from "node:module";
import { cpSync, existsSync, statSync, createReadStream } from "node:fs";
import { dirname, join, normalize } from "node:path";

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
    closeBundle() { cpSync(join(dist, "fonts"), join(out, dir, "fonts"), { recursive: true }) },
  };
}
