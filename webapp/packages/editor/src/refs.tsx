// 子文档 / 反向引用 / 本文引用 (src/editor/links.rs refs_list): the list at the end of the page, in a quiet
// box. Tabs with their counts (子文档 only when there are any), the chosen one semibold over a 2px bar;
// the tab shown follows the counts until one is chosen (links.rs Tab::shown). 反向引用: each document
// linking here (`EditorHooks.backlinks`), folding, with the paragraphs that do (the links in the link
// colour; a click opens the document there); 本文引用: the documents this page links to; 子文档: the pages
// under it (`subPages`). Ten rows, then 查看更多. × hides it (设置 › 编辑 › 显示引用列表: `hideRefs`).
import { useEffect, useReducer, useState } from "react";
import type { BlockId, RenderBlock } from "@quiet/core";
import { Button, Tip } from "@quiet/ui";
import { CircleHelpIcon, DocBlueIcon, DocBlueLinesIcon, FolderIcon, TriangleDownIcon, TriangleRightIcon, XIcon } from "@quiet/ui/icons";
import type { Backlink, EditorApi } from "./api";
import { Icon } from "./ui";

type Tab = "children" | "back" | "refs";
const INIT_RENDER = 10;

/** links.rs Tab::shown: the chosen tab while it still has a reason to be there, else 子文档 when there are
 *  any, else 反向引用 unless only 本文引用 has something; none when every tab is empty. */
export function shownTab(chosen: Tab | null, children: number, back: number, refs: number): Tab | null {
  if (children + back + refs === 0) return null;
  if (chosen && !(chosen === "children" && children === 0)) return chosen;
  return children > 0 ? "children" : back === 0 && refs !== 0 ? "refs" : "back";
}

/** 本文引用: the documents this page links to (`Document::doc_links`), each once, in order. */
export function docRefs(api: EditorApi): string[] {
  const s = api.session, seen = new Set<string>(), out: string[] = [];
  const walk = (ids: BlockId[]) => {
    for (const id of ids) {
      const b: RenderBlock = s.block(id);
      for (const sp of b.spans) { const o = sp.marks.inline; if (o?.t === "docLink" && !seen.has(o.id)) { seen.add(o.id); out.push(o.id) } }
      walk(b.children);
      if (b.kind.t === "table") for (const r of b.kind.rows) for (const c of r) walk(c.blocks);
    }
  };
  walk(s.roots());
  return out;
}

/** A document's glyph in the list: its emoji, a folder, or the blue page. */
function Glyph({ api, id, folder }: { api: EditorApi; id: string; folder?: boolean }) {
  const emoji = api.docIcon?.(id);
  if (folder) return <span className="q-refs-glyph q-refs-folder"><FolderIcon size={10} /></span>;
  if (emoji) return <span className="q-refs-glyph q-refs-emoji">{emoji}</span>;
  return <span className="q-refs-glyph q-refs-page"><DocBlueIcon size={16} /><DocBlueLinesIcon size={16} className="q-refs-lines" /></span>;
}

