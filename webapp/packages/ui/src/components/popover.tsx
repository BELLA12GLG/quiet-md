// shadcn's Popover (src/design/menu.rs `Popover::padded`): a floating panel holding a form or a
// picker, hung on its trigger's measured edge (side bottom, align start, sideOffset 4, flipping
// when it doesn't fit), affectUI's edge, padded 16 with 16 between its fields.
import * as React from "react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { cn } from "../lib/utils";
import { surface, motion } from "./menu-parts";

export const Popover = (props: React.ComponentProps<typeof PopoverPrimitive.Root>) => <PopoverPrimitive.Root data-slot="popover" {...props} />;
export const PopoverTrigger = (props: React.ComponentProps<typeof PopoverPrimitive.Trigger>) => <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverContent({ className, align = "start", sideOffset = 4, collisionPadding = 8, padded = true, ...props }: React.ComponentProps<typeof PopoverPrimitive.Content> & { padded?: boolean }) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content data-slot="popover-content" data-raised="" align={align} sideOffset={sideOffset} collisionPadding={collisionPadding}
        className={cn(surface, motion, "w-72 max-h-(--radix-popover-content-available-height) origin-(--radix-popover-content-transform-origin)", padded && "flex flex-col gap-4 p-4", className)} {...props} />
    </PopoverPrimitive.Portal>
  );
}
