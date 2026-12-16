// The new web client's staging preview (quiet-web-next-staging.*.workers.dev): the production build
// of apps/web as static assets (a page we don't have: index.html, the app routes in the browser),
// and the site's own calls (`/v1`, `/auth`, `/terms`, `/privacy`) passed on to the staging site
// (cloud/web, staging.app.quiet.md) as vite's dev proxy does: the Origin rewritten to that site so
// its same-origin checks pass, its session cookie (host-only) kept by the browser for this one.
// Its own Worker: it never touches app.quiet.md, staging.app.quiet.md's Worker or the api's.
//
// The same Worker without CLOUD is the site's client itself (wrangler.app.jsonc: quiet-web-next for
// app.quiet.md, quiet-web-next-app-staging for staging.app.quiet.md): only the build, reached only
// through that site's Worker (cloud/web, WEB_NEXT), which keeps `/v1`, `/auth` and the rest itself.
interface Env { ASSETS: { fetch(r: Request): Promise<Response> }; CLOUD?: string }

const PASSED = /^\/(v1|auth)(\/|$)|^\/(terms|privacy)$/;
const TYPES: Record<string, string> = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", wasm: "application/wasm" };

/** A build file the build compressed itself (vite.config.ts `precompress`), as it is, to a browser
 *  that takes br; anything else (no `.br`, no br) the assets as usual. */
async function precompressed(req: Request, env: Env, url: URL): Promise<Response | null> {
  const ext = /^\/assets\/[^/]+\.(js|css|wasm)$/.exec(url.pathname)?.[1];
  if (!ext || req.method !== "GET" || !/\bbr\b/.test(req.headers.get("accept-encoding") ?? "")) return null;
  const r = await env.ASSETS.fetch(new Request(new URL(url.pathname + ".br", url)));
  // a missing one is the app's page (single-page-application), not a 404
  if (!r.ok || (r.headers.get("content-type") ?? "").startsWith("text/html")) return null;
  return new Response(r.body, { encodeBody: "manual", headers: { "content-type": TYPES[ext], "content-encoding": "br", "cache-control": "public, max-age=31536000, immutable", vary: "accept-encoding" } } as ResponseInit);
}

/** The assets as they are, but the app's page (index.html, and the page every path the build lacks
 *  falls back to) asked of us again each time, `_headers` reaching only the paths it names: a new
 *  deploy shows at once. A build file that isn't there (an old tab asking for a chunk the deploy
 *  replaced) is a 404, not that page kept a year under `/assets/*`'s immutable. */
async function asset(req: Request, env: Env, url: URL): Promise<Response> {
  const r = await env.ASSETS.fetch(req);
  if (!(r.headers.get("content-type") ?? "").startsWith("text/html")) return r;
  if (url.pathname.startsWith("/assets/")) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  const out = new Response(r.body, r);
  out.headers.set("cache-control", "no-cache");
  return out;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!env.CLOUD || !PASSED.test(url.pathname)) return (await precompressed(req, env, url)) ?? asset(req, env, url);
    const to = new URL(url.pathname + url.search, env.CLOUD);
    const headers = new Headers(req.headers);
    if (headers.has("origin")) headers.set("origin", to.origin);
    // who the browser is on, so Google's sign-in comes back here (cloud/web's PROXIED_BY lists this site)
    headers.set("quiet-site", url.origin);
    headers.delete("sec-fetch-site");
    const r = await fetch(to, { method: req.method, headers, body: req.body, redirect: "manual" });
    // a redirect back into the staging site lands here instead
    const out = new Response(r.body, r);
    const loc = out.headers.get("location");
    if (loc?.startsWith(to.origin)) out.headers.set("location", loc.slice(to.origin.length) || "/");
    return out;
  },
};
