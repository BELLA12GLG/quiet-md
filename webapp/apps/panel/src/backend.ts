// The panel's Backend (webapp/packages/backend/src/index.ts): every call a `tools/call` of the app-only
// tool `quiet_panel` { op, args } (crates/cli/src/panel/app.rs), which runs it on this computer's
// top-level folders. Documents go as DocxXML text, pictures and attachments as base64; changes made
// outside (the desktop app, the agent's `quiet` commands, a sync service) are asked for every 1.5 s
// while the panel is shown.
import type { Backend, Conflict, Entry, Opened, Path, Root, SyncState, Trashed, Version } from "@quiet/backend";
import type { McpHost } from "./host";

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (bytes: Uint8Array) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const opened = (o: { text: string; gen: number }): Opened => ({ bytes: enc.encode(o.text), gen: o.gen, kind: "xml" });

export interface Boot { open: string | null; platform: string; api: number }

export class PanelBackend implements Backend {
  readonly host = "panel" as const;
  private changes = new Set<(paths: Path[]) => void>();
  private syncs = new Set<(s: SyncState) => void>();
  private urls = new Map<string, string>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private started: Promise<void>;
  boot: Boot | null = null;

  constructor(private h: McpHost) {
    this.started = (async () => {
      await h.init();
      this.boot = await this.op<Boot>("boot");
      this.watch();
      document.addEventListener("visibilitychange", () => this.watch());
    })();
  }

  /** `quiet_panel`'s answer to `op`. */
  async op<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
    const r = await this.h.tool<{ value: T }>("quiet_panel", { op, args });
    return r.value;
  }

  /** Changes asked for while the panel is shown (one at a time). */
  private watch() {
    if (document.hidden) { if (this.timer) clearInterval(this.timer); this.timer = null; return; }
    if (this.timer) return;
    let busy = false;
    this.timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const { paths } = await this.op<{ paths: Path[] }>("changes");
        if (paths.length) for (const f of this.changes) f(paths);
      } catch (e) { console.warn("changes", e); } finally { busy = false; }
    }, 1500);
  }

  ready() { return this.started; }
  roots() { return this.op<Root[]>("roots"); }
  list(root: Path) { return this.op<Entry[]>("list", { root }); }
  async open(path: Path): Promise<Opened> { return opened(await this.op<{ text: string; gen: number }>("open", { path })); }
  async save(path: Path, bytes: Uint8Array, gen: number): Promise<number> {
    const r = await this.op<{ gen: number; merged: string | null }>("save", { path, text: dec.decode(bytes), gen });
    if (r.merged) throw { conflict: { bytes: enc.encode(r.merged), gen: r.gen, kind: "xml" }, saved: true } satisfies Conflict;
    return r.gen;
  }
  async close(path: Path) { await this.op("close", { path }); }
  create(folder: Path, title: string, kind: Entry["kind"]) { return this.op<Entry>("create", { folder, title, kind }); }
  rename(path: Path, title: string) { return this.op<Path>("rename", { path, title }); }
  async move(paths: Path[], to: Path, before?: Path) { await this.op("move", { paths, to, before }); }
  async trash(paths: Path[]) { await this.op("trash", { paths }); }
  listTrash(root: Path) { return this.op<Trashed[]>("listTrash", { root }); }
  restore(path: Path) { return this.op<boolean>("restore", { path }); }
  async purge(path: Path) { await this.op("purge", { path }); }
  async pin(path: Path, on: boolean) { await this.op("pin", { path, on }); }
  async assetUrl(doc: Path, src: string): Promise<string> {
    if (/^(https?|data|blob):/.test(src)) return src;
    const key = `${doc}\n${src}`;
    const had = this.urls.get(key);
    if (had) return had;
    const a = await this.op<{ data: string; type: string }>("asset", { doc, src });
    const url = URL.createObjectURL(new Blob([unb64(a.data) as BlobPart], { type: a.type }));
    this.urls.set(key, url);
    return url;
  }
  putAsset(doc: Path, name: string, bytes: Uint8Array) { return this.op<string>("putAsset", { doc, name, data: b64(bytes) }); }
  search(query: string, limit = 50) { return this.op<{ path: Path; title: string; snippet: string }[]>("search", { query, limit }); }
  versions(path: Path) { return this.op<Version[]>("versions", { path }); }
  async version(path: Path, id: string) { return opened(await this.op<{ text: string; gen: number }>("version", { path, id })); }
  async restoreVersion(path: Path, id: string) { return opened(await this.op<{ text: string; gen: number }>("restoreVersion", { path, id })); }
  onChange(cb: (paths: Path[]) => void) { this.changes.add(cb); return () => void this.changes.delete(cb); }
  /** The panel works on this computer's folders: syncing them is the desktop app's. */
  sync(): SyncState { return { signedIn: false, account: null, status: "idle", unsynced: 0 }; }
  onSync(cb: (s: SyncState) => void) { this.syncs.add(cb); return () => void this.syncs.delete(cb); }
  /** 数据库: the table engine on this computer's file (app.rs `table`), the body both ways as base64. */
  async table(call: string, args: unknown): Promise<unknown> {
    const a = args as { path: string; doc?: string; base?: string; from?: string; to?: string; body?: Uint8Array };
    const query = (["base", "from", "to"] as const).filter((k) => a[k] !== undefined).map((k) => [k, String(a[k])]);
    const r = await this.op<{ status: number; body?: string; count?: number; stamp?: string; error?: string }>("table", { call, path: a.path, doc: a.doc, query, body: b64(a.body ?? new Uint8Array()) });
    return { ...r, body: r.body === undefined ? undefined : unb64(r.body) };
  }
}
