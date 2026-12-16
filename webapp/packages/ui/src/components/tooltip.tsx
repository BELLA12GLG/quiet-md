// shadcn's Tooltip on Base UI (upstream/base-vega/tooltip.tsx; src/ui.rs `Tooltip`): `foreground`
// under `background` text (inverted in the dark), `rounded-md`, px-3 py-1.5, text-xs, with its 10px
// arrow; on the trigger's edge, at once (Provider `delay` 0, as shadcn's). Lines break where the
// caller puts `\n` (the desktop's bubbles don't wrap).
//
// `sideOffset` 4 as shadcn's: Base UI measures the bubble itself, the arrow reaching about 5 past it
// to the trigger (the desktop's TIP_GAP, 2026-12-16; it was 10, Radix's reckoning).
//
// Differences from shadcn's, and why: `whitespace-pre-line` and no `max-w-xs`
// (the desktop's bubbles don't wrap); 8 from the window (hang.ts) rather than 5; the bubble lets the
// pointer through and closes as it leaves the trigger (`disableHoverablePopup`, `pointer-events-none`;
// shadcn's can be hovered): the desktop's bubbles never take a click, and one left under the pointer
// would swallow the click on whatever it covers.
import * as React from "react";
import { Tooltip as T } from "@base-ui/react/tooltip";
import { cn } from "../lib/utils";
import { EDGE } from "./hang";
import { usePortalBox } from "./theme";

export function TooltipProvider({ delay = 0, ...props }: T.Provider.Props) {
  return <T.Provider data-slot="tooltip-provider" delay={delay} {...props} />;
}
export function Tooltip(props: T.Root.Props) {
  return <TooltipProvider><T.Root data-slot="tooltip" disableHoverablePopup {...props} /></TooltipProvider>;
}
export const TooltipTrigger = (props: T.Trigger.Props) => <T.Trigger data-slot="tooltip-trigger" {...props} />;
export function TooltipContent({ className, side = "top", sideOffset = 4, align = "center", alignOffset = 0, children, ...props }: T.Popup.Props & Pick<T.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset">) {
  return (
    <T.Portal container={usePortalBox()}>
      <T.Positioner className="pointer-events-none isolate z-50" side={side} sideOffset={sideOffset} align={align} alignOffset={alignOffset} collisionPadding={EDGE}>
        <T.Popup data-slot="tooltip-content"
          className={cn("pointer-events-none z-50 inline-flex w-fit origin-(--transform-origin) items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-xs whitespace-pre-line text-background " +
            "data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 " +
            "data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95", className as string)} {...props}>
          {children}
          <T.Arrow className="z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground data-[side=bottom]:top-1 data-[side=inline-end]:top-1/2! data-[side=inline-end]:-left-1 data-[side=inline-end]:-translate-y-1/2 data-[side=inline-start]:top-1/2! data-[side=inline-start]:-right-1 data-[side=inline-start]:-translate-y-1/2 data-[side=left]:top-1/2! data-[side=left]:-right-1 data-[side=left]:-translate-y-1/2 data-[side=right]:top-1/2! data-[side=right]:-left-1 data-[side=right]:-translate-y-1/2 data-[side=top]:-bottom-2.5" />
        </T.Popup>
      </T.Positioner>
    </T.Portal>
  );
}

/** A tooltip on `children` in one go: `<Tip label="撤销" shortcut="⌘Z"><Button …/></Tip>`. */
export function Tip({ label, shortcut, side, children }: { label: React.ReactNode; shortcut?: string; side?: "top" | "bottom" | "left" | "right"; children: React.ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side}>{label}{shortcut && <span className="ml-2 kbd-text opacity-60">{shortcut}</span>}</TooltipContent>
    </Tooltip>
  );
}
