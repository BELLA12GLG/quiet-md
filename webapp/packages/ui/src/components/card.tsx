// Surfaces in a page (src/design/card.rs): shadcn's Card on affectUI's frame edge (a 0.5px ring and
// a 1–2px drop, `shadow-frame`, no border), its Item lines, and the Separator.
import * as React from "react";
import { Separator as SeparatorPrimitive } from "radix-ui";
import { cn } from "../lib/utils";

export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card" data-raised="" className={cn("flex flex-col overflow-hidden rounded-xl bg-card text-card-foreground shadow-frame", className)} {...props} />;
}
export function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-header" className={cn("grid auto-rows-min items-start gap-1.5 px-6 pt-6", className)} {...props} />;
}
export function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-title" className={cn("leading-none", className)} {...props} />;
}
export function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
export function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("px-6 py-6", className)} {...props} />;
}
export function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-footer" className={cn("flex items-center px-6 pb-6", className)} {...props} />;
}

/** A rule in a page or a card (1px `border`); `orientation="vertical"` stands it up (in a toolbar). */
export function Separator({ className, orientation = "horizontal", decorative = true, ...props }: React.ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root data-slot="separator" decorative={decorative} orientation={orientation}
      className={cn("shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px", className)} {...props} />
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
