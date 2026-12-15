// 公式: the inline `equation` object (src/editor/math.rs, text.rs `eq_geom`, overlays.rs
// `equation_editor`). KaTeX draws it with `\displaystyle` prepended at 18px for 15px words (sized
// with the words round it); a source `is_block` says is a display formula, a line of its own,
// centred. Empty: 添加 LaTeX 公式; rejected by KaTeX: the warning icon and 无效公式. A click opens
// the LaTeX editor hung under it (400 wide, 按 ESC 完成输入); the formula follows the typing in
// place, as the desktop's does, and the source is written back (setInline) when the editor closes.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useKatex } from "./katex";
import type { InlineProps, Registry } from "../host";
import { tr } from "../host";
import { Popover, PopoverAnchor, PopoverContent } from "../ui";
import { Icon } from "../ui/icon";

/** math.rs `is_block`: multi-line sources (`$$` imports), `\tag`, or a display environment. */
export function isBlock(src: string) {
  if (src.includes("\n") || src.includes("\\tag")) return true;
  return /\\begin\n*\{(equation|split|align|gather|alignat|CD)\}/.test(src);
}

/** KaTeX's HTML for `src`, null when it rejects it (math.rs `katex_out`). */
export function renderMath(katex: NonNullable<ReturnType<typeof useKatex>>, src: string, display: boolean): string | null {
  try { return katex.renderToString("\\displaystyle " + src.trim(), { displayMode: display, throwOnError: true }) }
  catch { return null }
}

export function Equation({ object, block, offset, editor, selected }: InlineProps) {
  const latex = object.t === "equation" ? object.latex : "";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(latex);
  useEffect(() => { if (!open) setDraft(latex) }, [latex, open]);
  const src = open ? draft : latex;
  const display = isBlock(src);
  const katex = useKatex();
  const html = useMemo(() => src.trim() && katex ? renderMath(katex, src, display) : null, [katex, src, display]);
  // KaTeX still on its way: the source, plainly, for a moment
  const state = !src.trim() ? "empty" : !katex ? "loading" : html == null ? "error" : "ok";

  const close = (o: boolean) => {
    setOpen(o);
    if (o || draft === latex) return;
    // In place, its marks kept, one undo step (Core::set_object, as set_equation_source does).
    editor.exec({ op: "setInline", block, offset, object: { t: "equation", latex: draft } });
  };

  const view = (
    <span className="qb-math" data-display={display || undefined} data-state={state} data-selected={selected || open || undefined}
      role={editor.readOnly ? undefined : "button"} tabIndex={-1} onClick={editor.readOnly ? undefined : e => { e.stopPropagation(); setDraft(latex); setOpen(true) }}>
      {state === "ok" ? <span className="qb-math-tex" dangerouslySetInnerHTML={{ __html: html! }} />
        : state === "loading" ? <span className="qb-math-ph">{src}</span>
        : state === "error" ? <span className="qb-math-ph"><Icon name="editor/equation-error" size={14} className="qb-math-warn" />{tr(editor, "无效公式")}</span>
        : <span className="qb-math-ph">{tr(editor, "添加 LaTeX 公式")}</span>}
    </span>
  );
  return (
    <Popover open={open} onOpenChange={close}>
      <PopoverAnchor asChild>{view}</PopoverAnchor>
      {open && <EquationEditor value={draft} onChange={setDraft} hint={tr(editor, "按 ESC 完成输入")} />}
    </Popover>
  );
}

function EquationEditor({ value, onChange, hint }: { value: string; onChange: (v: string) => void; hint: string }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  // Grows with the source up to 500, then scrolls (#516), the end kept in sight while typing there.
  useLayoutEffect(() => {
    const t = ta.current; if (!t) return;
    t.style.height = "0px"; t.style.height = t.scrollHeight + 2 + "px";
    if (t.selectionEnd === t.value.length) t.scrollTop = t.scrollHeight;
  }, [value]);
  return (
    <PopoverContent className="qb-math-editor" onOpenAutoFocus={e => { e.preventDefault(); const t = ta.current; if (t) { t.focus(); t.select() } }}
      onClick={e => e.stopPropagation()}>
      <textarea ref={ta} className="qb-math-input" value={value} rows={1} spellCheck={false} autoCapitalize="off" autoCorrect="off"
        onChange={e => onChange(e.target.value)} />
      <div className="qb-math-hint">{hint}</div>
    </PopoverContent>
  );
}

export function register(r: Registry) {
  r.registerInline("equation", Equation);
}
