// 评论's state beside the engine's threads (src/editor/comments.rs `CommentUi`): which thread is
// picked (its words deeper, its card lifted), which is pointed at, the new comment being written.
// One store per editor, shared by the panel and the editor's text (L2 reads `useCommentState` and
// `commentMarkClass` to draw commented words), so a click in either picks the same thread.
import { useSyncExternalStore } from "react";
import type { BlockId, Extra, RenderBlock, Selection, Span } from "@quiet/core";
import type { BlockHost, Thread } from "../host";
import { tr } from "../host";

/** A new comment being written, on what was selected when 评论 was pressed (`Draft`). Written in, it
 *  stays when the person clicks away (飞书), until sent or 取消; left empty, it goes. */
export interface Draft { selection: Selection; extra: Extra; quote: string; text: string; page: boolean }

export interface CommentState {
  /** The picked thread: its card level with its anchor, its words filled deeper. */
  active: string | null;
  /** The card under the pointer: its words filled. */
  hover: string | null;
  draft: Draft | null;
  /** Bumped on every comment change, for what reads `threads()`. */
  rev: number;
  /** 历史评论 open (comments.rs `cm.history`): from the pane's head or the 文档 menu, the pane shown or not. */
  history: boolean;
}

type Store = { s: CommentState; ls: Set<() => void> };
// kept with the page's session: the editor makes its api afresh as a value of it changes (阅读模式), and
// the picked thread, a draft, 历史评论 stay
const stores = new WeakMap<object, Store>();
const store = (e: BlockHost) => { const k = e.session ?? e; let s = stores.get(k); if (!s) stores.set(k, (s = { s: { active: null, hover: null, draft: null, rev: 0, history: false }, ls: new Set() })); return s };

export function getCommentState(e: BlockHost): CommentState { return store(e).s }
export function setCommentState(e: BlockHost, patch: Partial<CommentState>) {
  const st = store(e);
  const next = { ...st.s, ...patch };
  if ((Object.keys(patch) as (keyof CommentState)[]).every(k => st.s[k] === next[k])) return;
  st.s = next; st.ls.forEach(l => l());
  // commented words take their class from commentMarkClass: the editor redraws them
  if (patch.active !== undefined || patch.hover !== undefined || patch.rev !== undefined) e.redraw?.();
}
/** The document changed (an edit took commented words away, another device's version arrived): the
 *  editor calls this after a Change so the panel re-reads its threads. */
export function commentsChanged(e: BlockHost) { setCommentState(e, { rev: getCommentState(e).rev + 1 }) }
export function setActiveComment(e: BlockHost, id: string | null) { setCommentState(e, { active: id }) }

/** The editor's comment state, redrawn when it changes. */
export function useCommentState(e: BlockHost): CommentState {
  const st = store(e);
  return useSyncExternalStore(l => { st.ls.add(l); return () => { st.ls.delete(l) } }, () => st.s);
}

/** Run a comment op and tell everyone showing threads. */
export function execComment(e: BlockHost, op: Parameters<BlockHost["exec"]>[0] | Record<string, unknown>) {
  const c = e.exec(op as Parameters<BlockHost["exec"]>[0]);
  commentsChanged(e);
  return c;
}

/** Who writes here (设置 › 通用 › 你的资料; the signed-in name on the web). */
export const me = (e: BlockHost) => e.user ?? tr(e, "我");

// --- the threads as the pane shows them -------------------------------------------------------

export interface Anchors {
  /** Thread ids in the page's order, by where their anchor first is. */
  order: string[];
  /** What each anchor covers now (`comments::anchor_texts`), a whole block by its label. */
  texts: Map<string, string>;
  /** The first block each thread is anchored in. */
  block: Map<string, BlockId>;
  /** Each thread's anchored length in characters (the innermost of overlapping ones is the shorter). */
  len: Map<string, number>;
}

/** Every block in the page's order: children, table cells and columns too. */
export function* walk(e: BlockHost, ids: BlockId[] = e.session.roots()): Generator<RenderBlock> {
  for (const id of ids) {
    const b = e.session.block(id);
    yield b;
    if (b.kind.t === "table") for (const row of b.kind.rows) for (const cell of row) yield* walk(e, cell.blocks);
    yield* walk(e, b.children);
  }
}

/** Every block in the page's order, a folded heading's hidden ones too and blocks without text
 *  (`session.units()` has only where a caret stops), cached per generation. */
const orders = new WeakMap<BlockHost, { gen: number; ids: BlockId[] }>();
export function order(e: BlockHost): BlockId[] {
  const gen = e.session.generation(), c = orders.get(e);
  if (c && c.gen === gen) return c.ids;
  const ids = [...walk(e)].map(b => b.id);
  orders.set(e, { gen, ids });
  return ids;
}

