// The browser's `Backend` (webapp/packages/backend/src/index.ts, docs/design/web-stack.md L6):
// the page's side. It starts the two workers (protocol.ts), answers the views from the library
// worker, and keeps what the sync worker says of the account, the folders' sync and end-to-end
// encryption, for the shell and Settings › Sync (`WebState`, `onState`). Signing in is the site's
// (cloud/web `/auth/*`, the session cookie); signing out clears this browser's copies first.
import type { Backend, Conflict, Entry, Opened, Path, Root, SyncState, Trashed, Version } from "@quiet/backend";
import { Rpc } from "./rpc";
import { t } from "@quiet/ui/i18n";
import type { EngineState, LibEvent, OpenedLib, PageToSync, SyncToPage, Unlock } from "./protocol";
import { OPFS_ROOT } from "./protocol";
import { call, emailStart, emailVerify, testSignIn } from "./cloud";
import type { CloudLibrary, Deleted, Export, Server, Session, SignIn, Usage, User } from "./cloud";
import { forgetFolder, keptFolders, keepFolder } from "./device-folders";

export interface WebBackendOptions {
  /** Interface language: which guides a first visit gets (zh → Quiet 指南). */
  lang?: string;
  /** The guides' bundle (scripts/build-guides.mjs), `{lang}` replaced; null: no guides. */
  guides?: string | null;
  /** Open only this library (`/?library=<id>`). */
  library?: string | null;
  /** The sync engine's wasm, if not beside its glue. */
  syncWasm?: string;
  /** Workers made elsewhere (tests); default the package's own. */
  syncWorker?: () => Worker;
  libraryWorker?: () => Worker;
}

/** Everything Settings › Sync, the sign-in page and the shell show (beyond the contract's `SyncState`). */
export interface WebState {
  started: boolean;
  /** Who is signed in; null signed out; `undefined` not known yet (the folders are already open). */
  user: User | null | undefined;
  usage: Usage | null;
  /** The account's libraries, the encrypted ones named once this browser is let in. */
  libraries: CloudLibrary[];
  opened: OpenedLib[];
  listed: string[];
  states: Record<string, EngineState>;
  /** First downloads under way. */
  fetching: string[];
  unlock: Unlock | null;
  recovering: boolean;
  recoverError: string | null;
  devices: Session[];
  signIns: SignIn[];
  deleted: Deleted[];
  export: Export | null;
  /** A server of the person's own (cloud-self-host.md §1.3), or null for Quiet's service. */
  server: Server | null;
  device: { id: string; name: string } | null;
  online: boolean;
  /** The session ended with files here that hadn't reached the cloud. */
  stale: string[] | null;
  fatal: string | null;
  /** Folders on this computer whose permission has to be given again (a click: `grant`). */
  waiting: { name: string; key: string }[];
  /** Whether this browser can add a folder on this computer (Chrome, Edge desktop). */
  canAddFolder: boolean;
}

const canAddFolder = () => typeof window !== "undefined" && "showDirectoryPicker" in window && !/Android|iPhone|iPad/.test(navigator.userAgent);

export class WebBackend implements Backend {
  readonly host = "web" as const;
  private sync_!: Worker;
  private libw!: Worker;
  private rpc!: Rpc;
  private started: Promise<void>;
  private changes = new Set<(paths: Path[]) => void>();
  private syncs = new Set<(s: SyncState) => void>();
  private states = new Set<(s: WebState) => void>();
  private nextReq = 1;
  private reqs = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  private urls = new Map<string, string>();
  private leaving = false;
  state: WebState = { started: false, user: undefined, usage: null, libraries: [], opened: [], listed: [], states: {}, fetching: [], unlock: null, recovering: false, recoverError: null, devices: [], signIns: [], deleted: [], export: null, server: null, device: null, online: typeof navigator === "undefined" ? true : navigator.onLine, stale: null, fatal: null, waiting: [], canAddFolder: canAddFolder() };

  constructor(private o: WebBackendOptions = {}) {
    this.started = this.start();
  }

