// The document library (fdl_core `Store`) in wasm, for the browser backend (L6) to run in its
// Worker, from its own build (quiet_library: the page's engine without the library is a third
// smaller). The library lives in fdl_core's in-memory file system, which the backend fills from
// OPFS (`seed`) and writes back (`journal`). A page goes to the editor as DocxXML whatever its
// file is (`openDoc`) and comes back so (`saveDoc`, with `DocSession.docxml()`): a Markdown
// file keeps what only the library knows of it (column widths, folds, comments) as on the desktop.
import init, * as w from "#library";

export type DocId = string;

export interface LibEntry {
  id: DocId;
  title: string;
  icon: string | null;
  kind: "doc" | "board" | "table";
  markdown: boolean;
  /** A folder (its row opens the folder page). */
  folder: boolean;
  parent: DocId | null;
  pinned: boolean;
  /** Milliseconds since 1970, as every time here. */
  created: number;
  modified: number;
  /** Its place among its siblings (a top-level page's `root_order` too), 1 first; 0: never placed
   *  by hand, which sorts before the placed ones, most recently changed first (`Meta::place`). */
  order: number;
  /** A folder's 正文, the document of its own name in it. */
  note: string | null;
  tags: string[];
  /** Relative to the library. */
  path: string;
}

export interface OpenedDoc { id: DocId; docxml: string; markdown: boolean; kind: LibEntry["kind"]; title: string }
export interface Saved {
  modified: number;
  /** The page was changed outside since it was opened and the two were merged: the editor takes this (`receive`). */
  merged: string | null;
}
export interface Hit { id: DocId; title: string; icon: string | null; snippet: string; in: "title" | "body" }
/** A page linking to another (`Library.backlinks`). A part with `link` is a mention: show it as a link to that page. */
export interface Backlink {
  id: DocId; title: string; icon: string | null; kind: string; snippet: string;
  lines: { block: number; text: string; parts: { text: string; link: DocId | null }[] }[];
}
/** `deleted`: milliseconds. */
export interface Trashed { id: DocId; title: string; icon: string | null; deleted: number; parent: DocId | null }
/** `ms`: when it was kept, milliseconds. */
export interface LibVersion { name: string; ms: number; size: number; label: string | null }

let ready: Promise<unknown> | null = null;

/** Loads the Worker's wasm (once); `wasm`: a URL, its bytes or a compiled module, default beside the glue. */
export async function loadLibrary(wasm?: URL | string | BufferSource | WebAssembly.Module): Promise<typeof w> {
  ready ??= wasm ? init({ module_or_path: wasm }) : init();
  await ready;
  return w;
}

/** The words 导入思源笔记 writes into the pages (fdl_core `siyuan::Labels`). */
export interface SiyuanLabels { attributes: string; block: string; name: string; value: string; document: string; query: string; note: string; end: string; links: string }
/** What 导入思源笔记 did (fdl_core `siyuan::Report`): `top`, the folder to show. */
export interface SiyuanReport {
  top: DocId | null; docs: number; failed: string[]; degraded: Record<string, number>;
  block_refs: { doc: string; page: string; text: string }[]; broken_refs: { doc: string; page: string; text: string }[];
  embeds: number; queries: number; databases: string[]; tables: [string, string[]][]; table_losses: Record<string, number>;
  missing_assets: string[]; attributes: number; flashcards: number;
}

export class Library {
  private lib: w.Library;
  private constructor(lib: w.Library) { this.lib = lib }

