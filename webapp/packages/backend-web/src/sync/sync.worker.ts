// The sync worker (docs/design/cloud-sync.md §12): web/sync-worker.js, the GPUI client's, as a
// typed module for the new web client. Its engine is crates/web-sync (QuietSync), unchanged; what
// changed is who it talks to. The files go to the library worker over the port `hello` brings (it
// is what the GPUI page was: it sends the library's writes as `edits`, each with the generation of
// the file it was made on, and acks what comes); everything else (the account, the states, E2EE,
// answers to requests) goes to the page. See ../protocol.ts.
//
// As before: the engine blocks on synchronous XHR to the page's origin (the session cookie goes
// along) or a server of the person's own (a bearer token); each file it changes is written to OPFS
// (`quiet/<path>`), read back at start; a first download comes in steps of about three seconds,
// the smallest libraries first, the next batches fetched ahead six at a time; a library syncs 1.5 s
// after edits stop (at most 30 s after the first), when its live feed says the head moved (polled
// every 60 s while the feed is down), when the tab comes forward or the network comes back, hourly,
// and after a failure when the engine says. Big files (pictures, attachments, ≥ 32 KB) stay in
// OPFS and are read when the engine asks (quietRead). This browser's E2EE keys live in IndexedDB,
// each sealed with an unexportable WebCrypto key (quietKeep).
/// <reference lib="webworker" />
import init, { QuietSync, seed, seed_backed, seed_dir, evict, keychain_seed } from "#sync";
import { fetchAll } from "../ahead";
import type { FromLib, OpenedLib, PageToSync, SyncToPage, ToLib, WireFile } from "../protocol";
import { OPFS_ROOT, deviceName } from "../protocol";

declare const self: DedicatedWorkerGlobalScope & { quietRead?: (p: string) => Uint8Array | null; quietKeep?: (a: string, v: string | null) => void };

const AHEAD = 6, AHEAD_BYTES = 8 << 20, STALL = 30_000;
const STEP = 3000, QUIET = 1500, MOST = 30_000, POLL = 60_000, FULL = 3_600_000, PING = 45_000, MAX_BACKOFF = 300_000;
/** This tab's mark beside the browser's id: its commits reach the browser's other tabs too. */
const TAB = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");
const BIG = 32 * 1024;

interface Lib { first: number; last: number; timer: number; retry: number; ws: WebSocket | null; backoff: number; closing: boolean }
interface Account { user?: unknown; usage: unknown; libraries: { id: string; bytes?: number; [k: string]: unknown }[] }

// The engine's binding, typed loosely: its calls answer JSON strings.
let w: any = null;
let opfs: FileSystemDirectoryHandle | null = null;
let lib: MessagePort | null = null;
let ready = false, signedOut = false, stale = false, stepping = false;
let account: Account | null = null;
const libs = new Map<string, Lib>();
const queue: string[] = [];
const fetching = new Set<string>();
let chain: Promise<unknown> = Promise.resolve();
const kept = new Map<string, File>();
const keepable = (path: string, len: number) => len >= BIG && (path.startsWith("/Cloud/") || path.startsWith("/Local/"));

self.quietRead = (path) => {
  const f = kept.get(path);
  if (!f) return null;
  try { return new Uint8Array(new FileReaderSync().readAsArrayBuffer(f)); }
  catch (e) { console.warn("opfs read", path, e); return null; }
};

// ---- This browser's end-to-end keys (cloud-e2ee.md §6.5).

const KEYS_DB = "quiet-keys";
let keysDb: IDBDatabase | null = null, wrapKey: CryptoKey | null = null, keeping: Promise<unknown> = Promise.resolve();
const idbReq = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const keysStore = (name: string, mode: IDBTransactionMode) => keysDb!.transaction(name, mode).objectStore(name);
const enc = (s: string) => new TextEncoder().encode(s);

