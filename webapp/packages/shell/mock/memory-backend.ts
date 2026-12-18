// An in-memory Backend for the shell's dev page and screenshots (L5), until the hosts' own are
// wired in: the real library (fdl_core's Store, L1's `Library` over its in-memory file system) on
// the page's thread, filled from a guide bundle (L6's scripts/build-guides.mjs format), nothing
// kept past a reload. Paths are `<root>#<id>` as the browser backend's (L6) are; what the contract
// lacks yet (trash, versions restored, the manual order, a folder's 正文) is here as `ShellBackend`'s
// optional calls (shell/backend.ts).
import type { Entry, Opened, Path, Picture, Root, SearchHit, SearchOptions, SyncState, TagLine, Version } from "@quiet/backend";
import { Library, loadLibrary, type LibEntry } from "@quiet/core/library";
import type { ShellBackend, ShellEntry, Trashed } from "../src/backend";
import { t } from "@quiet/ui/i18n";

/** `assets`: another bundle whose `.assets/` this folder takes too (the Chinese guides use the English ones' pictures). */
export interface MemoryFolder { name: string; bundle: string | Uint8Array; assets?: string | Uint8Array; kind?: Root["kind"] }

const BASE = "/Mem";

export function unpack(b: Uint8Array): [string, Uint8Array][] {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(0, true);
  const list = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))) as [string, number][];
  let o = 4 + n;
  return list.map(([p, s]) => { const v = b.subarray(o, o + s); o += s; return [p, v]; });
}

const split = (p: Path) => { const i = p.indexOf("#"); return i < 0 ? { root: p, id: null } : { root: p.slice(0, i), id: p.slice(i + 1) }; };
const pathOf = (root: string, id: string) => `${root}#${id}`;
function kindOf(e: LibEntry): Entry["kind"] { return e.folder ? "folder" : e.kind === "doc" ? (e.markdown ? "md" : "doc") : e.kind; }

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", pdf: "application/pdf", mp4: "video/mp4", mp3: "audio/mpeg" };

export class MemoryBackend implements ShellBackend {
  readonly host = "web" as const;
  private libs = new Map<string, { lib: Library; root: Root }>();
  private changes = new Set<(p: Path[]) => void>();
  private syncs = new Set<(s: SyncState) => void>();
  private urls = new Map<string, string>();
  private started: Promise<void>;
  private state: SyncState = { signedIn: false, account: null, status: "idle", unsynced: 0 };

  constructor(folders: MemoryFolder[]) { this.started = this.start(folders); }

  private async start(folders: MemoryFolder[]) {
    await loadLibrary();
    Library.setUntitled(t("未命名文档", "Untitled document"));
    for (const f of folders) {
      const bytes = typeof f.bundle === "string" ? new Uint8Array(await (await fetch(f.bundle)).arrayBuffer()) : f.bundle;
      const root = `${BASE}/${f.name}`;
      if (f.assets) {
        const more = typeof f.assets === "string" ? new Uint8Array(await (await fetch(f.assets)).arrayBuffer()) : f.assets;
        for (const [p, b] of unpack(more)) if (p.startsWith(".assets/")) Library.seed(`${root}/${p}`, b);
      }
      for (const [p, b] of unpack(bytes)) {
        Library.seed(`${root}/${p}`, b);
      }
      this.libs.set(root, { lib: Library.open(root, `/settings/${f.name}`), root: { path: root, name: f.name, kind: f.kind ?? "local" } });
    }
  }
  private lib(root: string) { const l = this.libs.get(root); if (!l) throw new Error(`no folder ${root}`); return l.lib; }
  private find(root: string, id: string) { const e = this.lib(root).list().find((x) => x.id === id); if (!e) throw new Error(`no page ${id}`); return e; }
  private entry(root: string, e: LibEntry): ShellEntry {
    return { path: pathOf(root, e.id), title: e.title, kind: kindOf(e), parent: e.parent ? pathOf(root, e.parent) : null, modified: e.modified, created: e.created, pinned: e.pinned, icon: e.icon, gen: e.modified,
      order: e.order, note: e.note ? pathOf(root, e.note) : null, tags: e.tags, file: e.path, folderPinned: e.folderPinned };
  }
  private emit(paths: Path[]) { queueMicrotask(() => { for (const f of this.changes) f(paths); }); }