  /** The library at `root` in the in-memory file system (seed its files first, `seed`); `settings`:
   *  the app's settings folder there. `loadLibrary` first. */
  static open(root: string, settings = "/settings"): Library {
    return new Library(w.Library.open(root, settings));
  }
  list(): LibEntry[] { return JSON.parse(this.lib.list()) }
  search(q: string, limit = 50): Hit[] { return JSON.parse(this.lib.search(q, limit)) }
  /** 反向引用 (the desktop's app.rs `sync_links`): the pages whose @文档 mentions or 数据表 笔记 cells point
   *  at `id`, in the library's order. Found by id, so a renamed page still is; a line's titles are the
   *  pages' titles now. `lines`: one per block (`block`: its place in the page, to open it there). */
  backlinks(id: DocId): Backlink[] { return JSON.parse(this.lib.backlinks(id)) }
  openDoc(id: DocId): OpenedDoc { return JSON.parse(this.lib.openDoc(id)) }
  saveDoc(id: DocId, docxml: string): Saved { return JSON.parse(this.lib.saveDoc(id, docxml)) }
  closeDoc(id: DocId): void { this.lib.closeDoc(id) }
  create(kind: "doc" | "md" | "board" | "table" | "folder", title: string, parent?: DocId | null): DocId { return this.lib.create(kind, title, parent ?? "") }
  /** 导入思源笔记: a `.sy.zip` export under `parent`; `wrap` names the folder several notebooks go in. */
  importSiyuan(zip: Uint8Array, name: string, parent: DocId | null, labels: SiyuanLabels, wrap: string): SiyuanReport { return JSON.parse(this.lib.importSiyuan(zip, name, parent ?? "", JSON.stringify(labels), wrap)) }
  rename(id: DocId, title: string): void { this.lib.rename(id, title) }
  /** A drop: into folder `parent` (null: the top), before `before` (one of its children; left out:
   *  last); the siblings are numbered by hand, as the desktop's sidebar does. */
  move(id: DocId, parent: DocId | null, before?: DocId | null): void { this.lib.moveTo(id, parent ?? "", before ?? "") }
  /** The same into another top-level folder: the page, or the folder with all it holds, and the
   *  pictures and attachments they use. */
  moveAcross(to: Library, id: DocId, parent: DocId | null, before?: DocId | null): void { this.lib.moveAcross(to.lib, id, parent ?? "", before ?? "") }
  pin(id: DocId, on: boolean): void { this.lib.setPinned(id, on) }
  trash(id: DocId): void { this.lib.trash(id) }
  /** Whether it landed at the top because the page it was under is gone. */
  restore(id: DocId): boolean { return this.lib.restore(id) }
  purge(id: DocId): void { this.lib.purge(id) }
  listTrash(): Trashed[] { return JSON.parse(this.lib.listTrash()) }
  versions(id: DocId): LibVersion[] { return JSON.parse(this.lib.versions(id)) }
  /** A version as DocxXML. */
  version(id: DocId, name: string): string { return this.lib.version(id, name) }
  /** 保存当前版本: false when the newest version already has this text. */
  saveVersion(id: DocId): boolean { return this.lib.saveVersion(id) }
  /** 恢复 a version (the present kept as one first); the page as it now is, as DocxXML. */
  restoreVersion(id: DocId, name: string): string { return this.lib.restoreVersion(id, name) }
  /** What went wrong quietly (a file it could not read…), since last asked. */
  warnings(): string[] { return this.lib.warnings() }
  dispose(): void { this.lib.free() }

  /** A page with no title is named this on disk (the interface's 未命名文档, `tr(strings, "未命名文档")`);
   *  for every library in this Worker. */
  static setUntitled(name: string): void { w.Library.setUntitled(name) }

  // ---- the in-memory file system (one per Worker, so static: the library's files go in before `open`)

  /** A file as it is on disk already (from OPFS): not a change to write back. */
  static seed(path: string, bytes: Uint8Array): void { w.vfsSeed(path, bytes) }
  static read(path: string): Uint8Array | null { return w.vfsRead(path) ?? null }
  static write(path: string, bytes: Uint8Array): void { w.vfsWrite(path, bytes) }
  static remove(path: string): boolean { return w.vfsRemove(path) }
  /** Names in a folder, a folder's ending in `/`. */
  static readDir(path: string): string[] { return w.vfsList(path) }
  /** A file left in OPFS (`len` bytes, changed at `modifiedMs`), read through the loader when used. */
  static seedBacked(path: string, len: number, modifiedMs: number): void { w.vfsSeedBacked(path, len, modifiedMs) }
  /** Files left in OPFS are read by the Worker's global `quietRead(key)`: synchronous, a Uint8Array or null. */
  static setLoader(): void { w.vfsSetLoader() }
  /** Let go of a file's bytes now kept in OPFS as `path`; false if it changed length or is open. */
  static evict(path: string, len: number): boolean { return w.vfsEvict(path, len) }
  /** The OPFS key of a file not read into memory yet (after a rename or move: where it was). */
  static backingKey(path: string): string | null { return w.vfsBackingKey(path) ?? null }
  /** Start recording the files the library writes or removes; `journal()` hands them over. */
  static record(on = true): void { w.vfsJournal(on) }
  /** The paths written or removed since last asked: read each (`read`; null: removed) into OPFS. */
  static journal(): string[] { return w.takeJournal() }

  // ---- what sync left to settle (fdl_core `remote::cloud::conflict`, records under `local_data_dir()`)

  /** 待确认的改动 of the top-level folder at `root`, `key` its cloud library's id, oldest first. */
  static conflicts(key: string, root: string): ConflictPending[] { return JSON.parse(w.conflicts(key, root)) }
  /** A document's records (`path` in its folder): what was kept and the other side's blocks, for the bars over it. */
  static conflictsOf(key: string, path: string): ConflictRecord[] { return JSON.parse(w.conflictsOf(key, path)) }
  /** A pick on a record (its `record` path) of the folder at `root`: applied to the file, the record gone. */
  static settle(root: string, record: string, pick: "mine" | "theirs" | "both"): void { w.settleConflict(root, record, pick) }
}

/** fdl_core `conflict::Pending`: a record on its file as it is now. */
export interface ConflictPending { record: string; path: string; device: string; time: number; places: number; reverse: boolean; outside: boolean; gone: boolean }
/** fdl_core `conflict::Conflict` with where it is kept (`record`): `theirs` the other side's whole file, base64. */
export interface ConflictRecord { record: string; path: string; theirs: string; theirs_device: string; regions: { parent: number[]; start: number; len: number; ours: string; theirs: string; head?: boolean }[]; time: number; reverse?: boolean; outside?: boolean }
