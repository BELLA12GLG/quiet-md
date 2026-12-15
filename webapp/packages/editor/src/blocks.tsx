// Blocks as DOM. Each block is a memo component that reads its RenderBlock when its version moves;
// a list of siblings redraws only on structure (or numbering / fold) changes. Classes and metrics
// follow the desktop (styles.css); `data-block` marks a block's frame, `data-text` its text.
import { createContext, memo, useContext, useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties, type ReactNode } from "react";
import type { BlockId, BlockKind, InlineObject, RenderBlock, Span } from "@quiet/core";
import type { EditorApi } from "./api";
import { registry, type CodeSlotProps } from "./registry";
import { Icon } from "./ui";
import { t } from "./strings";

export const Ctx = createContext<EditorApi>(null!);

const useVersion = (api: EditorApi, id: BlockId) =>
  useSyncExternalStore(l => api.store.subscribeBlock(id, l), () => api.store.version(id));
const useStructure = (api: EditorApi) =>
  useSyncExternalStore(l => api.store.subscribeStructure(l), () => api.store.structureVersion());
export const useRegistry = () => useSyncExternalStore(registry.subscribe, () => regVersion);
let regVersion = 0;
registry.subscribe(() => { regVersion++ });

// —— colours ——
const HUES = new Set(["gray", "red", "orange", "yellow", "green", "blue", "purple"]);
const hue = (n: string) => n.replace(/^(light|medium)-/, "");
export function textColor(n: string | undefined): string | undefined {
  if (!n) return undefined;
  if (n.startsWith("#") || n.startsWith("rgb")) return n;
  return HUES.has(hue(n)) ? `var(--q-c-${hue(n)})` : undefined;
}
export function markBg(n: string | undefined): string | undefined {
  if (!n) return undefined;
  if (n.startsWith("#") || n.startsWith("rgb")) return n;
  const h = hue(n);
  return HUES.has(h) ? (n.startsWith("light-") ? `var(--q-h-${h})` : `var(--q-H-${h})`) : undefined;
}
export function blockBg(n: string | null | undefined): string | undefined {
  if (!n) return undefined;
  if (n.startsWith("#") || n.startsWith("rgb")) return n;
  const h = hue(n);
  return HUES.has(h) ? (n.startsWith("light-") ? `var(--q-b-${h})` : `var(--q-B-${h})`) : undefined;
}
const borderColor = (n: string | null) => (n ? (n.startsWith("#") ? n : HUES.has(hue(n)) ? `color-mix(in srgb, var(--q-k-${hue(n)}) 45%, transparent)` : undefined) : undefined);

// —— inline ——
function InlineObj({ o, block, offset }: { o: InlineObject; block: BlockId; offset: number }) {
  const api = useContext(Ctx);
  const C = registry.inline(o.t);
  return (
    <span data-obj="" data-inline="" contentEditable={false} className="q-obj">
      {C ? <C object={o} block={block} offset={offset} editor={api} selected={false} /> : <ObjPlaceholder o={o} />}
    </span>
  );
}
function ObjPlaceholder({ o }: { o: InlineObject }) {
  switch (o.t) {
    case "equation": return <span className="q-obj-ph" style={{ fontFamily: "var(--q-mono)" }}>{o.latex}</span>;
    case "docLink": return <span className="q-a">📄 {o.title}</span>;
    case "footnote": return <sup className="q-a q-fn">{o.id}</sup>;
    case "file": return <span className="q-obj-ph">📎 {o.file.name}</span>;
    case "button": return <span className="q-obj-ph">{o.text}</span>;
    case "reminder": return <span className="q-obj-ph">⏰ {new Date(o.expire).toLocaleDateString()}</span>;
    default: return <span className="q-obj-ph">{(o as { tag?: string }).tag ?? (o as { t: string }).t}</span>;
  }
}

/** ui.rs `is_cjk_punct`: full-width punctuation. */
const CJK_PUNCT = /[\u3001-\u3003\u3008-\u3011\u3014-\u301B\uFF01-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]/;
const LATIN = /\p{Script=Latin}/u;
/** CoreText (the desktop on a Mac, Safari) puts 1/8 em before full-width punctuation that follows a Latin
 *  letter, where the run changes font (「Quiet。」: 2pt at 16): the rest of the line moves over with it.
 *  Drawn the same on Apple's systems, where the desktop does it; not elsewhere. */
