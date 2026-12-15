// The phone's backend (L9): the contract's `Backend` (@quiet/backend) over Tauri commands, the
// library and cloud sync running natively (src-tauri: fdl_core on the device's files, the session
// in the system's keychain). The views treat it as they treat the browser's (L6's WebBackend):
// the same paths (`/Cloud/<name>`, `<root>#<id>`), the same answers, the same extras the shell
// (L5's ShellBackend) asks for. Pages go both ways as DocxXML; the editing core is the wasm one
// in the WebView, as in the browser, so typing never waits on the native side.
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { Backend, Entry, Opened, Path, Root, SyncState, Version } from "@quiet/backend";

/** An entry as the shell wants it: the contract's plus the manual order and a folder's 正文. */
export interface MobileEntry extends Entry { order?: number; note?: Path | null }
export interface Trashed { path: Path; title: string; icon: string | null; deleted: number; parent: Path | null }

export interface User { id: string; email: string; name: string; picture?: string | null; plan: string }
export type FolderState = { state: "off" } | { state: "synced"; at: number } | { state: "syncing"; phase: string; done: number; total: number; bytes: [number, number] | null }
  | { state: "offline" } | { state: "paused"; done: number; total: number } | { state: "attention"; reason: string; [k: string]: unknown };
export interface CloudFolder { library: string; name: string; dir: string; state: FolderState; encrypted: boolean }
export type Join = { state: "asking"; code?: string } | { state: "digits"; digits: string } | { state: "done" } | { state: "failed"; error: string };

/** The native side's whole account and sync state (`quiet://sync`). */
export interface MobileState {
  user: User | null;
  expired: boolean;
  status: SyncState["status"];
  message: string | null;
  folders: CloudFolder[];
  locked: [string, string][];
  keys: "off" | "ready" | "needs";
  join: Join | null;
  signing_in: boolean;
  sign_in_error: string | null;
  server: string;
}

export interface Account {
  /** fdl_core `api::Space`: the account's bytes (`usage`), and each folder's. */
  space: { usage: { current: number; history: number; quota: number } } & Record<string, unknown> | null;
  sessions: { id: string; device_id?: string; device_name?: string; platform?: string; last_seen?: number; current?: boolean }[];
  me: Record<string, unknown> | null;
  device: string;
}

/** Something from outside: a `quietmd://` link, a home-screen shortcut, text or files shared to Quiet. */
export type Inbox = { kind: "link"; url: string } | { kind: "shortcut"; type: string } | { kind: "shared"; text?: string; files?: string[] };

const enc = new TextEncoder(), dec = new TextDecoder();
type Raw = { docxml: string; gen: number; kind: "xml"; title?: string; markdown?: boolean; docKind?: string };
const opened = (r: Raw): Opened & { title?: string; markdown?: boolean; docKind?: string } => ({ bytes: enc.encode(r.docxml), gen: r.gen, kind: "xml", title: r.title, markdown: r.markdown, docKind: r.docKind });

export class MobileBackend implements Backend {
  readonly host = "mobile" as const;
  state: MobileState = { user: null, expired: false, status: "idle", message: null, folders: [], locked: [], keys: "off", join: null, signing_in: false, sign_in_error: null, server: "" };
  private changes = new Set<(p: Path[]) => void>();
  private syncs = new Set<(s: SyncState) => void>();
  private states = new Set<(s: MobileState) => void>();
  private inboxes = new Set<(m: Inbox) => void>();
  private started: Promise<void>;
  private urls = new Map<string, string>();

  constructor() {
    this.started = (async () => {
      await listen<MobileState>("quiet://sync", (e) => this.set(e.payload));
      await listen<Path[]>("quiet://changed", (e) => this.emitChange(e.payload));
      await listen("quiet://roots", () => this.emitChange([]));
      await listen<Inbox>("quiet://inbox", (e) => { for (const f of this.inboxes) f(e.payload); });
      this.set(await invoke<MobileState>("sync_state"));
      // The app comes forward: sync now; goes to the background: the system is asked for time to finish.
      document.addEventListener("visibilitychange", () => void invoke("focus", { on: document.visibilityState === "visible" }));
      addEventListener("online", () => void invoke("sync_now"));
    })();
  }

  private set(s: MobileState) {
    this.state = s;
    for (const f of this.states) f(s);
    const v = this.sync();
    for (const f of this.syncs) f(v);
  }
  private emitChange(paths: Path[]) { this.urls.clear(); for (const f of this.changes) f(paths); }

