// shadcn's ScrollArea on Base UI (upstream/base-vega/scroll-area.tsx; src/design/scroll.rs): a
// trackless thumb in `border`, 7 wide, 1 in from the edges, darkening under the pointer and while
// dragged. Base UI keeps the native scrolling (keys, wheel, touch) and marks the bars
// `data-hovering` / `data-scrolling`.
//
// Differences from shadcn's, and why: the bars show only while the pointer is over the box or it
// scrolls and fade 600ms after (the desktop's overlay scrollbars, Radix's `type="hover"` that the
// web had), where shadcn's always show; both bars by default (shadcn's adds the horizontal one by
// hand); the thumb darkens under the pointer (`ring` mixed in) and while dragged (`ring`).
import * as React from "react";
import { ScrollArea as SA } from "@base-ui/react/scroll-area";
import { cn } from "../lib/utils";

export function ScrollArea({ className, children, viewportClassName, ...props }: SA.Root.Props & { viewportClassName?: string }) {
  return (
    <SA.Root data-slot="scroll-area" className={cn("relative overflow-hidden", className as string)} {...props}>
      <SA.Viewport data-slot="scroll-area-viewport" className={cn("size-full rounded-[inherit] outline-none focus-visible:ring-[3px] focus-visible:ring-focus-ring", viewportClassName)}>{children}</SA.Viewport>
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
      <SA.Thumb data-slot="scroll-area-thumb" className="relative flex-1 rounded-full bg-border transition-colors hover:bg-[color-mix(in_oklab,var(--border),var(--ring))] active:bg-ring" />
    </SA.Scrollbar>
  );
}