  private async start() {
    this.libw = this.o.libraryWorker?.() ?? new Worker(new URL("./library/library.worker.ts", import.meta.url), { type: "module", name: "quiet-library" });
    this.sync_ = this.o.syncWorker?.() ?? new Worker(new URL("./sync/sync.worker.ts", import.meta.url), { type: "module", name: "quiet-sync" });
    this.rpc = new Rpc(this.libw, (e) => this.onLib(e));
    this.sync_.onmessage = (e: MessageEvent<SyncToPage>) => this.fromSync(e.data);
    this.sync_.onerror = (e) => { console.error("sync worker", e); this.set({ fatal: e.message || "The sync worker stopped." }); };
    const ch = new MessageChannel();
    // the port first: a first visit's guides go into it during `init`, kept there until the sync worker is up
    await this.rpc.call("port", ch.port1);
    const first = await this.rpc.call<{ fresh: boolean } | undefined>("init", { lang: this.o.lang ?? navigator.language, guides: this.o.guides ?? null, untitled: t("未命名文档", "Untitled document") });
    const hello = () => this.post({ t: "hello", library: this.o.library ?? null, lib: ch.port2, wasm: this.o.syncWasm }, [ch.port2]);
    // A first visit: the library opens on the guides by itself; the sync worker (its wasm, /v1/me) after.
    if (!first?.fresh) hello();
    addEventListener("online", () => { this.set({ online: true }); this.post({ t: "online" }); });
    addEventListener("offline", () => this.set({ online: false }));
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") this.focus(); });
    await this.rpc.call("ready");
    if (first?.fresh) hello();
    await this.restoreFolders();
    this.set({ started: true });
  }

  private post(m: PageToSync, transfer: Transferable[] = []) { this.sync_.postMessage(m, transfer); }

  // ---- the sync worker's word

  private fromSync(m: SyncToPage) {
    const j = <T>(s: string | null | undefined): T | undefined => (s ? (JSON.parse(s) as T) : undefined);
    switch (m.t) {
      case "ready": case "status": {
        const p: Partial<WebState> = { states: j(m.states) ?? {}, opened: j(m.opened) ?? [], listed: j(m.listed) ?? [] };
        const user = j<User>(m.user);
        if (user) p.user = user; else if (m.t === "ready" && m.early && this.state.user === undefined) p.user = cachedUser() ?? undefined;
        if (m.signed_out) p.user = null;
        else if (m.t === "ready" && !m.early && !user) p.user = null;
        const usage = j<Usage>(m.usage); if (usage) p.usage = usage;
        const libs = j<CloudLibrary[]>(m.libraries); if (libs) p.libraries = libs;
        if (m.t === "ready") { p.device = j(m.device) ?? null; p.server = j(m.server) ?? null; }
        this.set(p);
        if (user) { saveUser(user); if (!this.state.devices.length) void this.refreshAccount(); }
        break;
      }
      case "state": this.set({ states: { ...this.state.states, [m.id]: JSON.parse(m.state) } }); break;
      case "e2ee": this.set({ unlock: JSON.parse(m.unlock) }); break;
      case "recovered": this.set({ recovering: false, recoverError: m.error }); break;
      case "fetching": this.set({ fetching: [...new Set([...this.state.fetching, ...m.ids])] }); break;
      case "fetched": this.set({ fetching: this.state.fetching.filter((x) => x !== m.id) }); break;
      case "signed_out": this.set({ user: null }); break;
      case "stale": this.set({ stale: m.files }); break;
      case "forgotten": void this.endSession(); break;
      case "fatal": this.set({ fatal: m.message }); break;
      case "renamed": this.emitChange([m.to]); break;
      case "download": { const a = document.createElement("a"); a.href = m.url; a.download = m.name; a.click(); break; }
      case "res": {
        const w = this.reqs.get(m.id); if (!w) break;
        this.reqs.delete(m.id);
        if (m.ok) w.ok(m.value); else w.no(new Error(m.error));
        break;
      }
    }
  }

  private onLib(e: LibEvent) {
    if (e.ev === "change") this.emitChange(e.paths);
    else if (e.ev === "roots") this.emitChange([]);
    else if (e.ev === "warn") console.warn("library:", e.text);
  }
  private emitChange(paths: Path[]) { for (const f of this.changes) f(paths); }

