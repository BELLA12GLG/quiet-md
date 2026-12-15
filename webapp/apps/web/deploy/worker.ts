// The new web client's staging preview (quiet-web-next-staging.*.workers.dev): the production build
// of apps/web as static assets (a page we don't have: index.html, the app routes in the browser),
// and the site's own calls (`/v1`, `/auth`, `/terms`, `/privacy`) passed on to the staging site
// (cloud/web, staging.app.quiet.md) as vite's dev proxy does: the Origin rewritten to that site so
// its same-origin checks pass, its session cookie (host-only) kept by the browser for this one.
// Its own Worker: it never touches app.quiet.md, staging.app.quiet.md's Worker or the api's.
interface Env { ASSETS: { fetch(r: Request): Promise<Response> }; CLOUD: string }

const PASSED = /^\/(v1|auth)(\/|$)|^\/(terms|privacy)$/;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!PASSED.test(url.pathname)) return env.ASSETS.fetch(req);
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
