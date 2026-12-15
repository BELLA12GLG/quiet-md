// One open 数据表 file (the desktop's `BaseState`, src/table/mod.rs): its session, shared by every
// view showing it (a block in a page, the same file full-page), written a moment after each change
// (400 ms, as the desktop) over the stamp it was read at.
import { TableSession } from "./engine";
import type { Action, BaseInfo, ExecResult, TableCall } from "./types";

const SAVE_DELAY = 400;
const files = new Map<string, TableFile>();

export class TableFile {
  readonly key: string;
  session: TableSession | null = null;
  /** The file could not be read or written: shown in place of the table. */
  error: string | null = null;
  info: BaseInfo | null = null;
  private stamp: string | undefined;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private users = 0;
  /** Bumped on every change: views re-query against it. */
  version = 0;
  readonly ready: Promise<void>;

  private constructor(private call: TableCall, readonly path: string, readonly doc: string | undefined, readonly readOnly: boolean) {
    this.key = key(path, doc);
    this.ready = this.read();
  }

  /** The open file at `path` (relative to the library; `doc` the page it is in), opened once. */
  static open(call: TableCall, path: string, doc?: string, readOnly = false): TableFile {
    const k = key(path, doc);
    let f = files.get(k);
    if (!f) { f = new TableFile(call, path, doc, readOnly); files.set(k, f) }
    f.users++;
    return f;
  }
  release(): void {
    if (--this.users > 0) return;
    void this.flush().then(() => { if (this.users <= 0) { files.delete(this.key); this.session?.dispose(); this.session = null } });
  }

  subscribe(l: () => void): () => void { this.listeners.add(l); return () => { this.listeners.delete(l) } }
  private changed() { this.version++; this.info = this.session?.base() ?? null; for (const l of this.listeners) l() }

  private async read(): Promise<void> {
    const r = await this.call("load", { path: this.path, doc: this.doc });
    if (r.status !== 200 || !r.body) { this.error = r.error ?? `无法读取数据库（${r.status}）`; this.changed(); return }
    try {
      if (this.session) this.session.replace(r.body); else this.session = TableSession.open(r.body);
      this.error = null;
      const s = await this.call("stamp", { path: this.path, doc: this.doc });
      this.stamp = s.status === 200 && s.body ? new TextDecoder().decode(s.body) : undefined;
    } catch (e) { this.error = String(e) }
    this.changed();
    // what the file lacks (sort keys of a format 1 file, rows added elsewhere) is written now
    if (this.session && !this.readOnly && this.info?.dirty) this.schedule(0);
  }

  /** One edit; views redraw, the file is written shortly after. */
  exec(a: Action): ExecResult {
    if (!this.session) return { changed: false };
    const r = this.session.exec(a);
    if (r.changed) { this.changed(); if (!this.readOnly) this.schedule(SAVE_DELAY) }
    return r;
  }

  private schedule(ms: number) {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; void this.write() }, ms);
  }

  /** Write what changed now (closing a page, leaving the site). */
  async flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; await this.write() }
    await this.saving;
  }

  private async write(): Promise<void> {
    await this.saving;
    const body = this.session?.takeSave();
    if (!body) return;
    let over = false;
    this.saving = (async () => {
      let r = await this.call("save", { path: this.path, doc: this.doc, base: this.stamp ?? "*", body });
      if (r.status === 409) {
        // rows written elsewhere meanwhile are written over row by row, as the desktop does; a change
        // to the tables' shape would undo theirs, so the file is read again instead
        const dirty = JSON.parse(new TextDecoder().decode(body)).dirty ?? {};
        const shape = (dirty.schema?.length ?? 0) > 0 || (dirty.dropped?.length ?? 0) > 0;
        if (shape) { console.error("数据库在别处改过了，重新读取", this.path); await this.read(); return }
        r = await this.call("save", { path: this.path, doc: this.doc, base: "*", body });
        over = r.status === 200;
      }
      if (r.status === 200) { this.stamp = r.stamp; this.error = null }
      else { this.error = r.error ?? `数据库保存失败（${r.status}）`; this.changed() }
    })();
    await this.saving;
    this.saving = null;
    // written over another's changes row by row: read the file again so theirs show too (unless we
    // have edits of our own waiting, which the next write and its read take along)
    if (over && !this.timer && !this.session?.base().dirty) { await this.read(); return }
    if (this.info?.dirty !== (this.session?.base().dirty ?? false)) this.changed();
  }

  /** The file may have changed elsewhere (sync, an agent): read it again unless we hold changes. */
  async refresh(): Promise<void> {
    if (!this.session || this.timer || this.saving || this.session.base().dirty) return;
    const r = await this.call("stamp", { path: this.path, doc: this.doc });
    const now = r.body ? new TextDecoder().decode(r.body) : undefined;
    if (now && now !== this.stamp) await this.read();
  }
}

function key(path: string, doc?: string) { return path.startsWith("/") || !doc ? path : `${doc}\u0000${path}` }

/** Every open file, written now (`pagehide`). */
export function flushAll(): Promise<void[]> { return Promise.all([...files.values()].map(f => f.flush())) }
/** The library changed these paths (`Backend.onChange`): the open files among them read again. */
export function filesChanged(paths: readonly string[]): void {
  for (const f of files.values()) if (paths.some(p => p === f.path || p.endsWith("/" + f.path))) void f.refresh();
}