const KERN_CJK = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
function kernCjk(text: string, prev: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const before = i ? text[i - 1]! : prev;
    if (!CJK_PUNCT.test(text[i]!) || !LATIN.test(before)) continue;
    if (i > from) out.push(text.slice(from, i));
    out.push(<span key={`${key}k${i}`} className="q-kern">{text[i]}</span>);
    from = i + 1;
  }
  if (from < text.length) out.push(from ? text.slice(from) : text);
  return out;
}

/** How many marks `renderSpans` gives the 1/8 em (0 where it gives none). */
export function kernCount(spans: Span[]): number {
  if (!KERN_CJK) return 0;
  let n = 0, prev = "";
  for (const s of spans) {
    if (s.marks.inline) { prev = ""; continue }
    for (let i = 0; i < s.text.length; i++) if (CJK_PUNCT.test(s.text[i]!) && LATIN.test(i ? s.text[i - 1]! : prev)) n++;
    if (s.text) prev = s.text[s.text.length - 1]!;
  }
  return n;
}

/** L3's code frame, told whether the caret is in the block (`editing`: a Mermaid block shows its code above
 *  the diagram while it is, mermaid.rs). From the engine's selection, not the page's: the first key typed
 *  into an empty diagram must not swap the code out from under the caret. */
function CodeFrame({ Frame, b, api, content }: { Frame: ComponentType<CodeSlotProps>; b: RenderBlock; api: EditorApi; content: ReactNode }) {
  const editing = useSyncExternalStore(l => api.store.subscribeSelection(l), () => { const s = api.session.selection(); return s.head.block === b.id || s.anchor.block === b.id });
  return <Frame block={b} editor={api} renderBlocks={ids => <BlockList ids={ids} depth={0} />} selected={false} editing={editing && !api.readOnly} content={content} />;
}

export function renderSpans(spans: Span[], block: BlockId, highlight?: { from: number; to: number; cls: string }[], api?: EditorApi): ReactNode[] {
  const mc = api && registry.markClass();
  const out: ReactNode[] = [];
  let at = 0, k = 0, prev = "";
  for (const s of spans) {
    const m = s.marks;
    if (m.inline) { out.push(<InlineObj key={k++} o={m.inline} block={block} offset={at} />); at += 1; prev = ""; continue }
    const cls: string[] = [];
    if (m.bold) cls.push("q-b");
    if (m.italic) cls.push("q-i");
    if (m.underline) cls.push("q-u");
    if (m.strike) cls.push("q-s");
    if (m.code) cls.push("q-code-i");
    if (m.color || m.bg) cls.push("q-colored");
    // a reader (ReadView) sees no comments: they are the editors' own
    const comments = api?.readOnly ? undefined : m.comments;
    if (comments?.length) { const c = mc ? mc(api!, comments) : "q-comment"; if (c) cls.push(c) }
    const style: CSSProperties | undefined = m.color || m.bg ? { color: textColor(m.color), background: markBg(m.bg) } : undefined;
    const pieces: ReactNode[] = [];
    if (highlight?.length) {
      // code tokens inside this span
      let p = 0;
      for (const h of highlight) {
        const a = Math.max(h.from - at, 0), b = Math.min(h.to - at, s.text.length);
        if (a >= b || b <= p) continue;
        if (a > p) pieces.push(s.text.slice(p, a));
        pieces.push(<span key={`h${h.from}`} className={`qb-hl qb-hl-${h.cls}`}>{s.text.slice(Math.max(a, p), b)}</span>);
        p = b;
      }
      if (p < s.text.length) pieces.push(s.text.slice(p));
    } else if (KERN_CJK) pieces.push(...kernCjk(s.text, prev, String(k)));
    else pieces.push(s.text);
    prev = s.text ? s.text[s.text.length - 1]! : prev;
    const cm = comments?.length ? comments.join(" ") : undefined;
    let el: ReactNode = cls.length || style || cm ? <span key={k++} className={cls.join(" ") || undefined} style={style} data-comments={cm}>{pieces}</span> : pieces.length === 1 && typeof pieces[0] === "string" ? <span key={k++}>{pieces}</span> : <span key={k++}>{pieces}</span>;
    if (m.link != null) el = <a key={k++} className="q-a" href={m.link} data-href={m.link} onClick={e => { if (!(e.metaKey || e.ctrlKey)) e.preventDefault() }} target="_blank" rel="noreferrer noopener">{el}</a>;
    out.push(el);
    at += s.text.length;
  }
  return out;
}

