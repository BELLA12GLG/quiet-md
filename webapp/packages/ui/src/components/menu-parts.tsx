// What menus share (src/design/menu.rs): the floating surface — `popover` on affectUI's edge
// (`shadow-popover`: a 0.5px ring and a soft drop, no border), `rounded-md`, p-1 — its rows (32
// high, `rounded-sm`, px-2, the glyph 8 from the words; lit `accent`, destructive on
// `destructive/10`, disabled at 50%), labels (28, text-xs `muted-foreground`), separators (a 0.5px
// `border` rule, 12 in from either side: in line with the rows' glyphs and words) and shortcuts.
// Radix places them (Popper): on the trigger's measured edge, `sideOffset` 4, flipping when they
// don't fit, never at the pointer — only a context menu opens at the pointer.
import * as React from "react";
import { cn } from "../lib/utils";
import CheckIcon from "../icons/shell/check";
import ChevronRightIcon from "../icons/shell/chevron-right";

export const surface = "z-50 overflow-x-hidden overflow-y-auto rounded-md bg-popover text-popover-foreground shadow-popover outline-none";
/** Opening and closing (shadcn's animate-in / out), from the side it hangs on. */
export const motion =
  "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 " +
  "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2";
export const menuSurface = cn(surface, motion, "min-w-32 p-1 max-h-(--radix-popper-available-height) origin-(--radix-popper-transform-origin)");

/** A menu row; `disabled` is how the primitive marks a disabled one (Radix: a bare data-disabled, cmdk: data-disabled="true"|"false"). */
const rowOf = (disabled: string) =>
  "relative flex min-h-8 cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm leading-5 outline-hidden select-none " +
  "focus:bg-accent focus:text-accent-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground " +
  disabled +
  "data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive-soft data-[variant=destructive]:data-[highlighted]:bg-destructive-soft data-[variant=destructive]:*:[svg]:text-destructive! " +
  "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[inset]:pl-8";
export const row = rowOf("data-[disabled]:pointer-events-none data-[disabled]:opacity-50 ");
/** cmdk writes data-disabled="false" on every enabled item, so only "true" dims one. */
export const commandRow = rowOf("data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 ");
export const label = "flex h-7 items-center px-2 text-xs text-muted-foreground data-[inset]:pl-8";
/** 0.5px, my-1, 12 in from the menu's edges (the content is p-1, so 8 from the row box). */
export const separator = "mx-2 my-1 h-[0.5px] bg-border";

/** `DropdownMenuShortcut`: text-xs, `tracking-widest`, `muted-foreground`, at the end. */
export function MenuShortcut({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="menu-shortcut" className={cn("ml-auto kbd-text text-xs text-muted-foreground in-data-[highlighted]:text-accent-foreground", className)} {...props} />;
}

/** The two-line row's words: the label cut with an ellipsis, a description under it wrapping to two lines. */
export function MenuText({ label: l, description }: { label: React.ReactNode; description?: React.ReactNode }) {
  if (!description) return <span className="min-w-0 flex-1 truncate">{l}</span>;
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate">{l}</span>
      <span className="line-clamp-2 text-xs leading-4 text-muted-foreground in-data-[highlighted]:text-accent-foreground">{description}</span>
    </span>
  );
}

export const Check = () => <CheckIcon className="size-4" />;
export const ChevronRight = () => <ChevronRightIcon className="ml-auto size-4" />;
export const Dot = () => <span className="size-2 rounded-full bg-current" />;