async function loadKeys() {
  try {
    const open = indexedDB.open(KEYS_DB, 1);
    open.onupgradeneeded = () => { open.result.createObjectStore("wrap"); open.result.createObjectStore("keys"); };
    keysDb = await idbReq(open);
    wrapKey = (await idbReq(keysStore("wrap", "readonly").get("k"))) as CryptoKey | null;
    if (!wrapKey) {
      wrapKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
      await idbReq(keysStore("wrap", "readwrite").put(wrapKey, "k"));
    }
    for (const account of (await idbReq(keysStore("keys", "readonly").getAllKeys())) as string[]) {
      const v = (await idbReq(keysStore("keys", "readonly").get(account))) as { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };
      try {
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: v.iv, additionalData: enc(account) }, wrapKey, v.data);
        keychain_seed(account, new TextDecoder().decode(plain));
      } catch (e) { console.warn("a kept key doesn't open", account, e); }
    }
  } catch (e) { console.warn("no IndexedDB: this browser's keys last until the tab closes", e); keysDb = null; }
}

self.quietKeep = (account, value) => {
  if (!keysDb) return;
  keeping = keeping.then(async () => {
    if (value == null) return idbReq(keysStore("keys", "readwrite").delete(account));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc(account) }, wrapKey!, enc(value));
    return idbReq(keysStore("keys", "readwrite").put({ iv, data }, account));
  }).catch((e) => console.warn("keeping a key", e));
};

/** One thing at a time: wasm calls block, OPFS writes wait their turn. */
const later = (f: () => unknown) => (chain = chain.then(f).catch((e) => console.error(e)));

self.onmessage = (e: MessageEvent<PageToSync>) => later(() => handle(e.data));
self.addEventListener("online", () => later(() => syncAll()));

const toPage = (m: SyncToPage, transfer: Transferable[] = []) => self.postMessage(m, transfer);
const toLib = (m: ToLib, transfer: Transferable[] = []) => lib?.postMessage(m, transfer);

// ---- OPFS: a file per file, at the same path.

async function folderOf(path: string, create: boolean): Promise<[FileSystemDirectoryHandle, string]> {
  let d = opfs!;
  const parts = path.split("/").filter(Boolean);
  const name = parts.pop()!;
  for (const p of parts) d = await d.getDirectoryHandle(p, { create });
  return [d, name];
}

async function loadAll(dir: FileSystemDirectoryHandle = opfs!, prefix = ""): Promise<number> {
  let n = 0;
  for await (const [name, h] of (dir as any).entries() as AsyncIterable<[string, FileSystemHandle]>) {
    const path = `${prefix}/${name}`;
    if (h.kind === "directory") { seed_dir(path); n += await loadAll(h as FileSystemDirectoryHandle, path); continue; }
    const f = await (h as FileSystemFileHandle).getFile();
    if (keepable(path, f.size)) { kept.set(path, f); seed_backed(path, f.size, f.lastModified); }
    else seed(path, new Uint8Array(await f.arrayBuffer()), f.lastModified);
    n++;
  }
  return n;
}

/** A file written and taken away the way every file here is written (`writeFile`): throws where this
 *  browser can't keep one, the folders then kept in memory only (`ready`'s `persistent` false). */
async function probe(dir: FileSystemDirectoryHandle) {
  const name = ".write-probe";
  const h = await (await dir.getFileHandle(name, { create: true }) as any).createSyncAccessHandle();
  try { h.write(new Uint8Array([1]), { at: 0 }); h.flush(); } finally { h.close(); }
  await dir.removeEntry(name);
}

async function writeFile(path: string, bytes: Uint8Array) {
  const [d, name] = await folderOf(path, true);
  const f = await d.getFileHandle(name, { create: true });
  const h = await (f as any).createSyncAccessHandle();
  try { h.truncate(0); h.write(bytes, { at: 0 }); h.flush(); } finally { h.close(); }
  return f.getFile();
}

function written(path: string, file: File, len: number) {
  if (keepable(path, len)) { kept.set(path, file); if (!evict(path, len)) kept.delete(path); }
  else kept.delete(path);
}

function unkept(path: string) { for (const k of [...kept.keys()]) if (k === path || k.startsWith(path + "/")) kept.delete(k); }

async function removePath(path: string) {
  try { const [d, name] = await folderOf(path, false); await d.removeEntry(name, { recursive: true }); }
  catch (e: any) { if (e.name !== "NotFoundError" && e.name !== "TypeMismatchError") throw e; }
}

