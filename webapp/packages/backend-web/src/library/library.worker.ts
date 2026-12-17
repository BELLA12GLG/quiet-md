// The library worker (docs/design/web-stack.md L6): L1's `Library` (fdl_core's Store on its
// in-memory vfs) for every folder this browser shows, and what the GPUI page did for the sync
// worker (src/cloud/web.rs, cloud-sync.md §12.3), in TypeScript:
//
// - what the library writes (the vfs journal, taken after every call) goes to the sync worker as
//   `edits`, each with the generation of the file it was made on; a picture moved before it was
//   read goes as `{path, from}` (the sync worker copies its own);
// - what the sync worker wrote comes as `files` with its generation, put in unnoted, acked; the
//   pages it touched are told to the page (`change`);
// - pictures stay in OPFS (`lazy`), read on demand (`quietRead`, from the File kept for each);
// - the folders: cloud libraries as the sync worker opens and lists them, `/Local/<name>` (only in
//   this browser, kept in OPFS by the sync worker, never synced: the guides on a first visit
//   signed out), `/Device/<name>` (a folder on this computer, File System Access, written back).
/// <reference lib="webworker" />
import { Library, loadLibrary } from "@quiet/core/library";
import * as LibWasm from "@quiet/core/library";
import { answerTable, type RawTableCall } from "@quiet/table/worker";
import type { LibEntry, SiyuanLabels } from "@quiet/core/library";
import type { Call, FromLib, LibEvent, OpenedLib, Reply, ToLib, WireFile } from "../protocol";
import { CLOUD, DATA, DEVICE, LOCAL, OPFS_ROOT, deviceName } from "../protocol";
import { basename, dirname, isPicture, mime, normalize, pathOf, split } from "./paths";
import type { Entry, Root } from "@quiet/backend";

declare const self: DedicatedWorkerGlobalScope & { quietRead?: (key: string) => Uint8Array | null; quietReadHead?: (key: string, n: number) => Uint8Array | null };

interface Folder { path: string; name: string; kind: Root["kind"]; key: string; lib: Library | null; seen: Map<string, number> }
interface Device { handle: FileSystemDirectoryHandle; stamps: Map<string, string> }

const SKIP = new Set([".git", "node_modules", ".DS_Store", "target", ".Trash"]);
let sync: MessagePort | null = null;
let guidesUrl: string | null = null;
let lang = "en";
let device: { id: string; name: string } | null = null;
/** The sync worker has sent every file kept in this browser: before, a folder missing here may just not be read yet (a refresh seeded the guides again over a renamed page). */
let loaded = false;
let opened: OpenedLib[] = [], listed: string[] = [], signedIn: boolean | null = null;
const vers = new Map<string, number>();
const folders = new Map<string, Folder>();
const devices = new Map<string, Device>();
/** Pictures left in OPFS: path → its File there (`quietRead`). */
const kept = new Map<string, File>();
let chain: Promise<unknown> = Promise.resolve();
let started!: () => void;
const ready = new Promise<void>((ok) => (started = ok));
let seeding = false;

const later = <T>(f: () => T | Promise<T>): Promise<T> => { const p = chain.then(f); chain = p.catch(() => {}); return p; };
const emit = (e: LibEvent) => self.postMessage(e);

self.quietRead = (key) => {
  const f = kept.get(key);
  if (!f) return null;
  try { return new Uint8Array(new FileReaderSync().readAsArrayBuffer(f)); } catch (e) { console.warn("opfs read", key, e); return null; }
};
// A picture's header (瀑布流's sizes, `Library.pictures`): its first `n` bytes, not the whole file.
self.quietReadHead = (key, n) => {
  const f = kept.get(key);
  if (!f) return null;
  try { return new Uint8Array(new FileReaderSync().readAsArrayBuffer(f.slice(0, n))); } catch (e) { console.warn("opfs read", key, e); return null; }
};

// ---- the in-memory file system

function isDir(p: string): boolean {
  if (p === "/") return true;
  return Library.readDir(dirname(p)).includes(basename(p) + "/");
}
function filesUnder(dir: string, out: string[] = []): string[] {
  for (const n of Library.readDir(dir)) { const p = `${dir}/${n.replace(/\/$/, "")}`; if (n.endsWith("/")) filesUnder(p, out); else out.push(p); }
  return out;
}
/** A folder made without it being a change (an empty one the sync worker has). */
function seedDir(dir: string) { Library.seed(`${dir}/.quiet-dir`, new Uint8Array()); Library.remove(`${dir}/.quiet-dir`); }

/** `f` changes the vfs as it is elsewhere already: what the library wrote before goes out first, what `f` writes doesn't. */
function quietly<T>(f: () => T): T { pump(); try { return f(); } finally { Library.journal(); } }

async function opfsFile(path: string): Promise<File | null> {
  try {
    let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(OPFS_ROOT);
    const parts = path.split("/").filter(Boolean), name = parts.pop()!;
    for (const p of parts) d = await d.getDirectoryHandle(p);
    return await (await d.getFileHandle(name)).getFile();
  } catch { return null; }
}

// ---- from the sync worker

