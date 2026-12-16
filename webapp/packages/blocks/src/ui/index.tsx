// The blocks' menus, popovers, tooltips and dialogs: @quiet/ui's (Base UI, the desktop's design
// system), under the names the blocks were written against. Menus and popovers hang off their
// trigger (side bottom, align start, sideOffset 4, flipping when there's no room, 8 from the window
// and above a phone's keyboard: @quiet/ui hang.ts); only a context menu follows the pointer.
// Base UI's ways, not Radix's: `render` for asChild, menu rows `onClick` (`closeOnClick={false}`
// keeps the menu open), `initialFocus` / `finalFocus` for the auto-focus hooks, `onOpenChange`'s
// reason for press-outside and Esc.
import { useLayoutEffect, useMemo, useState, type ComponentProps, type ReactNode, type ReactElement } from "react";
import * as Q from "@quiet/ui";

type Size = "tool" | "icon" | "sm" | "xs" | "icon-xs";
const SIZE: Record<Size, Q.ButtonSize> = { tool: "tool", icon: "icon-tool", sm: "sm", xs: "xs", "icon-xs": "icon-xs" };
/** @quiet/ui's Button: ghost on the toolbar's 28 unless sized otherwise ("icon": the square one). */
export function Button({ variant = "ghost", size = "tool", ...p }: Omit<Q.ButtonProps, "variant" | "size"> & { variant?: "ghost" | "outline" | "primary" | "destructive"; size?: Size }) {
  return <Q.Button variant={variant} size={SIZE[size]} {...p} />;
}

export const Menu = Q.DropdownMenu;
export const MenuTrigger = Q.DropdownMenuTrigger;
export const MenuContent = Q.DropdownMenuContent;
type RowProps = Omit<ComponentProps<typeof Q.MenuItem>, "label" | "icon"> & { icon?: ReactNode; shortcut?: string; destructive?: boolean; selected?: boolean; children?: ReactNode };
/** A row: its glyph, words, shortcut, and a tick at the end when `selected` (the desktop's `checked`). */
export function MenuItem({ icon, shortcut, destructive, selected, children, ...p }: RowProps) {
  return <Q.MenuItem icon={icon} variant={destructive ? "destructive" : "default"} shortcut={shortcut} {...p}>
    <span className="min-w-0 flex-1 truncate">{children}</span>{selected && <span className="ml-auto flex size-4 shrink-0 items-center justify-center">✓</span>}
  </Q.MenuItem>;
}
export const MenuSeparator = Q.MenuSeparator;
export const MenuLabel = Q.MenuLabel;
export const MenuSub = Q.MenuSub;
export function MenuSubTrigger({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return <Q.MenuSubTrigger icon={icon} label={children} />;
}
export const MenuSubContent = Q.MenuSubContent;

export const ContextMenu = Q.ContextMenu;
export const ContextMenuTrigger = Q.ContextMenuTrigger;
export const ContextMenuContent = Q.ContextMenuContent;
export function ContextMenuItem({ icon, destructive, children, ...p }: RowProps) {
  return <Q.ContextMenuItem icon={icon} variant={destructive ? "destructive" : "default"} label={children} {...p} />;
}
export const ContextMenuSeparator = Q.ContextMenuSeparator;

export const Popover = Q.Popover;
export const PopoverTrigger = Q.PopoverTrigger;
export const PopoverAnchor = Q.PopoverAnchor;
/** A popover the block lays out itself (a toolbar, a picker): no padding of its own. */
export function PopoverContent({ padded = false, ...p }: Q.PopoverContentProps) {
  return <Q.PopoverContent padded={padded} {...p} />;
}

/** A popover on a rectangle rather than an element (the table's toolbar over its cells, 填充选项 by
 *  the corner cell): moves with `within` as the page scrolls, keys left where they are. */
export const AnchoredPopover = Q.AnchoredPopover;
export interface Rect { left: number; top: number; right: number; bottom: number }
/** `measure`'s rectangle in the window, taken while rendering: in the same moment AnchoredPopover
 *  notes where `within` is, so a page scrolled between the two (a fill drag scrolls it) can't put the
 *  popover off its cells. Taken again after every commit (the cells moved, the selection grew, the
 *  element first there): a change renders again. */
export function useRect(measure: () => Rect | null): DOMRect | null {
  const [, bump] = useState(0);
  const m = measure();
  const key = m ? `${m.left},${m.top},${m.right},${m.bottom}` : "";
  const r = useMemo(() => (m ? new DOMRect(m.left, m.top, m.right - m.left, m.bottom - m.top) : null), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const n = measure();
    if ((n ? `${n.left},${n.top},${n.right},${n.bottom}` : "") !== key) bump(x => x + 1);
  });
  return r;
}

/** A tooltip on one element (the desktop's bubble: 4 off, the arrow reaching to the trigger). */
export function Tooltip({ label, children, side = "top" }: { label: ReactNode; children: ReactElement; side?: "top" | "bottom" | "left" | "right" }) {
  return <Q.Tip label={label} side={side}>{children}</Q.Tip>;
}

export const Dialog = Q.Dialog;
/** A dialog whose face the block draws itself (倒计时设置's card, the image viewer): @quiet/ui's
 *  centring, dimming, focus and Esc, without its card (`qb-dialog-bare`); the title for assistive tech. */
export function DialogContent({ children, title, className, ...p }: ComponentProps<typeof Q.DialogContent> & { title: string }) {
  return <Q.DialogContent closable={false} className={`qb-dialog-bare ${className ?? ""}`} {...p}><Q.DialogTitle className="sr-only">{title}</Q.DialogTitle>{children}</Q.DialogContent>;
}
export const DialogClose = Q.DialogClose;

/** The palette (src/theme.rs PALETTE order) as DocxXML names. */
export const PALETTE = ["gray", "red", "orange", "yellow", "green", "blue", "purple"] as const;