async function flush() {
  const t = w.take(!!opfs) as { persist: WireFile[]; page: WireFile[] };
  if (opfs) for (const f of t.persist) {
    try {
      if (f.dir) await folderOf(f.path + "/x", true);
      else if (f.bytes) written(f.path, await writeFile(f.path, f.bytes), f.bytes.length);
      else { await removePath(f.path); unkept(f.path); }
    } catch (e) { console.warn("opfs", f.path, e); }
  }
  if (ready && t.page.length) sendFiles(t.page);
}

function sendFiles(files: WireFile[]) {
  for (let i = 0; i < files.length; i += 200) {
    const batch = files.slice(i, i + 200);
    toLib({ t: "files", files: batch }, batch.filter((f) => f.bytes).map((f) => f.bytes!.buffer as ArrayBuffer));
  }
}

const folders = (): ToLib => ({ t: "folders", opened: JSON.parse(w.opened()) as OpenedLib[], listed: JSON.parse(w.listed()) as string[], signedIn: signedOut ? false : account ? true : null, loaded: ready });

function status(extra: Partial<Extract<SyncToPage, { t: "status" }>> = {}) {
  toLib(folders());
  toPage({ t: "status", states: w.states(), opened: w.opened(), listed: w.listed(), ...(account ? { user: JSON.stringify(account.user), usage: JSON.stringify(account.usage), libraries: JSON.stringify(account.libraries) } : {}), ...extra });
}

// ---- Messages.

async function handle(m: PageToSync) {
  switch (m.t) {
    case "hello":
      lib = m.lib;
      lib.onmessage = (e: MessageEvent<FromLib>) => later(() => fromLib(e.data));
      return start(m.library, m.wasm);
    case "now": for (const id of ids(m.id)) await sync(id, false); return;
    case "online": return syncAll();
    case "focus": await syncAll(); if (unlock?.state === "error") await checkKeys(); return refreshAccount();
    case "account": return refreshAccount();
    case "keys": clearTimeout(askTimer); return checkKeys();
    case "recover": {
      if (signedOut || !account) return toPage({ t: "recovered", error: "sign in" });
      clearTimeout(askTimer);
      const k = JSON.parse(w.recover(m.text, !!m.password));
      toPage({ t: "recovered", error: k.error ? k.error.message : null });
      return k.error ? checkKeys() : onKeys(k);
    }
    case "open": return openLibrary(m.library, m.made ? JSON.parse(m.made) : null);
    case "close": {
      const s = libs.get(m.id); if (s) { stopLive(s); clearTimeout(s.timer); clearTimeout(s.retry); libs.delete(m.id); }
      unqueue(m.id);
      w.close(m.id); await flush(); return status();
    }
    case "sign_out": return forget();
    case "export_unsynced": {
      const url = URL.createObjectURL(new Blob([w.unsynced_zip()], { type: "application/zip" }));
      const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return toPage({ t: "download", url, name: `Quiet — not uploaded ${day}.zip` });
    }
    case "req": return request(m);
    case "rename": {
      const r = JSON.parse(w.rename(m.id, m.to, m.name));
      if (r.error) { console.warn("rename", m.id, r.error.message); return; }
      await moveKept(r.from, r.to);
      toLib({ t: "renamed", id: m.id, from: r.from, to: r.to });
      toPage({ t: "renamed", id: m.id, from: r.from, to: r.to });
      return status();
    }
  }
}

async function fromLib(m: FromLib) {
  if (m.t === "ack") return w.ack(m.gen);
  w.apply(m.files);
  await flush();
  const touched = new Set<string>();
  const opened = JSON.parse(w.opened()) as OpenedLib[];
  for (const f of m.files) for (const o of opened) if (f.path.startsWith(o.path + "/")) touched.add(o.id);
  for (const id of touched) edited(id);
}

async function moveKept(from: string, to: string) {
  if (!opfs || from === to) return;
  for (const [k, f] of [...kept]) if (k.startsWith(from + "/")) kept.set(to + k.slice(from.length), f);
  for (const d of w.dirs_under(to) as string[]) { try { await folderOf(d + "/x", true); } catch (e) { console.warn("opfs", d, e); } }
  for (const p of w.files_under(to) as string[]) {
    const bytes = w.file(p) as Uint8Array | null;
    if (!bytes) continue;
    try { written(p, await writeFile(p, bytes), bytes.length); } catch (e) { console.warn("opfs", p, e); }
  }
  await removePath(from);
  for (const k of [...kept.keys()]) if (k === from || k.startsWith(from + "/")) kept.delete(k);
}

