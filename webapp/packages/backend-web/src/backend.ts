// The browser's `Backend` (webapp/packages/backend/src/index.ts, docs/design/web-stack.md L6):
// the page's side. It starts the two workers (protocol.ts), answers the views from the library
// worker, and keeps what the sync worker says of the account, the folders' sync and end-to-end
// encryption, for the shell and Settings › Sync (`WebState`, `onState`). Signing in is the site's
// (cloud/web `/auth/*`, the session cookie); signing out clears this browser's copies first.
import type { Backend, Backlink, Conflict, Copied, DocInfo, Entry, InfoRow, LocalHistory, Opened, Path, Picture, Root, RootSync, SearchHit, SearchOptions, SiyuanImport, SyncState, TagLine, Trashed, Version } from "@quiet/backend";
import { Rpc } from "./rpc";
import { stateText } from "./words";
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
  /** Whether what is written here is kept in this browser (OPFS, as the sync worker writes it); false: in
   *  memory only, gone with the tab. Unknown (undefined) until the sync worker is ready. */
  persistent?: boolean;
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
  /** 云端空间 as the service last counted it (`GET /v1/me/space`); null till 云端空间 is opened. */
  space: Space | null;
  /** The folder whose space is being let go of (a clearing under way). */
  spaceBusy: string | null;
  /** 待确认的改动: each cloud folder's conflict records here. */
  conflicts: FolderConflicts[];
}

/** fdl_core `api::Amount`. */
export interface Amount { bytes: number; files: number }
/** fdl_core `api::LibrarySpace`: a folder's current files by type and what only older versions hold. */
export interface LibrarySpace {
  id: string; name: string; deleted?: number | null; current: Amount; history: Amount;
  types?: { known?: boolean; documents?: Amount; pictures?: Amount; files?: Amount; tables?: Amount; internal?: Amount; trash?: Amount };
  history_deleted?: Amount; history_internal?: Amount; history_age?: { d7?: number; d30?: number; d90?: number };
  duplicates?: { groups: number; files: number; bytes: number };
}
/** fdl_core `api::Space`. */
export interface Space { usage: Usage & { current: number; history: number; pending?: number }; libraries: LibrarySpace[]; deleted?: LibrarySpace[] }
/** fdl_core `api::SpaceFile`. */
export interface SpaceFile { path: string; size: number; sha?: string | null; time: number; versions: number; history_bytes: number; deleted: boolean; copies: number; group?: string | null }
/** fdl_core `api::ClearHistory`: nothing clears all of it. */
export interface ClearHistory { before?: number; paths?: string[]; deleted?: boolean; internal?: boolean }
/** A cloud folder's records (`conflict::Pending`, the path the page's). */
export interface FolderConflicts { root: string; name: string; key: string; pending: ConflictPending[] }
export interface ConflictPending { record: string; path: string; device: string; time: number; places: number; reverse: boolean; outside: boolean; gone: boolean }

const canAddFolder = () => typeof window !== "undefined" && "showDirectoryPicker" in window && !/Android|iPhone|iPad/.test(navigator.userAgent);

