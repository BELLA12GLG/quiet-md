// 查找和替换 (src/editor/find.rs, ⌘F / ⌘⇧H): the box at the top right of the page, over every line the
// page shows (the title included), case-insensitive; `.*` makes the query a regular expression (^ and $
// at line breaks too, remembered). The hits are painted with the CSS Custom Highlight API (no change to
// the page's DOM): the current one `q-find-current`, the others `q-find`. ↵ / ⇧↵ step, Esc closes with
// the current hit selected. 替换 replaces the current hit and moves on, 全部替换 every hit: each one undo
// step. A regex's replacement fills `$1`, `${name}` and `$$` (fdl_core::find::expand_all).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { BlockId, Op, Span } from "@quiet/core";
import { TITLE } from "@quiet/core";
import { Button, Tip, cn, fieldBox } from "@quiet/ui";
import { surface } from "@quiet/ui/menu-parts";
import { XIcon } from "@quiet/ui/icons";
import type { EditorApi } from "../api";
import { domFromPos, textElOf } from "../input/dom";

/** fdl_core::find::MAX_HITS */
export const MAX_HITS = 10_000;
const REGEX_KEY = "quiet.find.regex";

export interface Hit { block: BlockId; from: number; to: number }

/** The query as a case-insensitive regular expression whose ^ and $ also match at line breaks; null for an
 *  empty query; throws when it doesn't compile (fdl_core::find::compile). */
export function compile(q: string): RegExp | null { return q ? new RegExp(q, "gimu") : null }

/** Case-insensitive hits of `q` in a line (`find_in`), or of `re` (`find_re`: empty matches skipped): never
 *  over an inline object (its U+FFFC), non-overlapping, at most `limit`. */
export function findIn(spans: Span[], q: string, re: RegExp | null, limit: number): [number, number][] {
  const text = spans.map(s => s.text).join("");
  const objects: [number, number][] = [];
  let at = 0;
  for (const s of spans) { if (s.marks.inline) objects.push([at, at + s.text.length]); at += s.text.length }
  const clear = (a: number, b: number) => !objects.some(([s, e]) => s < b && a < e);
  const out: [number, number][] = [];
  if (re) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m && out.length < limit; m = re.exec(text)) {
      if (!m[0]) { re.lastIndex = m.index + 1; continue }
      if (clear(m.index, m.index + m[0].length)) out.push([m.index, m.index + m[0].length]);
    }
    return out;
  }
  if (!q) return out;
  // folded the way the desktop's is, a character at a time (lower case; lengths kept for CJK, Latin)
  const fold = (s: string) => s.toLowerCase();
  const hay = fold(text), needle = fold(q);
  if (hay.length !== text.length) return findSlow(text, q, clear, limit);
  for (let i = hay.indexOf(needle); i >= 0 && out.length < limit; i = hay.indexOf(needle, i)) {
    if (clear(i, i + q.length)) { out.push([i, i + q.length]); i += q.length } else i += 1;
  }
  return out;
}

// lower-casing changed a length (İ): compare character by character
function findSlow(text: string, q: string, clear: (a: number, b: number) => boolean, limit: number): [number, number][] {
  const out: [number, number][] = [];
  const f = (c: string) => [...c.toLowerCase()][0] ?? c;
  const qs = [...q].map(f), cs = [...text];
  const offs: number[] = []; let o = 0;
  for (const c of cs) { offs.push(o); o += c.length }
  offs.push(o);
  for (let i = 0; i + qs.length <= cs.length && out.length < limit;) {
    if (qs.every((k, j) => f(cs[i + j]!) === k) && clear(offs[i]!, offs[i + qs.length]!)) { out.push([offs[i]!, offs[i + qs.length]!]); i += qs.length } else i++;
  }
  return out;
}

/** The replacement of one regex hit: `with` with `$1`, `${1}`, `${name}`, `$name` and `$$` filled from the
 *  hit's groups (the regex crate's `Captures::expand`: an unknown group is empty). */
export function expand(m: RegExpExecArray, w: string): string {
  return w.replace(/\$(\$|\{(\w+)\}|(\d+)|([A-Za-z_]\w*))/g, (_, all: string, braced?: string, num?: string, name?: string) => {
    if (all === "$") return "$";
    const k = braced ?? num ?? name!;
    const v = /^\d+$/.test(k) ? m[Number(k)] : m.groups?.[k];
    return v ?? "";
  });
}

