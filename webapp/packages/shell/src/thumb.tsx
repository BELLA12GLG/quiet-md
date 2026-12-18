// A page's first screen in miniature: a folder page's card and the front paper in a folder
// (folder_page.rs `thumb_page`, thumb_style.rs): the title at 14px bold, the blocks drawn at the
// body's 9px (thumb_style::scale, 9 / 15) — the document's own look, only smaller. Read through the
// engine once per page and change (cached by path and modified), the session let go at once.
import { useEffect, useState } from "react";
import type { BlockId, DocSession, RenderBlock, Span } from "@quiet/core";
import type { Path } from "@quiet/backend";
import { cn } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import { useCtx, type ShellCtx } from "./ctx";
import type { ShellEntry } from "./backend";

export interface ThumbBlock { b: RenderBlock; kids: ThumbBlock[]; cells?: string[][] }
interface Thumb { blocks: ThumbBlock[]; text: string }

const cache = new Map<string, Promise<Thumb>>();
/** Blocks a card has room for (a card shows ~30 lines). */
const BUDGET = 24;

function read(s: DocSession): Thumb {
  let left = BUDGET;
  const walk = (ids: BlockId[], depth: number): ThumbBlock[] => {
    const out: ThumbBlock[] = [];
    for (const id of ids) {
      if (left <= 0 || depth > 3) break;
      const b = s.block(id); left--;
      const k = b.kind;
      const text = (ids: BlockId[]) => ids.map((x) => s.block(x).spans.map((y) => y.text).join("")).join(" ");
      const cells = k.t === "table" ? k.rows.slice(0, 8).map((r) => r.map((cell) => text(cell.blocks))) : undefined;
      out.push({ b, kids: k.t === "table" ? [] : walk(b.children, depth + 1), cells });
    }
    return out;
  };
  const blocks = walk(s.roots(), 0);
  const text = s.roots().slice(0, 6).map((id) => s.block(id).spans.map((x) => x.text).join("")).join(" ").slice(0, 240);
  return { blocks, text };
}