  ready() { return this.started; }
  roots() { return invoke<Root[]>("roots"); }
  list(root: Path) { return invoke<MobileEntry[]>("list", { root }); }
  async open(path: Path) { return opened(await invoke<Raw>("open", { path })); }
  async save(path: Path, bytes: Uint8Array, _baseGen: number): Promise<number> {
    const r = await invoke<{ gen: number; merged: string | null }>("save", { path, docxml: dec.decode(bytes) });
    // Changed outside since it was opened (sync, another app): saved merged; the editor takes the merge in.
    if (r.merged) throw { conflict: { bytes: enc.encode(r.merged), gen: r.gen, kind: "xml" } satisfies Opened, saved: true };
    return r.gen;
  }
  close(path: Path) { return invoke<void>("close", { path }); }
  create(folder: Path, title: string, kind: Entry["kind"]) { return invoke<MobileEntry>("create", { folder, title, kind: kind === "file" ? "doc" : kind }); }
  rename(path: Path, title: string) { return invoke<Path>("rename", { path, title }); }
  move(paths: Path[], to: Path, _before?: Path) { return invoke<void>("move_to", { paths, to }); }
  trash(paths: Path[]) { return invoke<void>("trash", { paths }); }
  pin(path: Path, on: boolean) { return invoke<void>("pin", { path, on }); }
  listTrash(root: Path) { return invoke<Trashed[]>("list_trash", { root }); }
  restore(path: Path) { return invoke<boolean>("restore", { path }); }
  purge(path: Path) { return invoke<void>("purge", { path }); }
  async assetUrl(doc: Path, src: string): Promise<string> {
    if (/^(https?|data|blob):/.test(src)) return src;
    const key = `${doc}\n${src}`;
    const had = this.urls.get(key);
    if (had) return had;
    const file = await invoke<string | null>("asset_path", { doc, src });
    if (!file) throw new Error(`not here: ${src}`);
    const url = convertFileSrc(file, "qasset");
    this.urls.set(key, url);
    return url;
  }
  putAsset(doc: Path, name: string, bytes: Uint8Array) { return invoke<string>("put_asset", { doc, name, bytes: Array.from(bytes) }); }
  search(query: string, limit = 50) { return invoke<{ path: Path; title: string; snippet: string }[]>("search", { query, limit }); }
  versions(path: Path) { return invoke<Version[]>("versions", { path }); }
  async version(path: Path, id: string) { return opened(await invoke<Raw>("version", { path, id })); }
  async restoreVersion(path: Path, id: string) { return opened(await invoke<Raw>("restore_version", { path, id })); }
  onChange(cb: (paths: Path[]) => void) { this.changes.add(cb); return () => void this.changes.delete(cb); }
  onSync(cb: (s: SyncState) => void) { this.syncs.add(cb); return () => void this.syncs.delete(cb); }
  onState(cb: (s: MobileState) => void) { this.states.add(cb); cb(this.state); return () => void this.states.delete(cb); }
  onInbox(cb: (m: Inbox) => void) { this.inboxes.add(cb); void invoke<Inbox[]>("take_inbox").then((l) => l.forEach(cb)); return () => void this.inboxes.delete(cb); }
  /** 数据库: the table engine natively on the file (src-tauri library.rs `table`), answered as the web's Worker does. */
  async table(call: string, args: unknown): Promise<unknown> {
    const a = args as { path: string; doc?: string; base?: string; from?: string; to?: string; body?: Uint8Array };
    const query = (["base", "from", "to"] as const).filter((k) => a[k] !== undefined).map((k) => [k, String(a[k])]);
    const r = await invoke<{ status: number; body?: string; count?: number; stamp?: string; error?: string }>("table", { op: call, path: a.path, doc: a.doc ?? null, query, body: Array.from(a.body ?? []) });
    return { ...r, body: r.body === undefined ? undefined : Uint8Array.from(atob(r.body), (c) => c.charCodeAt(0)) };
  }

  sync(): SyncState {
    const s = this.state;
    const n = s.folders.filter((f) => f.state.state === "offline" || f.state.state === "attention").length;
    return { signedIn: !!s.user, account: s.user ? { email: s.user.email, name: s.user.name } : null, status: s.status, message: s.message ?? undefined, unsynced: n };
  }

  // ---- the account (the sign-in page, 设置 › 同步)
  signIn(provider: "google" | "apple") { return invoke<void>("sign_in", { provider }); }
  cancelSignIn() { return invoke<void>("cancel_sign_in"); }
  emailStart(email: string) { return invoke<void>("email_start", { email }); }
  emailVerify(email: string, code: string) { return invoke<void>("email_verify", { email, code }); }
  signOut() { return invoke<void>("sign_out"); }
  syncNow() { return invoke<void>("sync_now"); }
  account() { return invoke<Account>("account"); }
  revokeDevice(device: string) { return invoke<void>("revoke_device", { device }); }
  /** A new top-level folder: a new cloud folder, here once it has synced. */
  // 打开手机上的文件夹 (#740, src-tauri/src/device.rs): Android only.
  addFolder?: () => Promise<Path | null> = /Android/.test(navigator.userAgent) ? () => invoke<string | null>("add_folder") : undefined;
  forgetFolder?: (root: Path) => Promise<void> = /Android/.test(navigator.userAgent) ? (root) => invoke<void>("forget_folder", { root }) : undefined;
  async newRoot(name: string): Promise<Path> { await invoke<string>("new_cloud_folder", { name }); return `/Cloud/${name}`; }
  // ---- end-to-end encryption
  join() { return invoke<void>("e2ee_join"); }
  confirmDigits(yes: boolean) { return invoke<void>("e2ee_confirm", { yes }); }
  cancelJoin() { return invoke<void>("e2ee_cancel"); }
  recover(text: string, password = false) { return invoke<void>("e2ee_recover", { text, password }); }
  // ---- the system
  share(o: { path?: Path; text?: string; title?: string }) { return invoke<void>("share", { path: o.path ?? null, text: o.text ?? null, title: o.title ?? null }); }
  info() { return invoke<{ platform: "ios" | "android" | string; docs: string; version: string }>("info"); }
}
