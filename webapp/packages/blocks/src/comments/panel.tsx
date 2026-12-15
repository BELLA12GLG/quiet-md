// 评论栏 (src/editor/comments.rs `comment_layer`, docs/design/comments-feishu.md): the threads at the
// page's right, each card level with its anchor (`top`), pushed apart so none overlap, the picked one
// exactly level and sliding there (飞书's transform 0.3s); without `top` they stack in the page's
// order. 评论（N）, 历史评论 and >> in the head. A narrow window (a phone) shows the picked thread, a
// new comment or the list in a sheet at the bottom instead.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { BlockHost, Thread } from "../host";
import { tr } from "../host";
import { Button, Popover, PopoverAnchor, PopoverContent, Tooltip } from "../ui/index";
import { Icon } from "../ui/icon";
import { Avatar, Box, DraftCard, QuoteLine, ReplyRow, SendRow, ThreadCard, canHover } from "./card";
import { execComment, getCommentState, me, paneThreads, quoteOf, readComments, setCommentState, spansOf, useCommentState, useThreads, when } from "./state";

/** The pane: its cards' width and the room round them (飞书: 270 in 295). */
export const CARD_W = 270, PAD = 12, COLUMN = CARD_W + 2 * PAD + 1;
/** The head, 评论（N）; between two cards pushed apart; a card not measured yet; below the last. */
const HEAD = 40, CARD_GAP = 20, CARD_H = 96, CARD_END = 40;
/** A pane narrower than this has no column: the sheet at the bottom (`COLUMN_MIN_PANE`). */
export const COLUMN_MIN_PANE = 600;

type How = "card" | "step" | "sent" | "sheet";
export interface CommentsPanelProps {
  editor: BlockHost;
  /** The picked thread, when the editor keeps it (a click in commented words); else the panel's own. */
  active?: string | null;
  onActive?(id: string | null, how: How): void;
  /** Where each card's anchor is, in px from the panel's top (thread id → y; `draft` for a new
   *  comment's): cards level with their words, as 飞书's. Absent, they stack. */
  top?: Record<string, number> | Map<string, number>;
  /** >>: the editor folds the pane (marks in the margin instead). */
  onFold?(): void;
  /** Where 全文评论 show: in the pane (default) or at the page's end (`PageComments`). */
  pageComments?: "panel" | "page";
  /** column beside the page, sheet at the bottom, or by the window's width. */
  layout?: "auto" | "column" | "sheet";
  /** The sheet listing every thread (the top bar's 评论 on a phone). */
  sheet?: boolean;
  onSheet?(open: boolean): void;
}

const narrowQuery = `(max-width: ${COLUMN_MIN_PANE - 1}px)`;
export function useNarrow() {
  return useSyncExternalStore(l => { const m = matchMedia(narrowQuery); m.addEventListener("change", l); return () => m.removeEventListener("change", l) }, () => matchMedia(narrowQuery).matches);
}

/** 评论（N）: the pane's threads, and a new comment being written (飞书 counts it). */
export function useOpenCount(editor: BlockHost): number {
  const st = useCommentState(editor);
  const { threads, anchors } = readComments(editor);
  return paneThreads(threads, anchors).length + (st.draft && !st.draft.page ? 1 : 0);
}

const at = (top: CommentsPanelProps["top"], k: string) => top instanceof Map ? top.get(k) : top?.[k];