/** Chromium on a Mac draws Apple Color Emoji about a tenth smaller than CoreText (the desktop) and
 *  WebKit at the same size: 💡 at 20px is 11.5 × 19.5 there against 13 × 21.5 (measured at 2x).
 *  The editor's root carries `data-blink-mac` so the stylesheet can size emoji up for it alone. */
export const BLINK_MAC = typeof navigator !== "undefined" && "userAgentData" in navigator && /Mac/.test(navigator.platform) ? "" : undefined;

/** A text element's children, made again only when the block's own version or nonce moves (or its
 *  highlight or read-only state). The browser types into these text nodes before the core hears of
 *  it; a render for any other reason (the parent's, a new context) must hand React the same element
 *  so it leaves them alone: re-rendering the last text React drew puts the caret at the start of
 *  the node and breaks a composition. */
export function useStableText(api: EditorApi, id: BlockId, make: () => ReactNode, highlight?: { from: number; to: number; cls: string }[]): ReactNode {
  const key = `${api.store.version(id)}:${api.store.nonce(id)}:${api.readOnly ? 1 : 0}:${highlight ? highlight.map(h => `${h.from},${h.to},${h.cls}`).join(";") : ""}`;
  const memo = useRef<{ key: string; node: ReactNode } | null>(null);
  if (memo.current?.key !== key) memo.current = { key, node: make() };
  return memo.current.node;
}

/** A block's editable text. Empty: a <br> so the caret has a line; ending in "\n": another, so the
 *  last line shows. */
export function Text({ id, spans, ph, className, highlight, tag: Tag = "div" }: { id: BlockId; spans: Span[]; ph?: string; className?: string; highlight?: { from: number; to: number; cls: string }[]; tag?: "div" | "pre" }) {
  const api = useContext(Ctx);
  const empty = spans.length === 0 || spans.every(s => s.text === "");
  const trailing = !empty && spans[spans.length - 1]!.text.endsWith("\n") && !spans[spans.length - 1]!.marks.inline;
  const content = useStableText(api, id, () => <>{renderSpans(spans, id, highlight, api)}{(empty || trailing) && <br data-skip="" />}</>, highlight);
  return (
    <Tag key={api.store.nonce(id)} className={`q-text ${className ?? ""}`} data-text={id} data-empty={empty ? "" : undefined} data-ph={empty && !api.readOnly ? ph : undefined}>
      {content}
    </Tag>
  );
}

// —— lists of blocks ——
const ROMAN: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
function roman(n: number) { let s = ""; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v } return s }
function alpha(n: number) { let s = ""; while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26) } return s }
/** Ordered-list label by depth: 1. → a. → i. (core.rs ordered_label). */
export function orderedLabel(n: number, depth: number) { return (depth % 3 === 0 ? String(n) : depth % 3 === 1 ? alpha(n) : roman(n)) + "." }

export interface Item { id: BlockId; hidden: boolean; label?: string; body?: boolean }
/** Fold-hidden siblings, list numbers and heading numbers for one list of siblings. */
export function layoutList(api: EditorApi, ids: BlockId[], listDepth: number): Item[] {
  const s = api.session;
  const blocks = ids.map(id => s.block(id));
  // heading numbering: rank the auto-numbered levels in use
  const levels = [...new Set(blocks.filter(b => b.kind.t === "heading" && b.kind.seqAuto).map(b => (b.kind as { level: number }).level))].sort((a, b) => a - b);
  const counters: number[] = [];
  let ord = 0, hideBelow = 0;
  return blocks.map(b => {
    const it: Item = { id: b.id, hidden: false };
    if (b.kind.t === "heading") {
      // what follows it, for its fold control (the heading itself isn't redrawn when a line is added below)
      const n = blocks[blocks.indexOf(b) + 1];
      it.body = !!n && !(n.kind.t === "heading" && n.kind.level <= b.kind.level);
      if (hideBelow && b.kind.level > hideBelow) it.hidden = true;
      else hideBelow = b.folded ? b.kind.level : 0;
      if (b.kind.seqAuto && !it.hidden) {
        const d = levels.indexOf(b.kind.level);
        counters.length = d + 1;
        for (let i = 0; i < d; i++) counters[i] ??= 1;
        counters[d] = (counters[d] ?? 0) + 1;
        it.label = d === 0 ? `${counters[0]}.` : counters.slice(0, d + 1).join(".");
      }
    } else if (hideBelow) it.hidden = true;
    if (b.kind.t === "ordered") { ord = b.kind.seq ?? (ord + 1); it.label = orderedLabel(ord, listDepth) } else ord = 0;
    return it;
  });
}