export class WebBackend implements Backend {
  readonly host = "web" as const;
  /** What the sync worker found it can write with (`Backend.persistent`); undefined until it is ready. */
  get persistent(): boolean | undefined { return this.state.persistent; }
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
  state: WebState = { started: false, user: undefined, usage: null, libraries: [], opened: [], listed: [], states: {}, fetching: [], unlock: null, recovering: false, recoverError: null, devices: [], signIns: [], deleted: [], export: null, server: null, device: null, online: typeof navigator === "undefined" ? true : navigator.onLine, stale: null, fatal: null, waiting: [], canAddFolder: canAddFolder(), space: null, spaceBusy: null, conflicts: [] };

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
        if (m.t === "ready") { p.device = j(m.device) ?? null; p.server = j(m.server) ?? null; p.persistent = m.persistent; }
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
      // the service ended the session (signed out elsewhere, the account gone): the page says so (web.rs `sign_out_now`)
      case "forgotten": void this.endSession(true); break;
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
    if (e.ev === "change" || e.ev === "roots") this.conflictsSoon();
    if (e.ev === "change") this.emitChange(e.paths);
    else if (e.ev === "roots") this.emitChange([]);
    else if (e.ev === "warn") console.warn("library:", e.text);
  }
  /** What sync wrote may be a conflict record: looked at once things settle (cloud folders only). */
  private conflictsSoon() {
    if (!this.state.opened.length) return;
    clearTimeout(this.conflictsAt);
    this.conflictsAt = setTimeout(() => void this.refreshConflicts(), 400);
  }
  private conflictsAt: ReturnType<typeof setTimeout> | undefined;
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
  localHistory() { return this.rpc.call<LocalHistory>("localHistory"); }
  setKeepsHistory(on: boolean) { return this.rpc.call<void>("setKeepsHistory", on); }
  setHistoryLimit(n: number) { return this.rpc.call<number>("setHistoryLimit", n); }
  clearLocalHistory() { return this.rpc.call<void>("clearLocalHistory"); }
  importGuides(root?: Path) { return this.rpc.call<Path>("importGuides", root); }
  deleteVersion(path: Path, id: string) { return this.rpc.call<void>("deleteVersion", path, id); }
  convertLosses(path: Path, markdown: boolean) { return this.rpc.call<string[]>("convertLosses", path, markdown); }
  duplicate(path: Path, title: string) { return this.rpc.call<Copied>("duplicate", path, title); }
  saveAsTemplate(path: Path, folderName: string) { return this.rpc.call<Copied>("saveAsTemplate", path, folderName); }
  fromTemplate(template: Path, parent: Path, zh: boolean) { return this.rpc.call<Copied>("fromTemplate", template, parent, zh); }
  templatesFolder(root: Path, make?: string) { return this.rpc.call<Path | null>("templatesFolder", root, make); }
  templates(root: Path) { return this.rpc.call<Path[]>("templates", root); }
  convert(path: Path, markdown: boolean) { return this.rpc.call<{ warnings: string[] }>("convert", path, markdown); }
  /** 从 CSV 新建: where a new 数据库 named `name` goes in `folder`, and, once the table engine has
   *  written it there, the page it became. */
  tableFile(folder: Path, name: string) { return this.rpc.call<string>("tableFile", folder, name); }
  adopt(file: string) { return this.rpc.call<Path>("adopt", file); }
  trash(paths: Path[]) { return this.rpc.call<void>("trash", paths); }
  pin(path: Path, on: boolean) { return this.rpc.call<void>("pin", path, on); }
  setPinOrder(paths: Path[]) { return this.rpc.call<boolean>("setPinOrder", paths); }
  newTableAsset(page: Path) { return this.rpc.call<string>("newTableAsset", page); }
  setReading(path: Path, on: boolean) { return this.rpc.call<void>("setReading", path, on); }
  docInfo(path: Path) { return this.rpc.call<DocInfo>("docInfo", path); }
  setInfoRow(path: Path, row: InfoRow) { return this.rpc.call<void>("setInfoRow", path, row); }
  setRefsHidden(path: Path, hidden: boolean) { return this.rpc.call<void>("setRefsHidden", path, hidden); }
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
  importSiyuan(at: Path, name: string, zip: Uint8Array, labels: Record<string, string>, wrap: string) { return this.rpc.call<SiyuanImport>("importSiyuan", at, name, zip, labels, wrap); }
  writeFile(path: Path, bytes: Uint8Array) { return this.rpc.call<number>("writeFile", path, bytes); }
  putAsset(doc: Path, name: string, bytes: Uint8Array) { return this.rpc.call<string>("putAsset", doc, name, bytes); }
  backlinks(path: Path) { return this.rpc.call<Backlink[]>("backlinks", path); }
  search(query: string, limit = 50, options?: SearchOptions) { return this.rpc.call<SearchHit[]>("search", query, limit, options ?? {}); }
  tagLine(raw: string) { return this.rpc.call<TagLine | null>("tagLine", raw); }
  pickTag(raw: string, tag: string) { return this.rpc.call<string>("pickTag", raw, tag); }
  setFolderPinned(path: Path, on: boolean) { return this.rpc.call<void>("setFolderPinned", path, on); }
  pictures(folder: Path, deep: boolean) { return this.rpc.call<Picture[]>("pictures", folder, deep); }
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
    const roots: Record<string, RootSync> = {};
    const synced: Record<string, { encrypted: boolean }> = {};
    for (const o of s.opened) {
      // up to date: the heading's hover cloud (cloud/ui/sidebar.rs `cloud`)
      const y = s.states[o.id];
      if (y && !s.fetching.includes(o.id) && s.online && y.state === "synced" && !s.conflicts.some((c) => c.key === o.id && c.pending.length))
        synced[o.path] = { encrypted: s.libraries.find((l) => l.id === o.id)?.enc === "x1" };
    }
    for (const o of s.opened) {
      const x = s.states[o.id], pend = s.conflicts.find((c) => c.key === o.id)?.pending.length ?? 0;
      const line = stateText(x, s.fetching.includes(o.id));
      if (s.fetching.includes(o.id)) roots[o.path] = { state: "downloading", line };
      else if (!x) continue;
      else if (x.state === "syncing") roots[o.path] = { state: "syncing", line };
      else if (x.state === "paused") roots[o.path] = { state: "paused", line };
      else if (x.state === "offline" || !s.online) roots[o.path] = { state: "offline", line: stateText({ state: "offline" } as EngineState, false) };
      else if (x.state === "attention") roots[o.path] = { state: "attention", line };
      else if (pend) roots[o.path] = { state: "attention", line: t("{n} 处改动待确认", "{n|one:# edit|other:# edits} to review", { n: pend }) };
    }
    return { signedIn, account: s.user ? { email: s.user.email, name: s.user.name, picture: s.user.picture ?? null } : null, status, message, unsynced: states.filter((x) => x.state === "offline" || x.state === "attention").length, roots, synced,
      pending: s.conflicts.flatMap((c) => c.pending.map((p) => p.path)) };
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
  addSignIn(provider: "google" | "apple" | "email") { location.href = provider === "email" ? "/auth/email?link=1&next=%2F%3Fsettings%3Dsync" : `/auth/${provider}?link=1`; }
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
  // ---- 云端空间 (cloud-space.md): the service counts, the page asks it to let go

  async loadSpace() { const sp = await call<Space>("GET", "/v1/me/space", undefined, this.state.server).catch(() => null); if (sp) this.set({ space: sp, usage: { ...(this.state.usage ?? {}), ...sp.usage } as Usage }); return sp; }
  /** Something let go of (`lib` busy meanwhile): the space as the answer says, then again as the service collects. */
  private async spaceAct(lib: string, method: string, path: string, body?: unknown) {
    this.set({ spaceBusy: lib });
    const r = await call<Space>(method, path, body, this.state.server).catch(() => null);
    if (r && (r as Space).libraries) this.set({ space: r, spaceBusy: null }); else { this.set({ spaceBusy: null }); await this.loadSpace(); }
    for (const wait of [4_000, 15_000, 45_000]) setTimeout(() => void this.loadSpace(), wait);
  }
  clearHistory(lib: string, what: ClearHistory = {}) {
    const all = !what.before && !what.paths?.length && !what.deleted && !what.internal;
    return this.spaceAct(lib, "POST", `/v1/libraries/${lib}/history/clear`, all ? undefined : what);
  }
  async purgeLibrary(lib: string) { this.set({ deleted: this.state.deleted.filter((d) => d.id !== lib) }); await this.spaceAct(lib, "POST", `/v1/libraries/${lib}/purge`); }
  /** 从云端删除 a folder not open here (30 days to bring it back). */
  async removeLibrary(lib: string) { this.set({ libraries: this.state.libraries.filter((l) => l.id !== lib) }); await this.spaceAct(lib, "DELETE", `/v1/libraries/${lib}`); await this.refreshAccount(); this.post({ t: "account" }); }
  /** A folder's files in the cloud, a page of them (`view`: files, history, duplicates). */
  spaceFiles(lib: string, view: "files" | "history" | "duplicates", type: string, sort: string, offset: number, limit: number) {
    return call<{ total: number; items: SpaceFile[] }>("GET", `/v1/libraries/${lib}/space/files?view=${view}&type=${type}&sort=${sort}&offset=${offset}&limit=${limit}`, undefined, this.state.server);
  }

  /** A ready export's one-time link: the browser downloads the zip, named by the day it was made here. */
  async downloadExport(id: string) {
    const x = await call<Export & { url?: string; created?: number }>("GET", `/v1/me/export/${id}`, undefined, this.state.server).catch(() => null);
    if (x?.url) { const d = new Date(x.created ?? Date.now()); location.href = `${x.url}?day=${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
    void this.refreshAccount();
  }
  /** 注销账号: the site's own form (it wants a recent sign-in and asks again otherwise), which signs out and clears this browser. */
  deleteAccount() {
    const email = this.state.user?.email;
    if (!email) return;
    const f = document.createElement("form");
    f.method = "post"; f.action = "/settings/account/delete";
    const i = document.createElement("input");
    i.type = "hidden"; i.name = "confirm"; i.value = email;
    f.append(i); document.body.append(f); f.submit();
  }

  // ---- 待确认的改动 (cloud-sync.md §0.1): the records sync left, settled here

  async refreshConflicts() { const c = await this.rpc.call<FolderConflicts[]>("conflicts").catch(() => null); if (c && JSON.stringify(c) !== JSON.stringify(this.state.conflicts)) this.set({ conflicts: c }); return c ?? []; }
  /** A document's records, for the bars over it. */
  conflictsOf(path: Path) { return this.rpc.call<unknown[]>("conflictsOf", path); }
  /** A pick on a record: applied to the file, the record gone; then a sync. */
  async settle(record: string, pick: "mine" | "theirs" | "both") {
    await this.rpc.call("settle", record, pick);
    const lib = this.state.conflicts.find((f) => f.pending.some((p) => p.record === record))?.key;
    await this.refreshConflicts();
    this.syncNow(lib);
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
  private async endSession(elsewhere = false) {
    try { localStorage.removeItem(USER); localStorage.removeItem("quiet.shell"); } catch {}
    if (!this.state.server) await fetch("/auth/sign-out", { method: "POST", headers: { "Quiet-Cleared": "1" }, credentials: "same-origin", redirect: "manual" }).catch(() => {});
    location.href = elsewhere ? "/?signed-out=elsewhere" : "/";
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