export function CommentsPanel(p: CommentsPanelProps) {
  const { editor } = p;
  const st = useCommentState(editor);
  const { threads, anchors } = useThreads(editor);
  const narrow = useNarrow();
  const sheetMode = p.layout === "sheet" || (p.layout !== "column" && narrow);
  // the editor's pick wins: kept in the shared state so the words and the cards agree
  useEffect(() => { if (p.active !== undefined) setCommentState(editor, { active: p.active }) }, [editor, p.active]);
  const pane = useMemo(() => paneThreads(threads, anchors), [threads, anchors]);
  const whole = threads.filter(t => t.whole && !t.solved);
  const gone = threads.filter(t => !t.whole && !t.solved && !t.anchored);
  const pick = (id: string | null, how: How) => {
    setCommentState(editor, { active: id, draft: id && getCommentState(editor).draft && !getCommentState(editor).draft!.text.trim() ? null : getCommentState(editor).draft });
    p.onActive?.(id, how);
  };
  const step = (id: string, down: boolean) => {
    const i = pane.findIndex(t => t.id === id);
    const next = pane[i + (down ? 1 : -1)];
    if (next) pick(next.id, "step");
  };
  const card = (t: Thread, sheet = false, onPick = pick) => {
    const i = pane.findIndex(x => x.id === t.id);
    return <ThreadCard key={t.id} editor={editor} thread={t} quote={quoteOf(editor, t, anchors)} active={st.active === t.id} sheet={sheet}
      onStep={i >= 0 ? down => step(t.id, down) : undefined} hasNext={i >= 0 && i < pane.length - 1} hasPrev={i > 0} onPick={onPick} />;
  };
  const count = pane.length + (st.draft && !st.draft.page ? 1 : 0);
  const sections = <>
    {p.pageComments !== "page" && whole.length > 0 && <><div className="qb-comments-section">{tr(editor, "全文评论")}</div>{whole.map(t => card(t))}</>}
    {gone.length > 0 && <><div className="qb-comments-section">{tr(editor, "原文已删除")}</div>{gone.map(t => card(t))}</>}
  </>;

  if (sheetMode) return <Sheet {...p} count={count} pane={pane} card={card} sections={sections} pick={pick} />;

  return <aside className="qb-comments-panel" style={{ width: COLUMN }} onMouseDown={e => { if (e.target === e.currentTarget) pick(null, "card") }}>
    <Head editor={editor} count={count} onFold={p.onFold} />
    {p.top
      ? <Placed editor={editor} top={p.top} pane={pane} card={card} pick={pick} />
      : <div className="qb-comments-stack">
          {st.draft && !st.draft.page && <DraftCard editor={editor} onSent={id => p.onActive?.(id, "sent")} />}
          {pane.map(t => card(t))}
          {count === 0 && !whole.length && !gone.length && <div className="qb-comments-empty">{tr(editor, "还没有评论")}</div>}
        </div>}
    {(whole.length > 0 || gone.length > 0) && <div className="qb-comments-stack">{sections}</div>}
  </aside>;
}

/** 评论（N）, 历史评论 and >>; the cards scroll under it. */
function Head({ editor, count, onFold, onClose }: { editor: BlockHost; count: number; onFold?(): void; onClose?(): void }) {
  const { history } = useCommentState(editor);
  // a phone's sheet: 历史评论 floats at the page's top right instead (HistoryFloat)
  const narrow = useNarrow();
  const setHistory = (f: boolean | ((h: boolean) => boolean)) => setCommentState(editor, { history: typeof f === "function" ? f(getCommentState(editor).history) : f });
  return <Popover open={history && !narrow} onOpenChange={setHistory}>
    <PopoverAnchor render={<div className="qb-comments-panel-head">
        <span className="qb-comments-title">{tr(editor, "评论")}（{count}）</span>
        <HeadTool label={tr(editor, "历史评论")} icon="editor/history" on={history} onClick={() => setHistory(h => !h)} />
        {onFold && <HeadTool label={tr(editor, "收起评论")} icon="chevrons-right" onClick={onFold} />}
        {onClose && <HeadTool label={tr(editor, "关闭")} icon="x" onClick={onClose} />}
      </div>} />
    <PopoverContent align="end" className="qb-comments-history-pop" initialFocus={false}>
      <CommentHistory editor={editor} />
    </PopoverContent>
  </Popover>;
}

