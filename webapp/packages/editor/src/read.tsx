// The reading view: a document drawn by the editor's own block renderers (and L3's, L8's through the
// registry) with none of the editing machinery: no input layer, no overlays, no DocSession ops, no
// sync Worker. For the shared-link page (docs/design/web-stack.md, last section) and any read-only
// place. Load it from its own entry, `@quiet/editor/read`, so a reading page bundles nothing else.
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { BlockId, Change, DocSession, Op, RenderBlock, Selection, Span, Thread } from "@quiet/core";
import { TITLE } from "@quiet/core";
import type { Backend } from "@quiet/backend";
import type { EditorApi, EditorHooks } from "./api";
import { useOutline } from "./outline";
import { BLINK_MAC, BlockList, Ctx, renderSpans } from "./blocks";
import { DocCover } from "./cover";
import { RefsList } from "./refs";

// a page read: its links don't change under the list
const noChanges = new Set<() => void>();
import { EditorStore } from "./store";
import { t } from "./strings";
import { docVars, themeType } from "./prefs";

/** What a reading view needs of a document: a DocSession has it, so has a snapshot (`fromSnapshot`). */
export interface ReadDoc {
  title(): Span[];
  icon(): string | null;
  cover(): string | null;
  roots(): BlockId[];
  block(id: BlockId): RenderBlock;
  threads?(): Thread[];
  props?(): string | null;
}

/** A document as plain JSON: what a share server can store and serve with no engine at all. */
export interface DocSnapshot {
  title: Span[];
  icon: string | null;
  cover: string | null;
  roots: BlockId[];
  /** Every block, table cells' blocks included, by id. */
  blocks: Record<string, RenderBlock>;
  props?: string | null;
}

/** Take a document's state as JSON (from an open DocSession, say, when publishing). */
export function snapshot(doc: ReadDoc): DocSnapshot {
  const blocks: Record<string, RenderBlock> = {};
  const walk = (ids: BlockId[]) => {
    for (const id of ids) {
      const b = doc.block(id);
      blocks[String(id)] = b;
      walk(b.children);
      if (b.kind.t === "table") for (const row of b.kind.rows) for (const c of row) walk(c.blocks);
    }
  };
  walk(doc.roots());
  return { title: doc.title(), icon: doc.icon(), cover: doc.cover(), roots: doc.roots(), blocks, props: doc.props?.() ?? null };
}

export function fromSnapshot(s: DocSnapshot): ReadDoc {
  return {
    title: () => s.title, icon: () => s.icon, cover: () => s.cover, roots: () => s.roots, props: () => s.props ?? null,
    block(id) { const b = s.blocks[String(id)]; if (!b) throw new Error(`no block ${id}`); return b },
  };
}

/** Ops a reader may run: they change only how the page shows here (a fold), never the document. */
const VIEW_OPS = new Set<Op["op"]>(["toggleFold", "select", "breakCoalescing"]);

/** A document as the block renderers see a session, read-only: reads go to the document, folds are
 *  kept here (the reader's own), every other op is refused and changes nothing. */
export function readSession(doc: ReadDoc): DocSession {
  const folds = new Map<BlockId, boolean>();
  let gen = 0;
  const first = () => doc.roots()[0] ?? TITLE;
  let sel: Selection = { anchor: { block: first(), offset: 0 }, head: { block: first(), offset: 0 } };
  const none = (blocks: BlockId[] = []): Change => ({ blocks, removed: [], structure: false, title: false, selection: sel, extra: null, generation: gen });
  const units = () => { const out: BlockId[] = []; const walk = (ids: BlockId[]) => { for (const id of ids) { out.push(id); walk(doc.block(id).children) } }; walk(doc.roots()); return out };
  return {
    title: () => doc.title(), icon: () => doc.icon(), cover: () => doc.cover(), roots: () => doc.roots(),
    block(id) { const b = doc.block(id); const f = folds.get(id); return f === undefined || f === b.folded ? b : { ...b, folded: f } },
    selection: () => sel, extra: () => null,
    exec(op) {
      if (!VIEW_OPS.has(op.op)) return none();
      if (op.op === "toggleFold") { const b = this.block(op.block); folds.set(op.block, !b.folded); gen++; return { ...none([op.block]), structure: true } }
      if (op.op === "select") { sel = op.selection; return none() }
      return none();
    },
    copy: () => null, threads: () => doc.threads?.() ?? [], props: () => doc.props?.() ?? null,
    setTyping() {}, wordAt: () => null, units, generation: () => gen,
    serialize: () => new Uint8Array(), docxml: () => "", receive: () => none(), dispose() {},
  };
}

