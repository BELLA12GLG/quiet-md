// The offline app shell (docs/design/web-stack.md L6): a Vite plugin that writes `sw.js` beside the
// build, listing every file the build made (names by content) for the Service Worker to keep. The
// page registers it with `registerOffline()` ("@quiet/backend-web/offline"). Nothing of the account
// is kept by it: `/v1`, `/auth` and the like always go to the network; the folders are the sync
// worker's (OPFS).
import type { Plugin } from "vite";
import { createHash } from "node:crypto";
import { swSource } from "./sw-source";

export function quietOffline(o: { scope?: string; ignore?: RegExp } = {}): Plugin {
  return {
    name: "quiet-offline",
    apply: "build",
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => !/\.map$/.test(f) && !(o.ignore?.test(f)) && f !== "sw.js");
      const h = createHash("sha256");
      for (const f of files.sort()) { const b = bundle[f]!; h.update(f); h.update(b.type === "chunk" ? b.code : typeof b.source === "string" ? b.source : Buffer.from(b.source)); }
      const version = h.digest("hex").slice(0, 12);
      this.emitFile({ type: "asset", fileName: "sw.js", source: swSource(version, files, o.scope ?? "/") });
    },
  };
}
