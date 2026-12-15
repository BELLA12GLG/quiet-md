// Menus (src/design/menu.rs): shadcn's DropdownMenu and ContextMenu on Radix. A dropdown hangs on its
// trigger's measured edge (side bottom, align start, sideOffset 4, flipping when it doesn't fit) and
// is the same wherever the trigger was clicked; a context menu opens at the pointer. Submenus go
// beside their row (side right, align start), one level only: a menu and its submenu, no deeper
// (docs: 菜单最多两层). Widths are set by hand, never by the content: `width="sm" | "md" | "lg"`
// (224 / 256 / 288, `design::menu_w`), so a menu is as wide in every language.
import * as React from "react";
import { DropdownMenu as DM, ContextMenu as CM } from "radix-ui";
import { cn } from "../lib/utils";
import { menuSurface, row, label, separator, MenuShortcut, MenuText, Check, ChevronRight, Dot } from "./menu-parts";

export { MenuShortcut };
export type MenuWidth = "sm" | "md" | "lg" | "auto";
const widths: Record<MenuWidth, string> = { sm: "w-menu-sm", md: "w-menu-md", lg: "w-menu-lg", auto: "" };

/** What a row says: a glyph, the label (or children), a caption under it, a shortcut at the end. */
interface RowBits {
  icon?: React.ReactNode;
  label?: React.ReactNode;
  description?: React.ReactNode;
  shortcut?: React.ReactNode;
  /** `destructive`: red words on `destructive/10` when lit. */
  variant?: "default" | "destructive";
  /** Room for a glyph without one, lining up with rows that have it. */
  inset?: boolean;
}
function bits({ icon, label: l, description, shortcut, inset, children }: RowBits & { children?: React.ReactNode }) {
  return (
    <>
      {icon}
      {inset && !icon && <span className="size-4 shrink-0" />}
      {l !== undefined ? <MenuText label={l} description={description} /> : children}
      {shortcut !== undefined && <MenuShortcut>{shortcut}</MenuShortcut>}
    </>
  );
}


/** A submenu with room on neither side (a phone): kept 8px inside the window across, over its menu,
 * as the desktop's `beside` does; Radix only flips sides and shifts along the row. */
function useKeepInside() {
  // a callback ref: the content only mounts when its submenu opens, after the menu itself
  return React.useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    let n = 0;
    const fit = () => {
      if (!el.isConnected) return;
      el.style.translate = "";
      const r = el.getBoundingClientRect(), w = document.documentElement.clientWidth;
      const dx = r.right > w - 8 ? w - 8 - r.right : r.left < 8 ? 8 - r.left : 0;
      if (dx) el.style.translate = `${Math.max(dx, 8 - r.left)}px 0`;
      if (++n < 12) requestAnimationFrame(fit);
    };
    requestAnimationFrame(fit);
  }, []);
}

// ---- DropdownMenu

export const DropdownMenu = (props: React.ComponentProps<typeof DM.Root>) => <DM.Root data-slot="dropdown-menu" {...props} />;
export const DropdownMenuPortal = DM.Portal;
export const DropdownMenuGroup = DM.Group;
export const DropdownMenuRadioGroup = DM.RadioGroup;
export const DropdownMenuSub = DM.Sub;
/** The trigger: a menu's trigger never sinks when pressed (`aria-haspopup`), so the menu opens where it rests. */
export const DropdownMenuTrigger = (props: React.ComponentProps<typeof DM.Trigger>) => <DM.Trigger data-slot="dropdown-menu-trigger" {...props} />;

export function DropdownMenuContent({ className, sideOffset = 4, align = "start", width = "sm", collisionPadding = 8, ...props }: React.ComponentProps<typeof DM.Content> & { width?: MenuWidth }) {
  return (
    <DM.Portal>
      <DM.Content data-slot="dropdown-menu-content" data-raised="" sideOffset={sideOffset} align={align} collisionPadding={collisionPadding} className={cn(menuSurface, widths[width], className)} {...props} />
    </DM.Portal>
  );
}
export function DropdownMenuItem({ className, variant = "default", inset, icon, label: l, description, shortcut, children, ...props }: React.ComponentProps<typeof DM.Item> & RowBits) {
  return <DM.Item data-slot="dropdown-menu-item" data-variant={variant} data-inset={inset || undefined} className={cn(row, className)} {...props}>{bits({ icon, label: l, description, shortcut, inset, children })}</DM.Item>;
}
/** A row with a tick at its end when on (the desktop's `checked`). */
export function DropdownMenuCheckboxItem({ className, icon, label: l, description, shortcut, inset, children, ...props }: React.ComponentProps<typeof DM.CheckboxItem> & RowBits) {
  return (
    <DM.CheckboxItem data-slot="dropdown-menu-checkbox-item" data-inset={inset || undefined} className={cn(row, "pr-2", className)} {...props}>
      {bits({ icon, label: l, description, shortcut, inset, children })}
      <span className="ml-auto flex size-4 shrink-0 items-center justify-center"><DM.ItemIndicator><Check /></DM.ItemIndicator></span>
    </DM.CheckboxItem>
  );
}
export function DropdownMenuRadioItem({ className, icon, label: l, description, inset, children, ...props }: React.ComponentProps<typeof DM.RadioItem> & RowBits) {
  return (
    <DM.RadioItem data-slot="dropdown-menu-radio-item" data-inset={inset || undefined} className={cn(row, className)} {...props}>
      {bits({ icon, label: l, description, inset, children })}
      <span className="ml-auto flex size-4 shrink-0 items-center justify-center"><DM.ItemIndicator><Check /></DM.ItemIndicator></span>
    </DM.RadioItem>
  );
}
export function DropdownMenuLabel({ className, inset, ...props }: React.ComponentProps<typeof DM.Label> & { inset?: boolean }) {
  return <DM.Label data-slot="dropdown-menu-label" data-inset={inset || undefined} className={cn(label, className)} {...props} />;
}
export function DropdownMenuSeparator({ className, ...props }: React.ComponentProps<typeof DM.Separator>) {
  return <DM.Separator data-slot="dropdown-menu-separator" className={cn(separator, className)} {...props} />;
}
export function DropdownMenuSubTrigger({ className, inset, icon, label: l, description, children, ...props }: React.ComponentProps<typeof DM.SubTrigger> & RowBits) {
  return (
    <DM.SubTrigger data-slot="dropdown-menu-sub-trigger" data-inset={inset || undefined} className={cn(row, className)} {...props}>
      {bits({ icon, label: l, description, inset, children })}
      <ChevronRight />
    </DM.SubTrigger>
  );
}
export function DropdownMenuSubContent({ className, width = "sm", sideOffset = 2, alignOffset = -4, collisionPadding = 8, ...props }: React.ComponentProps<typeof DM.SubContent> & { width?: MenuWidth }) {
  return (
    <DM.Portal>
      <DM.SubContent ref={useKeepInside()} data-slot="dropdown-menu-sub-content" data-raised="" sideOffset={sideOffset} alignOffset={alignOffset} collisionPadding={collisionPadding} className={cn(menuSurface, widths[width], className)} {...props} />
    </DM.Portal>
  );
}