  private set(p: Partial<WebState>) {
    this.state = { ...this.state, ...p };
    const s = this.sync();
    for (const f of this.syncs) f(s);
    for (const f of this.states) f(this.state);
  }

  private request<T>(op: Extract<PageToSync, { t: "req" }>["op"], ...args: unknown[]): Promise<T> {
    const id = this.nextReq++;
    return new Promise<T>((ok, no) => { this.reqs.set(id, { ok, no }); this.post({ t: "req", id, op, args }); });
  }

  // ---- Backend

  ready() { return this.started; }
  async roots(): Promise<Root[]> {
    await this.started;
    const roots = await this.rpc.call<Root[]>("roots");
    // Encrypted libraries this browser isn't let in to yet: shown, locked. No "#" in the path: there it
    // parts a root from a page (rootOf), and a locked root under "/Cloud/#…" was no root at all.
    const locked = this.state.libraries.filter((l) => l.enc === "x1" && !this.state.opened.some((o) => o.id === l.id))
      .map((l): Root => ({ path: `/Locked/${l.id}`, name: l.name || t("加密的文件夹", "Encrypted folder"), kind: "cloud", locked: true }));
    const waiting = this.state.waiting.map((w): Root => ({ path: `/Device/${w.name}`, name: w.name, kind: "device", locked: true }));
    return [...roots, ...locked, ...waiting];
  }
  list(root: Path) { return this.rpc.call<Entry[]>("list", root); }
  open(path: Path) { return this.rpc.call<Opened>("open", path); }
  async save(path: Path, bytes: Uint8Array, baseGen: number): Promise<number> {
    const r = await this.rpc.call<{ gen: number; merged: string | null }>("save", path, bytes, baseGen);
    // Changed outside since it was opened: saved merged; the editor takes the merge in (`receive`).
    if (r.merged) throw { conflict: { bytes: new TextEncoder().encode(r.merged), gen: r.gen, kind: "xml" }, saved: true } satisfies Conflict;
    return r.gen;
  }
  close(path: Path) { return this.rpc.call<void>("close", path); }
  create(folder: Path, title: string, kind: Entry["kind"]) { return this.rpc.call<Entry>("create", folder, title, kind); }
  rename(path: Path, title: string) { return this.rpc.call<Path>("rename", path, title); }
  move(paths: Path[], to: Path, before?: Path) { return this.rpc.call<void>("move", paths, to, before); }
  saveVersion(path: Path) { return this.rpc.call<boolean>("saveVersion", path); }
  /** 从 CSV 新建: where a new 数据库 named `name` goes in `folder`, and, once the table engine has
   *  written it there, the page it became. */
  tableFile(folder: Path, name: string) { return this.rpc.call<string>("tableFile", folder, name); }
  adopt(file: string) { return this.rpc.call<Path>("adopt", file); }
  trash(paths: Path[]) { return this.rpc.call<void>("trash", paths); }
  pin(path: Path, on: boolean) { return this.rpc.call<void>("pin", path, on); }
  async assetUrl(doc: Path, src: string): Promise<string> {
    if (/^(https?|data|blob):/.test(src)) return src;
    const key = `${doc}\n${src}`;
    const had = this.urls.get(key);
    if (had) return had;
    const a = await this.rpc.call<{ bytes: Uint8Array; type: string } | null>("asset", doc, src);
    if (!a) throw new Error(`not here: ${src}`);
    const url = URL.createObjectURL(new Blob([a.bytes as BlobPart], { type: a.type }));
    this.urls.set(key, url);
    return url;
  }
  putAsset(doc: Path, name: string, bytes: Uint8Array) { return this.rpc.call<string>("putAsset", doc, name, bytes); }
  search(query: string, limit = 50) { return this.rpc.call<{ path: Path; title: string; snippet: string }[]>("search", query, limit); }
  versions(path: Path) { return this.rpc.call<Version[]>("versions", path); }
  version(path: Path, id: string) { return this.rpc.call<Opened>("version", path, id); }
  restoreVersion(path: Path, id: string) { return this.rpc.call<Opened>("restoreVersion", path, id); }
  listTrash(root: Path) { return this.rpc.call<Trashed[]>("listTrash", root); }
  restore(path: Path) { return this.rpc.call<boolean>("restore", path); }
  purge(path: Path) { return this.rpc.call<void>("purge", path); }
  onChange(cb: (paths: Path[]) => void) { this.changes.add(cb); return () => void this.changes.delete(cb); }
  onSync(cb: (s: SyncState) => void) { this.syncs.add(cb); return () => void this.syncs.delete(cb); }
  onState(cb: (s: WebState) => void) { this.states.add(cb); cb(this.state); return () => void this.states.delete(cb); }
  async table(call: string, args: unknown): Promise<unknown> { return this.rpc.call("table", call, args); }

