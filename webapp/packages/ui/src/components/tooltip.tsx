// shadcn's Tooltip (src/ui.rs `Tooltip`): `foreground` under `background` text (inverted in the
// dark), `rounded-md`, px-3 py-1.5, text-xs, with its 10px arrow; on the trigger's edge, at once
// (`delayDuration` 0). Lines break where the caller puts `\n` (the desktop's bubbles don't wrap).
import * as React from "react";
import { Tooltip as T } from "radix-ui";
import { cn } from "../lib/utils";

export function TooltipProvider({ delayDuration = 0, ...props }: React.ComponentProps<typeof T.Provider>) {
  return <T.Provider data-slot="tooltip-provider" delayDuration={delayDuration} {...props} />;
}
export function Tooltip(props: React.ComponentProps<typeof T.Root>) {
  return <TooltipProvider><T.Root data-slot="tooltip" {...props} /></TooltipProvider>;
}
export const TooltipTrigger = (props: React.ComponentProps<typeof T.Trigger>) => <T.Trigger data-slot="tooltip-trigger" {...props} />;
export function TooltipContent({ className, sideOffset = 0, collisionPadding = 8, children, ...props }: React.ComponentProps<typeof T.Content>) {
  return (
    <T.Portal>
      <T.Content data-slot="tooltip-content" sideOffset={sideOffset} collisionPadding={collisionPadding}
        className={cn("z-50 w-fit origin-(--radix-tooltip-content-transform-origin) rounded-md bg-foreground px-3 py-1.5 text-xs whitespace-pre-line text-background animate-in fade-in-0 zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95", className)} {...props}>
        {children}
        <T.Arrow className="z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground" />
      </T.Content>
    </T.Portal>
  );
}

/** A tooltip on `children` in one go: `<Tip label="撤销" shortcut="⌘Z"><Button …/></Tip>`. */
export function Tip({ label, shortcut, side, children }: { label: React.ReactNode; shortcut?: string; side?: "top" | "bottom" | "left" | "right"; children: React.ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{label}{shortcut && <span className="ml-2 kbd-text opacity-60">{shortcut}</span>}</TooltipContent>
    </Tooltip>
  );
}