async function fromSync(m: ToLib) {
  if (m.t === "folders") {
    if (m.device && !device) {
      device = m.device;
      // fdl_core `meta::device()`: this browser as the sync worker knows it, before any folder opens.
      Library.seed(`${DATA}/device.json`, new TextEncoder().encode(JSON.stringify({ id: device.id, name: device.name, platform: "web" })));
    }
    opened = m.opened; listed = m.listed; signedIn = m.signedIn; loaded ||= !!m.loaded;
    refreshFolders();
    started();
    return guides();
  }
  if (m.t === "renamed") {
    quietly(() => {
      for (const p of filesUnder(m.from)) { const b = Library.read(p); const to = m.to + p.slice(m.from.length); if (b) Library.seed(to, b); else { const k = Library.backingKey(p); const f = k && kept.get(k); if (f) Library.seedBacked(to, f.size, f.lastModified); } }
      Library.remove(m.from);
    });
    for (const [p, g] of [...vers]) if (p.startsWith(m.from + "/")) { vers.delete(p); vers.set(m.to + p.slice(m.from.length), g); }
    for (const [k, f] of [...kept]) if (k.startsWith(m.from + "/")) kept.set(m.to + k.slice(m.from.length), f);
    const f = folders.get(m.from);
    if (f) { f.lib?.dispose(); folders.delete(m.from); }
    refreshFolders();
    return emit({ ev: "roots" });
  }
  // files
  let top = 0;
  const lazy: WireFile[] = [];
  const touched = new Set<string>();
  // What sync is about to write over, kept as a version first (the desktop's `objects::before_sync`):
  // every change taken in, not only clashes; the library writes the version (`pump` sends it on).
  for (const f of m.files) if (f.bytes && !f.dir && !f.lazy) keepReplaced(f.path, f.bytes);
  quietly(() => {
    for (const f of m.files) {
      top = Math.max(top, f.gen);
      vers.set(f.path, f.gen);
      touched.add(f.path);
      if (f.dir) seedDir(f.path);
      else if (f.lazy) lazy.push(f);
      else if (f.bytes) { kept.delete(f.path); Library.seed(f.path, f.bytes); }
      else { Library.remove(f.path); kept.delete(f.path); }
    }
  });
  for (const f of lazy) {
    const file = await opfsFile(f.path);
    if (file) { kept.set(f.path, file); quietly(() => Library.seedBacked(f.path, file.size, file.lastModified)); }
  }
  if (top > 0) toSync({ t: "ack", gen: top });
  changed(touched);
}

const toSync = (m: FromLib, transfer: Transferable[] = []) => sync?.postMessage(m, transfer);

/** A page's file about to take `bytes` from sync: what it holds now, when it holds something else,
 *  kept as a version by its folder's library (`Store::keep_replaced`: within 本机版本历史's switch and
 *  保留份数; a 数据表 or a picture let be). */
function keepReplaced(path: string, bytes: Uint8Array) {
  if (!/\.(xml|md)$/i.test(path)) return;
  const root = [...folders.keys()].find((r) => path.startsWith(r + "/"));
  if (!root) return;
  const old = Library.read(path);
  if (!old?.length || (old.length === bytes.length && old.every((b, i) => b === bytes[i]))) return;
  try { libOf(root).keepReplaced(path, new TextDecoder().decode(old)); } catch (e) { console.warn("keep replaced", path, e); }
}

/** What the library wrote since the last look: to the sync worker (cloud and this browser's), or back to the folder on this computer. */
function pump(): string[] {
  const journal = Library.journal();
  if (!journal.length) return journal;
  const edits: WireFile[] = [], transfer: ArrayBuffer[] = [];
  const outs = new Map<string, string[]>();
  for (const path of journal) {
    if (path.startsWith(DEVICE + "/")) { const root = path.split("/").slice(0, 3).join("/"); outs.set(root, [...(outs.get(root) ?? []), path]); continue; }
    if (!(path.startsWith(CLOUD + "/") || path.startsWith(LOCAL + "/") || path.startsWith(`${DATA}/roots/`))) continue;
    const gen = vers.get(path) ?? 0;
    if (isDir(path)) { edits.push({ path, gen, dir: true, bytes: new Uint8Array() }); continue; }
    const key = Library.backingKey(path);
    if (key && key !== path) { edits.push({ path, gen, bytes: null, from: key }); continue; }
    if (key) continue; // a picture left in OPFS, unchanged
    const b = Library.read(path);
    if (b) transfer.push(b.buffer as ArrayBuffer);
    edits.push({ path, gen, bytes: b });
  }
  if (edits.length) toSync({ t: "edits", files: edits }, transfer);
  for (const [root, paths] of outs) void writeBack(root, paths);
  return journal;
}

// ---- the folders

function refreshFolders() {
  const want = new Map<string, Omit<Folder, "lib" | "seen">>();
  for (const o of opened) if (listed.includes(o.id)) want.set(o.path, { path: o.path, name: o.name, kind: "cloud", key: o.id });
  for (const n of Library.readDir(LOCAL)) if (n.endsWith("/")) { const name = n.slice(0, -1); want.set(`${LOCAL}/${name}`, { path: `${LOCAL}/${name}`, name, kind: "local", key: `local-${name}` }); }
  for (const [p] of devices) want.set(p, { path: p, name: basename(p), kind: "device", key: `device-${basename(p)}` });
  let moved = false;
  for (const [p, f] of folders) if (!want.has(p)) { f.lib?.dispose(); folders.delete(p); moved = true; }
  for (const [p, f] of want) if (!folders.has(p)) { folders.set(p, { ...f, lib: null, seen: new Map() }); moved = true; }
  if (moved) emit({ ev: "roots" });
}

function folder(root: string): Folder {
  const f = folders.get(root);
  if (!f) throw new Error(`no folder ${root}`);
  if (!f.lib) {
    if (!Library.readDir(dirname(root)).includes(basename(root) + "/")) seedDir(root);
    f.lib = Library.open(root, "/settings");
    for (const e of f.lib.list()) f.seen.set(e.id, e.modified);
  }
  return f;
}
const libOf = (root: string) => folder(root).lib!;

