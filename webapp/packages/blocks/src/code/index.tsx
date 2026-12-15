// 代码块 (src/editor/render.rs `code_block_feishu`, the desktop's default 飞书 base, and `code_block`
// for craft; caption.rs, overlays.rs `lang_menu`): the code on a gray field in a 1px rim, line
// numbers on the left (craft: on their own gutter, split off by a hairline; styles.css); a header
// with the block's name (caption: its name, else its language, else 代码块) and, on hover or while
// editing, the toolbar: language ▾ | 自动换行 | (Mermaid: 隐藏图表) | 复制; the fold triangle at its
// left. A Mermaid block shows its diagram in place of the code (under it while the caret is in it).
// The editable text is the editor's (L2: `content`, coloured by the highlighter registered here);
// without it the code is drawn read-only, so the gallery and read-only pages show it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BlockKind } from "@quiet/core";
import type { BlockHost, BlockProps, Registry } from "../host";
import { tr } from "../host";
import { Dialog, DialogContent, Popover, PopoverContent, PopoverTrigger } from "../ui";
import { Icon } from "../ui/icon";
import { CLASS_VAR, spans } from "./highlight";
import { filterLanguages } from "./langs";
import { cached, draw, LANG, type Drawn, type Look } from "./mermaid";

type CodeKind = Extract<BlockKind, { t: "code" }>;
export const PLAIN = "Plain Text";
/** A length the document theme's tokens set (--doc-pre-*, --doc-code-*: 飞书 by default, craft and
 *  the rest under [data-doc-theme]), read where layout needs it. */
const cssLen = (el: Element | null, name: string, d: number) => (el && parseFloat(getComputedStyle(el).getPropertyValue(name))) || d;

/** The registered highlighter: UTF-16 ranges and a class (`qb-hl-<cls>`, coloured by --doc-syntax-*). */
export const highlight = (code: string, lang: string) => lang === PLAIN ? [] : spans(lang, code);

/** caption.rs `code_name`: the block's name, else its language (Python), else 代码块. */
export function codeName(caption: string | null, lang: string, ed: BlockHost | null) {
  if (caption != null) return caption;
  return lang.trim() && lang !== PLAIN ? lang : tr(ed, "代码块");
}

/** The code coloured, one element per hard line (so wrapped rows can be counted for the gutter). */
function Lines({ text, lang }: { text: string; lang: string }) {
  const lines = useMemo(() => {
    const hl = highlight(text, lang);
    const out: ReactNode[][] = [];
    let at = 0, h = 0;
    for (const line of text.split("\n")) {
      const end = at + line.length, segs: ReactNode[] = [];
      let i = at;
      while (h < hl.length && hl[h]!.to <= at) h++;
      for (let j = h; j < hl.length && hl[j]!.from < end; j++) {
        const s = hl[j]!, from = Math.max(s.from, at), to = Math.min(s.to, end);
        if (to <= from) continue;
        if (from > i) segs.push(text.slice(i, from));
        segs.push(<span key={from} className={`qb-hl qb-hl-${s.cls}`} style={{ color: `var(${CLASS_VAR[s.cls]})` }}>{text.slice(from, to)}</span>);
        i = to;
      }
      if (i < end) segs.push(text.slice(i, end));
      out.push(segs);
      at = end + 1;
    }
    return out;
  }, [text, lang]);
  return <>{lines.map((l, i) => <div key={i} className="qb-code-line">{l.length ? l : "​"}</div>)}</>;
}

/** The language list hung from its button: a search field, the names, the current one checked;
 *  ↑ ↓ move, Enter picks (overlays.rs lang_menu: 240 wide, the list at most 288 tall). */
function LangMenu({ current, editor, pick }: { current: string; editor: BlockHost; pick: (l: string) => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const list = useMemo(() => filterLanguages(q), [q]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }) }, [sel]);
  const key = (e: React.KeyboardEvent) => {
    const n = list.length;
    if (e.key === "ArrowDown" && n) { e.preventDefault(); setSel((sel + 1) % n) }
    else if (e.key === "ArrowUp" && n) { e.preventDefault(); setSel((sel + n - 1) % n) }
    else if (e.key === "Enter" && list[sel]) { e.preventDefault(); pick(list[sel]) }
  };
  return (
    <>
      <label className="qb-code-search"><Icon name="search" size={14} /><input autoFocus value={q} placeholder={tr(editor, "搜索")} onKeyDown={key} onChange={e => { setQ(e.target.value); setSel(0) }} /></label>
      <div className="qb-code-langlist" ref={box} role="listbox">
        {list.map((l, i) => {
          const on = current.toLowerCase() === l.toLowerCase();
          return <div key={l} data-i={i} role="option" aria-selected={on} className={"qb-row" + (on ? " qb-selected" : "")} data-highlighted={i === sel || undefined}
            onPointerMove={() => i !== sel && setSel(i)} onClick={() => pick(l)}><span className="qb-row-label">{l}</span>{on && <span className="qb-row-check">✓</span>}</div>;
        })}
        {!list.length && <div className="qb-code-none">{tr(editor, "无匹配结果")}</div>}
      </div>
    </>
  );
}