function lineSpans(api: EditorApi, id: BlockId): Span[] { return id === TITLE ? api.session.title() : api.session.block(id).spans }

/** Every hit on the lines a caret can stop in (the page shows), in document order: at most MAX_HITS, `capped`
 *  past it. `invalid`: the regex doesn't compile. */
export function findAll(api: EditorApi, q: string, regex: boolean): { hits: Hit[]; capped: boolean; invalid: boolean } {
  let re: RegExp | null = null;
  if (regex) { try { re = compile(q) } catch { return { hits: [], capped: false, invalid: true } } }
  const hits: Hit[] = [];
  if (!q) return { hits, capped: false, invalid: false };
  for (const id of api.session.units()) {
    if (hits.length > MAX_HITS) break;
    if (id !== TITLE && !hasLine(api, id)) continue;
    for (const [from, to] of findIn(lineSpans(api, id), q, re, MAX_HITS + 1 - hits.length)) hits.push({ block: id, from, to });
  }
  const capped = hits.length > MAX_HITS;
  return { hits: hits.slice(0, MAX_HITS), capped, invalid: false };
}

// a block with a text line (not an image, a divider, a board…): its element holds one
function hasLine(api: EditorApi, id: BlockId): boolean {
  const el = api.root()?.querySelector<HTMLElement>(`[data-block="${id}"]`);
  return !!el && !!textElOf(el);
}

/** The replacement for each hit of one line, its groups filled in regex mode. */
function replacements(api: EditorApi, id: BlockId, hits: Hit[], q: string, regex: boolean, w: string): string[] {
  if (!regex) return hits.map(() => w);
  let re: RegExp | null;
  try { re = compile(q) } catch { re = null }
  if (!re) return hits.map(() => w);
  const text = lineSpans(api, id).map(s => s.text).join("");
  return hits.map(h => {
    const r = new RegExp(re!.source, "imuy");
    r.lastIndex = h.from;
    const m = r.exec(text);
    return m && m.index + m[0].length === h.to ? expand(m, w) : w;
  });
}

function rangeOf(api: EditorApi, h: Hit): Range | null {
  const root = api.root();
  const block = root?.querySelector<HTMLElement>(`[data-block="${h.block}"]`) ?? (h.block === TITLE ? root?.querySelector<HTMLElement>(`[data-text="${TITLE}"]`)?.parentElement ?? null : null);
  const el = h.block === TITLE ? root?.querySelector<HTMLElement>(`[data-text="${TITLE}"]`) : block && textElOf(block);
  if (!el) return null;
  try {
    const a = domFromPos(el, h.from), b = domFromPos(el, h.to), r = document.createRange();
    r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset);
    return r;
  } catch { return null }
}

type HighlightRegistry = Map<string, unknown>;
const registry = (): HighlightRegistry | null => (globalThis as { CSS?: { highlights?: HighlightRegistry } }).CSS?.highlights ?? null;
const HighlightCtor = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;

export interface FindProps {
  api: EditorApi;
  /** Opened on 替换 (⌘⇧H); a new value (the shortcut again) switches the tab and takes the focus. */
  replace: boolean;
  nonce: number;
  /** Called after each change of the page (the editor's `changed`). */
  changed: Set<() => void>;
  exec(op: Op): void;
  onClose(): void;
}

/** The open bar's 上一处 / 下一处, for Vim's n / N (vim.rs FindNext). */
export const findSteps = new WeakMap<EditorApi, (forward: boolean) => void>();