async function followNames() {
  if (!account) return;
  for (const m of JSON.parse(w.follow_names(JSON.stringify(account.libraries))) as { id: string; from: string; to: string }[]) {
    await moveKept(m.from, m.to);
    if (ready) { toLib({ t: "renamed", ...m }); toPage({ t: "renamed", ...m }); }
  }
}

const ids = (id?: string) => (id ? [id] : [...libs.keys()]);
async function syncAll() { for (const id of libs.keys()) await sync(id, false); }

async function forget() {
  clearTimeout(askTimer);
  for (const s of libs.values()) { stopLive(s); clearTimeout(s.timer); clearTimeout(s.retry); }
  libs.clear();
  queue.length = 0;
  w.forget_all();
  w.take(false);
  kept.clear();
  if (opfs) { try { await clearExcept(opfs, "", w.device_file); } catch (e) { console.warn("opfs clear", e); } }
  await keeping;
  if (keysDb) { keysDb.close(); keysDb = null; }
  try { await idbReq(indexedDB.deleteDatabase(KEYS_DB)); } catch (e) { console.warn("keys clear", e); }
  return toPage({ t: "forgotten" });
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

async function expired() {
  signedOut = true;
  if (stale) return;
  for (const s of libs.values()) { stopLive(s); clearTimeout(s.timer); clearTimeout(s.retry); }
  if (!w.had_account) { toLib(folders()); return toPage({ t: "signed_out" }); }
  stale = true;
  const left = JSON.parse(w.unsynced()) as string[];
  if (!left.length) return forget();
  toPage({ t: "signed_out" });
  toPage({ t: "stale", files: left });
}

async function request(m: Extract<PageToSync, { t: "req" }>) {
  const reply = (ok: boolean, value?: unknown, error?: string) => toPage({ t: "res", id: m.id, ok, value, error }, value instanceof Uint8Array ? [value.buffer as ArrayBuffer] : []);
  try {
    const [a, b, c] = m.args as string[];
    let value: unknown;
    if (m.op === "history") { value = w.history(a, b); const v = JSON.parse(value as string); if (v.error) throw new Error(v.error.message); }
    else if (m.op === "version") value = w.version(a, b);
    else if (m.op === "version_at") value = w.version_at(a, b, c);
    else if (m.op === "connect") {
      const r = JSON.parse(w.connect(a)); if (r.error) throw new Error(JSON.stringify(r.error));
      await flush(); value = r.base;
    } else if (m.op === "remove") {
      const r = JSON.parse(w.remove(a)); if (r.error) throw new Error(r.error.message);
      const s = libs.get(a!); if (s) { stopLive(s); libs.delete(a!); }
      unqueue(a!);
      await flush(); await refreshAccount(); status(); value = true;
    } else throw new Error(`no such request ${m.op}`);
    reply(true, value);
  } catch (e: any) { reply(false, undefined, String(e?.message ?? e)); }
}

// ---- Start.

async function start(requested: string | null, wasm?: string) {
  await init(wasm ? { module_or_path: wasm } : undefined);
  let n = 0;
  try {
    const root = await navigator.storage.getDirectory();
    opfs = await root.getDirectoryHandle(OPFS_ROOT, { create: true });
    // The folder alone isn't enough: every write here takes a sync access handle (`writeFile`), which
    // some engines refuse (private windows, Playwright's WebKit) where the directory still opens.
    await probe(opfs);
    navigator.storage.persist?.().catch(() => {});
    n = await loadAll();
  } catch (e) { console.warn("no OPFS: folders are kept in memory only", e); opfs = null; }
  await loadKeys();
  w = new QuietSync(location.origin, deviceName(), TAB);
  w.tidy();
  if (n) openWindow(true);
  const b = JSON.parse(w.boot());
  if (b.error) {
    if (b.error.kind === "auth") signedOut = true;
    else if (b.error.kind !== "offline") return toPage({ t: "fatal", message: `Your folders couldn't be loaded: ${b.error.message}` });
  } else { account = { user: b.user, usage: b.usage, libraries: b.libraries }; await followNames(); }
  const opened = JSON.parse(w.opened()) as OpenedLib[];
  const want = account ? (requested ? account.libraries.filter((l) => l.id === requested) : opened.length ? [] : account.libraries) : [];
  const fresh: OpenedLib[] = [];
  for (const l of want) {
    if (opened.some((o) => o.id === l.id)) continue;
    const r = JSON.parse(w.open(JSON.stringify(l)));
    if (r.opened) fresh.push(r.opened);
  }
  await flush();
  if (fresh.length) toPage({ t: "fetching", ids: fresh.map((o) => o.id) });
  if (!ready) openWindow(false);
  else status(signedOut ? { signed_out: true } : {});
  if (signedOut) return expired();
  for (const o of fresh) fetching.add(o.id);
  for (const o of JSON.parse(w.opened()) as OpenedLib[]) { live(o.id, lib_(o.id)); enqueue(o.id); }
  later(checkKeys);
  self.setInterval(() => later(syncAll), FULL);
}

function openWindow(early: boolean) {
  const device = { id: w.device_id as string, name: w.device_name as string };
  // The device first: the library worker names this browser with it before any folder opens.
  toLib({ ...folders(), device } as ToLib);
  sendFiles(w.all(!!opfs));
  toPage({ t: "ready", early, signed_out: signedOut, user: account ? JSON.stringify(account.user) : null, usage: account ? JSON.stringify(account.usage) : null, libraries: account ? JSON.stringify(account.libraries) : null, opened: w.opened(), listed: w.listed(), states: w.states(), device: JSON.stringify(device), server: server(), persistent: !!opfs });
  ready = true;
  // the files kept here are all with the library now: it may decide what is missing (the guides on a first visit)
  toLib(folders());
}

const server = () => (w.own ? JSON.stringify({ base: w.base, token: w.token ?? "" }) : null);

async function openLibrary(id: string, made: Account["libraries"][number] | null) {
  if (made && account && !account.libraries.some((x) => x.id === made.id)) account.libraries.push(made);
  const l = account?.libraries.find((x) => x.id === id);
  if (!l) return;
  const r = JSON.parse(w.open(JSON.stringify(l)));
  if (!r.opened) return;
  fetching.add(l.id); toPage({ t: "fetching", ids: [l.id] });
  status();
  live(l.id, lib_(l.id));
  enqueue(l.id);
}

async function refreshAccount() {
  if (!w) return;
  const a = JSON.parse(w.account());
  if (a.error) { if (a.error.kind === "auth") await expired(); return; }
  account = { ...(account ?? {}), usage: a.usage, libraries: a.libraries };
  await followNames();
  status();
}

// ---- Let in to the account's encrypted folders (cloud-e2ee.md §6.3).

const ASK = 2000, ASK_AGAIN = 15_000;
let unlock: any = null, askTimer = 0;

async function checkKeys() { if (!signedOut && account) onKeys(JSON.parse(w.keys())); }
async function askStep() { if (!signedOut && account) onKeys(JSON.parse(w.ask_step())); }

function onKeys(k: any) {
  clearTimeout(askTimer);
  const was = unlock?.state;
  unlock = k.error ? { state: "error", kind: k.error.kind, message: k.error.message } : k;
  toPage({ t: "e2ee", unlock: JSON.stringify(unlock) });
  if (k.error) { if (k.error.kind === "auth") return later(expired); askTimer = self.setTimeout(() => later(checkKeys), ASK_AGAIN); return; }
  if (k.state === "asking") askTimer = self.setTimeout(() => later(askStep), ASK);
  if (k.state === "needs_app") askTimer = self.setTimeout(() => later(checkKeys), ASK_AGAIN);
  if (k.state === "ready" && was && was !== "ready") later(letIn);
}

async function letIn() {
  await refreshAccount();
  for (const o of JSON.parse(w.open_waiting(JSON.stringify(account?.libraries ?? []))) as OpenedLib[]) { fetching.add(o.id); toPage({ t: "fetching", ids: [o.id] }); live(o.id, lib_(o.id)); enqueue(o.id); }
  status();
  await syncAll();
}

// ---- When to sync.

function lib_(id: string): Lib {
  let s = libs.get(id);
  if (!s) libs.set(id, (s = { first: 0, last: 0, timer: 0, retry: 0, ws: null, backoff: 1000, closing: false }));
  return s;
}

function edited(id: string) {
  const s = lib_(id), now = Date.now();
  if (!s.first) s.first = now;
  s.last = now;
  clearTimeout(s.timer);
  s.timer = self.setTimeout(() => later(() => sync(id, true)), Math.max(0, Math.min(s.last + QUIET, s.first + MOST) - now));
}

async function sync(id: string, edit: boolean) {
  if (signedOut || !w) return;
  const s = lib_(id);
  clearTimeout(s.timer); clearTimeout(s.retry);
  s.first = s.last = 0;
  if (!edit) await ahead(id);
  const r = JSON.parse(w.sync(id, edit, STEP, (state: string) => toPage({ t: "state", id, state })));
  await flush();
  if (fetching.delete(id)) toPage({ t: "fetched", id });
  if (r.signed_out) return expired();
  if (unlock?.state === "ready" && !w.has_keys) { unlock = null; later(checkKeys); }
  if (r.more) enqueue(id);
  if (r.retry_in != null) s.retry = self.setTimeout(() => later(() => sync(id, false)), Math.max(1000, r.retry_in));
  status();
  return r;
}

async function ahead(id: string) {
  let plan: { url: string; headers: [string, string][]; groups?: string[][] };
  try { plan = JSON.parse(w.ahead(id, AHEAD_BYTES)); } catch { return; }
  if (!plan.groups?.length) return;
  const q = plan.groups.slice();
  const one = async () => {
    for (let g; (g = q.shift()); ) {
      try {
        const body = await fetchAll(plan.url, { method: "POST", headers: plan.headers, body: JSON.stringify({ shas: g }) }, STALL);
        if (!body || w.take_ahead(body) < 0) return;
      } catch { return; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AHEAD, q.length) }, one));
}