export function RefsList({ api, changed }: { api: EditorApi; changed: Set<() => void> }) {
  const t = api.t;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // this page's own links change as it is edited: read again once the typing pauses (a long page's
  // walk isn't paid on every key)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(timer); timer = setTimeout(redraw, 300) };
    changed.add(later);
    return () => { changed.delete(later); clearTimeout(timer) };
  }, [changed]);
  const [chosen, setChosen] = useState<Tab | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [more, setMore] = useState<Record<Tab, boolean>>({ children: false, back: false, refs: false });
  const [back, setBack] = useState<Backlink[]>([]);
  useEffect(() => {
    let live = true;
    void Promise.resolve(api.backlinks?.() ?? []).then(b => { if (live) setBack(b) }, () => {});
    return () => { live = false };
  }, [api]);
  if (api.refsHidden || (!api.backlinks && !api.subPages && !api.openDoc)) return null;
  const children = api.subPages?.() ?? [], refs = docRefs(api);
  const tab = shownTab(chosen, children.length, back.length, refs.length);
  if (!tab) return null;
  const count = tab === "children" ? children.length : tab === "back" ? back.length : refs.length;
  const shown = count > INIT_RENDER + 2 && !more[tab] ? INIT_RENDER : count;
  const title = (id: string, fallback?: string) => { const live = api.docTitle ? api.docTitle(id) : fallback ?? null; return live === null ? null : live || fallback || t("未命名文档") };
  const docRow = (id: string, fallback: string | undefined, fold?: { open: boolean }) => {
    const name = title(id, fallback);
    return (
      <div className="q-refs-title" key={`t-${id}`}>
        {fold && <Tip label={t(fold.open ? "收起" : "展开")}><Button variant="ghost" size="icon-xs" className="q-refs-fold" aria-label={t(fold.open ? "收起" : "展开")}
          onClick={() => setCollapsed(c => { const n = new Set(c); if (!n.delete(id)) n.add(id); return n })}>{fold.open ? <TriangleDownIcon size={12} /> : <TriangleRightIcon size={12} />}</Button></Tip>}
        <button type="button" className="q-refs-doc" data-deleted={name === null || undefined} onClick={() => { if (name !== null) api.openDoc?.(id) }}>
          <Glyph api={api} id={id} />
          <span className="q-refs-name">{name ?? t("此文档已被删除")}</span>
        </button>
      </div>
    );
  };
  const tabEl = (k: Tab, name: string, n: number, extra?: React.ReactNode) => (
    <div className="q-refs-tab" role="tab" aria-selected={tab === k} onClick={() => setChosen(k)}>
      <span>{`${t(name)} (${n})`}</span>{extra}
    </div>
  );
  return (
    <div className="q-refs" contentEditable={false} onMouseDown={e => { if (!(e.target as Element).closest("button, [role=tab]")) e.preventDefault() }}>
      <div className="q-refs-tabs">
        <div className="q-refs-tablist" role="tablist">
          {children.length > 0 && tabEl("children", "子文档", children.length)}
          {tabEl("back", "反向引用", back.length, <Tip label={t("本文被以下文档所引用")}><span className="q-refs-help"><CircleHelpIcon size={14} /></span></Tip>)}
          {tabEl("refs", "本文引用", refs.length)}
        </div>
        {api.hideRefs && <Tip label={t("隐藏引用列表")}><Button variant="ghost" size="icon-xs" aria-label={t("隐藏引用列表")} onClick={() => api.hideRefs?.()}><XIcon size={14} /></Button></Tip>}
      </div>
      <div className="q-refs-list">
        {count === 0 && <div className="q-refs-empty">{t(tab === "back" ? "本文暂未被其它文档引用" : "本文暂未引用其它文档")}</div>}
        {tab === "children" && children.slice(0, shown).map(c => (
          <div className="q-refs-row" key={c.id}>
            <button type="button" className="q-refs-doc" onClick={() => api.openDoc?.(c.id)}>
              <span className="q-refs-glyph">{c.icon ? <span className="q-refs-emoji">{c.icon}</span> : <Icon name="doc" size={16} />}</span>
              <span className="q-refs-name">{c.title || t("未命名文档")}</span>
            </button>
          </div>
        ))}
        {tab === "back" && back.slice(0, shown).map(b => {
          const open = !collapsed.has(b.id);
          return <div key={b.id}>
            {docRow(b.id, b.title, { open })}
            {open && <div className="q-refs-paras">
              {b.lines.map((l, k) => (
                <div key={k} className="q-refs-line" role="link" onClick={() => api.openDocAt ? api.openDocAt(b.id, l.block) : api.openDoc?.(b.id)}>
                  {l.line.map(([text, link], j) => link ? <span key={j} className="q-refs-link">{title(link, text) ?? text}</span> : <span key={j}>{text}</span>)}
                </div>
              ))}
            </div>}
          </div>;
        })}
        {tab === "refs" && refs.slice(0, shown).map(id => <div className="q-refs-row" key={id}>{docRow(id, undefined)}</div>)}
        {shown < count && <div className="q-refs-more" role="button" onClick={() => setMore(m => ({ ...m, [tab]: true }))}>{t("查看更多")}</div>}
      </div>
    </div>
  );
}