/** A block commented as a whole, in words (`comments::block_label`). */
export function blockLabel(e: BlockHost, b: RenderBlock): string {
  const short = (s: string) => [...(s.split("\n")[0] ?? "")].slice(0, 80).join("");
  const k = b.kind;
  const plain = () => b.spans.map(s => s.marks.inline ? "" : s.text).join("");
  switch (k.t) {
    case "code": return short(plain());
    case "image": return k.caption || k.src.split(/[\\/]/).pop() || tr(e, "图片");
    case "file": return k.file.name;
    case "board": return tr(e, "画板");
    case "dataTable": return tr(e, "数据表");
    case "table": return tr(e, "表格");
    case "divider": return tr(e, "分割线");
    case "countdown": return tr(e, "倒计时");
    default: return short(plain());
  }
}

const cache = new WeakMap<BlockHost, { key: string; threads: Thread[]; anchors: Anchors }>();
/** The threads and their anchors, read once per document generation and comment change. */
export function readComments(e: BlockHost): { threads: Thread[]; anchors: Anchors } {
  const key = `${e.session.generation()}:${getCommentState(e).rev}`;
  const c = cache.get(e);
  if (c && c.key === key) return c;
  const threads = e.session.threads?.() ?? [];
  const anchors: Anchors = { order: [], texts: new Map(), block: new Map(), len: new Map() };
  const add = (id: string, b: BlockId, text: string, sep: string) => {
    if (!anchors.block.has(id)) { anchors.order.push(id); anchors.block.set(id, b) }
    const was = anchors.texts.get(id);
    anchors.texts.set(id, was ? was + sep + text : text);
    anchors.len.set(id, (anchors.len.get(id) ?? 0) + text.length);
  };
  if (threads.length) for (const b of walk(e)) {
    for (const id of b.comments) add(id, b.id, blockLabel(e, b), " ");
    // a run split by other marks joins up; another block's part comes after a space
    const here = new Set<string>();
    for (const s of b.spans) for (const id of s.marks.comments ?? []) { add(id, b.id, s.text, here.has(id) ? "" : " "); here.add(id) }
  }
  const out = { key, threads, anchors };
  cache.set(e, out);
  return out;
}

/** The threads read live: redrawn on a comment change. */
export function useThreads(e: BlockHost) { useCommentState(e); return readComments(e) }

/** What a card quotes: its words now, a block's label, or the words last seen (原文已删除). */
export function quoteOf(e: BlockHost, t: Thread, a: Anchors): string {
  if (t.whole) return tr(e, "全文评论");
  return a.texts.get(t.id) || t.quote;
}

/** The pane's threads: open, anchored in the page, in its order (`pane_threads`). */
export function paneThreads(threads: Thread[], a: Anchors): Thread[] {
  return threads.filter(t => !t.solved && !t.whole && t.anchored && a.block.has(t.id))
    .sort((x, y) => a.order.indexOf(x.id) - a.order.indexOf(y.id));
}

// --- for the editor's text (L2) ---------------------------------------------------------------

/** The class for words carrying `ids` (`marks.comments`): underlined while a thread on them is open,
 *  filled (`--q-comment-bg`) while one is pointed at, deeper (`--q-comment-bg-active`) while one is
 *  picked; null when none is open (solved threads leave their words plain). */
export function commentMarkClass(e: BlockHost, ids: string[] | undefined, s: CommentState = getCommentState(e)): string | null {
  if (!ids?.length) return null;
  const open = new Set(readComments(e).threads.filter(t => !t.solved).map(t => t.id));
  if (!ids.some(i => open.has(i))) return null;
  if (s.active && ids.includes(s.active)) return "qb-comments-mark qb-comments-on";
  if (s.hover && ids.includes(s.hover)) return "qb-comments-mark qb-comments-lit";
  return "qb-comments-mark";
}

/** The thread a click on words carrying `ids` picks: the innermost (shortest) open one (`comment_at`). */
export function commentAt(e: BlockHost, ids: string[] | undefined): string | null {
  if (!ids?.length) return null;
  const { threads, anchors } = readComments(e);
  let best: string | null = null;
  for (const id of ids) {
    if (!threads.some(t => t.id === id && !t.solved)) continue;
    if (best === null || (anchors.len.get(id) ?? 0) < (anchors.len.get(best) ?? 0)) best = id;
  }
  return best;
}

/** The ids of the open threads, for the editor's own drawing. */
export function liveComments(e: BlockHost): Set<string> { return new Set(readComments(e).threads.filter(t => !t.solved).map(t => t.id)) }

/** 评论 (⌘⌥M, the format bar): a card for a new comment on what is selected (`start_comment`).
 *  False when nothing is (the editor says 先选中文字或块). */