  sync(): SyncState {
    const s = this.state;
    const signedIn = !!s.user;
    const states = s.opened.filter((o) => s.listed.includes(o.id) || s.fetching.includes(o.id)).map((o) => s.states[o.id]).filter(Boolean) as EngineState[];
    const locked = signedIn && (s.unlock?.state === "asking" || s.unlock?.state === "needs_app") && s.libraries.some((l) => l.enc === "x1" && !s.opened.some((o) => o.id === l.id));
    const attention = states.find((x) => x.state === "attention");
    let status: SyncState["status"] = "idle";
    if (!s.online || states.some((x) => x.state === "offline")) status = "offline";
    else if (locked) status = "locked";
    else if (attention) status = "error";
    else if (s.fetching.length || states.some((x) => x.state === "syncing")) status = "syncing";
    const syncing = states.find((x) => x.state === "syncing") as Extract<EngineState, { state: "syncing" }> | undefined;
    const message = status === "syncing" && syncing?.total ? `${syncing.done} / ${syncing.total}` : status === "error" ? String((attention as any)?.reason ?? "") : undefined;
    return { signedIn, account: s.user ? { email: s.user.email, name: s.user.name } : null, status, message, unsynced: states.filter((x) => x.state === "offline" || x.state === "attention").length };
  }

  // ---- the account

  /** Settings › Sync's pieces, asked of the service by the page; the sync worker asks for the folders. */
  async refreshAccount() {
    if (!this.state.user) return;
    this.post({ t: "account" });
    const sv = this.state.server;
    const [s, d, x, me] = await Promise.allSettled([
      call<{ sessions: Session[] }>("GET", "/v1/sessions", undefined, sv),
      call<{ libraries: Deleted[] }>("GET", "/v1/libraries?deleted=1", undefined, sv),
      call<{ exports: Export[] }>("GET", "/v1/me/export", undefined, sv),
      sv ? Promise.reject() : call<{ sign_ins?: SignIn[] }>("GET", "/v1/me"),
    ]);
    this.set({
      ...(s.status === "fulfilled" ? { devices: s.value.sessions } : {}),
      ...(d.status === "fulfilled" ? { deleted: d.value.libraries } : {}),
      ...(x.status === "fulfilled" ? { export: x.value.exports[0] ?? null } : {}),
      ...(me.status === "fulfilled" ? { signIns: me.value.sign_ins ?? [] } : {}),
    });
  }
  signIn(provider: "google" | "apple") { location.href = `/auth/${provider}?next=%2F`; }
  addSignIn(provider: "google" | "apple") { location.href = `/auth/${provider}?link=1`; }
  emailStart(email: string) { return emailStart(email); }
  async emailVerify(email: string, code: string) { const r = await emailVerify(email, code); if (r.ok) location.href = "/"; return r; }
  /** Automated checks only (staging, a local wrangler dev). */
  async testSignIn(idToken: string) { const ok = await testSignIn(idToken); if (ok) location.href = "/"; return ok; }
  async removeSignIn(provider: string) { const r = await call<{ sign_ins: SignIn[] }>("DELETE", `/v1/me/sign-ins/${provider}`); this.set({ signIns: r.sign_ins }); }
  async revokeDevice(id: string) {
    const mine = this.state.devices.find((d) => d.id === id)?.current;
    if (mine) return this.signOut(false);
    await call("DELETE", `/v1/sessions/${id}`, undefined, this.state.server);
    await this.refreshAccount();
  }
  async startExport(history = false) { await call("POST", "/v1/me/export", { history, tz_offset: -new Date().getTimezoneOffset() }, this.state.server); await this.refreshAccount(); }
  async undelete(id: string) { await call("POST", `/v1/libraries/${id}/undelete`, undefined, this.state.server); await this.refreshAccount(); }
  /** A new cloud folder: made on the service, then opened here. */
  async newCloudFolder(name: string) {
    const made = await call<CloudLibrary>("POST", "/v1/libraries", { name, format: 6 }, this.state.server);
    this.post({ t: "open", library: made.id, made: JSON.stringify(made) });
    return made;
  }
  openCloudFolder(id: string) { this.post({ t: "open", library: id }); }
  closeCloudFolder(id: string) { this.post({ t: "close", id }); }
  renameCloudFolder(id: string, name: string) { const o = this.state.opened.find((x) => x.id === id); if (o) this.post({ t: "rename", id, to: `${o.path.slice(0, o.path.lastIndexOf("/"))}/${name}`, name }); }
  removeCloudFolder(id: string) { return this.request<boolean>("remove", id); }
  history(lib: string, path: string) { return this.request<string>("history", lib, path).then((s) => JSON.parse(s).versions as { sha: string; at: number; device: string }[]); }
  syncNow(id?: string) { this.post({ t: "now", id }); }
  focus() { this.post({ t: "focus" }); void this.rpc.call("rescan").catch(() => {}); if (this.state.user && Date.now() - this.accountAt > 60_000) { this.accountAt = Date.now(); void this.refreshAccount(); } }
  private accountAt = 0;
  exportUnsynced() { this.post({ t: "export_unsynced" }); }