function HeadTool({ label, icon, onClick, on }: { label: string; icon: string; onClick(): void; on?: boolean }) {
  // >>: two chevrons drawn close (no such glyph in the set)
  const glyph = icon === "chevrons-right"
    ? <span className="qb-comments-chevrons"><Icon name="chevron-right" size={16} /><Icon name="chevron-right" size={16} /></span>
    : <Icon name={icon} size={16} />;
  const b = <Button size="icon-xs" aria-label={label} selected={on} className="qb-comments-tool" onClick={e => { e.stopPropagation(); onClick() }}>{glyph}</Button>;
  return canHover() ? <Tooltip label={label} side="bottom">{b}</Tooltip> : b;
}

/** Cards level with their anchors: the picked one (or the draft being typed) exactly level, the
 *  others pushed up or down `CARD_GAP` apart; each slides to its new place. A card picked by a click
 *  on it stays where it stood (it only opens its reply box); picked another way it goes to its words. */
function Placed({ editor, top, pane, card, pick }: { editor: BlockHost; top: NonNullable<CommentsPanelProps["top"]>; pane: Thread[]; card(t: Thread, sheet?: boolean, onPick?: (id: string | null, how: How) => void): React.ReactNode; pick(id: string | null, how: How): void }) {
  const st = useCommentState(editor);
  const [heights, setHeights] = useState<Map<string, number>>(new Map());
  const [ready, setReady] = useState(false);
  const shown = useRef(new Map<string, number>());
  const pin = useRef<{ id: string; off: number } | null>(null);
  const ro = useRef<ResizeObserver | null>(null);
  const els = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    ro.current = new ResizeObserver(es => setHeights(h => {
      let n: Map<string, number> | null = null;
      for (const e of es) { const k = (e.target as HTMLElement).dataset.key!, v = Math.ceil(e.target.getBoundingClientRect().height); if (h.get(k) !== v) (n ??= new Map(h)).set(k, v) }
      return n ?? h;
    }));
    els.current.forEach(el => ro.current!.observe(el));
    const t = setTimeout(() => setReady(true), 50);
    return () => { ro.current?.disconnect(); clearTimeout(t) };
  }, []);
  const measure = (k: string) => (el: HTMLElement | null) => {
    const was = els.current.get(k);
    if (was === el) return;
    if (was) ro.current?.unobserve(was);
    if (el) { els.current.set(k, el); ro.current?.observe(el) } else els.current.delete(k);
  };
  const draft = st.draft && !st.draft.page ? st.draft : null;
  const items: { key: string; want: number }[] = [];
  if (draft) items.push({ key: "draft", want: at(top, "draft") ?? at(top, pane[0]?.id ?? "") ?? HEAD });
  for (const t of pane) { const y = at(top, t.id); if (y !== undefined) items.push({ key: t.id, want: y }) }
  items.sort((a, b) => a.want - b.want);
  const h = (k: string) => heights.get(k) ?? CARD_H;
  const lead = draft && !st.active ? "draft" : st.active;
  if (pin.current && pin.current.id !== st.active) pin.current = null;
  const ys: number[] = [];
  const i = items.findIndex(x => x.key === lead);
  if (i >= 0) {
    ys[i] = items[i]!.want + (pin.current?.id === lead ? pin.current.off : 0);
    for (let j = i + 1; j < items.length; j++) ys[j] = Math.max(items[j]!.want, ys[j - 1]! + h(items[j - 1]!.key) + CARD_GAP);
    for (let j = i - 1; j >= 0; j--) ys[j] = Math.min(items[j]!.want, ys[j + 1]! - CARD_GAP - h(items[j]!.key));
  } else for (let j = 0; j < items.length; j++) ys[j] = Math.max(items[j]!.want, j ? ys[j - 1]! + h(items[j - 1]!.key) + CARD_GAP : HEAD);
  const low = items.reduce((m, x, j) => Math.max(m, ys[j]! + h(x.key)), HEAD);
  useLayoutEffect(() => { shown.current = new Map(items.map((x, j) => [x.key, ys[j]! - x.want])) });
  const onPick = (id: string | null, how: How) => {
    // picked by a click on it: it stays where it stood below its anchor
    // (pushed down below them; one pushed up goes back to its words, the others making room)
    if (id && how === "card") { const off = shown.current.get(id) ?? 0; pin.current = off > 0 ? { id, off } : null }
    pick(id, how);
  };
  const byId = new Map(pane.map(t => [t.id, t]));
  return <div className="qb-comments-placed" data-ready={ready || undefined} style={{ height: low + CARD_END - HEAD }}>
    {items.map((x, j) => <div key={x.key} ref={measure(x.key)} data-key={x.key} className="qb-comments-slot" style={{ transform: `translateY(${ys[j]! - HEAD}px)` }}>
      {x.key === "draft" ? <DraftCard editor={editor} /> : card(byId.get(x.key)!, false, onPick)}
    </div>)}
  </div>;
}