/** Bumps when the page's light / dark look or document theme changes: diagrams are drawn in it. */
function useTheme() {
  const now = () => { const d = document.documentElement.dataset; return `${d.theme ?? ""}/${d.docTheme ?? ""}` };
  const [t, set] = useState(now);
  useEffect(() => {
    const o = new MutationObserver(() => set(now()));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-doc-theme", "class"] });
    return () => o.disconnect();
  }, []);
  return t;
}

/** The diagram's state (mermaid.rs `look`): drawn, drawing (the last picture kept meanwhile) or failed. */
function useDiagram(source: string, on: boolean, el: React.RefObject<HTMLElement | null>, width: number, editor: BlockHost) {
  const theme = useTheme();
  const last = useRef<Drawn | null>(null);
  const [look, setLook] = useState<Look | null>(null);
  useLayoutEffect(() => {
    if (!on || !el.current || width <= 0) return;
    const hit = cached(source, el.current, width);
    setLook(hit ?? null);
    if (hit) { if (hit.t === "ready") last.current = hit.d; return }
    let live = true;
    draw(source, el.current, width, editor).then(l => { if (!live) return; if (l.t === "ready") last.current = l.d; setLook(l) });
    return () => { live = false };
  }, [source, on, width, theme]);
  return { look, last: last.current };
}

export interface CodeBlockProps extends BlockProps {
  /** The editor's editable code (L2), coloured with the registered highlighter. */
  content?: ReactNode;
  /** The caret is in the block: the toolbar shows, a Mermaid block shows its code above the diagram. */
  editing?: boolean;
}

/** The page's caret is inside `root` (the editor's text: L2 passes no `editing`). */
function useCaretIn(root: React.RefObject<HTMLElement | null>, on: boolean) {
  const [inside, setInside] = useState(false);
  useEffect(() => {
    if (!on) return;
    const check = () => { const a = document.getSelection()?.anchorNode; setInside(!!a && !!root.current?.contains(a)) };
    document.addEventListener("selectionchange", check); check();
    return () => document.removeEventListener("selectionchange", check);
  }, [on, root]);
  return inside;
}