export function startComment(e: BlockHost, at?: { selection?: Selection; extra?: Extra }): boolean {
  const sel = at?.selection ?? e.session.selection();
  const extra = at?.extra ?? null;
  const blocks = extra && "blocks" in extra ? extra.blocks : null;
  let quote = "";
  if (blocks?.length) quote = blocks.map(b => blockLabel(e, e.session.block(b))).join(" ");
  else {
    const units = order(e);
    let [a, b] = [sel.anchor, sel.head];
    const ia = units.indexOf(a.block), ib = units.indexOf(b.block);
    if (ia > ib || (ia === ib && a.offset > b.offset)) [a, b] = [b, a];
    for (let i = Math.min(ia, ib); i <= Math.max(ia, ib) && i >= 0; i++) {
      const text = plainOf(e.session.block(units[i]!).spans);
      const part = text.slice(units[i] === a.block ? a.offset : 0, units[i] === b.block ? b.offset : text.length);
      if (part) quote += (quote ? " " : "") + part;
      if (quote.length > 200) break;
    }
  }
  if (!quote.trim()) return false;
  setCommentState(e, { draft: { selection: sel, extra, quote, text: "", page: false }, active: null });
  return true;
}

/** 全文评论 started from the top bar: a draft on the page itself. */
export function startPageComment(e: BlockHost) {
  setCommentState(e, { draft: { selection: e.session.selection(), extra: null, quote: tr(e, "全文评论"), text: "", page: true }, active: null });
}

export const plainOf = (spans: Span[]) => spans.map(s => s.text).join("");
/** Text typed in a box as the engine takes it (plain; @ documents and pictures are not on the web yet). */
export const spansOf = (text: string): Span[] => [{ text: text.trim(), marks: {} }];

/** Send the draft: its selection back, then 评论 on it; the new thread picked. */
export function sendDraft(e: BlockHost): string | null {
  const d = getCommentState(e).draft;
  if (!d || !d.text.trim()) return null;
  let c;
  if (d.page) c = execComment(e, { op: "addPageComment", author: me(e), spans: spansOf(d.text) });
  else {
    e.exec({ op: "select", selection: d.selection, extra: d.extra ?? undefined });
    c = execComment(e, { op: "addComment", author: me(e), spans: spansOf(d.text) });
  }
  const id = c.comment ?? null;
  setCommentState(e, { draft: null, active: d.page ? null : id });
  return id;
}

/** The part of the draft's selection in block `id`, [from, to) in UTF-16, for the editor to fill
 *  as it does a picked thread's words (the words a new comment is on). */
export function draftRange(e: BlockHost, id: BlockId, s: CommentState = getCommentState(e)): [number, number] | null {
  const d = s.draft;
  if (!d || d.page) return null;
  if (d.extra && "blocks" in d.extra) return d.extra.blocks.includes(id) ? [0, plainOf(e.session.block(id).spans).length] : null;
  const units = order(e);
  let [a, b] = [d.selection.anchor, d.selection.head];
  if (units.indexOf(a.block) > units.indexOf(b.block) || (a.block === b.block && a.offset > b.offset)) [a, b] = [b, a];
  const i = units.indexOf(id);
  if (i < units.indexOf(a.block) || i > units.indexOf(b.block)) return null;
  const len = plainOf(e.session.block(id).spans).length;
  const from = id === a.block ? Math.min(a.offset, len) : 0, to = id === b.block ? Math.min(b.offset, len) : len;
  return from < to ? [from, to] : null;
}

// --- small helpers the cards share ------------------------------------------------------------

/** When a reply was written, as 搜索 says it (`ui::format_visit`): 刚刚, N 分钟前, 今天 14:05, 12月6日 14:05, 2025年12月6日. */
export function when(e: BlockHost, ms: number, now = Date.now()): string {
  const ago = Math.max(0, (now - ms) / 1000);
  if (ago < 60) return tr(e, "刚刚");
  if (ago < 3600) return `${Math.floor(ago / 60)} ${tr(e, "分钟前")}`;
  const d = new Date(ms), p = (n: number) => String(n).padStart(2, "0");
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
  const same = (x: Date) => x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() && x.getDate() === d.getDate();
  const names = ["今天", "昨天", "前天"];
  for (let back = 0; back < 3; back++) if (same(new Date(now - back * 86_400_000))) return `${tr(e, names[back]!)} ${hm}`;
  if (d.getFullYear() === new Date(now).getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

/** An avatar's colour slot: `Avatar::tinted`'s hash (h·31 + each char, wrapping u32) over the 9 chips. */
export function tint(name: string): number {
  let h = 0;
  for (const ch of name.trim()) h = (Math.imul(h, 31) + ch.codePointAt(0)!) >>> 0;
  return h % 9;
}
export const initial = (name: string) => ([...name.trim()][0] ?? "?").toUpperCase();

/** 回应's choices (飞书's 默认表情, the first row). */
export const REACTIONS = ["👍", "👌", "😊", "🎉", "❤️", "👏", "🙏", "😂", "🤔", "✅"];

/** A reply's reactions grouped: each emoji with who gave it, in the order first given. */
export function reactionsOf(r: { reactions: [string, string][] }): [string, string[]][] {
  const out = new Map<string, string[]>();
  for (const [emoji, who] of r.reactions) { const l = out.get(emoji); if (l) l.push(who); else out.set(emoji, [who]) }
  return [...out];
}