export function BlockList({ ids, depth }: { ids: BlockId[]; depth: number }) {
  const api = useContext(Ctx);
  useStructure(api);
  useRegistry();
  // `ids` is the parent's children array at the parent's render; read them fresh from the store
  const items = layoutList(api, ids, depth);
  return <div className="q-blocks">{items.map(it => <BlockView key={it.id} id={it.id} depth={depth} label={it.label} hidden={it.hidden} body={it.body} />)}</div>;
}

const KIND_ICON: Record<string, [string, string]> = {
  text: ["type", "#336df4"], heading: ["heading-1", "#336df4"], bullet: ["list", "#5b65f5"], ordered: ["list-ordered", "#5b65f5"], todo: ["list-todo", "#5b65f5"],
  code: ["code", "#35bd4b"], quote: ["quote", "#336df4"], callout: ["callout", "#ff811a"], divider: ["divider", "#ff811a"], grid: ["columns-2", "#5b65f5"], column: ["columns-2", "#5b65f5"],
  image: ["image", "#ffc60a"], table: ["table", "#2dbeab"], file: ["paperclip", "#1295ca"], board: ["board", "#35bd4b"], dataTable: ["doc-table", "#2dbeab"], countdown: ["timer", "#ff811a"],
};
export function kindIcon(k: BlockKind): [string, string] {
  if (k.t === "heading") return [`heading-${Math.min(k.level, 6)}`, "#336df4"];
  return KIND_ICON[k.t] ?? ["doc", "#336df4"];
}

function Fold({ b, line }: { b: RenderBlock; line?: string }) {
  const api = useContext(Ctx);
  return (
    <button type="button" contentEditable={false} className={`q-fold${b.folded ? " q-folded" : ""}`} style={line ? ({ "--q-fl": line } as CSSProperties) : undefined} tabIndex={-1}
      onMouseDown={e => { e.preventDefault(); api.exec({ op: "toggleFold", block: b.id }) }} aria-label={b.folded ? t("展开") : t("折叠")}
      dangerouslySetInnerHTML={{ __html: ICON_TRI }} />
  );
}
import { ICONS } from "./icons";
const ICON_TRI = ICONS["triangle-down"]!;
const ICON_CHECK = ICONS["todo-check"]!;

/** Whether a block's next siblings hang under it (a heading folds what follows). */
function headingHasBody(api: EditorApi, id: BlockId): boolean {
  const p = api.store.parents.get(id);
  const sib = p == null ? api.session.roots() : api.session.block(p).children;
  const i = sib.indexOf(id), b = api.session.block(id);
  const next = sib[i + 1];
  if (next == null || b.kind.t !== "heading") return false;
  const n = api.session.block(next);
  return !(n.kind.t === "heading" && n.kind.level <= b.kind.level);
}