/** Files the sync worker (or this computer) changed: the pages among them, to the page. */
function changed(files: Set<string>, pages: string[] = []) {
  const paths: string[] = [...pages];
  for (const [root, f] of folders) {
    if (![...files].some((p) => p.startsWith(root + "/"))) continue;
    if (!f.lib) { paths.push(root); continue; }
    const now = f.lib.list();
    for (const e of now) { if (f.seen.get(e.id) !== e.modified) paths.push(pathOf(root, e.id)); f.seen.set(e.id, e.modified); }
    paths.push(root);
  }
  refreshFolders();
  if (paths.length) emit({ ev: "change", paths });
}

// L1's pins (pins.rs) on the library, feature-detected until every build has them
type PinEntry = LibEntry & { pinOrder?: string | null; pinnedAt?: number };
type PinLib = { setPinKey?: (id: string, key: string) => void };
type PinStatics = { pinKeysFor?: (order: [string, string | null][]) => [string, string][]; pinTopKey?: (keys: (string | null)[]) => string };
/** Every top-level folder's pins, each library listed once, in 置顶's order (pins.rs cmp: keyed first by
 *  key, then pinned_at, then modified, newest first, then id). */
function pinsInOrder(): { path: string; e: PinEntry }[] {
  const out: { path: string; e: PinEntry }[] = [];
  for (const [root, f] of folders) if (f.lib) for (const e of f.lib.list() as PinEntry[]) if (e.pinned) out.push({ path: pathOf(root, e.id), e });
  return out.sort(({ e: a }, { e: b }) => {
    const ka = a.pinOrder ?? null, kb = b.pinOrder ?? null;
    const id = a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    if (ka !== null && kb !== null) return ka < kb ? -1 : ka > kb ? 1 : id;
    if ((ka === null) !== (kb === null)) return ka === null ? 1 : -1;
    return (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0) || b.modified - a.modified || id;
  });
}

function pinPlace(e: LibEntry): Pick<Entry, "pinOrder" | "pinnedAt"> {
  const x = e as LibEntry & { pinOrder?: string | null; pinnedAt?: number };
  return x.pinOrder === undefined ? {} : { pinOrder: x.pinOrder, pinnedAt: x.pinnedAt ?? 0 };
}

function kindOf(e: LibEntry): Entry["kind"] { return e.folder ? "folder" : e.kind === "doc" ? (e.markdown ? "md" : "doc") : e.kind; }
// `order` beyond the contract, as the shell reads it (apps/web shell/backend.ts): the sidebar and a
// folder's page list siblings in the library's places, as the desktop does.
function entry(root: string, e: LibEntry): Entry {
  return { path: pathOf(root, e.id), title: e.title, kind: kindOf(e), parent: e.parent ? pathOf(root, e.parent) : null, modified: e.modified, created: e.created, pinned: e.pinned, refsHidden: e.refsHidden, reading: e.reading, infoRow: e.infoRow, icon: e.icon, gen: genOf(root, e),
    // 置顶's order where the wasm gives it (pins.rs: pin_order, pinned_at)
    ...pinPlace(e),
    // the contract's: its place among its siblings, a folder's 正文, its tags, its file from the top-level folder
    order: e.order, note: e.note ? pathOf(root, e.note) : null, tags: e.tags, file: e.path, folderPinned: !!(e as { folderPinned?: boolean }).folderPinned };
}
/** Pages whose file was written past the library (a pick on a conflict record: conflict::settle), by
 *  when: the library's `modified` stays as it was, and the page's gen has to move for an open view to
 *  take the file in (docs.ts `outside`). Gone at the page's next save. */
const stamped = new Map<string, number>();
const genOf = (root: string, e: LibEntry) => Math.max(e.modified, stamped.get(pathOf(root, e.id)) ?? 0);

function find(root: string, id: string): LibEntry {
  const e = libOf(root).list().find((x) => x.id === id);
  if (!e) throw new Error(`no page ${id} in ${root}`);
  return e;
}

// ---- the guides: a first visit, signed out, with nothing here, opens on them (/Local/<name>, kept by the sync worker)

const guideName = () => (lang.startsWith("zh") ? "Quiet 指南" : "Quiet Guide");
const guideUrl = () => guidesUrl!.replace("{lang}", lang.startsWith("zh") ? "zh" : "en");
/** The guides fetched while the library starts, on a first visit (nothing of this browser's kept
 *  yet): they come with the rest instead of after the sync worker has answered. */
let early: Promise<Response | null> | null = null, earlyUrl = "";
const prefetch = (u: string) => { if (earlyUrl !== u) { earlyUrl = u; early = fetch(u).catch(() => null); } };
let visit: Promise<boolean> | null = null;
/** Nothing of this browser's kept yet: asked once, before `freshStart` keeps the device. */
const firstVisit = () => visit ??= (async () => {
  try { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle(OPFS_ROOT); for await (const _ of (d as any).keys()) return false; return true; }
  catch { return true; }
})();
const mark = (name: string) => `${LOCAL}/.whole-${name}`;

/** A first visit (nothing of this browser's kept yet) opens at once on the guides, not after the
 *  sync worker's wasm and its /v1/me (some seconds): this worker names the device itself, in OPFS
 *  where the sync worker finds it (`DATA/device.json`, fdl_core `meta::device()`, so both say the
 *  same id), and the page starts the sync worker once this one is ready (its wasm doesn't hold up
 *  this one's). The guides go to the sync worker as edits, waiting on the port until it is up;
 *  signing in later takes them away (`guides`). False: no OPFS, the usual way. */
