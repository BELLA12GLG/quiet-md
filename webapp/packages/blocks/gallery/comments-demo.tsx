// The gallery's 评论 demo: the page's words as the editor (L2) will draw them (commented words
// underlined, filled while picked; selected words get the format bar's 评论), the pane beside them
// with each card level with its words, 全文评论 at the page's end. A phone: the sheet at the bottom.
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from "react";
import type { BlockId, RenderBlock, Selection } from "@quiet/core";
import type { BlockHost } from "../src/host";
import { tr } from "../src/host";
import { Button } from "../src/ui/index";
import { Icon } from "../src/ui/icon";
import { CommentButton } from "../src/comments/button";
import { CommentsPanel, PageComments, UnfoldTab, useOpenCount } from "../src/comments/panel";
import { blockLabel, commentAt, commentMarkClass, draftRange, readComments, setCommentState, useCommentState } from "../src/comments/state";

export function CommentsDemo({ editor }: { editor: BlockHost }) {
  const st = useCommentState(editor);
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const page = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<Map<string, number>>(new Map());
  const [folded, setFolded] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [bar, setBar] = useState<{ x: number; y: number } | null>(null);
  const count = useOpenCount(editor);
  const { anchors } = readComments(editor);

  // each card's anchor: the top of its words' first line (or its block), from the pane's top
  const measure = useCallback(() => {
    const p = pane.current, root = page.current;
    if (!p || !root) return;
    const base = p.getBoundingClientRect().top;
    const next = new Map<string, number>();
    for (const [id, block] of anchors.block) {
      const el = root.querySelector(`[data-comments~="${id}"]`) ?? root.querySelector(`[data-block="${block}"]`);
      if (el) next.set(id, Math.round(el.getBoundingClientRect().top - base));
    }
    const d = st.draft;
    if (d && !d.page) {
      const el = root.querySelector(".qb-comments-draft-mark") ?? root.querySelector(`[data-block="${d.selection.anchor.block}"]`);
      if (el) next.set("draft", Math.round(el.getBoundingClientRect().top - base));
    }
    setTop(was => (was.size === next.size && [...next].every(([k, v]) => was.get(k) === v) ? was : next));
  }, [anchors, st.draft]);
  useLayoutEffect(measure);
  useEffect(() => { addEventListener("resize", measure); return () => removeEventListener("resize", measure) }, [measure]);

  // the page's selection, as the engine keeps it; the format bar's 评论 over it
  const onUp = () => {
    const s = getSelection();
    if (!s || s.isCollapsed || !s.anchorNode || !s.focusNode) { setBar(null); return }
    const a = posOf(s.anchorNode, s.anchorOffset), h = posOf(s.focusNode, s.focusOffset);
    if (!a || !h) return;
    editor.exec({ op: "select", selection: { anchor: a, head: h } as Selection });
    const r = s.getRangeAt(0).getBoundingClientRect();
    setBar({ x: r.left + r.width / 2, y: r.top + scrollY });
  };
  const onClickPage = (e: React.MouseEvent) => {
    if (getSelection()?.isCollapsed === false) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-comments]");
    const id = el ? commentAt(editor, el.dataset.comments!.split(" ")) : null;
    // a click in commented words picks its card; one beside them lets go (飞书)
    setCommentState(editor, { active: id });
    if (id) setSheet(false);
    setBar(null);
  };
  const reveal = (id: string | null, how: string) => {
    if (!id || how !== "step") return;
    const b = anchors.block.get(id);
    page.current?.querySelector(`[data-comments~="${id}"], [data-block="${b}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return <div className="qb-comments-demo">
    <div className="qb-comments-demo-page q-editor" ref={page} onMouseUp={onUp} onClick={onClickPage}>
      {editor.session.roots().map(id => <DemoBlock key={id} editor={editor} id={id} redraw={redraw} />)}
      <PageComments editor={editor} />
    </div>
    {!folded && <div ref={pane} className="qb-comments-demo-pane">
      <CommentsPanel editor={editor} top={top} onFold={() => { setFolded(true); setCommentState(editor, { active: null }) }} pageComments="page"
        onActive={reveal} sheet={sheet} onSheet={setSheet} />
    </div>}
    {folded && <div className="qb-comments-demo-unfold"><UnfoldTab editor={editor} onClick={() => setFolded(false)} /></div>}
    {bar && <div className="qb-comments-demo-bar" style={{ left: bar.x, top: bar.y - 44 }} onMouseDown={e => e.preventDefault()} onMouseUp={e => e.stopPropagation()}>
      <CommentButton editor={editor} onStart={() => { setBar(null); setFolded(false); getSelection()?.removeAllRanges() }} />
    </div>}
    <div className="qb-comments-demo-fab">
      <Button variant="outline" size="sm" onClick={() => { setCommentState(editor, { active: null }); setSheet(s => !s) }}><Icon name="editor/comment" size={16} />{tr(editor, "评论")} {count}</Button>
    </div>
  </div>;
}

/** Where a point of the DOM selection is in the engine's terms: a block and a UTF-16 offset. */
function posOf(node: Node, offset: number): { block: BlockId; offset: number } | null {
  const el = (node.nodeType === Node.TEXT_NODE ? node.parentElement : node as HTMLElement)?.closest<HTMLElement>("[data-off]");
  if (!el) { const b = (node as HTMLElement).closest?.("[data-text-block]") as HTMLElement | null; return b ? { block: +b.dataset.textBlock!, offset: 0 } : null }
  const block = +el.closest<HTMLElement>("[data-text-block]")!.dataset.textBlock!;
  return { block, offset: +el.dataset.off! + (node.nodeType === Node.TEXT_NODE ? offset : 0) };
}

function DemoBlock({ editor, id, redraw }: { editor: BlockHost; id: BlockId; redraw(): void }) {
  const st = useCommentState(editor);
  const [, re] = useReducer((x: number) => x + 1, 0);
  useEffect(() => editor.subscribe?.(id, re), [editor, id]);
  const b = editor.session.block(id);
  const kids = b.children.length > 0 && <div className="qb-comments-demo-kids">{b.children.map(c => <DemoBlock key={c} editor={editor} id={c} redraw={redraw} />)}</div>;
  const live = b.comments.some(c => readComments(editor).threads.some(t => t.id === c && !t.solved));
  const bar = live && <span className="qb-comments-blockbar" data-on={(st.active && b.comments.includes(st.active)) || undefined} />;
  const k = b.kind;
  const text = <Words editor={editor} b={b} />;
  let body: ReactNode;
  switch (k.t) {
    case "heading": body = <div className={`qb-comments-demo-h qb-comments-demo-h${Math.min(k.level, 3)}`} data-text-block={id}>{text}</div>; break;
    case "text": case "bullet": case "ordered": case "todo":
      body = <div className="qb-comments-demo-p" data-text-block={id}>{k.t === "bullet" ? "• " : k.t === "todo" ? (k.done ? "☑ " : "☐ ") : k.t === "ordered" ? "1. " : ""}{text}</div>; break;
    case "code": body = <pre className="qb-comments-demo-code" data-text-block={id}>{text}</pre>; break;
    case "divider": body = <hr className="qb-comments-demo-hr" />; break;
    case "quote": case "callout": case "grid": case "column": body = null; break;
    // the rich blocks are drawn by their own components in the app; here a stand-in with their label
    default: body = <div className="qb-comments-demo-object">{k.t} · {blockLabel(editor, b)}</div>;
  }
  return <div className="qb-comments-demo-block" data-block={id} data-kind={k.t}>{bar}{body}{kids}</div>;
}

/** A block's words, commented ones marked (`commentMarkClass`), the draft's range filled. */
function Words({ editor, b }: { editor: BlockHost; b: RenderBlock }) {
  const st = useCommentState(editor);
  const draft = draftRange(editor, b.id, st);
  const out: ReactNode[] = [];
  let at = 0;
  b.spans.forEach((s, i) => {
    const from = at; at += s.text.length;
    if (s.marks.inline) { out.push(<span key={i} data-off={from} className="qb-comments-demo-inline">[{s.marks.inline.t}]</span>); return }
    // split where the draft's range starts and ends: its part filled as a picked thread's
    const cuts = [from, at];
    if (draft) for (const c of draft) if (c > from && c < at) cuts.splice(-1, 0, c);
    for (let j = 0; j < cuts.length - 1; j++) {
      const [x, y] = [cuts[j]!, cuts[j + 1]!];
      const inDraft = draft && x >= draft[0] && y <= draft[1];
      const cls = [commentMarkClass(editor, s.marks.comments, st), inDraft && "qb-comments-mark qb-comments-draft-mark", s.marks.bold && "qb-comments-demo-b", s.marks.code && "qb-comments-demo-c"].filter(Boolean).join(" ");
      out.push(<span key={`${i}-${j}`} data-off={x} className={cls || undefined} data-comments={s.marks.comments?.join(" ")}
        style={{ color: s.marks.color ? `var(--doc-text-${s.marks.color})` : undefined }}>{s.text.slice(x - from, y - from)}</span>);
    }
  });
  if (!b.spans.length) out.push(<br key="br" />);
  return <>{out}</>;
}