/** A phone's sheet at the bottom: the new comment, the picked thread, or every thread. */
function Sheet({ editor, sheet, onSheet, count, pane, card, sections, pick }: CommentsPanelProps & { count: number; pane: Thread[]; card(t: Thread, sheet?: boolean): React.ReactNode; sections: React.ReactNode; pick(id: string | null, how: How): void }) {
  const st = useCommentState(editor);
  const { threads } = readComments(editor);
  const one = st.active ? threads.find(t => t.id === st.active) : undefined;
  const draft = st.draft && !st.draft.page;
  if (!draft && !one && !sheet) return null;
  const close = () => { setCommentState(editor, { draft: null }); pick(null, "sheet"); onSheet?.(false) };
  return <div className="qb-comments-sheet" onMouseDown={e => e.stopPropagation()}>
    <div className="qb-comments-sheet-in">
      <div className="qb-comments-grab" />
      {draft ? <DraftCard editor={editor} />
        : one ? <>
            {sheet && <button type="button" className="qb-comments-back" onClick={() => pick(null, "sheet")}><Icon name="chevron-left" size={16} />{tr(editor, "全部评论")}</button>}
            {card(one, true)}
          </>
        : <>
            <Head editor={editor} count={count} onClose={close} />
            <div className="qb-comments-stack">
              {pane.map(t => card(t))}
              {sections}
              {count === 0 && <div className="qb-comments-empty">{tr(editor, "还没有评论")}</div>}
            </div>
          </>}
      {(draft || one) && <button type="button" aria-label={tr(editor, "关闭")} className="qb-comments-sheet-x" onClick={close}><Icon name="x" size={16} /></button>}
    </div>
  </div>;
}

/** 历史评论 with no pane to hang from (no open comments, the pane folded, a phone): at the page's top right
 *  as it scrolls (comments.rs history_popover: top 4, right 12), from the 文档 menu. */
export function HistoryFloat({ editor }: { editor: BlockHost }) {
  const { history } = useCommentState(editor);
  return <Popover open={history} onOpenChange={o => setCommentState(editor, { history: o })}>
    <PopoverAnchor render={<div className="qb-comments-history-anchor" />} />
    <PopoverContent align="end" className="qb-comments-history-pop" initialFocus={false}>
      <CommentHistory editor={editor} />
    </PopoverContent>
  </Popover>;
}

