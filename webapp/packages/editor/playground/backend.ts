// The playground's backend (as L3's gallery's, blocks/gallery/backend.ts): pictures from blocks/gallery/assets (drawn when missing), the
// rest refused. The app passes the real one (L6 browser, L9 phone, L10 panel).
import type { Backend } from "@quiet/backend";

const files = import.meta.glob("../../blocks/gallery/assets/*", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const byName = new Map(Object.entries(files).map(([k, v]) => [k.split("/").pop()!, v]));

/** A picture standing in for one the gallery has no file for: a gradient and its name. */
function drawn(name: string, w = 960, h = 540): string {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  let hash = 0; for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, `hsl(${hue} 70% 72%)`); gr.addColorStop(1, `hsl(${(hue + 60) % 360} 65% 52%)`);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(255,255,255,.9)"; g.font = "600 44px -apple-system, sans-serif"; g.textAlign = "center"; g.fillText(name, w / 2, h / 2 + 14);
  return c.toDataURL("image/png");
}

const no = () => Promise.reject(new Error("画廊没有文档库"));
export const mockBackend: Backend = {
  host: "web",
  ready: () => Promise.resolve(),
  roots: no, list: no, open: no, save: no, create: no, rename: no, move: no, trash: no, pin: no,
  async assetUrl(_doc, src) {
    const name = src.split("/").pop()!;
    await new Promise(r => setTimeout(r, 300));
    return byName.get(name) ?? (/^https?:/.test(src) || /\.(png|jpe?g|gif|webp)$/i.test(name) ? drawn(name) : `data:,${encodeURIComponent(name)}`);
  },
  async putAsset(_doc, name, bytes) { byName.set(name, URL.createObjectURL(new Blob([bytes as BlobPart]))); return `.assets/${name}` },
  search: async () => [], versions: async () => [], version: no,
  onChange: () => () => {}, sync: () => ({ signedIn: false, account: null, status: "idle", unsynced: 0 }), onSync: () => () => {},
  table: no,
};
