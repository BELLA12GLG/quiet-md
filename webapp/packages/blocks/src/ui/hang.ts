// design::hang through floating-ui for what the blocks draw over the page themselves (the table's
// toolbar, 填充选项): the editor's useHang, as Radix's Popper does it (offset, flip, shift 8).
import { useMemo, useRef, type CSSProperties } from "react";
import { autoUpdate, flip, offset as gap, shift, useFloating, type Placement, type VirtualElement } from "@floating-ui/react-dom";

export interface Rect { left: number; top: number; right: number; bottom: number }

/** The window less what covers its bottom on a phone (the key bar, the keyboard): `pad` inside that. */
export function room(pad: number) {
  const vv = typeof visualViewport !== "undefined" ? visualViewport : null;
  const bar = document.querySelector("[data-keybar]")?.getBoundingClientRect().top ?? innerHeight;
  const bottom = Math.min(bar, vv ? vv.offsetTop + vv.height : innerHeight);
  return { top: pad + (vv?.offsetTop ?? 0), left: pad, right: pad, bottom: pad + Math.max(0, innerHeight - bottom) };
}

/** Hang a piece on `on` (read again on every scroll and resize; null keeps the last), `offset` off
 *  its side, flipped (or to `fallback`) when there's no room, kept `pad` inside the window. */
export function useHang(on: () => Rect | null, { placement = "bottom-start", offset = 4, fallback, pad = 8, context }: {
  placement?: Placement; offset?: number; fallback?: Placement[]; pad?: number; context?: Element | null;
} = {}) {
  const cur = useRef(on); cur.current = on;
  const last = useRef<Rect>({ left: 0, top: 0, right: 0, bottom: 0 });
  const reference: VirtualElement = useMemo(() => ({
    getBoundingClientRect() {
      const r = cur.current() ?? last.current;
      last.current = r;
      return DOMRect.fromRect({ x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top });
    },
    contextElement: context ?? undefined,
  }), [context]);
  const f = useFloating({
    strategy: "fixed", placement, elements: { reference },
    middleware: [gap(offset), flip(() => ({ padding: room(pad), fallbackPlacements: fallback })), shift(() => ({ padding: room(pad), crossAxis: true }))],
    whileElementsMounted: autoUpdate,
  });
  // unseen until placed, but not visibility: hidden, which would keep a field's autoFocus from taking
  return { ref: f.refs.setFloating, style: { ...f.floatingStyles, opacity: f.isPositioned ? undefined : 0 } as CSSProperties, placement: f.placement, update: f.update };
}