export function FindBar({ api, replace: openOnReplace, nonce, changed, exec, onClose }: FindProps) {
  const t = api.t;
  const [replace, setReplace] = useState(openOnReplace);
  const [regex, setRegex] = useState(() => { try { return localStorage.getItem(REGEX_KEY) === "1" } catch { return false } });
  const [q, setQ] = useState(() => {
    // seeded with a one-line selection, as the browser's find bar
    const s = api.session.selection();
    if (s.anchor.block !== s.head.block || s.anchor.offset === s.head.offset) return "";
    const text = lineSpans(api, s.head.block).map(x => x.text).join("");
    const v = text.slice(Math.min(s.anchor.offset, s.head.offset), Math.max(s.anchor.offset, s.head.offset));
    return v.includes("\n") ? "" : v;
  });
  const [w, setW] = useState("");
  const [rev, setRev] = useState(0);
  const [current, setCurrent] = useState<number | null>(null);
  const field = useRef<HTMLInputElement>(null);
  // where the current hit is, to keep it there as hits are found again (`refresh_find(false)`), and
  // whether the next search starts from the caret (`refresh_find(true)`)
  const anchor = useRef<{ fromCaret: boolean; at?: Hit }>({ fromCaret: true });
  useEffect(() => { const f = () => { anchor.current = { fromCaret: false, at: anchor.current.at }; setRev(r => r + 1) }; changed.add(f); return () => { changed.delete(f) } }, [changed]);
  useLayoutEffect(() => { setReplace(openOnReplace); field.current?.focus(); field.current?.select() }, [openOnReplace, nonce]);

  const found = useMemo(() => findAll(api, q, regex), [api, q, regex, rev]);
  const order = useMemo(() => new Map(api.session.units().map((id, i) => [id, i])), [api, rev]);
  // the current hit: the first at or after the caret, or where it was
  useLayoutEffect(() => {
    const { hits } = found;
    if (!hits.length) { setCurrent(null); return }
    const a = anchor.current;
    const key = (b: BlockId, o: number) => (order.get(b) ?? 1e9) * 1e7 + o;
    let at: number;
    if (a.fromCaret) { const h = api.session.selection(); const s = [h.anchor, h.head].sort((x, y) => key(x.block, x.offset) - key(y.block, y.offset))[0]!; at = key(s.block, s.offset) }
    else at = a.at ? key(a.at.block, a.at.from) : 0;
    const i = hits.findIndex(h => key(h.block, h.from) >= at);
    setCurrent(i < 0 ? 0 : i);
  }, [found, order, api]);
  const cur = current !== null ? found.hits[current] : undefined;
  useEffect(() => { anchor.current.at = cur }, [cur]);

  // paint the hits, and bring the current one into view (centred when it was off screen)
  useEffect(() => {
    const reg = registry();
    if (!reg || !HighlightCtor) return;
    const others: Range[] = [];
    let mine: Range | null = null;
    found.hits.forEach((h, i) => { const r = rangeOf(api, h); if (!r) return; if (i === current) mine = r; else others.push(r) });
    reg.set("q-find", new HighlightCtor(...others));
    reg.set("q-find-current", new HighlightCtor(...(mine ? [mine] : [])));
    return () => { reg.delete("q-find"); reg.delete("q-find-current") };
  }, [api, found, current]);
  useEffect(() => {
    if (!cur) return;
    const r = rangeOf(api, cur)?.getBoundingClientRect();
    if (!r) return;
    const box = field.current?.closest(".q-find")?.getBoundingClientRect();
    const top = Math.max(0, box ? box.bottom : 0), bottom = window.innerHeight;
    if (r.top < top || r.bottom > bottom) {
      const el = rangeOf(api, cur)!.startContainer.parentElement;
      el?.scrollIntoView({ block: "center" });
    }
  }, [api, cur]);

  const n = found.hits.length;
  const step = (forward: boolean) => { if (!n) return; anchor.current.fromCaret = false; setCurrent(c => c === null ? 0 : (c + (forward ? 1 : n - 1)) % n) };
  const stepRef = useRef(step); stepRef.current = step;
  useEffect(() => { findSteps.set(api, f => stepRef.current(f)); return () => { findSteps.delete(api) } }, [api]);
  const close = () => {
    // the current hit stays selected
    if (cur) exec({ op: "select", selection: { anchor: { block: cur.block, offset: cur.from }, head: { block: cur.block, offset: cur.to } } });
    onClose();
    api.focus();
  };
  const replaceOne = () => {
    if (!cur || current === null) return;
    const [s] = replacements(api, cur.block, [cur], q, regex, w);
    // the hit after the replaced one becomes the current (its place moves with the text)
    const next = found.hits[current + 1];
    const delta = s!.length - (cur.to - cur.from);
    anchor.current = { fromCaret: false, at: next ? (next.block === cur.block ? { ...next, from: next.from + delta, to: next.to + delta } : next) : cur };
    api.group(() => { exec({ op: "breakCoalescing" }); exec({ op: "replaceInBlock", block: cur.block, from: cur.from, to: cur.to, text: s! }); exec({ op: "breakCoalescing" }) });
  };
  const replaceAll = () => {
    if (!n) return;
    // every hit's groups filled before the text changes, then replaced from the end
    const edits: [Hit, string][] = [];
    for (let i = 0; i < n;) {
      let j = i; while (j < n && found.hits[j]!.block === found.hits[i]!.block) j++;
      const chunk = found.hits.slice(i, j);
      replacements(api, chunk[0]!.block, chunk, q, regex, w).forEach((s, k) => edits.push([chunk[k]!, s]));
      i = j;
    }
    anchor.current = { fromCaret: false, at: found.hits[0] };
    api.group(() => {
      exec({ op: "breakCoalescing" });
      for (const [h, s] of edits.reverse()) exec({ op: "replaceInBlock", block: h.block, from: h.from, to: h.to, text: s });
      exec({ op: "breakCoalescing" });
    });
  };
  const toggleRegex = () => {
    setRegex(r => { try { localStorage.setItem(REGEX_KEY, r ? "0" : "1") } catch { /* private mode */ } return !r });
    anchor.current = { fromCaret: true };
    field.current?.focus();
  };
  const counter = found.invalid ? t("正则有误") : cur && current !== null ? `${current + 1} / ${n}${found.capped ? "+" : ""}` : "0 / 0";
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") { e.preventDefault(); step(!e.shiftKey) }
    else if (e.key === "Escape") { e.preventDefault(); close() }
  };
  const tab = (label: string, active: boolean, toReplace: boolean) => (
    <button type="button" role="tab" aria-selected={active} className="q-find-tab" onClick={() => { setReplace(toReplace); field.current?.focus() }}>{t(label)}</button>
  );
  const btn = (label: string, onClick: () => void, primary = false, tip?: string) => {
    const b = <Button variant={primary ? "primary" : "outline"} size="sm" className="q-find-btn" disabled={!n} onClick={onClick}>{t(label)}</Button>;
    return tip ? <Tip label={tip} side="top">{b}</Tip> : b;
  };
  return (
    <div className="q-find-pin" contentEditable={false}>
      <div className={cn(surface, "q-find")} role="dialog" aria-label={t(replace ? "替换" : "查找")} onMouseDown={e => e.stopPropagation()} onKeyDown={e => { if (e.key === "Escape") { e.preventDefault(); close() } }}>
        <div className="q-find-tabs" role="tablist">
          {tab("查找", !replace, false)}
          {tab("替换", replace, true)}
          <Button variant="ghost" size="icon-xs" className="q-find-close" aria-label={t("关闭")} onClick={close}><XIcon size={14} /></Button>
        </div>
        <div className="q-find-body">
          {replace && <label className="q-find-label" htmlFor="q-find-field">{t("查找")}</label>}
          <div className={cn(fieldBox, "q-find-field")} aria-invalid={found.invalid || undefined}>
            <input id="q-find-field" ref={field} data-testid="find-input" placeholder={t("在文档内查找")} value={q} spellCheck={false} autoComplete="off"
              onChange={e => { anchor.current = { fromCaret: true }; setQ(e.target.value) }} onKeyDown={onKey} />
            <span className="q-find-count" data-invalid={found.invalid || undefined}>{counter}</span>
            <Tip label={t("正则表达式")} side="top"><Button variant="ghost" size="xs" selected={regex} aria-pressed={regex} aria-label={t("正则表达式")} className="q-find-regex" onClick={toggleRegex}>.*</Button></Tip>
          </div>
          {replace && <>
            <label className="q-find-label q-find-label-2" htmlFor="q-replace-field">{t("替换为")}</label>
            <div className={cn(fieldBox, "q-find-field")}>
              <input id="q-replace-field" data-testid="replace-input" placeholder={t("请输入文字")} value={w} spellCheck={false} autoComplete="off"
                onChange={e => setW(e.target.value)} />
            </div>
          </>}
          <div className="q-find-buttons">
            {replace && btn("全部替换", replaceAll, true)}
            {replace && btn("替换", replaceOne)}
            {btn("上一处", () => step(false), false, "Shift + Enter")}
            {btn("下一处", () => step(true), false, "Enter")}
          </div>
        </div>
      </div>
    </div>
  );
}
