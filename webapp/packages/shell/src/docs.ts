// Open documents: one engine session per page however many tabs or panes show it (the same Core, so
// two panes on one page edit as one; each view redraws when another changes it, `onEdit`), saved a
// moment after each change as the desktop's editor saves, and let go when no tab shows it.
import type { Change, DocSession, Engine } from "@quiet/core";
import type { Path } from "@quiet/backend";
import type { ShellBackend } from "./backend";

export type SaveStatus = "saved" | "saving" | "unsaved" | "failed";

export interface OpenDoc {
  path: Path;
  session: DocSession;
  gen: number;
  status: SaveStatus;
  error?: string;
  /** Bumped when the page changed under the views (another pane, the sync, 恢复): they redraw. */
  rev: number;
  kind: "xml" | "md";
  title: string;
}

const SAVE_AFTER = 600;

export class Docs {
  private docs = new Map<Path, OpenDoc>();
  private loading = new Map<Path, Promise<OpenDoc>>();
  private timers = new Map<Path, number>();
  private refs = new Map<Path, number>();
  private listeners = new Set<(path: Path, from: unknown, change?: Change) => void>();

  /** The engine once loaded (it loads beside the shell: the sidebar and folder pages don't wait for it). */
  engineNow: Engine | null = null;
  readonly engine: Promise<Engine>;
  constructor(private backend: ShellBackend, engine: Engine | Promise<Engine>) {
    this.engine = Promise.resolve(engine).then((e) => (this.engineNow = e));
    backend.onChange((paths) => { for (const p of paths) void this.outside(p); });
  }

  get(path: Path) { return this.docs.get(path) ?? null; }

  open(path: Path, title = ""): Promise<OpenDoc> {
    const have = this.docs.get(path);
    if (have) return Promise.resolve(have);
    let p = this.loading.get(path);
    if (!p) {
      p = Promise.all([this.backend.open(path), this.engine]).then(([o, engine]) => {
        const doc: OpenDoc = { path, session: engine.open(o.bytes, o.kind, title), gen: o.gen, status: "saved", rev: 0, kind: o.kind, title };
        this.docs.set(path, doc);
        this.loading.delete(path);
        return doc;
      }, (e) => { this.loading.delete(path); throw e; });
      this.loading.set(path, p);
    }
    return p;
  }

  retain(path: Path) { this.refs.set(path, (this.refs.get(path) ?? 0) + 1); }
  release(path: Path) {
    const n = (this.refs.get(path) ?? 1) - 1;
    if (n > 0) { this.refs.set(path, n); return; }
    this.refs.delete(path);
    // kept a while: a page left and come back to (back, a tab switched) opens at once
    setTimeout(() => { if (!this.refs.has(path)) void this.close(path); }, 30_000);
  }

  /** A view changed the page: the others showing it redraw, and it is saved shortly. */
  edited(path: Path, c: Change, from: unknown) {
    const d = this.docs.get(path);
    if (!d) return;
    d.status = "unsaved";
    for (const l of this.listeners) l(path, from, c);
    clearTimeout(this.timers.get(path));
    this.timers.set(path, setTimeout(() => void this.save(path), SAVE_AFTER) as unknown as number);
  }
  /** The title line of a page with edits not yet saved: what the library's list can't know yet (store.refresh). */
  pendingTitle(path: Path): string | null { const d = this.docs.get(path); return d && d.status !== "saved" ? this.titleOf(path) : null; }
  /** The title line as it is now (unsaved edits too). */
  titleOf(path: Path): string | null { const d = this.docs.get(path); return d ? d.session.title().map((x) => x.text).join("") : null; }
  /** `change`: what a view applied to the shared session (the others redraw those blocks); none: the
   *  session was changed from outside (another device), the views draw it afresh. */
  onEdit(l: (path: Path, from: unknown, change?: Change) => void) { this.listeners.add(l); return () => void this.listeners.delete(l); }

  async save(path: Path) {
    const d = this.docs.get(path);
    if (!d || d.status === "saved") return;
    clearTimeout(this.timers.get(path));
    d.status = "saving";
    const session = d.session;
    const xml = session.docxml?.();
    const bytes = xml != null ? new TextEncoder().encode(xml) : session.serialize();
    // typed in while it went: still unsaved, its timer saves that too
    const done = () => { if (d.status === "saving") d.status = "saved"; };
    try {
      d.gen = await this.backend.save(path, bytes, d.gen); d.error = undefined;
      // what was saved is what the next change from elsewhere merges against (a clean page takes it whole)
      if (xml != null && d.session === session) session.saved?.(xml);
      done();
    } catch (e) {
      const c = (e as { conflict?: { bytes: Uint8Array; gen: number } }).conflict;
      if (c) { d.session.receive(c.bytes); d.gen = c.gen; d.rev++; done(); for (const l of this.listeners) l(path, null); }
      else { d.status = "failed"; d.error = String((e as Error).message ?? e); }
    }
  }
  async saveAll() { await Promise.all([...this.docs.keys()].map((p) => this.save(p))); }

  /** 重命名 on an open page: its title line changed in the session (every view redraws, then it is
   *  saved), as the desktop's rename edits the open document's title. */
  async setTitle(path: Path, text: string) {
    const d = this.docs.get(path);
    if (!d) return;
    let ch;
    try { ch = d.session.exec({ op: "setTitle", text }); } catch { return; } // a Markdown file's title is its name: the rename alone
    this.edited(path, ch, null);
    await this.save(path);
  }
  /** The page changed elsewhere: merged into the open session by the core. */
  private async outside(path: Path) {
    const d = this.docs.get(path);
    if (!d || d.status !== "saved") return;
    try {
      const o = await this.backend.open(path);
      if (o.gen === d.gen) return;
      d.session.receive(o.bytes); d.gen = o.gen; d.rev++;
      for (const l of this.listeners) l(path, null);
    } catch { /* gone: the shell closes its tabs */ }
  }

  /** The page's file changed format under the same path (转换为 Markdown / Quiet 文档): read again, in its new kind. */
  async reload(path: Path) {
    const d = this.docs.get(path);
    if (!d) return;
    const o = await this.backend.open(path);
    d.kind = o.kind;
    this.replace(path, o.bytes, o.gen);
  }

  /** 恢复 put another version in place: the session starts again from it (`receive` would merge the
   *  version into what is there, keeping the edits made since; the views remount on the new `rev`). */
  replace(path: Path, bytes: Uint8Array, gen: number) {
    const d = this.docs.get(path);
    if (!d || !this.engineNow) return;
    clearTimeout(this.timers.get(path));
    const was = d.session;
    d.session = this.engineNow.open(bytes, d.kind, d.title); d.gen = gen; d.rev++; d.status = "saved";
    setTimeout(() => was.dispose(), 0); // after the views have let go of it
    for (const l of this.listeners) l(path, null);
  }

  private async close(path: Path) {
    await this.save(path);
    const d = this.docs.get(path);
    if (!d || this.refs.has(path)) return;
    this.docs.delete(path);
    d.session.dispose();
    void this.backend.close?.(path);
  }
}
