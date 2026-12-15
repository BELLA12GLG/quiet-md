// shadcn's ScrollArea (src/design/scroll.rs): Radix `type="hover"`, a trackless thumb in `border`, 7
// wide, 1 in from the edges, darkening under the pointer and while dragged; it shows while the
// pointer is over the box or it scrolls, and goes 600ms after.
import * as React from "react";
import { ScrollArea as SA } from "radix-ui";
import { cn } from "../lib/utils";

export function ScrollArea({ className, children, viewportClassName, type = "hover", scrollHideDelay = 600, ...props }: React.ComponentProps<typeof SA.Root> & { viewportClassName?: string }) {
  return (
    <SA.Root data-slot="scroll-area" type={type} scrollHideDelay={scrollHideDelay} className={cn("relative overflow-hidden", className)} {...props}>
      <SA.Viewport data-slot="scroll-area-viewport" className={cn("size-full rounded-[inherit] outline-none focus-visible:ring-[3px] focus-visible:ring-focus-ring", viewportClassName)}>{children}</SA.Viewport>
      <ScrollBar />
      <ScrollBar orientation="horizontal" />
      <SA.Corner />
    </SA.Root>
  );
}
export function ScrollBar({ className, orientation = "vertical", ...props }: React.ComponentProps<typeof SA.ScrollAreaScrollbar>) {
  return (
    <SA.ScrollAreaScrollbar data-slot="scroll-area-scrollbar" orientation={orientation}
      className={cn("flex touch-none p-px transition-opacity select-none data-[state=hidden]:opacity-0 data-[state=visible]:opacity-100 data-[state=visible]:duration-150",
        orientation === "vertical" && "h-full w-2.5 border-l border-l-transparent", orientation === "horizontal" && "h-2.5 flex-col border-t border-t-transparent", className)} {...props}>
      <SA.ScrollAreaThumb data-slot="scroll-area-thumb" className="relative flex-1 rounded-full bg-border transition-colors hover:bg-[color-mix(in_oklab,var(--border),var(--ring))] active:bg-ring" />
    </SA.ScrollAreaScrollbar>
  );
}
