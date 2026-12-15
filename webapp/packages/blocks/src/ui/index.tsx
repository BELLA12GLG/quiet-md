// The few shadcn/Radix pieces the blocks use, styled with @quiet/ui's tokens (Nova colours, Vega
// sizes: menus 32 rows, radius --g-menu-r, edged with --shadow-popover). Stand-ins until the blocks
// take @quiet/ui's own components (L4): same names, same props. Menus and popovers hang off their
// trigger (side bottom, align start, sideOffset 4, flipping when there's no room); only a context
// menu follows the pointer.
import type { ComponentProps, ReactNode } from "react";
import { ContextMenu as CM, DropdownMenu as DM, Popover as PO, Tooltip as TT, Dialog as DL } from "radix-ui";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({ variant = "ghost", size = "tool", selected, className, ...p }: ComponentProps<"button"> & { variant?: "ghost" | "outline" | "primary" | "destructive"; size?: "tool" | "icon" | "sm" | "xs" | "icon-xs"; selected?: boolean }) {
  return <button type="button" data-selected={selected || undefined} className={cx("qb-btn", `qb-btn-${variant}`, `qb-btn-${size}`, className)} {...p} />;
}

export const Menu = DM.Root;
export const MenuTrigger = DM.Trigger;
export function MenuContent({ className, width = "sm", children, ...p }: ComponentProps<typeof DM.Content> & { width?: "sm" | "md" | "lg" }) {
  return <DM.Portal><DM.Content side="bottom" align="start" sideOffset={4} collisionPadding={8} className={cx("qb-pop qb-menu", `qb-w-${width}`, className)} {...p}>{children}</DM.Content></DM.Portal>;
}
export function MenuItem({ className, icon, shortcut, destructive, selected, children, ...p }: ComponentProps<typeof DM.Item> & { icon?: ReactNode; shortcut?: string; destructive?: boolean; selected?: boolean }) {
  return <DM.Item className={cx("qb-row", destructive && "qb-destructive", selected && "qb-selected", className)} {...p}>{icon && <span className="qb-row-icon">{icon}</span>}<span className="qb-row-label">{children}</span>{shortcut && <span className="qb-row-kbd">{shortcut}</span>}{selected && <span className="qb-row-check">✓</span>}</DM.Item>;
}
export const MenuSeparator = () => <DM.Separator className="qb-sep" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <DM.Label className="qb-label">{children}</DM.Label>;
export const MenuSub = DM.Sub;
export function MenuSubTrigger({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return <DM.SubTrigger className="qb-row">{icon && <span className="qb-row-icon">{icon}</span>}<span className="qb-row-label">{children}</span><span className="qb-row-kbd">›</span></DM.SubTrigger>;
}
export function MenuSubContent({ children, width = "sm" }: { children: ReactNode; width?: "sm" | "md" | "lg" }) {
  return <DM.Portal><DM.SubContent sideOffset={4} collisionPadding={8} className={cx("qb-pop qb-menu", `qb-w-${width}`)}>{children}</DM.SubContent></DM.Portal>;
}

export const ContextMenu = CM.Root;
export const ContextMenuTrigger = CM.Trigger;
export function ContextMenuContent({ children, width = "sm" }: { children: ReactNode; width?: "sm" | "md" | "lg" }) {
  return <CM.Portal><CM.Content collisionPadding={8} className={cx("qb-pop qb-menu", `qb-w-${width}`)}>{children}</CM.Content></CM.Portal>;
}
export function ContextMenuItem({ icon, destructive, children, ...p }: ComponentProps<typeof CM.Item> & { icon?: ReactNode; destructive?: boolean }) {
  return <CM.Item className={cx("qb-row", destructive && "qb-destructive")} {...p}>{icon && <span className="qb-row-icon">{icon}</span>}<span className="qb-row-label">{children}</span></CM.Item>;
}
export const ContextMenuSeparator = () => <CM.Separator className="qb-sep" />;

export const Popover = PO.Root;
export const PopoverTrigger = PO.Trigger;
export const PopoverAnchor = PO.Anchor;
export function PopoverContent({ className, children, side = "bottom", align = "start", ...p }: ComponentProps<typeof PO.Content>) {
  return <PO.Portal><PO.Content side={side} align={align} sideOffset={4} collisionPadding={8} className={cx("qb-pop qb-popover", className)} {...p}>{children}</PO.Content></PO.Portal>;
}

export function Tooltip({ label, children, side = "top" }: { label: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return <TT.Provider delayDuration={500}><TT.Root><TT.Trigger asChild>{children}</TT.Trigger><TT.Portal><TT.Content side={side} sideOffset={4} className="qb-tip">{label}</TT.Content></TT.Portal></TT.Root></TT.Provider>;
}

export const Dialog = DL.Root;
export function DialogContent({ className, children, title, ...p }: ComponentProps<typeof DL.Content> & { title: string }) {
  return <DL.Portal><DL.Overlay className="qb-overlay" /><DL.Content className={cx("qb-dialog", className)} aria-describedby={undefined} {...p}><DL.Title className="qb-sr">{title}</DL.Title>{children}</DL.Content></DL.Portal>;
}
export const DialogClose = DL.Close;

/** The palette (src/theme.rs PALETTE order) as DocxXML names. */
export const PALETTE = ["gray", "red", "orange", "yellow", "green", "blue", "purple"] as const;