export interface ReadViewProps {
  /** The document: an open DocSession, or `fromSnapshot(json)`. */
  doc: ReadDoc;
  /** For pictures and attachments (`assetUrl`); null: they show as placeholders. */
  backend?: Backend | null;
  docPath?: string | null;
  dark?: boolean;
  look?: "feishu" | "craft" | "notion" | "obsidian";
  lang?: string;
  /** Mentions, links, sub-pages: what the page around the reader offers (all optional). */
  hooks?: Omit<EditorHooks, "readOnly">;
  className?: string;
}

/** A document drawn read-only, with the editor's look (light / dark, 飞书 / Craft). */
export function ReadView({ doc, backend = null, docPath = null, dark = false, look = "feishu", lang = "zh-CN", hooks, className }: ReadViewProps) {
  const session = useMemo(() => readSession(doc), [doc]);
  const store = useMemo(() => new EditorStore(session), [session]);
  const rootRef = useRef<HTMLDivElement>(null);
  const api: EditorApi = useMemo(() => ({
    ...hooks, readOnly: true,
    store, session, backend, docPath, dark, look, lang, path: docPath ?? "", t,
    subscribe: (id, l) => store.subscribeBlock(id, l),
    parentOf: id => store.parents.get(id) ?? null,
    root: () => rootRef.current,
    exec: op => store.exec(op), openEmoji: () => {}, openFind: () => {}, command: () => false,
    group(f) { f() },
    selectBlocks() {}, caretTo() {}, focus() {},
    redraw(ids) { for (const id of ids ?? store.ids()) store.redraw(id) },
  }), [store, session, backend, docPath, dark, look, lang, hooks]);
  useSyncExternalStore(l => store.subscribeStructure(l), () => store.structureVersion());
  // the outline (a folded heading renumbers the rest): told after every structural change
  const wrapRef = useRef<HTMLDivElement>(null);
  const changed = useMemo(() => new Set<() => void>(), []);
  useEffect(() => { const off = store.subscribeStructure(() => { for (const l of changed) l() }); return () => { off() } }, [store, changed]);
  const outline = useOutline({ api, wrap: wrapRef, root: rootRef, changed, room: 0, t });
  const title = session.title();
  // 外观 › 文档 (hooks.doc) over the look's type, as the Editor sets it (prefs.ts docVars)
  const docStyle = useMemo(() => docVars(hooks?.doc, themeType(look)), [hooks?.doc, look]);
  return (
    <Ctx.Provider value={api}>
      <div ref={wrapRef} className={`q-editor q-read q-look-${look}${dark ? " q-dark" : ""} ${className ?? ""}`} data-theme={dark ? "dark" : "light"} data-doc-theme={look} data-blink-mac={BLINK_MAC} style={docStyle as React.CSSProperties}>
        <DocCover api={api} />
        {outline.node}
        <div ref={rootRef} className="q-root q-read-root" style={outline.layout?.cat.t === "pinned" ? { marginLeft: outline.layout.ml - 66, marginRight: outline.layout.mr - 66, maxWidth: "none" } : undefined} translate="no" role="document" aria-label={t("文档")}>
          <div className="q-header">
            <div className="q-title-row" data-block={TITLE}>
              {session.icon() && <span className="q-icon">{session.icon()}</span>}
              <h1 className="q-title q-text" data-text={TITLE}>{renderSpans(title, TITLE, undefined, api)}</h1>
            </div>
          </div>
          <BlockList ids={session.roots()} depth={0} />
          <RefsList api={api} changed={noChanges} />
        </div>
      </div>
    </Ctx.Provider>
  );
}