async function freshStart(): Promise<boolean> {
  const me = { id: crypto.randomUUID(), name: deviceName(), platform: "web" };
  const bytes = new TextEncoder().encode(JSON.stringify(me));
  try {
    let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(OPFS_ROOT, { create: true });
    for (const p of DATA.split("/").filter(Boolean)) d = await d.getDirectoryHandle(p, { create: true });
    const h = await (await d.getFileHandle("device.json", { create: true }) as any).createSyncAccessHandle();
    try { h.truncate(0); h.write(bytes, { at: 0 }); h.flush(); } finally { h.close(); }
  } catch (e) { console.warn("first visit: no OPFS", e); return false; }
  device = { id: me.id, name: me.name };
  Library.seed(`${DATA}/device.json`, bytes);
  loaded = true;
  await guides();
  refreshFolders();
  started();
  return true;
}

async function guides() {
  if (signedIn === true) {
    // Signed in: the guides (only welcome filler) leave this browser.
    const gone = ["Quiet Guide", "Quiet 指南"].filter((n) => Library.readDir(LOCAL).includes(n + "/") || Library.read(mark(n)));
    if (gone.length) { for (const n of gone) { Library.remove(`${LOCAL}/${n}`); Library.remove(mark(n)); } pump(); refreshFolders(); }
    return;
  }
  if (seeding || !guidesUrl || !loaded || signedIn === null && !device) return;
  const name = guideName();
  // A copy without its mark: the last visit closed before all of it was kept. Put in again.
  for (const n of ["Quiet Guide", "Quiet 指南"]) if (Library.readDir(LOCAL).includes(n + "/") && !Library.read(mark(n))) { Library.remove(`${LOCAL}/${n}`); pump(); }
  const here = opened.length || Library.readDir(LOCAL).some((n) => n.endsWith("/"));
  if (here || Library.read(mark(name))) return;
  seeding = true;
  try {
    const r = (earlyUrl === guideUrl() && early && await early) || await fetch(guideUrl());
    early = null; earlyUrl = "";
    if (!r.ok) throw new Error(`guides: ${r.status}`);
    for (const [rel, bytes] of unpack(new Uint8Array(await r.arrayBuffer()))) Library.write(`${LOCAL}/${name}/${rel}`, bytes);
    pump();
    Library.write(mark(name), new Uint8Array());
    pump();
    refreshFolders();
  } catch (e) { console.warn("guides", e); }
  finally { seeding = false; }
}

/** The guides' bundle (scripts/build-guides.mjs): u32 LE header length, JSON [[path, size]…], then the bytes in order. */
export function unpack(b: Uint8Array): [string, Uint8Array][] {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true);
  const list = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as [string, number][];
  let o = 4 + n;
  return list.map(([p, s]) => { const v = b.subarray(o, o + s); o += s; return [p, v]; });
}

// ---- a folder on this computer (File System Access): read in whole, written back, looked at again when the tab comes forward

async function walk(dir: FileSystemDirectoryHandle, prefix: string, out: Map<string, File>) {
  for await (const [name, h] of (dir as any).entries() as AsyncIterable<[string, FileSystemHandle]>) {
    if (SKIP.has(name)) continue;
    const p = `${prefix}/${name}`;
    if (h.kind === "directory") { out.set(p + "/", null as unknown as File); await walk(h as FileSystemDirectoryHandle, p, out); }
    else out.set(p, await (h as FileSystemFileHandle).getFile());
  }
}
const stamp = (f: File) => `${f.size}:${f.lastModified}`;

async function mount(handle: FileSystemDirectoryHandle, name: string): Promise<string> {
  let root = `${DEVICE}/${name}`;
  for (let i = 2; devices.has(root) && devices.get(root)!.handle !== handle; i++) root = `${DEVICE}/${name} (${i})`;
  const found = new Map<string, File>();
  await walk(handle, root, found);
  const d: Device = { handle, stamps: new Map() };
  quietly(() => {
    seedDir(root);
    for (const [p, f] of found) if (p.endsWith("/")) seedDir(p.slice(0, -1));
  });
  for (const [p, f] of found) {
    if (p.endsWith("/")) continue;
    d.stamps.set(p, stamp(f));
    if (isPicture(p) || f.size >= 256 * 1024) { kept.set(p, f); quietly(() => Library.seedBacked(p, f.size, f.lastModified)); }
    else { const b = new Uint8Array(await f.arrayBuffer()); quietly(() => Library.seed(p, b)); }
  }
  devices.set(root, d);
  refreshFolders();
  return root;
}

/** Looked at again: what changed on disk since (another app, Finder) comes in as the sync worker's files do. */
async function rescan(root: string) {
  const d = devices.get(root);
  if (!d) return;
  try { if ((await (d.handle as any).queryPermission({ mode: "readwrite" })) !== "granted") return; } catch { return; }
  const found = new Map<string, File>();
  await walk(d.handle, root, found);
  const touched = new Set<string>();
  for (const [p, f] of found) {
    if (p.endsWith("/")) { if (!isDir(p.slice(0, -1))) { quietly(() => seedDir(p.slice(0, -1))); touched.add(p); } continue; }
    if (d.stamps.get(p) === stamp(f)) continue;
    d.stamps.set(p, stamp(f)); touched.add(p);
    if (isPicture(p) || f.size >= 256 * 1024) { kept.set(p, f); quietly(() => Library.seedBacked(p, f.size, f.lastModified)); }
    else { const b = new Uint8Array(await f.arrayBuffer()); quietly(() => Library.seed(p, b)); }
  }
  for (const p of [...d.stamps.keys()]) if (!found.has(p)) { d.stamps.delete(p); touched.add(p); quietly(() => Library.remove(p)); }
  if (touched.size) changed(touched);
}