  // ---- end-to-end encryption

  askAgain() { this.post({ t: "keys" }); }
  recover(text: string, password = false) { this.set({ recovering: true, recoverError: null }); this.post({ t: "recover", text, password }); }

  // ---- a server of one's own

  /** Connects this browser to a server of the person's own with its link; the page starts over on it. */
  async connect(link: string) { await this.request<string>("connect", link); location.reload(); }

  // ---- signing out: this browser's copies go first (a shared computer), then the session

  async signOut(everywhere: boolean) {
    if (this.leaving) return;
    this.leaving = true;
    const sv = this.state.server;
    try {
      if (everywhere) await call("DELETE", "/v1/sessions", undefined, sv);
      else if (sv) await call("POST", "/v1/auth/logout", undefined, sv);
    } catch {}
    // The sync worker may be mid-sync on a synchronous request: stopped, not asked.
    this.sync_.terminate(); this.libw.terminate(); this.rpc.fail("signed out");
    await Promise.all([clearCopies(this.state.device), clearKeys()]);
    await this.endSession();
  }
  private async endSession() {
    try { localStorage.removeItem(USER); localStorage.removeItem("quiet.shell"); } catch {}
    if (!this.state.server) await fetch("/auth/sign-out", { method: "POST", headers: { "Quiet-Cleared": "1" }, credentials: "same-origin", redirect: "manual" }).catch(() => {});
    location.href = "/";
  }
  /** The session ended with unsynced files here: sign in again (`signIn`), keep them (`exportUnsynced`), or clear them. */
  clearStale() { this.post({ t: "sign_out" }); }

  // ---- folders only in this browser, and on this computer