// ---- ContextMenu: at the pointer

export const ContextMenu = (props: React.ComponentProps<typeof CM.Root>) => <CM.Root data-slot="context-menu" {...props} />;
export const ContextMenuTrigger = (props: React.ComponentProps<typeof CM.Trigger>) => <CM.Trigger data-slot="context-menu-trigger" {...props} />;
export const ContextMenuGroup = CM.Group;
export const ContextMenuRadioGroup = CM.RadioGroup;
export const ContextMenuSub = CM.Sub;
export function ContextMenuContent({ className, width = "sm", collisionPadding = 8, ...props }: React.ComponentProps<typeof CM.Content> & { width?: MenuWidth }) {
  return (
    <CM.Portal>
      <CM.Content data-slot="context-menu-content" data-raised="" collisionPadding={collisionPadding} className={cn(menuSurface, "max-h-(--radix-context-menu-content-available-height) origin-(--radix-context-menu-content-transform-origin)", widths[width], className)} {...props} />
    </CM.Portal>
  );
}
export function ContextMenuItem({ className, variant = "default", inset, icon, label: l, description, shortcut, children, ...props }: React.ComponentProps<typeof CM.Item> & RowBits) {
  return <CM.Item data-slot="context-menu-item" data-variant={variant} data-inset={inset || undefined} className={cn(row, className)} {...props}>{bits({ icon, label: l, description, shortcut, inset, children })}</CM.Item>;
}
export function ContextMenuCheckboxItem({ className, icon, label: l, description, shortcut, inset, children, ...props }: React.ComponentProps<typeof CM.CheckboxItem> & RowBits) {
  return (
    <CM.CheckboxItem data-slot="context-menu-checkbox-item" data-inset={inset || undefined} className={cn(row, className)} {...props}>
      {bits({ icon, label: l, description, shortcut, inset, children })}
      <span className="ml-auto flex size-4 shrink-0 items-center justify-center"><CM.ItemIndicator><Check /></CM.ItemIndicator></span>
    </CM.CheckboxItem>
  );
}
export function ContextMenuRadioItem({ className, icon, label: l, inset, children, ...props }: React.ComponentProps<typeof CM.RadioItem> & RowBits) {
  return (
    <CM.RadioItem data-slot="context-menu-radio-item" data-inset={inset || undefined} className={cn(row, className)} {...props}>
      {bits({ icon, label: l, inset, children })}
      <span className="ml-auto flex size-4 shrink-0 items-center justify-center"><CM.ItemIndicator><Dot /></CM.ItemIndicator></span>
    </CM.RadioItem>
  );
}
export function ContextMenuLabel({ className, inset, ...props }: React.ComponentProps<typeof CM.Label> & { inset?: boolean }) {
  return <CM.Label data-slot="context-menu-label" data-inset={inset || undefined} className={cn(label, className)} {...props} />;
}
export function ContextMenuSeparator({ className, ...props }: React.ComponentProps<typeof CM.Separator>) {
  return <CM.Separator data-slot="context-menu-separator" className={cn(separator, className)} {...props} />;
}
export function ContextMenuSubTrigger({ className, inset, icon, label: l, children, ...props }: React.ComponentProps<typeof CM.SubTrigger> & RowBits) {
  return (
    <CM.SubTrigger data-slot="context-menu-sub-trigger" data-inset={inset || undefined} className={cn(row, className)} {...props}>
      {bits({ icon, label: l, inset, children })}
      <ChevronRight />
    </CM.SubTrigger>
  );
}
export function ContextMenuSubContent({ className, width = "sm", sideOffset = 2, alignOffset = -4, collisionPadding = 8, ...props }: React.ComponentProps<typeof CM.SubContent> & { width?: MenuWidth }) {
  return (
    <CM.Portal>
      <CM.SubContent ref={useKeepInside()} data-slot="context-menu-sub-content" data-raised="" sideOffset={sideOffset} alignOffset={alignOffset} collisionPadding={collisionPadding} className={cn(menuSurface, "origin-(--radix-context-menu-content-transform-origin)", widths[width], className)} {...props} />
    </CM.Portal>
  );
}
