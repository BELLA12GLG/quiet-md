// The service's account calls from the page (the sync worker's engine makes its own, synchronous):
// same origin, so the session cookie goes along; to a server of the person's own (cloud-self-host.md
// §1.3), across origins with its token as a bearer. Shapes as crates/core/src/remote/cloud/api.rs.
// 4 since the E2EE removal (cloud-e2ee-removal.md, 协议): a converted folder answers 3 with 426; the sync worker's
// engine sends fdl_core's remote::cloud::api::PROTOCOL, 4 on main since 9b3657b2
export const PROTOCOL = 4;
export const APP = "0.2.12/web";

export interface User { id: string; email: string; name: string; picture?: string | null; plan?: string }
export interface Usage { current: number; history: number; quota: number; pending?: number }
export interface CloudLibrary { id: string; name: string; format: number; created: number; updated: number; bytes: number; files: number; enc?: string; meta?: string }
export interface Session { id: string; kind: string; device_name: string; platform: string; app_version: string; created: number; last_seen: number; current: boolean }
export interface SignIn { provider: string; email?: string }
export interface Deleted extends CloudLibrary { deleted: number; purge_at: number }
export interface Export { id: string; status: string; history: boolean; created: number; ready: number | null; expires: number | null; bytes: number; files: number; url: string | null }
export interface Me { user: User; usage: Usage; sign_ins?: SignIn[] }
export interface Server { base: string; token: string }

export class CloudError extends Error { constructor(message: string, readonly status: number, readonly code?: string) { super(message); } }

export async function call<T = unknown>(method: string, path: string, body?: unknown, server?: Server | null): Promise<T> {
  const headers: Record<string, string> = { "Quiet-Protocol": String(PROTOCOL), "Quiet-App": APP };
  if (server?.token) headers.Authorization = `Bearer ${server.token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await fetch(`${server?.base ?? ""}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: server ? "omit" : "same-origin" });
  const text = await r.text();
  let v: any = null;
  try { v = text ? JSON.parse(text) : null; } catch {}
  if (!r.ok) throw new CloudError(v?.error?.message ?? `HTTP ${r.status}`, r.status, v?.error?.code);
  return v as T;
}

/** Email sign-in through the site's own pages (cloud/web: `/auth/email`, `/auth/email/verify`), which set
 *  the session cookie: the forms posted from here, their pages read for what they said. */
export async function emailStart(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await fetch("/auth/email", { method: "POST", body: new URLSearchParams({ email, next: "/" }), credentials: "same-origin" });
  const html = await r.text();
  if (html.includes('action="/auth/email/verify"')) return { ok: true };
  return { ok: false, error: emailError(said(html)) ?? "failed" };
}
export async function emailVerify(email: string, code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await fetch("/auth/email/verify", { method: "POST", body: new URLSearchParams({ email, code: code.trim(), next: "/" }), credentials: "same-origin", redirect: "manual" });
  if (r.type === "opaqueredirect" || (r.status >= 300 && r.status < 400)) {
    try { await call("GET", "/v1/me"); return { ok: true }; } catch { return { ok: false, error: "That didn't work. Try again." }; }
  }
  return { ok: false, error: emailError(said(await r.text())) ?? "wrong" };
}
/** cloud/web's EMAIL_ERRORS, by their words, back to their codes (email.rs `error_text` says them);
 *  null for a page that said none of them (its lede, say). */
function emailError(text: string | null): string | null {
  if (!text) return null;
  const by: [RegExp, string][] = [[/look like an email/i, "bad_email"], [/too many codes/i, "rate_limited"], [/couldn.t be sent/i, "unavailable"],
    [/isn.t right/i, "wrong"], [/expired|already used/i, "expired"], [/went wrong/i, "failed"]];
  return by.find(([re]) => re.test(text))?.[1] ?? null;
}

/** The first message a site page shows (`class="error"`, or a `lede`). */
function said(html: string): string | null {
  const m = /class="[^"]*\b(?:error|err)\b[^"]*"[^>]*>([\s\S]*?)<\//.exec(html) ?? /class="lede"[^>]*>([\s\S]*?)<\//.exec(html);
  return m ? m[1]!.replace(/<[^>]+>/g, "").replace(/&#39;|&rsquo;/g, "’").replace(/&amp;/g, "&").trim() || null : null;
}

/** Automated checks (staging and a local `wrangler dev`): `test:<secret>:<email>` / `dev:<email>`. */
export async function testSignIn(idToken: string): Promise<boolean> {
  await fetch("/auth/test", { method: "POST", body: new URLSearchParams({ id_token: idToken, next: "/" }), credentials: "same-origin", redirect: "manual" });
  try { await call("GET", "/v1/me"); return true; } catch { return false; }
}
