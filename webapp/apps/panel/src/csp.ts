// What the host's Content Security Policy lets this page do, found out rather than assumed: every
// `securitypolicyviolation` (with the policy as the browser has it) and a try at each thing the panel
// needs (WebAssembly, blob: and data: URLs, a Worker). Kept on `window.quietCsp` and handed to
// `quiet mcp --app` (op `report`, written where QUIET_PANEL_REPORT says) for whoever is checking a host.

export interface CspReport { host: string; ua: string; violations: { directive: string; blocked: string; policy: string; sample: string }[]; tries: Record<string, string> }

const violations: CspReport["violations"] = [];
addEventListener("securitypolicyviolation", (e: SecurityPolicyViolationEvent) => {
  violations.push({ directive: e.effectiveDirective, blocked: e.blockedURI, policy: e.originalPolicy, sample: e.sample });
});

const attempt = async (f: () => Promise<unknown>): Promise<string> => {
  try { await f(); return "ok"; } catch (e) { return `blocked: ${String((e as Error)?.message ?? e).slice(0, 160)}`; }
};
const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function probeCsp(host: string): Promise<CspReport> {
  const tries: Record<string, string> = {};
  // The smallest module there is: compiling it needs 'wasm-unsafe-eval' (or 'unsafe-eval').
  tries.wasm = await attempt(() => WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])));
  tries["fetch data:"] = await attempt(() => fetch("data:text/plain,x").then((r) => r.text()));
  tries["fetch blob:"] = await attempt(() => fetch(URL.createObjectURL(new Blob(["x"]))).then((r) => r.text()));
  tries["img blob:"] = await attempt(() => new Promise((ok, no) => {
    const i = new Image(); i.onload = ok; i.onerror = () => no(new Error("error"));
    i.src = URL.createObjectURL(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'], { type: "image/svg+xml" }));
  }));
  tries["img data:"] = await attempt(() => new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = () => no(new Error("error")); i.src = "data:image/gif;base64,R0lGODlhAQABAAAAACw="; }));
  tries["worker blob:"] = await attempt(() => new Promise((ok, no) => {
    const w = new Worker(URL.createObjectURL(new Blob(["postMessage(1)"], { type: "text/javascript" })));
    w.onmessage = () => { w.terminate(); ok(1); }; w.onerror = (e) => no(new Error(e.message || "error"));
    setTimeout(() => no(new Error("no answer")), 2000);
  }));
  tries["font data:"] = await attempt(() => new FontFace("probe", "url(data:font/woff2;base64,d09GMgABAAAAAA==)").load().catch((e) => { if (String(e).includes("NetworkError") || String(e).includes("Content Security")) throw e; }));
  tries.eval = await attempt(async () => { new Function("return 1")(); });
  await settle(300);
  const r: CspReport = { host, ua: navigator.userAgent, violations: [...violations], tries };
  (window as unknown as { quietCsp: CspReport }).quietCsp = r;
  return r;
}
