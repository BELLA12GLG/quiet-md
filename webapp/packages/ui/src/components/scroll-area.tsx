// shadcn's ScrollArea on Base UI (upstream/base-vega/scroll-area.tsx; src/design/scroll.rs): a
// trackless thumb in `border`, 7 wide, 1 in from the edges, darkening under the pointer and while
// dragged. Base UI keeps the native scrolling (keys, wheel, touch) and marks the bars
// `data-hovering` / `data-scrolling`.
//
// Differences from shadcn's, and why: the bars show only while the pointer is over the box or it
// scrolls and fade 600ms after (the desktop's overlay scrollbars, Radix's `type="hover"` that the
// web had), where shadcn's always show; both bars by default (shadcn's adds the horizontal one by
// hand); the thumb darkens under the pointer (`ring` mixed in) and while dragged (`ring`); the thumb
// is never drawn shorter than 24 (the desktop's scroll.rs; Base UI's floor is 16): Base UI places its
// thumb by its own size, so the face drawn inside it (`--q-sp-*`, how far the box has scrolled) slides
// from its top to past its bottom as the box scrolls, and stays inside the bar at both ends.
import * as React from "react";
import { ScrollArea as SA } from "@base-ui/react/scroll-area";
import { cn } from "../lib/utils";

/** The thumb's shortest face (the desktop's `scroll.rs` MIN_THUMB). */
export const MIN_THUMB = 24;

/** How far `el` has scrolled, 0–1 each way, as `--q-sp-y` / `--q-sp-x` on `root`. */
export function trackScroll(el: HTMLElement, root: HTMLElement = el) {
  const y = el.scrollHeight - el.clientHeight, x = el.scrollWidth - el.clientWidth;
  root.style.setProperty("--q-sp-y", String(y > 0 ? el.scrollTop / y : 0));
  root.style.setProperty("--q-sp-x", String(x > 0 ? Math.abs(el.scrollLeft) / x : 0));
}

export function ScrollArea({ className, children, viewportClassName, ...props }: SA.Root.Props & { viewportClassName?: string }) {
  const root = React.useRef<HTMLDivElement>(null);
  return (
    <SA.Root ref={root} data-slot="scroll-area" className={cn("relative overflow-hidden", className as string)} {...props}>
      <SA.Viewport data-slot="scroll-area-viewport" onScroll={(e) => root.current && trackScroll(e.currentTarget, root.current)}
        className={cn("size-full rounded-[inherit] outline-none focus-visible:ring-[3px] focus-visible:ring-focus-ring", viewportClassName)}>{children}</SA.Viewport>
      <ScrollBar />
      <ScrollBar orientation="horizontal" />
      <SA.Corner />
    </SA.Root>
  );
}
export function ScrollBar({ className, orientation = "vertical", ...props }: SA.Scrollbar.Props) {
  return (
    <SA.Scrollbar data-slot="scroll-area-scrollbar" orientation={orientation}
      className={cn("flex touch-none p-px opacity-0 transition-opacity delay-600 duration-150 select-none data-hovering:opacity-100 data-hovering:delay-0 data-scrolling:opacity-100 data-scrolling:delay-0",
        "data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2.5 data-[orientation=vertical]:border-l data-[orientation=vertical]:border-l-transparent data-[orientation=horizontal]:h-2.5 data-[orientation=horizontal]:flex-col data-[orientation=horizontal]:border-t data-[orientation=horizontal]:border-t-transparent", className as string)} {...props}>
      <SA.Thumb data-slot="scroll-area-thumb" className="group/thumb relative flex-1">
        {/* the face: at least MIN_THUMB long, sliding over the thumb's own length by how far the box has scrolled */}
        <span className={cn("absolute rounded-full bg-border transition-colors group-hover/thumb:bg-[color-mix(in_oklab,var(--border),var(--ring))] group-active/thumb:bg-ring",
          orientation === "vertical" ? "inset-x-0 top-[calc(var(--q-sp-y,0)*(100%_-_max(100%,24px)))] h-[max(100%,24px)]" : "inset-y-0 left-[calc(var(--q-sp-x,0)*(100%_-_max(100%,24px)))] w-[max(100%,24px)]")} />
      </SA.Thumb>
    </SA.Scrollbar>
  );
}

const HIDE_MS = 600;
let watching = false;
/** For `scrollbar-quiet` boxes: marks one `data-scrolling` while it scrolls and `data-lingering` for
 *  600ms after the pointer leaves it or it stops, so its bar fades as the desktop's does. Once per page. */
export function watchScrollbars() {
  if (watching || typeof document === "undefined") return;
  watching = true;
  const timers = new WeakMap<Element, number>();
  const linger = (el: Element) => {
    el.removeAttribute("data-scrolling"); el.setAttribute("data-lingering", "");
    clearTimeout(timers.get(el));
    timers.set(el, window.setTimeout(() => el.removeAttribute("data-lingering"), HIDE_MS));
  };
  const box = (t: EventTarget | null) => (t instanceof Element ? t.closest(".scrollbar-quiet") : t === document ? document.scrollingElement?.closest(".scrollbar-quiet") : null);
  // a scroll shows the bar; once it has been still a moment, it lingers
  document.addEventListener("scroll", (e) => {
    const el = box(e.target); if (!el) return;
    el.setAttribute("data-scrolling", "");
    clearTimeout(timers.get(el));
    timers.set(el, window.setTimeout(() => linger(el), 150));
  }, { capture: true, passive: true });
  document.addEventListener("pointerout", (e) => {
    const el = box(e.target); if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
    linger(el);
  }, { capture: true, passive: true });
}