/** 历史评论: the solved threads, the last solved first, each with 重新打开 and 🗑 (`history_popover`). */
export function CommentHistory({ editor }: { editor: BlockHost }) {
  const { threads, anchors } = useThreads(editor);
  const solved = threads.filter(t => t.solved).sort((a, b) => b.solved!.at - a.solved!.at);
  return <div className="qb-comments-history">
    <div className="qb-comments-history-head">{tr(editor, "历史评论")}</div>
    <div className="qb-comments-history-list">
      {solved.length === 0 && <div className="qb-comments-history-empty"><Icon name="editor/comment" size={40} /><span>{tr(editor, "在这可查看所有已解决的评论")}</span></div>}
      {solved.map(t => <div key={t.id} className="qb-comments-history-item" data-thread={t.id}>
        <div className="qb-comments-history-row">
          <span className="qb-comments-history-label">{tr(editor, "已解决此评论")}</span>
          <Button variant="ghost" size="xs" className="qb-comments-reopen" onClick={() => execComment(editor, { op: "solveComment", id: t.id, by: null })}>{tr(editor, "重新打开")}</Button>
          <span className="qb-comments-vsep" />
          <Button size="icon-xs" aria-label={tr(editor, "删除")} className="qb-comments-tool" onClick={() => execComment(editor, { op: "deleteComment", id: t.id })}><Icon name="bin" size={16} /></Button>
        </div>
        <div className="qb-comments-history-quote"><QuoteLine editor={editor} text={quoteOf(editor, t, anchors)} on={false} gone={!t.anchored && !t.whole} /></div>
        {t.replies.map(r => <div key={r.id} className="qb-comments-reply">
          <Avatar name={r.author} />
          <div className="qb-comments-reply-main">
            <div className="qb-comments-reply-head"><span className="qb-comments-name">{r.author}</span><span className="qb-comments-when">{when(editor, r.at)}</span></div>
            <div className="qb-comments-text">{r.spans.map(s => s.text).join("")}</div>
          </div>
        </div>)}
      </div>)}
    </div>
  </div>;
}

/** 全文评论 at the page's end (`page_comments`): its title over a rule, each comment on the page
 *  oldest first, and the box to write another. Shown when there are some, or `open` (the top bar's
 *  评论 on a page without comments). */
export function PageComments({ editor, open }: { editor: BlockHost; open?: boolean }) {
  const { threads } = useThreads(editor);
  const [text, setText] = useState("");
  const whole = threads.filter(t => t.whole && !t.solved);
  // opened (start_page_comment): brought into view, the box takes the keys
  const box = useRef<HTMLTextAreaElement | null>(null), sec = useRef<HTMLElement>(null);
  useEffect(() => { if (open) { sec.current?.scrollIntoView({ block: "nearest" }); box.current?.focus({ preventScroll: true }) } }, [open]);
  if (!whole.length && !open) return null;
  // done with: the page draft goes (the section stays while the page has comments)
  const done = () => { setText(""); if (getCommentState(editor).draft?.page) setCommentState(editor, { draft: null }) };
  const send = () => { if (!text.trim()) return; execComment(editor, { op: "addPageComment", author: me(editor), spans: spansOf(text) }); done() };
  return <section ref={sec} className="qb-comments-page" contentEditable={false} onMouseDown={e => e.stopPropagation()}>
    <div className="qb-comments-page-title">{tr(editor, "全文评论")}</div>
    {whole.flatMap(t => t.replies.map(r => <ReplyRow key={r.id} editor={editor} thread={t} reply={r} open flat />))}
    <Box value={text} onChange={setText} placeholder={tr(editor, "输入评论")} onSubmit={send} onEscape={done} inputRef={el => { box.current = el }} />
    {(text.trim() || open) && <SendRow editor={editor} onCancel={done} onSend={send} label={tr(editor, "发送")} />}
  </section>;
}

/** 展开评论: the tab at the page's top right while the pane is folded. */
export function UnfoldTab({ editor, onClick }: { editor: BlockHost; onClick(): void }) {
  const b = <button type="button" className="qb-comments-unfold" aria-label={tr(editor, "展开评论")} onClick={onClick}><Icon name="editor/comment" size={16} /></button>;
  return canHover() ? <Tooltip label={tr(editor, "展开评论")} side="left">{b}</Tooltip> : b;
}