const size = (id: string) => account?.libraries.find((l) => l.id === id)?.bytes ?? 0;

function enqueue(id: string) {
  if (!queue.includes(id)) { queue.push(id); queue.sort((a, b) => size(a) - size(b)); }
  if (stepping) return;
  stepping = true;
  later(async () => {
    stepping = false;
    const next = queue.shift();
    if (next && libs.has(next)) await sync(next, false);
    if (queue.length) enqueue(queue[0]!);
  });
}

function unqueue(id: string) { const i = queue.indexOf(id); if (i >= 0) queue.splice(i, 1); fetching.delete(id); }

// ---- Other devices: the live feed.

function live(id: string, s: Lib) {
  if (s.ws || !libs.has(id) || signedOut) return;
  const url = `${(w.base as string).replace(/^http/, "ws")}/v1/libraries/${id}/live?protocol=${w.protocol}&device=${encodeURIComponent(`${w.device_id}-${TAB}`)}`;
  const token = w.token as string | undefined;
  const ws = token ? new WebSocket(url, ["quiet", `bearer.${token}`]) : new WebSocket(url);
  s.ws = ws;
  let ping = 0, opened = false;
  ws.onopen = () => { opened = true; s.backoff = 1000; ping = self.setInterval(() => { try { ws.send(JSON.stringify({ type: "ping" })); } catch {} }, PING); };
  ws.onmessage = (e) => { try { if (JSON.parse(e.data).type === "head") later(() => sync(id, false)); } catch {} };
  ws.onclose = (e) => {
    clearInterval(ping);
    if (s.ws !== ws) return;
    s.ws = null;
    if (!libs.has(id) || s.closing) return;
    if (e.code === 4401 || !opened) later(refreshAccount);
    const poll = self.setInterval(() => later(() => (signedOut ? clearInterval(poll) : sync(id, false))), POLL);
    self.setTimeout(() => { clearInterval(poll); live(id, s); }, s.backoff);
    s.backoff = Math.min(s.backoff * 2, MAX_BACKOFF);
  };
}

function stopLive(s: Lib) { s.closing = true; if (s.ws) { const ws = s.ws; s.ws = null; ws.close(); } }