async function writeBack(root: string, paths: string[]) {
  const d = devices.get(root);
  if (!d) return;
  for (const p of paths) {
    const parts = p.slice(root.length + 1).split("/").filter(Boolean);
    if (!parts.length) continue;
    const name = parts.pop()!;
    try {
      let dir = d.handle;
      for (const s of parts) dir = await dir.getDirectoryHandle(s, { create: true });
      if (isDir(p)) { await dir.getDirectoryHandle(name, { create: true }); continue; }
      const b = Library.read(p);
      if (!b) { await dir.removeEntry(name, { recursive: true }).catch(() => {}); d.stamps.delete(p); continue; }
      const fh = await dir.getFileHandle(name, { create: true });
      const out = await (fh as any).createWritable();
      await out.write(b); await out.close();
      d.stamps.set(p, stamp(await fh.getFile()));
    } catch (e) { emit({ ev: "warn", text: `${p}: ${(e as Error).message}` }); }
  }
}

// ---- the calls

const api: Record<string, (...a: any[]) => unknown> = {
  // 数据库 (L7's @quiet/table/worker): the table engine's calls on the .sqlite in the vfs, a path being
  // a page's (root#id) or, for one embedded in a page, from the top of its library
  async table(op: string, args: any) {
    const w: any = await loadLibrary();
    const r = answerTable((w.tableCall ?? (LibWasm as any).tableCall) as RawTableCall, op, args, (p: string, doc?: string) => {
      if (p.includes("#")) { const { root, id } = split(p); return `${root}/${find(root, id!).path}`; }
      // a block's src is from the top of the library, wherever its page is, as the desktop reads it
      // (editor/datatable.rs `root.join(&t.src)`): 「.assets/guides/tables/…」 in a page of 数据库/
      if (doc) { const { root } = split(doc); return normalize(`${root}/${p}`); }
      return p;
    });
    if (op === "save" || op === "create" || op === "replace" || op === "rewrite") pump();
    return r;
  },
  /** From the page's first script (apps/web's index.html), before its app script has loaded: the
   *  wasm, and on a first visit the guides in the browser's language, start coming now. */
  warm(o: { lang: string; guides: string }) {
    lang = o.lang; guidesUrl = o.guides;
    void loadLibrary();
    void firstVisit().then((yes) => { if (yes) prefetch(guideUrl()); });
  },
  async init(o: { lang?: string; guides?: string | null; untitled?: string }): Promise<{ fresh: boolean }> {
    lang = o.lang ?? lang; guidesUrl = o.guides ?? null;
    const first = await firstVisit();
    if (first && guidesUrl) prefetch(guideUrl());
    await loadLibrary(); Library.setLoader(); Library.record(true);
    // a new page's file name before it has a title, in the interface's language (未命名文档)
    if (o.untitled) Library.setUntitled(o.untitled);
    return { fresh: first && await freshStart() };
  },
  port(p: MessagePort) { sync = p; p.onmessage = (e: MessageEvent<ToLib>) => void later(() => fromSync(e.data)); },
  async ready() { await ready; },
  roots(): Root[] { return [...folders.values()].map((f) => ({ path: f.path, name: f.name, kind: f.kind })); },
  list(root: string): Entry[] { return libOf(root).list().map((e) => entry(root, e)); },
  open(path: string) {
    const { root, id } = split(path);
    const d = libOf(root).openDoc(id!);
    return { bytes: new TextEncoder().encode(d.docxml), gen: genOf(root, find(root, id!)), kind: "xml" as const, title: d.title, markdown: d.markdown, docKind: d.kind };
  },
  save(path: string, bytes: Uint8Array, _gen: number) {
    const { root, id } = split(path);
    const s = libOf(root).saveDoc(id!, new TextDecoder().decode(bytes));
    stamped.delete(path);
    pump();
    folder(root).seen.set(id!, s.modified);
    return { gen: s.modified, merged: s.merged };
  },
  close(path: string) { const { root, id } = split(path); libOf(root).closeDoc(id!); },
  create(at: string, title: string, kind: Entry["kind"]) {
    const { root, id } = split(at);
    const lib = libOf(root);
    const made = lib.create(kind === "file" ? "doc" : kind, title, id);
    pump();
    return entry(root, lib.list().find((e) => e.id === made)!);
  },
  rename(path: string, title: string) {
    const { root, id } = split(path);
    const lib = libOf(root), was = find(root, id!);
    lib.rename(id!, title);
    pump();
    // A page whose id is its path (found on disk) has a new one: the page that took its place.
    const now = lib.list();
    const same = now.find((e) => e.id === id) ?? now.find((e) => e.title === title && e.parent === was.parent && e.created === was.created) ?? now.find((e) => e.title === title && e.parent === was.parent);
    return pathOf(root, (same ?? was).id);
  },
  move(paths: string[], to: string, before?: string) {
    const t = split(to), at = before ? split(before).id ?? null : null;
    for (const p of paths) {
      const { root, id } = split(p);
      // into another top-level folder: the library moves the files and their meta across
      if (root !== t.root) libOf(root).moveAcross(libOf(t.root), id!, t.id ?? null, at);
      else libOf(root).move(id!, t.id ?? null, at);
    }
    pump();
  },
  /** 从 CSV 新建: a free file name for a new 数据库 in `folder` (a top-level folder or a folder page),
   *  `name.sqlite`, then `name 2.sqlite`… */
  tableFile(folder: string, name: string) {
    const { root, id } = split(folder);
    const e = id ? find(root, id) : null;
    // a folder's rel is its directory; a page's, its file, the new one going beside it
    const dir = !e ? root : e.folder ? `${root}/${e.path.replace(/\/$/, "")}` : `${root}/${e.path.slice(0, Math.max(0, e.path.lastIndexOf("/")))}`.replace(/\/$/, "");
    const base = (name.replace(/[\\/:*?"<>|]/g, " ").trim() || "Table").slice(0, 80);
    for (let n = 1; ; n++) { const p = `${dir}/${n === 1 ? base : `${base} ${n}`}.sqlite`; if (!Library.read(p)) return p; }
  },
  /** A file written straight to the vfs (the table engine's `create`): the library takes it in and
   *  it is synced; its page's path. */
  adopt(file: string) {
    changed(new Set([file])); pump();
    const root = [...folders.keys()].find((r) => file.startsWith(r + "/"))!;
    const e = libOf(root).list().find((x) => `${root}/${x.path}` === file);
    if (!e) throw new Error(`not in the library: ${file}`);
    return pathOf(root, e.id);
  },
  /** 导入思源笔记: the export under `at` (a top-level folder or a folder page); the folder to show and the report. */
  importSiyuan(at: string, name: string, zip: Uint8Array, labels: SiyuanLabels, wrap: string) {
    const { root, id } = split(at);
    const r = libOf(root).importSiyuan(zip, name, id ?? null, labels, wrap);
    pump();
    return { ...r, top: r.top ? pathOf(root, r.top) : null };
  },
  /** A page's file written as it is (导入 Markdown 文件: transfer.rs copies the file, its lines and
   *  spelling kept, where `save` would write the page's DocxXML back as Markdown). */
  writeFile(path: string, bytes: Uint8Array) {
    const { root, id } = split(path);
    const e = find(root, id!);
    const file = `${root}/${e.path}`;
    Library.write(file, bytes);
    changed(new Set([file])); pump();
    return find(root, id!).modified;
  },
  saveVersion(path: string) { const { root, id } = split(path); return libOf(root).saveVersion(id!); },
  // 设置 › 版本历史: one switch and one number for every top-level folder here, as the desktop's
  // (shared_store.rs sets 保存本机历史版本 on each); read from the first.
  localHistory() {
    const roots = [...folders.keys()];
    const first = roots[0] ? libOf(roots[0]) : null;
    let count = 0, bytes = 0;
    for (const r of roots) { const u = libOf(r).historyUsage(); count += u.count; bytes += u.bytes; }
    return { keep: first?.keepsHistory() ?? true, limit: first?.historyLimit() ?? 20, count, bytes };
  },
  setKeepsHistory(on: boolean) { for (const r of folders.keys()) libOf(r).setKeepsHistory(on); pump(); },
  setHistoryLimit(n: number) { let kept = Math.min(30, Math.max(1, Math.round(n))); for (const r of folders.keys()) kept = libOf(r).setHistoryLimit(n); pump(); return kept; },
  clearLocalHistory() { for (const r of folders.keys()) libOf(r).clearHistory(); pump(); },
  async importGuides(root?: string) {
    const at = root ?? [...folders.keys()][0];
    if (!at) throw new Error(lang.startsWith("zh") ? "没有可以导入到的文件夹" : "No folder to import into");
    if (!guidesUrl) throw new Error("guides: no bundle");
    const r = await fetch(guideUrl());
    if (!r.ok) throw new Error(`guides: ${r.status}`);
    const id = libOf(at).importGuides(new Uint8Array(await r.arrayBuffer()), guideName());
    pump();
    changed(new Set([at + "/"]));
    return pathOf(at, id);
  },
  deleteVersion(path: string, name: string) { const { root, id } = split(path); libOf(root).deleteVersion(id!, name); pump(); },
  convertLosses(path: string, markdown: boolean) { const { root, id } = split(path); return libOf(root).convertLosses(id!, markdown); },
  duplicate(path: string, title: string) {
    const { root, id } = split(path);
    const r = libOf(root).duplicate(id!, title); pump();
    return { path: pathOf(root, r.id), warnings: r.warnings };
  },
  saveAsTemplate(path: string, folderName: string) {
    const { root, id } = split(path);
    const r = libOf(root).saveAsTemplate(id!, folderName); pump();
    return { path: pathOf(root, r.id), warnings: r.warnings };
  },
  fromTemplate(template: string, parent: string, zh: boolean) {
    const t = split(template), p = split(parent);
    // a top-level folder's templates make pages in it (templates.rs `templates_for`)
    if (t.root !== p.root) throw new Error("模板不在这个文件夹里");
    const r = libOf(t.root).fromTemplate(t.id!, p.id ?? null, zh); pump();
    return { path: pathOf(t.root, r.id), warnings: r.warnings };
  },
  templatesFolder(root: string, make?: string) {
    const lib = libOf(root), had = lib.templatesFolder();
    const f = had ?? lib.templatesFolder(make);
    if (!had && f) pump();
    return f ? pathOf(root, f) : null;
  },
  templates(root: string) { return libOf(root).templates().map((id) => pathOf(root, id)); },
  convert(path: string, markdown: boolean) { const { root, id } = split(path); const r = libOf(root).convert(id!, markdown); pump(); return r; },
  trash(paths: string[]) { for (const p of paths) { const { root, id } = split(p); libOf(root).trash(id!); } pump(); },
  listTrash(root: string) { return libOf(root).listTrash().map((t) => ({ ...t, path: pathOf(root, t.id), parent: t.parent ? pathOf(root, t.parent) : null })); },
  restore(path: string) { const { root, id } = split(path); const r = libOf(root).restore(id!); pump(); return r; },
  purge(path: string) { const { root, id } = split(path); libOf(root).purge(id!); pump(); },
  // 置顶 puts the page on top of the list, as the desktop's toggle_pin (pins.rs top_key); an older wasm,
  // the library's own pin
  pin(path: string, on: boolean) {
    const { root, id } = split(path);
    const lib = libOf(root) as PinLib, top = (Library as unknown as PinStatics).pinTopKey;
    if (on && top && lib.setPinKey) lib.setPinKey(id!, top(pinsInOrder().map((x) => x.e.pinOrder ?? null)));
    else libOf(root).pin(id!, on);
    pump();
  },
  // 置顶's order in the libraries (pins.rs): the keys for the order wanted, worked out once across every
  // top-level folder, each written to its own; false while the wasm has no way to (an older build)
  setPinOrder(paths: string[]) {
    const keysFor = (Library as unknown as PinStatics).pinKeysFor;
    if (!keysFor || paths.some((p) => !(libOf(split(p).root) as PinLib).setPinKey)) return false;
    // every library listed once, not once a pin
    const keys = new Map(pinsInOrder().map((x) => [x.path, x.e.pinOrder ?? null] as const));
    const writes = keysFor(paths.map((p) => [p, keys.get(p) ?? null]));
    for (const [p, key] of writes) { const { root, id } = split(p); (libOf(root) as PinLib).setPinKey!(id!, key); }
    if (writes.length) pump();
    return true;
  },
  newTableAsset(page: string) {
    const { root } = split(page);
    const zh = lang.startsWith("zh");
    const src = libOf(root).newTableAsset(zh ? "未命名数据库" : "Untitled database", zh ? "文本" : "Text");
    pump();
    return src;
  },
  docInfo(path: string) { const { root, id } = split(path); return libOf(root).docInfo(id!); },
  setInfoRow(path: string, row: { hidden: boolean; created: boolean; modified: boolean }) { const { root, id } = split(path); libOf(root).setInfoRow(id!, row); pump(); },
  setReading(path: string, on: boolean) { const { root, id } = split(path); libOf(root).setReading(id!, on); pump(); },
  setRefsHidden(path: string, hidden: boolean) { const { root, id } = split(path); libOf(root).setRefsHidden(id!, hidden); pump(); },
  asset(doc: string, src: string): { bytes: Uint8Array; type: string } | null {
    const { root, id } = split(doc);
    const base = id ? dirname(`${root}/${find(root, id).path}`) : root;
    // The engine gives a picture's place resolved (load_for_edit): the vfs path; a link as written is relative to the page.
    // a board's pictures (its scene's `files[].path`) are named from the library's top, `.assets/…`, as the desktop writes them
    const p = src.startsWith(root + "/") ? normalize(src) : src.startsWith("/") ? normalize(`${root}${src}`)
      : src.startsWith(".assets/") ? normalize(`${root}/${decodeURI(src)}`) : normalize(`${base}/${decodeURI(src)}`);
    if (!p.startsWith(root + "/")) return null;
    const b = Library.read(p);
    return b ? { bytes: b, type: mime(p) } : null;
  },
  putAsset(doc: string, name: string, bytes: Uint8Array) {
    const { root, id } = split(doc);
    const base = id ? dirname(`${root}/${find(root, id).path}`) : root;
    const dot = name.lastIndexOf("."), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
    let n = name;
    for (let i = 2; Library.read(`${base}/.assets/${n}`) || Library.backingKey(`${base}/.assets/${n}`); i++) n = `${stem} ${i}${ext}`;
    Library.write(`${base}/.assets/${n}`, bytes);
    pump();
    return `.assets/${encodeURI(n)}`;
  },
  /** 反向引用 across every top-level folder (a mention is by id, as the desktop's entries have it). */
  backlinks(path: string) {
    const { id } = split(path);
    const roots = [...folders.values()].map((f) => f.path);
    const where = new Map<string, string>();
    for (const r of roots) for (const e of libOf(r).list()) where.set(e.id, r);
    return roots.flatMap((r) => libOf(r).backlinks(id!).map((b) => ({
      path: pathOf(r, b.id), title: b.title, icon: b.icon, kind: b.kind, snippet: b.snippet,
      lines: b.lines.map((l) => ({ block: l.block, text: l.text, parts: l.parts.map((p) => ({ text: p.text, link: p.link && where.has(p.link) ? pathOf(where.get(p.link)!, p.link) : null })) })),
    })));
  },
  // 搜索 across the top-level folders, as the desktop's one list (fdl_core::search): every folder's property
  // names known to each (状态:在读 a filter even where a folder has no 状态), every title hit, then every body hit
  search(q: string, limit = 50, options: { case?: boolean; word?: boolean; titleOnly?: boolean } = {}) {
    const libs = [...folders.values()].map((f) => [f.path, libOf(f.path)] as const);
    const propKeys = [...new Set(libs.flatMap(([, l]) => l.propKeys?.() ?? []))];
    const all = libs.flatMap(([root, l]) => l.search(q, limit, { ...options, propKeys }).map((h) => ({ ...h, path: pathOf(root, h.id) })));
    return [...all.filter((h) => h.in === "title"), ...all.filter((h) => h.in !== "title")].slice(0, limit)
      .map(({ id: _, icon: __, ...h }) => h);
  },
  // 搜索's 标签 line: every folder's page tags together (fdl_core search::tag_counts / tag_level)
  tagLine(raw: string) {
    const L = Library as unknown as { tagLine?(p: string[][], raw: string): { under: string | null; chips: unknown[] } | null; tagPrefix?(raw: string): string | null };
    if (!L.tagLine) return null;
    const line = L.tagLine([...folders.values()].flatMap((f) => libOf(f.path).pageTags?.() ?? []), raw);
    return line && { ...line, prefix: L.tagPrefix?.(raw) ?? null };
  },
  pickTag(raw: string, tag: string) { return (Library as unknown as { pickTag(raw: string, t: string): string }).pickTag(raw, tag); },
  setFolderPinned(path: string, on: boolean) { const { root, id } = split(path); libOf(root).setFolderPinned(id!, on); pump(); },
  /** 瀑布流's pictures (Library.pictures); none while the wasm has no way to list them (an older build). */
  pictures(folder: string, deep: boolean) {
    const { root, id } = split(folder);
    const lib = libOf(root) as Library & { pictures?: (f: string | null, d: boolean) => unknown[] };
    return lib.pictures ? lib.pictures(id ?? null, deep) : [];
  },
  versions(path: string) { const { root, id } = split(path); return libOf(root).versions(id!).map((v) => ({ id: v.name, at: v.ms, device: v.label ?? "", size: v.size })); },
  version(path: string, name: string) { const { root, id } = split(path); return { bytes: new TextEncoder().encode(libOf(root).version(id!, name)), gen: 0, kind: "xml" as const }; },
  restoreVersion(path: string, name: string) { const { root, id } = split(path); const x = libOf(root).restoreVersion(id!, name); pump(); return { bytes: new TextEncoder().encode(x), gen: find(root, id!).modified, kind: "xml" as const }; },
  newLocalFolder(name: string) { const p = `${LOCAL}/${name}`; Library.write(`${p}/.quiet-new`, new Uint8Array()); Library.remove(`${p}/.quiet-new`); pump(); refreshFolders(); return p; },
  removeLocalFolder(root: string) { if (!root.startsWith(LOCAL + "/")) throw new Error("not a folder of this browser"); folders.get(root)?.lib?.dispose(); folders.delete(root); Library.remove(root); pump(); refreshFolders(); },
  mount(handle: FileSystemDirectoryHandle, name: string) { return mount(handle, name); },
  unmount(root: string) { devices.delete(root); folders.get(root)?.lib?.dispose(); folders.delete(root); quietly(() => Library.remove(root)); for (const k of [...kept.keys()]) if (k.startsWith(root + "/")) kept.delete(k); refreshFolders(); },
  async rescan() { for (const r of devices.keys()) await rescan(r); },
  warnings() { return [...folders.values()].flatMap((f) => f.lib?.warnings() ?? []); },
  /** The library's raw files, for tests: what the vfs holds at `path`. */
  /** 待确认的改动: each cloud folder's conflict records, on their files as they are now. */
  conflicts() {
    return [...folders.values()].filter((f) => f.kind === "cloud").map((f) => ({ root: f.path, name: f.name, key: f.key, pending: Library.conflicts(f.key, f.path).map((c) => ({ ...c, path: `${f.path}/${c.path}` })) })).filter((x) => x.pending.length);
  },
  /** A document's records (the bars over it). */
  conflictsOf(path: string) {
    const f = [...folders.values()].find((x) => x.kind === "cloud" && path.startsWith(x.path + "/"));
    return f ? Library.conflictsOf(f.key, path.slice(f.path.length + 1)) : [];
  },
  /** A pick on a record: the file changed, the record gone, both sent to the sync worker. */
  settle(record: string, pick: "mine" | "theirs" | "both") {
    const f = [...folders.values()].find((x) => x.kind === "cloud" && record.includes(`/roots/${x.key}/`));
    if (!f) throw new Error("that folder isn't open here");
    Library.settle(f.path, record, pick);
    // the file it wrote, past the library: its page named, its gen moved, so an open view takes it in
    const written = new Set(pump());
    const pages = libOf(f.path).list().filter((e) => written.has(`${f.path}/${e.path}`)).map((e) => pathOf(f.path, e.id));
    for (const p of pages) stamped.set(p, Date.now());
    changed(new Set([f.path + "/"]), pages);
  },
  read(path: string) { return Library.read(path); },
  files(dir: string) { return filesUnder(dir); },
};

async function answer({ id, m, a }: Call) {
  let r: Reply;
  try {
    const f = api[m];
    if (!f) throw new Error(`no such call ${m}`);
    r = { id, ok: true, v: await f(...a) };
  } catch (err) { r = { id, ok: false, e: String((err as Error)?.message ?? err) }; }
  const v = r.v as any, t: Transferable[] = [];
  if (v instanceof Uint8Array) t.push(v.buffer); else if (v?.bytes instanceof Uint8Array) t.push(v.bytes.buffer);
  try { self.postMessage(r, t); } catch { self.postMessage(r); }
}

// Calls keep their order and wait for the sync worker's first word (the folders, this browser's
// device), and for files it sent before them; `warm`, `init`, `port` and `ready` don't wait.
self.onmessage = (e: MessageEvent<Call>) => {
  const c = e.data;
  if (c.m === "warm") void answer(c);
  else if (c.m === "init" || c.m === "port") void later(() => answer(c));
  else if (c.m === "ready") void ready.then(() => answer(c));
  else void ready.then(() => later(() => answer(c)));
};
