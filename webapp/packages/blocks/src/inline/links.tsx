// @文档, footnote references and inline objects this client doesn't know (src/editor/text.rs
// `doc_geom`/`paint_doc`, `note_geom`/`paint_note`, button.rs `button_release`).
import { useEffect, useRef, useState } from "react";
import type { BlockId, InlineObject, RenderBlock } from "@quiet/core";
import { tr, type BlockHost, type InlineProps } from "../host";
import { Button, Popover, PopoverAnchor, PopoverContent } from "../ui";
import { Icon } from "../ui/icon";

type DocLink = Extract<InlineObject, { t: "docLink" }>;

/** `.mention-doc`: the document's emoji icon (`docIcon`) or the 1em page glyph (the accent, its lines in the page colour) and the live title,
 *  weight 500 in the link colour. A click opens the document; one the library no longer has
 *  (`docTitle` gives null) reads 此文档已被删除, greyed. */
export function DocLinkObject({ object, editor, selected }: InlineProps) {
  const l = object as DocLink;
  // A host without docTitle can't tell: the title the document stored. One that has it and gives null
  // doesn't have the document (the desktop's DOC_TITLES lookup failing).
  const live = editor.docTitle ? editor.docTitle(l.id) : l.title;
  const deleted = live === null;
  const emoji = deleted ? null : editor.docIcon?.(l.id) ?? null;
  const title = deleted ? tr(editor, "此文档已被删除") : live || l.title || tr(editor, "未命名文档");
  return (
    <span className="qb-inline-mention" role="link" tabIndex={-1} data-deleted={deleted || undefined} data-selected={selected || undefined} title={deleted ? undefined : title}
      onClick={e => { e.preventDefault(); e.stopPropagation(); if (!deleted) editor.openDoc?.(l.id) }}>
      {emoji ? <span className="qb-inline-mention-icon qb-inline-mention-emoji">{emoji}</span>
        : <span className="qb-inline-mention-icon"><Icon name="editor/doc-blue" size={16} /><Icon name="editor/doc-blue-lines" size={16} className="qb-inline-mention-lines" /></span>}
      <span className="qb-inline-mention-title">{[...title].slice(0, 200).join("")}</span>
    </span>
  );
}

/** `paste::footnote_def`: a block whose text starts `[^id]:`. Searched through children and cells. */
export function footnoteDef(editor: BlockHost, id: string): RenderBlock | null {
  const s = editor.session;
  const find = (ids: BlockId[]): RenderBlock | null => {
    for (const i of ids) {
      const b = s.block(i);
      if (b.spans.map(x => x.text).join("").startsWith(`[^${id}]:`)) return b;
      const k = b.kind.t === "table" ? b.kind.rows.flatMap(r => r.flatMap(c => c.blocks)) : [];
      const hit = find(b.children) ?? find(k);
      if (hit) return hit;
    }
    return null;
  };
  return find(s.roots());
}

/** A footnote reference `[^id]`: the id as a superscript (.75em) in the link colour. Hovering (or a tap)
 *  shows the note's text; a click jumps to its `[^id]:` line as the desktop does. */
export function FootnoteObject({ object, editor, selected }: InlineProps) {
  const id = (object as Extract<InlineObject, { t: "footnote" }>).id;
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const touch = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  const def = open ? footnoteDef(editor, id) : null;
  const text = def ? def.spans.filter(s => !s.marks.inline).map(s => s.text).join("").replace(/^\[\^[^\]]*\]:\s*/, "") : null;
  const jump = () => {
    const b = def ?? footnoteDef(editor, id);
    if (!b) return;
    const x = editor;
    if (x.revealBlock) x.revealBlock(b.id);
    else document.querySelector(`[data-block="${b.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const hover = (on: boolean) => {
    if (touch.current) return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(on), on ? 300 : 200);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <sup className="qb-inline-footnote" role="link" tabIndex={-1} data-selected={selected || undefined}
          onPointerDown={e => { touch.current = e.pointerType !== "mouse" }}
          onClick={e => { e.preventDefault(); e.stopPropagation(); if (touch.current) setOpen(o => !o); else { setOpen(false); jump() } }}
          onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
          {[...id].slice(0, 40).join("")}
        </sup>
      </PopoverAnchor>
      {open && (
        <PopoverContent side="top" align="center" className="qb-inline-note-card" onOpenAutoFocus={e => e.preventDefault()}
          onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
          <div className="qb-inline-note-head">{tr(editor, "脚注")} {id}</div>
          <div className="qb-inline-note-text" data-empty={!text || undefined}>{text || tr(editor, "未找到脚注内容")}</div>
          {touch.current && def && <Button variant="outline" size="xs" className="qb-inline-note-jump" onClick={() => { setOpen(false); jump() }}>{tr(editor, "转到脚注")}</Button>}
        </PopoverContent>
      )}
    </Popover>
  );
}

/** An inline element this client can't show (a user mention, an embed): its tag, read-only. Kept as
 *  written when the document is saved (the engine keeps the original XML). */
export function OtherObject({ object, editor, selected }: InlineProps) {
  const tag = (object as Extract<InlineObject, { t: "other" }>).tag;
  return <span className="qb-inline-other" data-selected={selected || undefined} title={tr(editor, "本地版暂不支持编辑，已原样保留")}>&lt;{tag}&gt;</span>;
}