export function CodeBlock({ block, editor, selected, content, editing = false }: CodeBlockProps) {
  const k = block.kind as CodeKind;
  const id = block.id;
  const text = block.spans.map(s => s.text).join("");
  const folded = block.folded;
  const mermaid = !folded && k.lang === LANG;
  // 阅读 (a ReadView, a shared page): the code and its name shown, the language, wrap and diagram
  // switches as labels; only 复制 and folding stay.
  const ro = !!editor.readOnly;
  const set = (patch: Partial<CodeKind>) => editor.exec({ op: "setBlock", block: id, kind: { ...k, ...patch } });
  const root = useRef<HTMLDivElement>(null);
  const [langOpen, setLangOpen] = useState(false);
  const [width, setWidth] = useState(0);
  // The theme's 显示行号 (`--doc-pre-numbers`, themes.rs pre.numbers): off, no numbers on any block.
  const [themeNumbers, setThemeNumbers] = useState(true);
  const theme = useTheme();
  useLayoutEffect(() => {
    const el = root.current; if (!el) return;
    const o = new ResizeObserver(() => setWidth(el.clientWidth)); o.observe(el); setWidth(el.clientWidth);
    return () => o.disconnect();
  }, []);
  useLayoutEffect(() => { if (root.current) setThemeNumbers(getComputedStyle(root.current).getPropertyValue("--doc-pre-numbers").trim() !== "none") }, [theme]);
  const numbers = k.lines && themeNumbers;

  // Mermaid: the gallery (no editor) has no caret, so a click on the diagram reveals the code here
  // until a click elsewhere; in the editor `editing` says so.
  const [reveal, setReveal] = useState(false);
  useEffect(() => {
    if (!reveal) return;
    const off = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setReveal(false) };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [reveal]);
  const wantDiagram = mermaid && !k.showCode && text.trim() !== "";
  // Shrunk to the text column less the diagram's side padding (16 craft, 20 飞书).
  const avail = Math.max(40, width - 2 * cssLen(root.current, "--doc-code-pad-right", 20) - 2);
  const { look, last } = useDiagram(text, wantDiagram, root, avail, editor);
  const caretIn = useCaretIn(root, !!content);
  const below0 = editing || caretIn || reveal;
  let diagram: ReactNode = null, codeToo = false;
  if (wantDiagram) {
    const shown = look?.t === "ready" ? look.d : last;
    let note: string | null = null;
    if (!look && !shown) note = tr(editor, "正在绘制图表…");
    if (look?.t === "failed") { note = tr(editor, "图表有误：") + look.message.split("\n").slice(0, 6).join("\n"); codeToo = !last }
    const below = below0 || codeToo;
    diagram = <Diagram key="d" d={shown} note={note} below={below} avail={avail} editor={editor}
      onClick={below || ro ? undefined : () => { setReveal(true); const at = { block: id, offset: text.length }; editor.exec({ op: "select", selection: { anchor: at, head: at } }) }} />;
  }
  const showCode = !folded && (!wantDiagram || below0 || codeToo);

  // Wrapped rows per hard line (the read-only lines are measured; the editor's text counts hard lines).
  const col = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<number[]>([]);
  useLayoutEffect(() => {
    const el = col.current; if (!el || !k.wrap) { setRows([]); return }
    const line = cssLen(el, "--doc-pre-line", 22);
    const measure = () => setRows([...el.querySelectorAll<HTMLElement>(":scope > .qb-code-text > .qb-code-line")].map(l => Math.max(1, Math.round(l.offsetHeight / line))));
    const o = new ResizeObserver(measure); o.observe(el); measure();
    return () => o.disconnect();
  }, [text, k.wrap, k.lang, !!content, showCode]);
  const hard = text.split("\n").length;

  const copy = () => { void navigator.clipboard?.writeText(text).catch(() => {}) };
  const toolbar = (
    <div className="qb-code-tools" data-on={editing || langOpen || undefined}>
      {folded || ro ? <span className="qb-code-tool qb-code-langlabel">{k.lang}</span> : (
        <Popover open={langOpen} onOpenChange={setLangOpen}>
          <PopoverTrigger asChild>
            <button type="button" className="qb-code-tool qb-code-lang"><span>{k.lang}</span><Icon name="editor/caret-down" size={14} /></button>
          </PopoverTrigger>
          {langOpen && <PopoverContent className="qb-code-langmenu" onCloseAutoFocus={e => e.preventDefault()}>
            {/* A Markdown file's HTML block given another language is code in a fence from now on. */}
            <LangMenu current={k.lang} editor={editor} pick={l => { setLangOpen(false); set({ lang: l, raw: l === k.lang ? k.raw : false }) }} />
          </PopoverContent>}
        </Popover>
      )}
      {!folded && !ro && <button type="button" className="qb-code-tool" aria-label={tr(editor, k.wrap ? "取消换行" : "自动换行")} onClick={() => set({ wrap: !k.wrap })}><Icon name="editor/wrap-text" size={14} /><span className="qb-code-label">{tr(editor, k.wrap ? "取消换行" : "自动换行")}</span></button>}
      {mermaid && !ro && <button type="button" className="qb-code-tool" aria-label={tr(editor, k.showCode ? "显示图表" : "隐藏图表")} onClick={() => set({ showCode: !k.showCode })}><Icon name={k.showCode ? "editor/view-preview" : "editor/code"} size={14} /><span className="qb-code-label">{tr(editor, k.showCode ? "显示图表" : "隐藏图表")}</span></button>}
      <button type="button" className="qb-code-tool" aria-label={tr(editor, "复制")} onClick={copy}><Icon name="editor/copy" size={14} /><span className="qb-code-label">{tr(editor, "复制")}</span></button>
    </div>
  );

  return (
    <div ref={root} className="qb-code" contentEditable={false} data-block-code={id} data-folded={folded || undefined} data-selected={selected || undefined} data-wrap={k.wrap || undefined} data-lines={k.lines || undefined} data-numbers={numbers || undefined} data-lang={k.lang}>
      {!folded && numbers && !diagram && <div className="qb-code-gutterbg" />}
      <div className="qb-code-head">
        <Caption key={id} kind={k} editor={editor} commit={c => set({ caption: c })} />
        {toolbar}
      </div>
      <button type="button" className="qb-code-fold" aria-label={tr(editor, folded ? "展开" : "折叠")} onClick={() => editor.exec({ op: "toggleFold", block: id })}>
        <span><Icon name={folded ? "editor/code-fold-right" : "editor/code-fold-down"} size={12} /></span>
      </button>
      {folded && <div className="qb-code-folded" />}
      {showCode && (
        <div className="qb-code-body">
          {numbers && diagram && <div className="qb-code-gutterbg qb-code-gutterbg-top" />}
          {numbers && <div className="qb-code-gutter" aria-hidden>
            {Array.from({ length: hard }, (_, i) => <div key={i} style={{ height: `calc(var(--doc-pre-line) * ${rows[i] ?? 1})` }}>{i + 1}</div>)}
          </div>}
          <div ref={col} className="qb-code-col">{content
            // the editor's text, editable inside our non-editable frame; a hidden copy of the lines
            // under it is what the wrapped rows are measured on
            ? <>{k.wrap && <div className="qb-code-text qb-code-mirror" aria-hidden><Lines text={text} lang={k.lang} /></div>}
                <div className="qb-code-edit" contentEditable={!ro} suppressContentEditableWarning>{content}</div></>
            : <div className="qb-code-text"><Lines text={text} lang={k.lang} /></div>}</div>
        </div>
      )}
      {!folded && diagram}
    </div>
  );
}

