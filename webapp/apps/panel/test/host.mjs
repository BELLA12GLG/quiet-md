// A stand-in for an MCP Apps host (Claude, Codex), for the panel's tests: `quiet mcp --app` started on a
// library, its `ui://quiet/panel` read and shown in a sandboxed iframe under a Content Security Policy
// (CSP: the MCP Apps default, connect-src 'none', unless one is given), and the page's JSON-RPC
// (ui/initialize, tools/call, ui/update-model-context, ui/message) answered as a host would.
// startHost({ bin, library, web, csp, theme, port }) → { url, close, calls, contexts, report }
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** MCP Apps' CSP for a resource declaring no domains, with WebAssembly allowed (`wasm`). */
export const appsCsp = ({ wasm = true } = {}) => [
  "default-src 'none'",
  `script-src 'self' 'unsafe-inline'${wasm ? " 'wasm-unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'none'",
].join("; ");

/** What Claude desktop's MCP Apps sandbox (m<hash>.claudemcpcontent.com/mcp_apps, the app's document
 *  written into a same-origin frame, so under the same policy) sent on 2026-12-15 for a resource declaring
 *  no domains; frame-ancestors and upgrade-insecure-requests left out (a <meta> CSP can't carry them). */
export const claudeCsp = () => [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' blob: data:",
  "font-src 'self' data:",
  "media-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "frame-src",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

export async function startHost({ bin, library, web, csp = appsCsp(), theme = "light", port = 0, hostName = "quiet-test-host" }) {
  const report = join(mkdtempSync(join(tmpdir(), "quiet-panel-")), "csp.json");
  const q = spawn(bin, ["mcp", "--app", "--library", library, "--web", web], { env: { ...process.env, QUIET_PANEL_REPORT: report } });
  q.stderr.on("data", (d) => process.env.QUIET_TRACE && process.stderr.write(`[quiet] ${d}`));
  const waiting = new Map();
  let next = 1;
  createInterface({ input: q.stdout }).on("line", (l) => { try { const m = JSON.parse(l); waiting.get(m.id)?.(m); waiting.delete(m.id); } catch {} });
  const rpc = (method, params) => new Promise((ok) => { const id = next++; waiting.set(id, ok); q.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: hostName, version: "1" } });
  const calls = [], contexts = [], messages = [];

  const page = `<!doctype html><meta charset="utf-8"><title>host</title>
<style>html,body{margin:0;height:100%;background:#888}iframe{border:0;width:100%;height:100%;display:block}</style>
<iframe id="app" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe>
<script>
const post = (b) => fetch("/rpc", { method: "POST", body: JSON.stringify(b) }).then((r) => r.json());
const ctx = { theme: ${JSON.stringify(theme)}, locale: "zh-CN", displayMode: "fullscreen" };
window.hostTheme = (t) => { ctx.theme = t; frame.contentWindow.postMessage({ jsonrpc: "2.0", method: "ui/notifications/host-context-changed", params: { theme: t } }, "*"); };
window.hostTool = (args) => frame.contentWindow.postMessage({ jsonrpc: "2.0", method: "ui/notifications/tool-input", params: { arguments: args } }, "*");
const frame = document.getElementById("app");
addEventListener("message", async (ev) => {
  if (ev.source !== frame.contentWindow) return;
  const m = ev.data; if (!m || m.jsonrpc !== "2.0" || m.method === undefined) return;
  const reply = (result, error) => m.id !== undefined && frame.contentWindow.postMessage({ jsonrpc: "2.0", id: m.id, ...(error ? { error } : { result }) }, "*");
  if (m.method === "ui/initialize") return reply({ protocolVersion: "2026-01-26", hostInfo: { name: ${JSON.stringify(hostName)}, version: "1" }, hostCapabilities: {}, hostContext: ctx });
  if (m.method === "ui/notifications/initialized") return;
  const r = await post({ method: m.method, params: m.params });
  r.error ? reply(null, r.error) : reply(r.result);
});
post({ method: "resources/read", params: { uri: "ui://quiet/panel" } }).then((r) => {
  const html = r.result.contents[0].text;
  // The host's CSP, as Claude and Codex give the resource's document its own.
  frame.srcdoc = html.replace(/<head>/i, () => "<head>" + ${JSON.stringify(`<meta http-equiv="Content-Security-Policy" content="${csp}">`)});
});
</script>`;

  const server = createServer((req, res) => {
    if (req.url === "/" || req.url?.startsWith("/?")) { res.setHeader("content-type", "text/html; charset=utf-8"); return res.end(page); }
    if (req.url === "/rpc" && req.method === "POST") {
      let body = ""; req.on("data", (c) => (body += c));
      req.on("end", async () => {
        const { method, params } = JSON.parse(body);
        if (method === "tools/call") calls.push(params.arguments?.op ?? params.name);
        if (method === "ui/update-model-context") { contexts.push(params); res.end(JSON.stringify({ result: {} })); return; }
        if (method === "ui/message") { messages.push(params); res.end(JSON.stringify({ result: {} })); return; }
        if (method !== "tools/call" && method !== "resources/read") { res.end(JSON.stringify({ error: { code: -32601, message: `host: ${method}` } })); return; }
        const m = await rpc(method, params);
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(m));
      });
      return;
    }
    res.statusCode = 404; res.end();
  });
  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    calls, contexts, messages,
    report: () => (existsSync(report) ? JSON.parse(readFileSync(report, "utf8")) : null),
    close: () => { server.close(); q.kill(); },
  };
}