  newLocalFolder(name: string) { return this.rpc.call<Path>("newLocalFolder", name); }
  removeLocalFolder(root: Path) { return this.rpc.call<void>("removeLocalFolder", root); }
  /** 添加本机文件夹 (Chrome, Edge on a computer): a folder picked here, kept (its permission asked again next visit with a click). */
  // The contract's names for the two below, only where the browser can (canAddFolder).
  addFolder?: () => Promise<Path | null> = canAddFolder() ? () => this.addDeviceFolder() : undefined;
  forgetFolder?: (root: Path) => Promise<void> = canAddFolder() ? (root) => this.removeDeviceFolder(root) : undefined;
  async addDeviceFolder(): Promise<Path | null> {
    const pick = (window as any).showDirectoryPicker as ((o: object) => Promise<FileSystemDirectoryHandle>) | undefined;
    if (!pick) return null;
    let h: FileSystemDirectoryHandle;
    try { h = await pick({ id: "quiet-folder", mode: "readwrite" }); } catch { return null; }
    const key = await keepFolder(h);
    const root = await this.rpc.call<Path>("mount", h, h.name);
    this.set({ waiting: this.state.waiting.filter((w) => w.key !== key) });
    this.emitChange([]);
    return root;
  }
  /** A kept folder's permission, given again (a click: the browser asks). */
  async grant(name: string) {
    const w = this.state.waiting.find((x) => x.name === name);
    if (!w) return;
    for (const k of await keptFolders()) if (k.key === w.key) {
      if ((await (k.handle as any).requestPermission({ mode: "readwrite" })) !== "granted") return;
      await this.rpc.call("mount", k.handle, k.handle.name);
      this.set({ waiting: this.state.waiting.filter((x) => x.key !== w.key) });
      this.emitChange([]);
    }
  }
  async removeDeviceFolder(root: Path) {
    const name = root.slice(root.lastIndexOf("/") + 1);
    for (const k of await keptFolders()) if (k.handle.name === name) await forgetFolder(k.key);
    this.set({ waiting: this.state.waiting.filter((x) => x.name !== name) });
    await this.rpc.call("unmount", root).catch(() => {});
    this.emitChange([]);
  }
  private async restoreFolders() {
    const waiting: WebState["waiting"] = [];
    for (const k of await keptFolders().catch(() => [])) {
      let p: string = "prompt";
      try { p = await (k.handle as any).queryPermission({ mode: "readwrite" }); } catch {}
      if (p === "granted") await this.rpc.call("mount", k.handle, k.handle.name).catch((e) => console.warn("folder", e));
      else waiting.push({ name: k.handle.name, key: k.key });
    }
    if (waiting.length) this.set({ waiting });
  }

  /** For tests: the library worker's file at `path` in its vfs. */
  debugRead(path: string) { return this.rpc.call<Uint8Array | null>("read", path); }
}

const USER = "quiet.user";
function saveUser(u: User) { try { localStorage.setItem(USER, JSON.stringify({ email: u.email, name: u.name, picture: u.picture ?? null })); } catch {} }
function cachedUser(): User | null { try { const v = JSON.parse(localStorage.getItem(USER) ?? "null"); return v ? { id: "", ...v } : null; } catch { return null; } }

/** This browser's copies (OPFS `quiet/`) go, all but its device id: signed in again it is the same device. */
async function clearCopies(device: { id: string } | null) {
  const keep = "/tmp/quiet-md/device.json";
  for (let i = 0; i < 20; i++) {
    try {
      const root = await navigator.storage.getDirectory();
      let dir: FileSystemDirectoryHandle;
      try { dir = await root.getDirectoryHandle(OPFS_ROOT); } catch { return; }
      await clearExcept(dir, "", keep);
      return;
    } catch { await new Promise((r) => setTimeout(r, 250)); }
  }
  void device;
}
async function clearExcept(dir: FileSystemDirectoryHandle, prefix: string, keep: string) {
  const entries: [string, FileSystemHandle][] = [];
  for await (const e of (dir as any).entries() as AsyncIterable<[string, FileSystemHandle]>) entries.push(e);
  for (const [name, h] of entries) {
    const path = `${prefix}/${name}`;
    if (path === keep) continue;
    if (h.kind === "directory" && keep.startsWith(path + "/")) await clearExcept(h as FileSystemDirectoryHandle, path, keep);
    else await dir.removeEntry(name, { recursive: true });
  }
}
/** This browser's end-to-end keys (IndexedDB `quiet-keys`) go with its copies; a stopped worker may hold it open a moment. */
function clearKeys() {
  return new Promise<void>((ok) => {
    const r = indexedDB.deleteDatabase("quiet-keys");
    r.onsuccess = r.onerror = () => ok();
    r.onblocked = () => setTimeout(ok, 1500);
  });
}