  ready() { return this.started; }
  async roots(): Promise<Root[]> { await this.started; return [...this.libs.values()].map((l) => l.root); }
  /** A new, empty top-level folder (the dev page's ?tops=0 starts with none). */
  async newRoot(name: string): Promise<Path> {
    await this.started;
    let n = name.trim() || t("未命名文件夹", "Untitled folder"), i = 2;
    while (this.libs.has(`${BASE}/${n}`)) n = `${name.trim()} ${i++}`;
    const root = `${BASE}/${n}`;
    this.libs.set(root, { lib: Library.open(root, `/settings/${n}`), root: { path: root, name: n, kind: "local" } });
    this.emit([root]);
    return root;
  }
  async list(root: Path): Promise<ShellEntry[]> { await this.started; return this.lib(root).list().map((e) => this.entry(root, e)); }
  async open(path: Path): Promise<Opened> {
    const { root, id } = split(path);
    const d = this.lib(root).openDoc(id!);
    return { bytes: new TextEncoder().encode(d.docxml), gen: this.find(root, id!).modified, kind: "xml" };
  }
  async save(path: Path, bytes: Uint8Array): Promise<number> {
    const { root, id } = split(path);
    const s = this.lib(root).saveDoc(id!, new TextDecoder().decode(bytes));
    this.emit([path]);
    return s.modified;
  }
  async close(path: Path) { const { root, id } = split(path); this.lib(root).closeDoc(id!); }
  async create(folder: Path, title: string, kind: Entry["kind"]): Promise<ShellEntry> {
    const { root, id } = split(folder);
    const lib = this.lib(root);
    const made = lib.create(kind === "file" ? "doc" : kind, title, id);
    this.emit([root]);
    return this.entry(root, lib.list().find((e) => e.id === made)!);
  }
  async rename(path: Path, title: string): Promise<Path> {
    const { root, id } = split(path);
    const lib = this.lib(root), was = this.find(root, id!);
    lib.rename(id!, title);
    const now = lib.list();
    const same = now.find((e) => e.id === id) ?? now.find((e) => e.title === title && e.parent === was.parent);
    this.emit([root]);
    return pathOf(root, (same ?? was).id);
  }
  async move(paths: Path[], to: Path) {
    const t = split(to);
    for (const p of paths) { const { root, id } = split(p); if (root !== t.root) throw new Error("moving between top-level folders isn't supported yet"); this.lib(root).move(id!, t.id); }
    this.emit([t.root]);
  }
  async trash(paths: Path[]) { for (const p of paths) { const { root, id } = split(p); this.lib(root).trash(id!); } this.emit(paths.map((p) => split(p).root)); }
  // 创建副本, 存为模板, 从模板新建 through the core (as backend-web's worker)
  async duplicate(path: Path, title: string) { const { root, id } = split(path); const r = this.lib(root).duplicate(id!, title); this.emit([root]); return { path: pathOf(root, r.id), warnings: r.warnings }; }
  async saveAsTemplate(path: Path, folderName: string) { const { root, id } = split(path); const r = this.lib(root).saveAsTemplate(id!, folderName); this.emit([root]); return { path: pathOf(root, r.id), warnings: r.warnings }; }
  async fromTemplate(template: Path, parent: Path, zh: boolean) {
    const a = split(template), b = split(parent);
    if (a.root !== b.root) throw new Error("模板不在这个文件夹里");
    const r = this.lib(a.root).fromTemplate(a.id!, b.id ?? null, zh); this.emit([a.root]); return { path: pathOf(a.root, r.id), warnings: r.warnings };
  }
  async templatesFolder(root: Path, make?: string) { const l = this.lib(root), had = l.templatesFolder(); const f = had ?? l.templatesFolder(make); if (!had && f) this.emit([root]); return f ? pathOf(root, f) : null; }
  async templates(root: Path) { return this.lib(root).templates().map((id) => pathOf(root, id)); }
  async pin(path: Path, on: boolean) { const { root, id } = split(path); this.lib(root).pin(id!, on); this.emit([root]); }
  async assetUrl(doc: Path, src: string): Promise<string> {
    if (/^(https?|data|blob):/.test(src)) return src;
    const { root, id } = split(doc);
    const e = id ? this.find(root, id) : null;
    const dir = e ? e.path.slice(0, Math.max(0, e.path.lastIndexOf("/"))) : "";
    const tries = [...(src.startsWith(BASE + "/") ? [src] : []), src.startsWith("/") ? `${root}${src}` : `${root}/${dir ? dir + "/" : ""}${src}`, `${root}/${src}`, `${root}/.assets/${src.split("/").pop()}`];
    for (const p of tries) {
      if (this.urls.has(p)) return this.urls.get(p)!;
      const b = Library.read(p);
      if (b) { const u = URL.createObjectURL(new Blob([b as BlobPart], { type: MIME[p.split(".").pop()!.toLowerCase()] ?? "application/octet-stream" })); this.urls.set(p, u); return u; }
    }
    return src;
  }
  async putAsset(doc: Path, name: string, bytes: Uint8Array): Promise<string> {
    const { root } = split(doc);
    Library.write(`${root}/.assets/${name}`, bytes);
    return `.assets/${name}`;
  }
  // as backend-web's worker: the property names of all, the title hits of all, then the body hits
  async search(query: string, limit = 50, options: SearchOptions = {}): Promise<SearchHit[]> {
    const libs = [...this.libs].map(([root, l]) => [root, l.lib] as const);
    const propKeys = [...new Set(libs.flatMap(([, l]) => l.propKeys()))];
    const all = libs.flatMap(([root, l]) => l.search(query, limit, { ...options, propKeys }).map(({ id, icon: _, ...h }) => ({ ...h, path: pathOf(root, id) })));
    return [...all.filter((h) => h.in === "title"), ...all.filter((h) => h.in !== "title")].slice(0, limit);
  }
  async tagLine(raw: string): Promise<TagLine | null> {
    const line = Library.tagLine([...this.libs.values()].flatMap((l) => l.lib.pageTags()), raw);
    return line && { ...line, prefix: Library.tagPrefix(raw) };
  }
  async pickTag(raw: string, tag: string) { return Library.pickTag(raw, tag); }
  async setFolderPinned(path: Path, on: boolean) { const { root, id } = split(path); this.lib(root).setFolderPinned(id!, on); this.emit([root]); }
  async pictures(folder: Path, deep: boolean): Promise<Picture[]> { const { root, id } = split(folder); return this.lib(root).pictures(id ?? null, deep); }
  async versions(path: Path): Promise<Version[]> { const { root, id } = split(path); return this.lib(root).versions(id!).map((v) => ({ id: v.name, at: v.ms, device: v.label ?? "", size: v.size })); }
  async saveVersion(path: Path): Promise<boolean> { const { root, id } = split(path); return this.lib(root).saveVersion(id!); }
  async version(path: Path, name: string): Promise<Opened> { const { root, id } = split(path); return { bytes: new TextEncoder().encode(this.lib(root).version(id!, name)), gen: 0, kind: "xml" }; }
  async restoreVersion(path: Path, name: string): Promise<Opened> {
    const { root, id } = split(path);
    const x = this.lib(root).restoreVersion(id!, name);
    this.emit([path]);
    return { bytes: new TextEncoder().encode(x), gen: this.find(root, id!).modified, kind: "xml" };
  }
  async listTrash(root: Path): Promise<Trashed[]> { return this.lib(root).listTrash().map((t) => ({ path: pathOf(root, t.id), title: t.title, icon: t.icon, deleted: t.deleted, parent: t.parent ? pathOf(root, t.parent) : null })); }
  async restore(path: Path) { const { root, id } = split(path); const r = this.lib(root).restore(id!); this.emit([root]); return r; }
  async purge(path: Path) { const { root, id } = split(path); this.lib(root).purge(id!); this.emit([root]); }
  onChange(cb: (paths: Path[]) => void) { this.changes.add(cb); return () => void this.changes.delete(cb); }
  sync(): SyncState { return this.state; }
  onSync(cb: (s: SyncState) => void) { this.syncs.add(cb); return () => void this.syncs.delete(cb); }
  /** The dev page and its scripts: someone signed in (or out, `null`), for the sidebar's foot. */
  devAccount(account: SyncState["account"]) { this.state = { ...this.state, signedIn: !!account, account }; for (const cb of this.syncs) cb(this.state); }
  /** The dev page and its scripts: a sync state to show (the marks, the hover cloud, 有改动待确认's dots). */
  devSync(part: Partial<SyncState>) { this.state = { ...this.state, ...part }; for (const cb of this.syncs) cb(this.state); }
  /** Dev: pictures in folder `folder` (a top-level folder or a folder entry), as a sync would bring them, for 瀑布流. */
  devPictures(folder: Path, files: { name: string; bytes: Uint8Array }[]) {
    const { root, id } = split(folder);
    const dir = id ? `${root}/${this.find(root, id).path}` : root;
    for (const f of files) Library.write(`${dir}/${f.name}`, f.bytes);
    this.emit([root]);
  }
  async signOut() { this.devAccount(null); }
  async table(call: string): Promise<unknown> { throw new Error(`数据库 isn't in the mock backend (${call}): line L7`); }
}
