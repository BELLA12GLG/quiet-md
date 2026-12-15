// Paths as the views see them (`@quiet/backend` Path): a root is its folder in the worker's
// in-memory file system (`/Cloud/Notes`, `/Local/Quiet Guide`, `/Device/Projects`), a page or
// folder in it is `<root>#<id>` (fdl_core's id: stable across renames and moves).
export const pathOf = (root: string, id: string) => `${root}#${id}`;
export function split(p: string): { root: string; id: string | null } {
  const i = p.indexOf("#");
  return i < 0 ? { root: p, id: null } : { root: p.slice(0, i), id: p.slice(i + 1) || null };
}
/** `/a/b/../c/./d` → `/a/c/d`. */
export function normalize(p: string): string {
  const out: string[] = [];
  for (const s of p.split("/")) { if (!s || s === ".") continue; if (s === "..") out.pop(); else out.push(s); }
  return "/" + out.join("/");
}
export const dirname = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf("/"))) || "/";
export const basename = (p: string) => p.slice(p.lastIndexOf("/") + 1);
export function mime(name: string): string {
  const e = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif", bmp: "image/bmp",
    pdf: "application/pdf", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", txt: "text/plain", md: "text/markdown", json: "application/json" } as Record<string, string>)[e] ?? "application/octet-stream";
}
export const isPicture = (p: string) => /\.(png|jpe?g|gif|webp|bmp|svg|avif|heic|tiff?)$/i.test(p);
