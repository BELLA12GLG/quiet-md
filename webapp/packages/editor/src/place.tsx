// 阅读位置标记 (editor/place.rs, #710): 视图 › 标记阅读位置 notes the line at the top of the page, and once it is
// scrolled away a button at the page's lower right goes back (回到标记) or lets it go (清除标记). One mark a
// document, kept while the app is open, nothing written to the file.
import { useEffect, useState } from "react";
import type { EditorApi } from "./api";
import { Button, Tip } from "@quiet/ui";
import { Icon } from "./ui";
import { t } from "./strings";
import { scroller } from "./modes";

/** The row at the top when marked: its block (and its text, for a page opened again with new ids), its place
 *  among the rows and how far into it. */
type Place = { block: number; text: string; ix: number; y: number };
const PLACES = new Map<string, Place>();
const listeners = new Set<() => void>();
const tell = () => { for (const l of listeners) l() };
/** How far out of view the mark may be before the button shows (place.rs SLACK). */
const SLACK = 40;

const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(".q-blocks [data-block]")].filter(el => el.getClientRects().length);
const viewTop = (box: Element | null) => box && box !== document.scrollingElement ? box.getBoundingClientRect().top : 0;
const viewBottom = (box: Element | null) => box && box !== document.scrollingElement ? box.getBoundingClientRect().bottom : innerHeight;

/** The same block, else the nearest of the same text, else where it was (place.rs find). */
function find(p: Place, els: HTMLElement[]): HTMLElement | null {
  const same = els.find(el => Number(el.dataset.block) === p.block);
  if (same) return same;
  let best: HTMLElement | null = null, d = Infinity;
  els.forEach((el, i) => { if ((el.textContent ?? "") === p.text && p.text && Math.abs(i - p.ix) < d) { best = el; d = Math.abs(i - p.ix) } });
  return best ?? els[Math.min(p.ix, els.length - 1)] ?? null;
}

export function markPlace(api: EditorApi, root: HTMLElement) {
  const box = scroller(root), top = viewTop(box);
  const els = rows(root);
  const ix = els.findIndex(el => el.getBoundingClientRect().bottom > top);
  const el = els[ix];
  if (!el) return;
  PLACES.set(api.path, { block: Number(el.dataset.block), text: el.textContent ?? "", ix, y: top - el.getBoundingClientRect().top });
  tell();
  api.toast?.(t("已标记阅读位置"), "success");
}

export function PlaceButton({ api, root }: { api: EditorApi; root: HTMLElement | null }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!root) return;
    const box = scroller(root);
    const target = box === document.scrollingElement ? window : box;
    let raf = 0;
    const check = () => {
      raf = 0;
      const p = PLACES.get(api.path), el = p && find(p, rows(root));
      if (!p || !el) { setShown(false); return }
      const y = el.getBoundingClientRect().top + p.y;
      setShown(!(y >= viewTop(box) - SLACK && y < viewBottom(box)));
    };
    const later = () => { if (!raf) raf = requestAnimationFrame(check) };
    check();
    target?.addEventListener("scroll", later, { passive: true });
    listeners.add(later);
    return () => { target?.removeEventListener("scroll", later); listeners.delete(later); cancelAnimationFrame(raf) };
  }, [api, root]);
  if (!shown || !root) return null;
  const back = () => {
    const p = PLACES.get(api.path), el = p && find(p, rows(root));
    if (!p || !el) return;
    const box = scroller(root);
    const by = el.getBoundingClientRect().top + p.y - viewTop(box);
    (box === document.scrollingElement ? window : box)?.scrollBy({ top: by });
  };
  return (
    <div className="q-place-dock" contentEditable={false}><div className="q-place" data-testid="place-back">
      <Button variant="ghost" size="sm" onMouseDown={e => e.preventDefault()} onClick={back}><Icon name="undo" size={16} />{t("回到标记")}</Button>
      <Tip label={t("清除标记")} side="top"><Button variant="ghost" size="icon-xs" aria-label={t("清除标记")} onMouseDown={e => e.preventDefault()} onClick={() => { PLACES.delete(api.path); tell() }}><Icon name="x" size={14} /></Button></Tip>
    </div></div>
  );
}
