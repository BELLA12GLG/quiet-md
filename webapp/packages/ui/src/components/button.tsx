// shadcn's Button (style Vega, colours Nova) as the desktop draws it (src/design/button.rs):
// six variants, five heights, a glyph and / or a label. A ghost button is a toolbar's (28) unless
// sized otherwise; a button with only a glyph is square. `selected` is a pressed or open state
// (`aria-pressed` / an open menu's trigger), not a restyled hover.
//
// On Base UI's Button (upstream/base-vega/button.tsx): `render` gives it another element (a link:
// `render={<a href…/>}`, with `nativeButton={false}`). Differences from shadcn's, and why: the
// colours are ours (Nova on the desktop's tokens: `primary-hover`, `ghost-hover`, `ghost-on`, …,
// where shadcn mixes `/80`, `/50`); no `font-medium` (the desktop draws regular weight); sizes
// `tool` (28, the toolbar's) and its square `icon-tool`; `selected` as well as `aria-expanded`
// (shadcn's open-menu fill) lights the ghost and the outline.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn } from "../lib/utils";

export const buttonVariants = cva(
  // gap, the press nudge (not on a menu's trigger), the ring of the keyboard, disabled at 50%
  "relative inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md font-normal outline-none select-none transition-[color,background-color,box-shadow] " +
    "focus-visible:ring-[3px] focus-visible:ring-focus-ring active:not-aria-[haspopup]:not-disabled:translate-y-px " +
    "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 " +
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary-hover",
        outline:
          "border border-border bg-background text-foreground shadow-xs hover:bg-muted focus-visible:border-ring data-[selected=true]:bg-muted aria-expanded:bg-muted " +
          "dark:border-input dark:bg-field dark:hover:bg-field-hover dark:data-[selected=true]:bg-muted",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary-hover",
        ghost: "text-foreground hover:bg-ghost-hover data-[selected=true]:bg-ghost-on aria-expanded:bg-ghost-on",
        destructive: "bg-destructive-soft text-destructive hover:bg-destructive-hover",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 gap-1.5 px-2.5 text-sm has-[>svg:first-child]:pl-2 has-[>svg:last-child]:pr-2",
        sm: "h-8 gap-1 px-2.5 text-sm has-[>svg:first-child]:pl-1.5 has-[>svg:last-child]:pr-1.5",
        tool: "h-7 gap-1 px-2 text-sm has-[>svg:first-child]:pl-1.5 has-[>svg:last-child]:pr-1.5",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),8px)] px-2 text-xs has-[>svg:first-child]:pl-1.5 has-[>svg:last-child]:pr-1.5 [&_svg:not([class*='size-'])]:size-3",
        lg: "h-10 gap-1.5 px-2.5 text-sm has-[>svg:first-child]:pl-2 has-[>svg:last-child]:pr-2",
        // square, glyph only (an xs one keeps the 16 glyph: DESIGN_SYSTEM.md)
        icon: "size-9",
        "icon-sm": "size-8",
        "icon-tool": "size-7",
        "icon-xs": "size-6 rounded-[min(var(--radius-md),8px)]",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

export interface ButtonProps extends Omit<ButtonPrimitive.Props, "className"> {
  className?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Pressed or in use (a tool with a filter on, an open menu's trigger): the ghost's `muted`. */
  selected?: boolean;
}

export function Button({ className, variant = "primary", size, selected, ...props }: ButtonProps) {
  const s = size ?? (variant === "ghost" ? "tool" : "default");
  return (
    <ButtonPrimitive data-slot="button" data-variant={variant} data-size={s} data-selected={selected || undefined}
      className={cn(buttonVariants({ variant, size: s }), className)} {...props} />
  );
}