/** The block's name in the header: a one-line field (13px on a 30px line, the caption grey). It
 *  shows `code_name` and saves what's typed as the name when left (Enter, Esc or a click away). */
function Caption({ kind, editor, commit }: { kind: CodeKind; editor: BlockHost; commit: (c: string) => void }) {
  const name = codeName(kind.caption, kind.lang, editor);
  const [v, setV] = useState(name);
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setV(name) }, [name, focus]);
  const done = () => { setFocus(false); if (v !== name) commit(v) };
  if (editor.readOnly) return <span className="qb-code-caption">{name}</span>;
  return <input className="qb-code-caption" value={v} placeholder={tr(editor, "请输入代码块名称")} spellCheck={false}
    onFocus={() => setFocus(true)} onBlur={done} onChange={e => setV(e.target.value)}
    onKeyDown={e => { if (e.key === "Enter" || e.key === "Escape" || e.key === "ArrowDown") { e.preventDefault(); (e.target as HTMLInputElement).blur() } }} />;
}

/** The diagram (render.rs `diagram`): shrunk to the column, centred; 放大查看 in its corner on hover
 *  opens it larger; the drawing / error note in mono under it. */
function Diagram({ d, note, below, avail, editor, onClick }: { d: Drawn | null; note: string | null; below: boolean; avail: number; editor: BlockHost; onClick?: () => void }) {
  const [big, setBig] = useState(false);
  const s = d ? Math.min(1, avail / d.width) : 1;
  return (
    <div className="qb-code-diagram" data-below={below || undefined} onClick={onClick}>
      {d && <img src={d.url} alt="" draggable={false} style={{ width: d.width * s, height: d.height * s }} />}
      {d && <button type="button" className="qb-code-expand" title={tr(editor, "放大查看")} onClick={e => { e.stopPropagation(); setBig(true) }}><Icon name="editor/maximize" size={16} /></button>}
      {note && <div className="qb-code-note">{note}</div>}
      {d && <Dialog open={big} onOpenChange={setBig}>
        <DialogContent title={tr(editor, "放大查看")} onClick={() => setBig(false)}>
          <div className="qb-code-viewer"><img src={d.url} alt="" style={{ width: d.width * 1.5, maxWidth: "none" }} /></div>
        </DialogContent>
      </Dialog>}
    </div>
  );
}

/** 显示行号 is the block menu's (L2) switch on the desktop; this flips it. */
export const toggleLines = (editor: BlockHost, id: number) => {
  const k = editor.session.block(id).kind as CodeKind;
  return editor.exec({ op: "setBlock", block: id, kind: { ...k, lines: !k.lines } });
};

export function register(r: Registry) {
  r.registerBlock("code", CodeBlock);
  r.registerHighlighter?.(highlight);
}
