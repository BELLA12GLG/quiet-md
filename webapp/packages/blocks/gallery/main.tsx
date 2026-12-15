// 组件画廊: all-blocks.xml and extra.xml opened in the real engine (crates/web-core, L1's wasm),
// every block drawn: L3's components where registered, plain text for the rest (the editor, L2,
// draws those in the app). ?theme=dark, ?doc=extra, ?only=<kind>; the width is the window's.
import { StrictMode, useEffect, useMemo, useReducer, useState, type ComponentType, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { loadEngine } from "@quiet/core/engine";
import type { BlockId, Change, Op, RenderBlock, Span } from "@quiet/core";
import type { BlockHost, BlocksOp, BlocksSession } from "../src/host";
import { install } from "../src/index";
import { setHighlighter } from "../src/code/highlight";
import { mockBackend } from "./backend";
import { CommentsDemo } from "../src/comments/demo";
import { withExtras } from "./extras";
import allBlocks from "../../../../crates/core/tests/fixtures/all-blocks.xml?raw";
import extra from "./extra.xml?raw";
import "./ui.css";
import "./tokens.snapshot.css";
import "../src/styles.css";
import "./gallery.css";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";
if (q.get("docTheme")) document.documentElement.dataset.docTheme = q.get("docTheme")!;

const blocks = new Map<string, ComponentType<any>>();
const inlines = new Map<string, ComponentType<any>>();
let highlighter: import("../src/host").Highlighter | null = null;
install({ registerBlock: (t, C) => blocks.set(t, C), registerInline: (t, C) => inlines.set(t, C), registerHighlighter: h => { highlighter = h } });
(window as any).__highlighter = () => highlighter;

/** Per-block redraws, as L2's EditorStore does it. */
class Store {
  versions = new Map<BlockId, number>();
  listeners = new Map<BlockId, Set<() => void>>();
  structure = new Set<() => void>();
  apply(c: Change) {
    for (const id of c.blocks) { this.versions.set(id, (this.versions.get(id) ?? 0) + 1); this.listeners.get(id)?.forEach(l => l()) }
    if (c.structure || c.removed.length) this.structure.forEach(l => l());
    else for (const id of c.blocks) this.listeners.get(id)?.forEach(l => l());
  }
  subscribe(id: BlockId, l: () => void) {
    let s = this.listeners.get(id); if (!s) this.listeners.set(id, (s = new Set()));
    s.add(l); return () => { s!.delete(l) };
  }
}

function Inline({ span, block, offset, host }: { span: Span; block: BlockId; offset: number; host: BlockHost }) {
  const o = span.marks.inline!;
  const C = inlines.get(o.t);
  if (!C) return <span className="g-missing">[{o.t}]</span>;
  return <span contentEditable={false} className="q-inline-slot"><C object={o} block={block} offset={offset} editor={host} selected={false} /></span>;
}

function Spans({ b, host }: { b: RenderBlock; host: BlockHost }) {
  let at = 0;
  const out: ReactNode[] = [];
  b.spans.forEach((s, i) => {
    const off = at; at += s.text.length;
    if (s.marks.inline) { out.push(<Inline key={i} span={s} block={b.id} offset={off} host={host} />); return }
    const m = s.marks;
    let n: ReactNode = s.text;
    if (m.code) n = <code className="g-code">{n}</code>;
    if (m.bold) n = <b>{n}</b>;
    if (m.italic) n = <i>{n}</i>;
    if (m.underline) n = <u>{n}</u>;
    if (m.strike) n = <s>{n}</s>;
    if (m.link) n = <a href={m.link}>{n}</a>;
    const style = { color: m.color ? `var(--p-text-${m.color}, ${m.color})` : undefined, background: m.bg ? `var(--p-highlight-${m.bg}, ${m.bg})` : undefined };
    out.push(<span key={i} style={style} className={m.comments?.length ? "q-comment-mark" : undefined} data-comments={m.comments?.join(" ")}>{n}</span>);
  });
  if (!b.spans.length) out.push(<br key="br" />);
  return <>{out}</>;
}

function L2Code({ b }: { b: any }) {
  const text = b.spans.map((x: any) => x.text).join("");
  const hl = highlighter?.(text, b.kind.lang) ?? [];
  const out: React.ReactNode[] = []; let p = 0;
  for (const h of hl) { if (h.from > p) out.push(text.slice(p, h.from)); out.push(<span key={h.from} className={`qb-hl qb-hl-${h.cls}`}>{text.slice(h.from, h.to)}</span>); p = h.to }
  out.push(text.slice(p));
  return <pre className="q-text" data-text>{out}</pre>;
}

function Block({ id, host, store }: { id: BlockId; host: BlockHost; store: Store }) {
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  useEffect(() => store.subscribe(id, redraw), [id, store]);
  const b = host.session.block(id);
  const renderBlocks = (ids: BlockId[]) => ids.map(c => <Block key={c} id={c} host={host} store={store} />);
  const C = blocks.get(b.kind.t);
  const kids = b.children.length > 0 && b.kind.t !== "grid" ? <div className="g-children">{renderBlocks(b.children)}</div> : null;
  // ?l2: code blocks get their text as L2 gives it (`content`: a <pre> of the highlighter's spans)
  const content = q.has("l2") && b.kind.t === "code" ? <L2Code b={b} /> : undefined;
  if (C) return <div className="g-block g-rich" data-block={id} data-kind={b.kind.t}><C block={b} editor={host} renderBlocks={renderBlocks} selected={false} content={content} />{kids}</div>;
  const k = b.kind;
  const style = { textAlign: b.align, background: b.bg ? `var(--p-block-${b.bg}, ${b.bg})` : undefined } as const;
  switch (k.t) {
    case "heading": { const H = `h${Math.min(k.level, 6)}` as "h1"; return <div className="g-block" data-block={id}><H className={`g-h g-h${k.level}`} style={style}><Spans b={b} host={host} /></H>{kids}</div> }
    case "grid": return <div className="g-block g-grid" data-block={id}>{b.children.map(c => { const col = host.session.block(c); return <div key={c} className="g-col" style={{ flex: (col.kind as { ratio: number }).ratio }}>{renderBlocks(col.children)}</div> })}</div>;
    case "quote": return <div className="g-block g-quote" data-block={id}>{kids}</div>;
    case "callout": return <div className="g-block g-callout" data-block={id} style={{ background: k.bg ? `var(--p-callout-${k.bg})` : undefined }}><span>{k.emoji}</span><div>{kids}</div></div>;
    case "divider": return <div className="g-block" data-block={id}><hr className="g-hr" /></div>;
    default: return <div className="g-block" data-block={id}><p className={`g-p g-${k.t}`} style={style}>{k.t === "bullet" ? "• " : k.t === "todo" ? (k.done ? "☑ " : "☐ ") : ""}<Spans b={b} host={host} /></p>{kids}</div>;
  }
}

function Doc({ host, store }: { host: BlockHost; store: Store }) {
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  useEffect(() => { store.structure.add(redraw); return () => { store.structure.delete(redraw) } }, [store]);
  const only = q.get("only");
  let roots = host.session.roots();
  if (only) roots = roots.filter(id => { const b = host.session.block(id); return only.split(",").some(o => b.kind.t === o || JSON.stringify(b.spans).includes(`"t":"${o}"`) || (o === "comment" && (b.comments.length || JSON.stringify(b.spans).includes("comments")))) });
  return <>{roots.map(id => <Block key={id} id={id} host={host} store={store} />)}</>;
}

function App() {
  const [host, setHost] = useState<{ host: BlockHost; store: Store } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const doc = q.get("doc") === "extra" ? extra : allBlocks;
  useEffect(() => {
    loadEngine().then(engine => {
      setHighlighter(engine.highlight);
      const raw = engine.open(new TextEncoder().encode(doc), "xml", "gallery.xml");
      const session = withExtras(raw) as BlocksSession;
      const store = new Store();
      const host: BlockHost = {
        session, backend: mockBackend, path: "画廊/全部块.xml", user: "韩梅梅",
        exec(op: BlocksOp) { const c = session.exec(op as Op); store.apply(c); (window as any).__last = c; return c },
        subscribe: (id, l) => store.subscribe(id, l),
        openDoc: id => alert(`打开文档 ${id}`),
        docTitle: id => (id === "d-guide" ? "入门指南（实时标题）" : null),
        docIcon: id => (id === "d-guide" ? "📘" : null),
        subPages: () => [{ id: "p1", title: "会议纪要", icon: "📝" }, { id: "p2", title: "读书笔记", icon: null }],
      };
      (window as any).__host = host;
      setHost({ host, store });
    }, e => setErr(String(e)));
  }, [doc]);
  const page = useMemo(() => host && <Doc host={host.host} store={host.store} />, [host]);
  if (q.get("panel") === "comments" && host) return <CommentsDemo editor={host.host} />;
  return <div className="q-editor g-page">{err ? <pre>{err}</pre> : page ?? "载入引擎…"}</div>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
