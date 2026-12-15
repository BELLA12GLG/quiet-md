// The view's side of a DocSession: per-block versions React subscribes to, so a Change redraws only
// the blocks it names (each block is a memo component reading its own version).
import type { BlockId, Change, DocSession, Extra, Op } from "@quiet/core";
import { TITLE } from "@quiet/core";

type Listener = () => void;

export class EditorStore {
  readonly session: DocSession;
  private versions = new Map<BlockId, number>();
  private blockListeners = new Map<BlockId, Set<Listener>>();
  private structure = 0;
  private structureListeners = new Set<Listener>();
  private selListeners = new Set<Listener>();
  private changeListeners = new Set<(c: Change, op: Op) => void>();
  /** Bumped on every Change: overlays (format bar, block selection) follow it. */
  selVersion = 0;
  /** The block / cell selection the last Change left. */
  extra: Extra = null;
  /** The view's parent links, rebuilt on structure changes (RenderBlock has no parent). */
  parents = new Map<BlockId, BlockId | null>();

  constructor(session: DocSession) { this.session = session; this.reindex() }

  exec(op: Op): Change {
    const c = this.session.exec(op);
    this.apply(c, op);
    return c;
  }
  /** Redraw what a Change names (from exec, receive or undo). */
  apply(c: Change, op: Op = { op: "breakCoalescing" }, keep?: ReadonlySet<BlockId>) {
    for (const id of c.removed) { this.versions.delete(id) }
    if (c.title && !keep?.has(TITLE)) this.bump(TITLE);
    let shape = false;
    // `keep`: blocks whose DOM already shows what the core holds (the browser typed it): not redrawn
    for (const id of c.blocks) { if (!keep?.has(id)) this.bump(id); if (this.shapeChanged(id)) shape = true }
    for (const id of c.removed) this.shapes.delete(id);
    if (c.structure || shape) { this.reindex(); this.structure++; for (const l of this.structureListeners) l() }
    this.extra = c.extra;
    this.selVersion++;
    for (const l of this.selListeners) l();
    for (const l of this.changeListeners) l(c, op);
  }
  /** What a block's siblings depend on (list numbering, heading numbers and folds): a change
   *  there redraws the list it is in, as a structure change does. */
  private shapes = new Map<BlockId, string>();
  private shapeOf(id: BlockId) {
    const b = this.session.block(id), k = b.kind as { t: string; level?: number; seq?: number | null; seqAuto?: boolean };
    return `${k.t}|${k.level ?? ""}|${k.seq ?? ""}|${k.seqAuto ? 1 : 0}|${b.folded ? 1 : 0}`;
  }
  private shapeChanged(id: BlockId) {
    if (id === TITLE) return false;
    const s = this.shapeOf(id), old = this.shapes.get(id);
    this.shapes.set(id, s);
    return old !== undefined && old !== s;
  }
  /** Draw a block's text again from scratch (after the browser wrote into it during IME). */
  private nonces = new Map<BlockId, number>();
  nonce(id: BlockId) { return this.nonces.get(id) ?? 0 }
  redraw(id: BlockId) { this.renew(id); this.bump(id) }
  /** The next render of the block's text mounts it afresh (its DOM is no longer what React drew). */
  renew(id: BlockId) { this.nonces.set(id, this.nonce(id) + 1) }
  private bump(id: BlockId) {
    this.versions.set(id, (this.versions.get(id) ?? 0) + 1);
    const ls = this.blockListeners.get(id);
    if (ls) for (const l of ls) l();
  }
  private reindex() {
    this.parents.clear();
    const walk = (ids: BlockId[], p: BlockId | null) => {
      for (const id of ids) {
        this.parents.set(id, p);
        const b = this.session.block(id);
        if (!this.shapes.has(id)) this.shapes.set(id, this.shapeOf(id));
        walk(b.children, id);
        if (b.kind.t === "table") for (const row of b.kind.rows) for (const c of row) walk(c.blocks, id);
      }
    };
    walk(this.session.roots(), null);
  }
  /** Everything drawn again from the session: another view of it (a second pane on the same page)
   *  changed it, and no Change of ours named what. */
  resync() {
    this.reindex();
    for (const id of this.parents.keys()) { this.shapes.set(id, this.shapeOf(id)); this.redraw(id) }
    this.redraw(TITLE);
    this.structure++;
    for (const l of this.structureListeners) l();
    this.selVersion++;
    for (const l of this.selListeners) l();
  }
  version(id: BlockId) { return this.versions.get(id) ?? 0 }
  /** Every block drawn so far. */
  ids(): BlockId[] { return [...this.parents.keys()] }
  structureVersion() { return this.structure }
  subscribeBlock(id: BlockId, l: Listener) {
    let s = this.blockListeners.get(id);
    if (!s) this.blockListeners.set(id, (s = new Set()));
    s.add(l);
    return () => { s!.delete(l); if (!s!.size) this.blockListeners.delete(id) };
  }
  subscribeStructure(l: Listener) { this.structureListeners.add(l); return () => this.structureListeners.delete(l) }
  subscribeSelection(l: Listener) { this.selListeners.add(l); return () => this.selListeners.delete(l) }
  onChange(l: (c: Change, op: Op) => void) { this.changeListeners.add(l); return () => this.changeListeners.delete(l) }
  /** Blocks from `id` up to the root. */
  ancestors(id: BlockId): BlockId[] {
    const out: BlockId[] = [];
    for (let p = this.parents.get(id); p != null; p = this.parents.get(p)) out.push(p);
    return out;
  }
}
