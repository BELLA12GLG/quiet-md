// The link hover card (src/editor/link.rs `link_card`): a second's hover over a link shows where it goes,
// 编辑链接, 移除链接 and 更多 (复制原始网页链接) above it (below when there's no room), 7 off the text;
// the pointer moving onto the card keeps it. Hidden while the link field is open or a block drags.
import { useEffect, useMemo, useRef, useState } from "react";
import type { BlockId } from "@quiet/core";
import { TITLE } from "@quiet/core";
import type { EditorApi } from "../api";
import { domToPos } from "../positions";
import { AnchoredPopover } from "@quiet/ui";
import { Icon, lookOf, MenuItem, useAnchor, type HangOn } from "../ui";
import { t } from "../strings";

const CARD_DELAY = 1000, MORE_CLOSE = 200;
type Target = { el: HTMLAnchorElement; block: BlockId; from: number; to: number; href: string };

/** The link's whole run in the core: the marked spans around `at` with the same href. */
function runAt(api: EditorApi, block: BlockId, at: number, href: string): [number, number] | null {
  let o = 0; const runs: [number, number, string | null][] = [];
  for (const s of api.session.block(block).spans) { runs.push([o, o + s.text.length, s.marks.link ?? null]); o += s.text.length }
  let i = runs.findIndex(([a, b, l]) => at >= a && at < b && l === href);
  if (i < 0) return null;
  let j = i;
  while (i > 0 && runs[i - 1]![2] === href) i--;
  while (j < runs.length - 1 && runs[j + 1]![2] === href) j++;
  return [runs[i]![0], runs[j]![1]];
}

function rectsOf(api: EditorApi, x: Target): DOMRect[] {
  const root = api.root(); if (!root) return [];
  return [...root.querySelectorAll<HTMLAnchorElement>(`[data-block="${x.block}"] a.q-a`)].filter(a => a.dataset.href === x.href).flatMap(a => [...a.getClientRects()]);
}

export function LinkCard({ api, busy, openLink }: { api: EditorApi; busy: boolean; openLink: () => void }) {
  const [card, setCard] = useState<Target | null>(null);
  const [more, setMore] = useState(false);
  const want = useRef<Target | null>(null), over = useRef({ card: false, more: false, btn: false });
  const timer = useRef<number | undefined>(undefined), moreTimer = useRef<number | undefined>(undefined);

  const sync = () => {
    const w = busy ? null : over.current.card || over.current.more ? card : want.current;
    clearTimeout(timer.current);
    if (w?.el === card?.el) return;
    timer.current = window.setTimeout(() => { setCard(w); setMore(false) }, CARD_DELAY);
  };
  const syncRef = useRef(sync); syncRef.current = sync;

  useEffect(() => {
    const root = api.root(); if (!root) return;
    const move = (e: PointerEvent) => {
      if (e.buttons || e.pointerType === "touch") return;
      const a = (e.target as Element).closest?.<HTMLAnchorElement>("a.q-a[data-href]");
      let next: Target | null = null;
      if (a && root.contains(a)) {
        const p = domToPos(root, a.firstChild ?? a, 0);
        const href = a.dataset.href!;
        const r = p && p.block !== TITLE ? runAt(api, p.block, p.offset, href) : null;
        if (p && r) next = { el: a, block: p.block, from: r[0], to: r[1], href };
      }
      if (next?.el !== want.current?.el) { want.current = next; syncRef.current() }
    };
    const leave = () => { if (want.current) { want.current = null; syncRef.current() } };
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerleave", leave);
    return () => { root.removeEventListener("pointermove", move); root.removeEventListener("pointerleave", leave) };
  }, [api]);
  useEffect(() => { if (busy) { clearTimeout(timer.current); setCard(null) } }, [busy]);
  // a card taken away under the pointer (编辑链接, 移除链接) never saw it leave
  useEffect(() => { over.current = { card: false, more: false, btn: false } }, [card]);
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(moreTimer.current) }, []);
  // the link gone or changed under the card (edited, undone): no card
  useEffect(() => { const off = api.store.onChange(() => setCard(c => c && c.el.isConnected ? c : null)); return () => { off() } }, [api]);

  // one anchor per card (a new one would place the card afresh on every redraw)
  const anchor: HangOn | null = useMemo(() => card ? Object.assign(() => {
    const rs = rectsOf(api, card); if (!rs.length) return null;
    return { left: Math.min(...rs.map(r => r.left)), right: Math.max(...rs.map(r => r.right)), top: rs[0]!.top, bottom: Math.max(...rs.map(r => r.bottom)) };
  }, { context: card.el }) : null, [api, card]);
  const { rect, within } = useAnchor(anchor);
  if (!card) return null;

  const select = () => api.exec({ op: "select", selection: { anchor: { block: card.block, offset: card.from }, head: { block: card.block, offset: card.to } } , extra: null });
  const edit = () => { setCard(null); select(); openLink() };
  const remove = () => {
    setCard(null);
    const caret = api.session.selection();
    // straight to the core: a selection put in the DOM would be read back before the unlink
    api.group(() => {
      api.session.exec({ op: "select", selection: { anchor: { block: card.block, offset: card.from }, head: { block: card.block, offset: card.to } } });
      api.session.exec({ op: "setLink", href: null });
      api.exec({ op: "select", selection: caret , extra: null });
    });
    api.redraw([card.block]);
  };
  const copy = () => {
    void navigator.clipboard?.writeText(card.href);
    setMore(false);
    api.toast?.(t("链接已复制到剪贴板"), "success");
  };
  const overMore = (part: "more" | "btn", on: boolean) => {
    over.current[part] = on;
    clearTimeout(moreTimer.current);
    if (on) setMore(true);
    else if (!over.current.more && !over.current.btn) moreTimer.current = window.setTimeout(() => setMore(false), MORE_CLOSE);
  };
  const shown = card.href.startsWith("file://") ? decodeURI(card.href.slice(7)) : card.href;
  return (
    <AnchoredPopover open={!!rect} rect={rect} within={within} side="top" align="center" sideOffset={7} padded={false} {...lookOf(api.dark, api.look)}
      className={`${lookOf(api.dark, api.look).className} w-auto p-0 bg-transparent shadow-none overflow-visible`}
      onPointerEnter={() => { over.current.card = true; sync() }} onPointerLeave={() => { over.current.card = false; sync() }}>
      <div className="q-pop q-link-card" role="dialog" aria-label={t("链接")}>
        <span className="q-link-card-url" title={shown}>{shown}</span>
        <button type="button" className="q-tb q-tb-xs" title={t("编辑链接")} aria-label={t("编辑链接")} onClick={edit}><Icon name="pen-line" size={18} /></button>
        <button type="button" className="q-tb q-tb-xs" title={t("移除链接")} aria-label={t("移除链接")} onClick={remove}><Icon name="unlink" size={18} /></button>
        <span className="q-link-card-sep" />
        <button type="button" className={`q-tb q-tb-xs${more ? " q-tb-on" : ""}`} aria-label={t("更多")} aria-expanded={more}
          onPointerEnter={() => overMore("btn", true)} onPointerLeave={() => overMore("btn", false)} onClick={() => setMore(true)}><Icon name="layout-grid" size={18} /></button>
        {more && (
          <div className="q-pop q-link-card-more" onPointerEnter={() => overMore("more", true)} onPointerLeave={() => overMore("more", false)}>
            <MenuItem icon="globe" label={t("复制原始网页链接")} onSelect={copy} />
          </div>
        )}
      </div>
    </AnchoredPopover>
  );
}
