// Quiet in an agent's side panel (Claude, Codex): the web stack's editor on this computer's library,
// the data through the host (host.ts, backend.ts), all of it in one page (vite.config.ts).
import "./styles.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { loadEngine } from "@quiet/core/engine";
import { registerBlock, registerFormatTool, registerHighlighter, registerInline, registerKeyHandler, registerMarkClass } from "@quiet/editor";
import { install } from "@quiet/blocks";
import { preferredLang, setLang } from "@quiet/ui/i18n";
import coreWasm from "virtual:quiet-wasm/core";
import { McpHost } from "./host";
import { PanelBackend } from "./backend";
import { probeCsp } from "./csp";
import { Shell } from "./shell";

const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
const strings = import.meta.glob<Record<string, string>>("../../../packages/core/wasm/l10n/*.json", { import: "default" });

// Outside a host: the dev server's `quiet mcp --app` (vite.config.ts) or a test page's (`window.quietDevMcp`).
const devMcp = (window as unknown as { quietDevMcp?: (m: string, p: unknown) => Promise<unknown> }).quietDevMcp
  ?? (async (method: string, params: unknown) => {
    const r = await (await fetch("/__mcp", { method: "POST", body: JSON.stringify({ method, params }) })).json();
    if (r.error) throw r.error;
    return r.result;
  });
const host = new McpHost(devMcp);
const backend = new PanelBackend(host);
Object.assign(window, { quiet: backend, quietHost: host });

const status = (text: string) => { const r = document.getElementById("root")!; r.textContent = text; r.className = "p-8 text-sm text-muted-foreground"; };

function App({ engine }: { engine: Parameters<typeof Shell>[0]["engine"] }) {
  const [dark, setDark] = useState(host.theme === "dark" || (host.theme === null && matchMedia("(prefers-color-scheme: dark)").matches));
  useEffect(() => host.listen("ui/notifications/host-context-changed", () => { if (host.theme) setDark(host.theme === "dark"); }), []);
  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; document.documentElement.style.colorScheme = dark ? "dark" : "light"; }, [dark]);
  return <Shell backend={backend} host={host} engine={engine} dark={dark} />;
}

(async () => {
  try {
    await backend.ready();
    const theme = new URLSearchParams(location.search).get("theme") ?? host.theme;
    if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;
    // What the host's CSP allows, for whoever checks it (QUIET_PANEL_REPORT): before the engine needs it.
    void probeCsp(host.info.name).then((r) => backend.op("report", r as unknown as Record<string, unknown>)).catch(() => {});
    const locale = String(host.context.locale ?? navigator.language);
    await setLang(preferredLang([locale]));
    const engine = await loadEngine({ wasm: bytes(coreWasm), l10n: async (l) => (await strings[`../../../packages/core/wasm/l10n/${l}.json`]?.()) ?? {} });
    install({ registerBlock, registerInline, registerHighlighter, registerFormatTool, registerMarkClass, registerKeyHandler });
    createRoot(document.getElementById("root")!).render(<StrictMode><App engine={engine} /></StrictMode>);
  } catch (e) {
    console.error(e);
    status(`Quiet could not start here: ${(e as Error)?.message ?? e}`);
  }
})();
