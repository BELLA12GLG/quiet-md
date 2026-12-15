// shadcn's Badge and Kbd (src/design/badge.rs): a tag in an option colour (`chip`, ours: the twenty
// slots files store) or one of shadcn's variants; a key cap; a shortcut as key caps.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";
import { CHIP_SLOTS } from "../tokens";

export const badgeVariants = cva(
  "inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full px-2 text-xs whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        secondary: "bg-secondary text-secondary-foreground",
        primary: "bg-primary text-primary-foreground",
        outline: "border border-border text-foreground",
        destructive: "bg-destructive-soft text-destructive",
        chip: "bg-(--chip-bg) text-(--chip-fg)",
      },
    },
    defaultVariants: { variant: "secondary" },
  },
);

export interface BadgeProps extends React.ComponentProps<"span">, VariantProps<typeof badgeVariants> {
  /** An option colour by the slot files store (any number, taken modulo 20; 9 is the grey one). */
  chip?: number;
  /** A ✕ at the end (a filter chip); its click. */
  onRemove?: (e: React.MouseEvent) => void;
}

export function Badge({ className, variant, chip, onRemove, style, children, ...props }: BadgeProps) {
  const slot = chip === undefined ? undefined : ((chip % CHIP_SLOTS) + CHIP_SLOTS) % CHIP_SLOTS;
  const colours = slot === undefined ? undefined : ({ "--chip-bg": `var(--p-chip-${slot})`, "--chip-fg": `var(--p-chip-${slot}-text)` } as React.CSSProperties);
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant: slot !== undefined ? "chip" : variant }), onRemove && "pr-1.5", className)} style={{ ...colours, ...style }} {...props}>
      {children}
      {onRemove && (
        <button type="button" aria-label="Remove" onClick={onRemove} className="-mr-0.5 inline-flex size-3.5 items-center justify-center rounded-full opacity-70 hover:opacity-100">
          <svg viewBox="0 0 18 18" className="size-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M13.25 4.75l-8.5 8.5M4.75 4.75l8.5 8.5" /></svg>
        </button>
      )}
    </span>
  );
}

/** A key cap (`Kbd`: h-5, min-w-5, `rounded-sm`, `muted` under `muted-foreground`). */
export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return <kbd data-slot="kbd" className={cn("pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-sm bg-muted px-1 font-sans text-xs text-muted-foreground select-none [&_svg:not([class*='size-'])]:size-3", className)} {...props} />;
}

/** A shortcut as key caps: each stroke's keys side by side, strokes apart with a → between (⌘K → ⌘S). */
export function KbdGroup({ strokes, className, ...props }: { strokes: string[][] } & React.ComponentProps<"span">) {
  return (
    <span data-slot="kbd-group" className={cn("inline-flex items-center gap-1", className)} {...props}>
      {strokes.map((keys, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="text-xs text-muted-foreground">→</span>}
          {keys.map((k, j) => <Kbd key={j}>{k}</Kbd>)}
        </React.Fragment>
      ))}
    </span>
  );
}
