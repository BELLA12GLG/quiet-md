// What a tab shows, and its address. Every page has one that can be shared and reopened:
//   /                         the first top-level folder's page (there is no separate home)
//   /f/<folder>[/<id>]        a top-level folder's page, or a folder's in it
//   /d/<folder>/<id>          a page (document, Markdown, board, 数据库)
//   /settings[/<page>]  /trash/<folder>  /comments/<folder>  /assets/<folder>  /templates
// <folder> is the top-level folder's name; the backend's path is `<its path>#<id>`.
import type { Path, Root } from "@quiet/backend";

/** `index`: a phone's 设置, the pages as iOS's grouped list (settings.rs render_settings_index). */
export type SettingsPage = "index" | "general" | "appearance" | "editing" | "shortcuts" | "sync" | "privacy" | "agents" | "library" | "changelog" | "about";

export type Route =
  | { t: "folder"; path: Path }
  /** `hit`: a 搜索 hit's anchor (HitAnchor as JSON), selected once the page is up (search.rs reveal_body_hit). */
  | { t: "doc"; path: Path; block?: string; hit?: string }
  | { t: "settings"; page: SettingsPage }
  | { t: "trash"; root: Path }
  | { t: "comments"; root: Path }
  | { t: "assets"; root: Path }
  | { t: "templates" }
  /** No top-level folder open: what to do first (local_folders.rs `empty_main`). */
  | { t: "start" };

export const sameRoute = (a: Route, b: Route) => routeKey(a) === routeKey(b);
export function routeKey(r: Route): string {
  switch (r.t) {
    case "folder": case "doc": return `${r.t}:${r.path}`;
    case "settings": return `settings:${r.page}`;
    case "trash": case "comments": case "assets": return `${r.t}:${r.root}`;
    case "templates": return "templates";
    case "start": return "start";
  }
}

export const rootOf = (p: Path) => { const i = p.indexOf("#"); return i < 0 ? p : p.slice(0, i); };
export const idOf = (p: Path) => { const i = p.indexOf("#"); return i < 0 ? null : p.slice(i + 1); };

const enc = (s: string) => encodeURIComponent(s);

export function toUrl(r: Route, roots: Root[]): string {
  const name = (p: Path) => enc(roots.find((x) => x.path === rootOf(p))?.name ?? rootOf(p));
  switch (r.t) {
    case "folder": { const id = idOf(r.path); return roots[0]?.path === r.path ? "/" : `/f/${name(r.path)}${id ? `/${enc(id)}` : ""}`; }
    case "doc": return `/d/${name(r.path)}/${enc(idOf(r.path) ?? "")}${r.block ? `?block=${enc(r.block)}` : r.hit ? `?hit=${enc(r.hit)}` : ""}`;
    case "settings": return r.page === "general" ? "/settings" : `/settings/${r.page}`;
    case "trash": case "comments": case "assets": return `/${r.t}/${name(r.root)}`;
    case "templates": return "/templates";
    case "start": return "/";
  }
}

export function fromUrl(url: string, roots: Root[]): Route | null {
  const u = new URL(url, "http://x");
  const parts = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const root = (n: string | undefined) => roots.find((r) => r.name === n)?.path ?? null;
  const [head, a, b] = parts;
  if (!head) return roots[0] ? { t: "folder", path: roots[0].path } : { t: "start" };
  if (head === "f") { const r = root(a); return r ? { t: "folder", path: b ? `${r}#${b}` : r } : null; }
  if (head === "d") { const r = root(a); return r && b ? { t: "doc", path: `${r}#${b}`, block: u.searchParams.get("block") ?? undefined, hit: u.searchParams.get("hit") ?? undefined } : null; }
  if (head === "settings") return { t: "settings", page: (a as SettingsPage) ?? "general" };
  if (head === "trash" || head === "comments" || head === "assets") { const r = root(a) ?? roots[0]?.path; return r ? { t: head, root: r } : null; }
  if (head === "templates") return { t: "templates" };
  return null;
}