const BlockView = memo(function BlockView({ id, depth, label, hidden, body }: { id: BlockId; depth: number; label?: string; hidden: boolean; body?: boolean }) {
  const api = useContext(Ctx);
  useVersion(api, id);
  const b = api.session.block(id);
  const k = b.kind;
  const bg = blockBg(b.bg);
  const cls = ["q-block", k.t === "text" ? "q-para" : `q-${k.t}`, `q-align-${b.align}`];
  if (hidden) cls.push("q-hidden");
  if (bg) cls.push("q-has-bg");
  const style = bg ? ({ "--q-bg": bg } as CSSProperties) : undefined;
  const kids = b.children.length > 0 && !b.folded ? <div className="q-children"><BlockList ids={b.children} depth={depth + 1} /></div> : null;
  const foldable = (b.children.length > 0 && k.t !== "quote" && k.t !== "callout" && k.t !== "grid" && k.t !== "column") || (k.t === "heading" && (b.folded || (body ?? headingHasBody(api, id))));
  const common = { "data-block": id, "data-kind": k.t, style } as const;
  switch (k.t) {
    case "text":
      return <div {...common} className={cls.join(" ")}><div className="q-line" data-line="">{foldable && <Fold b={b} />}<Text id={id} spans={b.spans} ph={t("输入“/”快速插入内容")} /></div>{kids}</div>;
    case "heading": {
      cls.push("q-heading", `q-h${k.level}`);
      return <div {...common} className={cls.join(" ")}><div className="q-line" data-line="">{foldable && <Fold b={b} line="var(--q-hl)" />}{label && <span className="q-seq" contentEditable={false}>{label}</span>}<Text id={id} spans={b.spans} ph={`H${k.level}`} /></div>{kids}</div>;
    }
    case "bullet":
      return <div {...common} className={cls.join(" ")}><div className="q-line" data-line="">{foldable && <Fold b={b} />}<span className="q-marker q-bullet-m" contentEditable={false}><span className={`q-dot q-d${depth % 3}`} /></span><Text id={id} spans={b.spans} /></div>{kids}</div>;
    case "ordered":
      return <div {...common} className={cls.join(" ")}><div className="q-line" data-line="">{foldable && <Fold b={b} />}<span className="q-marker q-num" contentEditable={false}>{label}</span><Text id={id} spans={b.spans} /></div>{kids}</div>;
    case "todo":
      if (k.done) cls.push("q-done");
      return (
        <div {...common} className={cls.join(" ")}>
          <div className="q-line" data-line="">
            {foldable && <Fold b={b} />}
            <span role="checkbox" aria-checked={k.done} contentEditable={false} className={`q-check${k.done ? " q-on" : ""}`} onMouseDown={e => { e.preventDefault(); if (!api.readOnly) api.exec({ op: "toggleTodo", block: id }) }} dangerouslySetInnerHTML={k.done ? { __html: ICON_CHECK } : undefined} />
            <Text id={id} spans={b.spans} />
          </div>
          {kids}
        </div>
      );
    case "quote":
      return <div {...common} className={cls.join(" ")}><BlockList ids={b.children} depth={0} /></div>;
    case "callout": {
      const cs = { ...style, "--q-cbg": blockBg(k.bg) ?? undefined, "--q-cb": borderColor(k.border) ?? undefined, color: textColor(k.textColor ?? undefined) } as CSSProperties;
      return <div {...common} style={cs} className={cls.join(" ")}><span className="q-emoji" contentEditable={false} data-open={api.readOnly ? undefined : ""}
        onMouseDown={e => { if (!api.readOnly) { e.preventDefault(); e.stopPropagation() } }}
        onClick={e => { if (!api.readOnly) api.openEmoji(b.id, e.currentTarget) }}>{k.emoji}</span><BlockList ids={b.children} depth={0} /></div>;
    }
    case "grid":
      return <div {...common} className={cls.join(" ")}>{b.children.map((c, i) => <Column key={c} id={c} last={i === b.children.length - 1} grid={id} />)}</div>;
    case "divider":
      return <div {...common} className={cls.join(" ")} contentEditable={false} />;
    case "code": {
      if (!k.lines) cls.push("q-nolines");
      if (k.wrap) cls.push("q-wrap");
      if (b.folded) cls.push("q-folded");
      const code = b.spans.map(s => s.text).join("");
      const hl = registry.highlighter()?.(code, k.lang);
      // L3's frame (header, language menu, Mermaid, gutter) around the editor's editable text
      const Frame = registry.block("code") as ComponentType<CodeSlotProps> | undefined;
      if (Frame) return (
        <div {...common} className={cls.map(c => c === "q-code" ? "q-code-slot" : c).join(" ")}>
          <div className="q-slot" data-part=""><CodeFrame Frame={Frame} b={b} api={api}
            content={<Text id={id} spans={b.spans} highlight={hl ?? undefined} tag="pre" />} /></div>
        </div>
      );
      const lines = code.split("\n").length;
      const plain = !k.lang || k.lang === "plaintext" || k.lang === "Plain Text";
      // Header (render.rs code_block): the fold triangle at 6/7, the name (its caption, else the language,
      // else 代码块) at the gutter + 10, then the toolbar right-aligned, shown on hover or while editing.
      const sep = <span className="q-code-sep" />;
      return (
        <div {...common} className={cls.join(" ")}>
          <div className="q-code-head" contentEditable={false}>
            <CodeCaption b={b} name={k.caption ?? (plain ? t("代码块") : langName(k.lang))} />
            <div className="q-code-tools">
              {b.folded || api.readOnly
                ? <span className="q-code-langlabel">{langName(k.lang || "plaintext")}{sep}</span>
                : <button type="button" className="q-lang" tabIndex={-1}><span>{langName(k.lang || "plaintext")}</span><Icon name="caret-down" size={14} />{sep}</button>}
              {!b.folded && !api.readOnly && <button type="button" tabIndex={-1} onMouseDown={e => { e.preventDefault(); api.exec({ op: "setBlock", block: id, kind: { ...k, wrap: !k.wrap } }) }}><Icon name="wrap-text" size={14} />{k.wrap ? t("取消换行") : t("自动换行")}{sep}</button>}
              <button type="button" tabIndex={-1} onMouseDown={e => { e.preventDefault(); void navigator.clipboard?.writeText(code) }}><Icon name="copy" size={14} />{t("复制")}</button>
            </div>
          </div>
          <button type="button" className="q-code-fold" contentEditable={false} tabIndex={-1} aria-label={b.folded ? t("展开") : t("折叠")}
            onMouseDown={e => { e.preventDefault(); api.exec({ op: "toggleFold", block: id }) }}><span><Icon name={b.folded ? "code-fold-right" : "code-fold-down"} size={12} /></span></button>
          {!b.folded && <div className="q-code-body" data-part="">
            {k.lines && <div className="q-gutter" contentEditable={false}>{Array.from({ length: lines }, (_, i) => <div key={i}>{i + 1}</div>)}</div>}
            <Text id={id} spans={b.spans} highlight={hl ?? undefined} tag="pre" />
          </div>}
        </div>
      );
    }
    default: {
      const C = registry.block(k.t);
      // the blocks a block's own UI holds (a table's cells) are the document's again: editable inside the
      // object's non-editable chrome, the input layer reading them as any other
      const render = (ids: BlockId[]) => <div className="q-slot-blocks" contentEditable={!api.readOnly} suppressContentEditableWarning><BlockList ids={ids} depth={0} /></div>;
      return (
        <div {...common} className={cls.join(" ")} contentEditable={false}>
          {C ? <C block={b} editor={api} renderBlocks={render} selected={false} /> : k.t === "table" ? <BasicTable b={b} /> : <SlotPlaceholder b={b} />}
        </div>
      );
    }
  }
});

