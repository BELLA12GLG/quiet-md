// @ 文档 (src/editor/links.rs, the @ panel): 「@」 or 「＠」 typed in a text block opens a list of the
// library's documents under it, filtered by what follows; ↑↓ move, Enter or a click puts the document's
// link in place of 「@…」, Escape closes. The list: the most recently opened first, or title (and alias)
// matches; 320 wide, one row each — the glyph, the title with the match in the accent, the folders it is
// in faint at the right. The shell gives the documents (`EditorHooks.mentionDocs`).
import { useLayoutEffect, useRef } from "react";
import type { BlockId } from "@quiet/core";
import type { EditorApi, MentionDoc } from "../api";
import { FolderIcon } from "@quiet/ui/icons";
import { row } from "@quiet/ui/menu-parts";
import { Icon, Popover, type HangOn } from "../ui";

export interface MentionState { block: BlockId; trigger: number; start: number; selected: number; anchor: HangOn; q: string }

/** Documents for an @ query (links.rs doc_matches): with none, the top-level folders after the rest,
 *  then the most recently opened, the most recently changed; else title or alias matches, top-level
 *  folders last, the most recently changed first. At most 20. */
export function docMatches(docs: MentionDoc[], q: string): MentionDoc[] {
  q = q.trim().toLowerCase();
  let out = docs.slice();
  if (!q) out.sort((a, b) => +!!a.top - +!!b.top || (b.opened ?? 0) - (a.opened ?? 0) || b.modified - a.modified);
  else {
    out = out.filter(d => (d.title || "").toLowerCase().includes(q) || d.aliases?.some(a => a.toLowerCase().includes(q)));
    out.sort((a, b) => +!!a.top - +!!b.top || b.modified - a.modified);
  }
  return out.slice(0, 20);
}

/** links.rs sync_mention: why the panel closes as the text changes — a selection, another block, the
 *  caret before the query, 「@」 gone, a line break, more than 40 characters, or a space after nothing found. */
export function mentionQuery(m: MentionState, text: string, head: { block: BlockId; offset: number }, collapsed: boolean, docs: () => MentionDoc[]): string | null {
  if (!collapsed || head.block !== m.block || head.offset < m.start || head.offset > text.length) return null;
  const at = text.slice(m.trigger, m.start);
  if (at !== "@" && at !== "＠") return null;
  const q = text.slice(m.start, head.offset);
  if (q.includes("\n") || [...q].length > 40) return null;
  if (q.endsWith(" ") && !docMatches(docs(), q).length) return null;
  return q;
}

export function MentionPanel({ api, m, docs, onPick, onHover, onClose }: {
  api: EditorApi; m: MentionState; docs: MentionDoc[]; onPick(d: MentionDoc): void; onHover(i: number): void; onClose(): void;
}) {
  const t = api.t;
  const list = useRef<HTMLDivElement>(null);
  const q = m.q.trim();
  useLayoutEffect(() => { list.current?.querySelector(`[data-idx="${m.selected}"]`)?.scrollIntoView({ block: "nearest" }) }, [m.selected]);
  return (
    <Popover anchor={m.anchor} side="bottom" align="start" width={320} onClose={onClose} className="q-mention" dark={api.dark} look={api.look}>
      <div ref={list} className="q-mention-list" role="listbox" onMouseDown={e => e.preventDefault()}>
        {!docs.length && <div className="q-mention-none">{t("没有匹配结果，换个关键词试试吧")}</div>}
        {docs.map((d, i) => {
          const title = d.title || t("未命名文档");
          const at = q ? title.toLowerCase().indexOf(q.toLowerCase()) : -1;
          return (
            <div key={d.id} role="option" data-idx={i} aria-selected={i === m.selected} className={`q-mention-row ${row}`} data-highlighted={i === m.selected ? "" : undefined}
              onMouseMove={() => { if (i !== m.selected) onHover(i) }} onClick={() => onPick(d)}>
              <span className="q-mention-glyph">{d.icon ? <span className="q-mention-emoji">{d.icon}</span> : d.folder ? <FolderIcon size={16} /> : <Icon name="doc" size={16} />}</span>
              <span className="q-mention-title">{at < 0 ? title : <>{title.slice(0, at)}<em>{title.slice(at, at + q.length)}</em>{title.slice(at + q.length)}</>}</span>
              {d.path && <span className="q-mention-path">{d.path}</span>}
            </div>
          );
        })}
      </div>
    </Popover>
  );
}