export function thumbOf(c: ShellCtx, e: ShellEntry): Promise<Thumb> {
  const path = e.note ?? e.path;
  const key = `${path}@${e.modified}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const open = c.docs.get(path);
      if (open) return read(open.session);
      const [o, engine] = await Promise.all([c.backend.open(path), c.docs.engine]);
      const s = engine.open(o.bytes, o.kind, e.title);
      try { return read(s); } finally { s.dispose(); }
    })();
    cache.set(key, p);
  }
  return p;
}

export function useThumb(e: ShellEntry | null) {
  const c = useCtx();
  const [th, setTh] = useState<Thumb | null>(null);
  useEffect(() => { let live = true; if (e) thumbOf(c, e).then((x) => live && setTh(x), () => live && setTh({ blocks: [], text: "" })); return () => { live = false; }; }, [c, e?.path, e?.modified]);
  return th;
}

/** The page: its title and its first blocks, `pad` in from the edges. */
/** `indent`: 批量管理's room before the title for the card's checkbox (folder_page.rs CHECK_ROOM 24). */
export function ThumbPage({ e, pad = 18, className, indent = false }: { e: ShellEntry; pad?: number; className?: string; indent?: boolean }) {
  const th = useThumb(e);
  if (th && th.blocks.length === 0 && !e.title.trim()) return (
    <div className="flex size-full flex-col items-center justify-center text-[14px] text-[var(--q-text-placeholder)]">
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden className="text-[var(--q-line-sheet)]"><rect x="14" y="8" width="36" height="48" rx="6" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M22 22h20M22 30h20M22 38h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      <span className="mt-1 leading-[22px]">{t("空白文档", "Blank Document")}</span>
    </div>
  );
  return (
    <div className={cn("q-thumb flex size-full flex-col overflow-hidden", className)} style={{ padding: pad }}>
      <div className={cn("mb-2 flex flex-none items-start gap-1.5 text-[14px] leading-5 font-bold text-[var(--q-text)]", indent && "pl-6")}>
        {e.icon && e.kind !== "md" && <span className="flex-none">{e.icon}</span>}
        <span className="min-w-0">{e.title || t("未命名", "Untitled")}</span>
      </div>
      {e.kind === "board" ? <BoardFace /> : <div className="q-thumb-body min-h-0">{th?.blocks.map((x, i) => <Block key={i} x={x} path={e.note ?? e.path} />)}</div>}
    </div>
  );
}

function BoardFace() {
  // a board's card: its sketch lines (the desktop paints the board itself: L8 will hand a renderer)
  return <svg viewBox="0 0 200 120" className="mt-2 w-full text-[var(--q-line-sheet)]" aria-hidden><rect x="10" y="14" width="70" height="40" rx="6" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="120" y="60" width="66" height="40" rx="20" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M80 34 C110 34, 110 80, 120 80" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;
}

function Text({ spans }: { spans: Span[] }) {
  return <>{spans.map((s, i) => {
    const m = s.marks;
    if (m.inline) return <span key={i} className="q-thumb-chip">{m.inline.t === "docLink" ? m.inline.title : m.inline.t === "equation" ? m.inline.latex : "·"}</span>;
    let n: React.ReactNode = s.text;
    if (m.code) n = <code className="q-thumb-code">{n}</code>;
    if (m.link) n = <span className="text-[var(--q-link)] underline decoration-[var(--q-link)]/40">{n}</span>;
    return <span key={i} style={{ fontWeight: m.bold ? 600 : undefined, fontStyle: m.italic ? "italic" : undefined, textDecoration: [m.underline && "underline", m.strike && "line-through"].filter(Boolean).join(" ") || undefined,
      color: m.color ? `var(--p-text-${m.color})` : undefined, background: m.bg ? `var(--p-highlight-${m.bg})` : undefined }}>{n}</span>;
  })}</>;
}

function Block({ x, path }: { x: ThumbBlock; path: Path }) {
  const { b } = x;
  const k = b.kind;
  const kids = x.kids.length > 0 && <div className="pl-[1.6em]">{x.kids.map((y, i) => <Block key={i} x={y} path={path} />)}</div>;
  switch (k.t) {
    case "heading": return <div className={`q-thumb-h q-thumb-h${Math.min(k.level, 4)}`}><Text spans={b.spans} /></div>;
    case "bullet": return <div className="q-thumb-li"><span className="q-thumb-mark">•</span><div><Text spans={b.spans} />{kids}</div></div>;
    case "ordered": return <div className="q-thumb-li"><span className="q-thumb-mark">{k.seq ?? 1}.</span><div><Text spans={b.spans} />{kids}</div></div>;
    case "todo": return <div className={cn("q-thumb-li", k.done && "opacity-50 line-through")}><span className="q-thumb-box" data-done={k.done || undefined} /><div><Text spans={b.spans} />{kids}</div></div>;
    case "quote": return <div className="q-thumb-quote"><Text spans={b.spans} />{kids}</div>;
    case "callout": return <div className="q-thumb-callout" style={{ background: k.bg ? `var(--p-callout-${k.bg})` : "var(--p-callout-light-gray)", borderColor: k.border ? `var(--p-callout-border-${k.border})` : "transparent" }}>
      <span className="q-thumb-emoji">{k.emoji}</span><div className="min-w-0"><Text spans={b.spans} />{x.kids.map((y, i) => <Block key={i} x={y} path={path} />)}</div></div>;
    case "code": return <pre className="q-thumb-pre">{b.spans.map((s) => s.text).join("").split("\n").slice(0, 8).join("\n")}</pre>;
    case "divider": return <hr className="q-thumb-hr" />;
    case "image": return <Picture src={k.src} path={path} />;
    case "table": return <table className="q-thumb-table"><tbody>{k.rows.slice(0, 6).map((r, i) => <tr key={i}>{r.map((cell, j) => cell.colspan === 0 ? null : <td key={j} colSpan={cell.colspan || 1} rowSpan={cell.rowspan || 1} className={i < k.headerRows ? "font-semibold" : ""}>{x.cells?.[i]?.[j] ?? ""}</td>)}</tr>)}</tbody></table>;
    case "grid": return <div className="flex gap-3">{x.kids.map((y, i) => <div key={i} className="min-w-0 flex-1">{y.kids.map((z, j) => <Block key={j} x={z} path={path} />)}</div>)}</div>;
    case "file": return <div className="q-thumb-file">{k.file.name}</div>;
    case "board": case "dataTable": return <div className="q-thumb-file">{k.t === "board" ? t("画板", "Board") : t("数据库", "Database")}</div>;
    default: return b.spans.length || kids ? <p className="q-thumb-p"><Text spans={b.spans} />{kids}</p> : <p className="q-thumb-p">&nbsp;</p>;
  }
}

function Picture({ src, path }: { src: string; path: Path }) {
  const c = useCtx();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let live = true; void c.backend.assetUrl(path, src).then((u) => live && setUrl(u)).catch(() => {}); return () => { live = false; }; }, [c, path, src]);
  return <div className="q-thumb-img">{url && <img src={url} alt="" loading="lazy" draggable={false} />}</div>;
}