function Column({ id, last, grid }: { id: BlockId; last: boolean; grid: BlockId }) {
  const api = useContext(Ctx);
  useVersion(api, id);
  const b = api.session.block(id);
  const ratio = b.kind.t === "column" ? b.kind.ratio : 0.5;
  return (
    <div className="q-col" data-block={id} data-kind="column" style={{ flex: `${ratio} 1 0` }}>
      <BlockList ids={b.children} depth={0} />
      {!last && !api.readOnly && <span className="q-resizer" contentEditable={false} data-resize={id} data-grid={grid} />}
    </div>
  );
}

/** A table drawn plainly until L3 registers its own: cells hold editable blocks. */
function BasicTable({ b }: { b: RenderBlock }) {
  const api = useContext(Ctx);
  const k = b.kind as Extract<BlockKind, { t: "table" }>;
  return (
    <div className="q-table-wrap">
      {k.caption && <div className="q-tbl-cap" style={{ width: k.colWidths.reduce((a, w) => a + w, 0) || undefined }}>{k.caption}</div>}
      <table className="q-tbl" style={{ width: k.colWidths.reduce((a, w) => a + w, 0) || undefined }}>
        <colgroup>{k.colWidths.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
        <tbody>
          {k.rows.map((row, r) => (
            <tr key={r}>
              {row.map((c, ci) => {
                if (c.colspan === 0) return null;
                const Tag = r < k.headerRows ? "th" : "td";
                return <Tag key={ci} colSpan={c.colspan} rowSpan={c.rowspan} style={{ background: blockBg(c.bg), verticalAlign: (c.valign as "middle") ?? undefined }} contentEditable={!api.readOnly} data-cell={`${r},${ci}`} suppressContentEditableWarning><BlockList ids={c.blocks} depth={0} /></Tag>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SlotPlaceholder({ b }: { b: RenderBlock }) {
  const k = b.kind;
  if (k.t === "image") return <div className="q-slot-ph q-img-ph" style={{ width: k.width ?? undefined, maxWidth: "100%", margin: b.align === "center" ? "0 auto" : undefined }}>🖼 {k.caption ?? k.src.split("/").pop()}</div>;
  if (k.t === "board") return <div className="q-slot-ph" style={{ height: k.height }}>{t("画板")}</div>;
  return <div className="q-slot-ph">{k.t === "raw" ? `<${k.tag}>` : k.t}</div>;
}

const LANGS: Record<string, string> = { plaintext: "Plain Text", rust: "Rust", bash: "Bash", python: "Python", javascript: "JavaScript", typescript: "TypeScript", html: "HTML", css: "CSS", json: "JSON", mermaid: "Mermaid", go: "Go", java: "Java", c: "C", cpp: "C++", sql: "SQL", yaml: "YAML", markdown: "Markdown", swift: "Swift", kotlin: "Kotlin" };
function langName(l: string) { return LANGS[l] ?? l }

/** The code block's name (caption.rs): a one-line field showing the caption, or the language / 代码块 when
 *  there is none; typing sets the caption, emptied it goes back to the language. Its keys stay out of the page. */
function CodeCaption({ b, name }: { b: RenderBlock; name: string }) {
  const api = useContext(Ctx);
  if (api.readOnly) return <span className="q-code-name">{name}</span>;
  return <CodeCaptionField b={b} name={name} />;
}
function CodeCaptionField({ b, name }: { b: RenderBlock; name: string }) {
  const api = useContext(Ctx);
  const k = b.kind as Extract<BlockKind, { t: "code" }>;
  const ref = useRef<HTMLInputElement>(null);
  const live = useRef({ api, b, k, name });
  live.current = { api, b, k, name };
  const commit = () => {
    const { api, b, k, name } = live.current, v = ref.current!.value.trim();
    const caption = v === "" || v === name && k.caption == null ? null : v;
    if (caption !== (k.caption ?? null)) api.exec({ op: "setBlock", block: b.id, kind: { ...k, caption } });
  };
  // Native listeners: the page's own (the InputController's beforeinput on the root, its keys) sit on
  // ancestors and would take the field's typing for the document's, so nothing leaves the field.
  useEffect(() => {
    const el = ref.current!, stop = (e: Event) => e.stopPropagation();
    const key = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.isComposing || !(e.key === "Enter" || e.key === "ArrowDown" || e.key === "Escape")) return;
      e.preventDefault();
      commit();
      const { api, b } = live.current;
      if (!b.folded) api.caretTo({ block: b.id, offset: 0 }); else el.blur();
    };
    const kinds = ["beforeinput", "input", "keyup", "keypress", "compositionstart", "compositionupdate", "compositionend", "paste", "copy", "cut", "pointerdown", "mousedown"];
    for (const k of kinds) el.addEventListener(k, stop);
    el.addEventListener("keydown", key);
    return () => { for (const k of kinds) el.removeEventListener(k, stop); el.removeEventListener("keydown", key) };
  }, []);
  useEffect(() => { if (document.activeElement !== ref.current) ref.current!.value = name }, [name]);
  return <input ref={ref} className="q-code-name" defaultValue={name} placeholder={t("请输入代码块名称")} spellCheck={false} onBlur={commit} />;
}

/** The page's cover picture (render.rs cover): one that can't be shown keeps its place, grey, as on the desktop. */
export function Cover({ api, src }: { api: EditorApi; src: string }) {
  const [url, setUrl] = useState<string | null>(/^(https?:|blob:|data:)/.test(src) ? src : null);
  useEffect(() => { if (!url && api.backend && api.docPath) void api.backend.assetUrl(api.docPath, src).then(setUrl, () => {}) }, [src]);
  return <div className="q-cover" contentEditable={false} style={url ? { backgroundImage: `url(${JSON.stringify(url)})` } : undefined} />;
}

export { Icon };
