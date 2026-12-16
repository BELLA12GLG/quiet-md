// Surfaces in a page (src/design/card.rs): shadcn's Card on affectUI's frame edge (a 0.5px ring and
// a 1–2px drop, `shadow-frame`, no border), its Item lines, and the Separator.
import * as React from "react";
import { Separator as SeparatorPrimitive } from "@base-ui/react/separator";
import { cn } from "../lib/utils";

/** shadcn's Base UI Card: padded `--card-spacing` (24; `size="sm"` 16) above and below and as far
 *  between its parts (CardHeader, CardContent, CardFooter), which take it at the sides. A card that
 *  is a list of Items (a settings group) passes `className="gap-0 py-0"`, as shadcn's do. */
export function Card({ className, size = "default", ...props }: React.ComponentProps<"div"> & { size?: "default" | "sm" }) {
  return <div data-slot="card" data-size={size} data-raised="" className={cn("group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl bg-card py-(--card-spacing) text-sm text-card-foreground shadow-frame [--card-spacing:--spacing(6)] data-[size=sm]:[--card-spacing:--spacing(4)]", className)} {...props} />;
}
export function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("grid auto-rows-min items-start gap-1 px-(--card-spacing) [.border-b]:pb-(--card-spacing)", className)} {...props} />;
}
/** text-base, 24 a line, medium (a title: shadcn's and the desktop's `CardHeader` weight); text-sm in a small card. */
export function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-title" className={cn("text-base leading-normal font-medium group-data-[size=sm]/card:text-sm", className)} {...props} />;
}
export function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
/** Its sides only, as the desktop's `CardContent` (shadcn's adds `flex flex-col gap-3`; the callers here lay out their own). */
export function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("px-(--card-spacing)", className)} {...props} />;
}
export function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-footer" className={cn("flex items-center px-(--card-spacing) [.border-t]:pt-(--card-spacing)", className)} {...props} />;
}

/** A rule in a page or a card (1px `border`); `orientation="vertical"` stands it up (in a toolbar). */
export function Separator({ className, orientation = "horizontal", ...props }: SeparatorPrimitive.Props) {
  return (
    <SeparatorPrimitive data-slot="separator" orientation={orientation}
      className={cn("shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px", className as string)} {...props} />
  );
}

export interface ItemProps extends Omit<React.ComponentProps<"div">, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** The control: on the right, or under the words, the full width (`stacked`, a phone's settings row). */
  actions?: React.ReactNode;
  stacked?: boolean;
}
/** A line in a card (shadcn's Item: px-4 py-3.5, gap-3.5; the title `leading-snug`, the description `muted-foreground`). */
export function Item({ title, description, actions, stacked, className, ...props }: ItemProps) {
  return (
    <div data-slot="item" className={cn("flex min-h-12 gap-3.5 px-4 py-3.5 text-sm", stacked ? "flex-col items-stretch" : "items-center", className)} {...props}>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="leading-snug">{title}</div>
        {description && <div className="leading-normal text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className={cn("flex items-center gap-2", !stacked && "shrink-0")}>{actions}</div>}
    </div>
  );
}
