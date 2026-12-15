// The panel's host: MCP Apps (2026-01-26), JSON-RPC 2.0 over postMessage with the agent app (Claude,
// Codex) that shows it. Everything the panel gets goes through here: its data (`tools/call` of the
// app-only `quiet_panel`, crates/cli/src/panel/app.rs), the theme, the document the agent asked to
// show, and what it hands back (the open document as the model's context, a quote, a draft).
// Outside a host (`npm run dev`, the tests' own page), `dev` stands in: a function the page is given
// that passes the same calls to `quiet mcp --app` (vite.config.ts, test/host.mjs).

export interface HostInfo { name: string; version?: string }
type Json = Record<string, unknown>;
type Listener = (p: Json) => void;

export interface ToolResult { content?: { type: string; text?: string }[]; structuredContent?: Json; isError?: boolean }

export class McpHost {
  ready = false;
  info: HostInfo = { name: "" };
  caps: Json = {};
  context: Json = {};
  private next = 1;
  private waiting = new Map<number, { ok: (v: unknown) => void; no: (e: unknown) => void }>();
  private on = new Map<string, Set<Listener>>();
  /** Outside a host: the calls go to this instead (method, params) → result. */
  private dev: ((method: string, params: Json) => Promise<unknown>) | null;

  constructor(dev: ((method: string, params: Json) => Promise<unknown>) | null = null) {
    this.dev = parent === window ? dev : null;
    if (this.dev) return;
    addEventListener("message", (ev) => {
      if (ev.source !== parent) return;
      const m = ev.data as { jsonrpc?: string; id?: number; method?: string; params?: Json; result?: unknown; error?: unknown };
      if (!m || m.jsonrpc !== "2.0") return;
      if (m.method === undefined) {
        const w = this.waiting.get(m.id!);
        if (!w) return;
        this.waiting.delete(m.id!);
        return m.error ? w.no(m.error) : w.ok(m.result);
      }
      if (m.id !== undefined) {
        // Requests from the host: teardown (nothing to keep: every save is on disk already), ping.
        const known = m.method === "ui/resource-teardown" || m.method === "ping";
        return this.post(known ? { id: m.id, result: {} } : { id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } });
      }
      if (m.method === "ui/notifications/host-context-changed") this.context = { ...this.context, ...m.params };
      for (const f of this.on.get(m.method) ?? []) f(m.params ?? {});
    });
  }

  private post(m: Json) { try { parent.postMessage({ jsonrpc: "2.0", ...m }, "*"); } catch { /* the host went away */ } }

  request<T = unknown>(method: string, params: Json = {}): Promise<T> {
    if (this.dev) return this.dev(method, params) as Promise<T>;
    return new Promise((ok, no) => {
      const id = this.next++;
      this.waiting.set(id, { ok: ok as (v: unknown) => void, no });
      this.post({ id, method, params });
    });
  }
  notify(method: string, params: Json = {}) { if (!this.dev) this.post({ method, params }); }

  listen(method: string, f: Listener): () => void {
    let s = this.on.get(method);
    if (!s) this.on.set(method, (s = new Set()));
    s.add(f);
    return () => void s.delete(f);
  }

  async init(): Promise<void> {
    if (this.dev) { this.ready = true; this.info = { name: "dev" }; return; }
    const r = await this.request<{ hostCapabilities?: Json; hostInfo?: HostInfo; hostContext?: Json }>("ui/initialize", {
      appInfo: { name: "Quiet", version: "2" },
      appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] },
      protocolVersion: "2026-01-26",
    });
    this.ready = true;
    this.caps = r?.hostCapabilities ?? {};
    this.info = r?.hostInfo ?? { name: "" };
    this.context = r?.hostContext ?? {};
    this.notify("ui/notifications/initialized");
  }

  /** A tool of this app's server; its `structuredContent`, or the error's text thrown. */
  async tool<T = unknown>(name: string, args: Json): Promise<T> {
    const r = await this.request<ToolResult>("tools/call", { name, arguments: args });
    if (r?.isError) throw new Error((r.structuredContent?.error as string) ?? r.content?.map((c) => c.text).join("\n") ?? "failed");
    return r?.structuredContent as T;
  }

  get theme(): "light" | "dark" | null { const t = this.context.theme; return t === "light" || t === "dark" ? t : null; }
  get isClaude() { return /claude|anthropic/i.test(this.info.name); }
  /** The host drafts a message in its composer without sending it (OpenAI's `openai/message`). */
  get drafts() { return !!(this.caps.experimental as Json | undefined)?.["openai/message"] || /codex|openai|chatgpt/i.test(this.info.name); }

  /** The model's context (MCP Apps' standard): what the panel shows, replaced each time. */
  modelContext(blocks: { text: string; title?: string }[]) {
    if (!this.ready || this.dev) return;
    const content = blocks.map((b) => ({ type: "text", text: b.text, ...(b.title ? { _meta: { "openai/title": b.title, "openai/group": { title: b.title } } } : {}) }));
    this.request("ui/update-model-context", { content }).catch((e) => console.error("ui/update-model-context", e));
  }
  /** A message from the user: drafted where the host can, else sent. */
  message(text: string, send: boolean) {
    if (!this.ready || this.dev) return false;
    if (!send && !this.drafts) return false;
    this.request("ui/message", { role: "user", content: [{ type: "text", text }], _meta: { "openai/message": { send } } }).catch((e) => console.error("ui/message", e));
    return true;
  }
  openLink(url: string) { if (this.dev) return void open(url, "_blank"); this.request("ui/open-link", { url }).catch(() => {}); }
}
