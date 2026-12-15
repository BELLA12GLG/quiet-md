// shadcn's Select on Base UI (upstream/base-vega/select.tsx; src/design/field.rs `Field::select`): the
// trigger is a field's box with a 16px `muted-foreground` chevron (pl-2.5 pr-2, gap-1.5); the list's
// keys, typeahead, scrolling arrows and focus are Base UI's.
//
// Differences from shadcn's, and why:
// - the list hangs under the trigger as a menu (side bottom, align start, sideOffset 4, as wide as the
//   trigger at least: `design::hang`), where shadcn's lays the picked row over the trigger
//   (`alignItemWithTrigger`, macOS's way) — the desktop's select is a dropdown; `alignItemWithTrigger`
//   turns it back on;
// - `SelectValue` shows the picked row's words without an `items` list: `Select` reads them from its
//   `SelectItem`s (Base UI shows the raw value unless given `items`, Radix showed the row's text);
// - the rows are the menus' (32 high, the tick at the end), the face `shadow-popover` (affectUI's edge).
import * as React from "react";
import { Select as S } from "@base-ui/react/select";
import { cn } from "../lib/utils";
import { fieldBox } from "./field";
import { menuSurface, row, label, separator, Check } from "./menu-parts";
import { useRoom } from "./hang";
import { usePortalBox } from "./theme";
import ChevronDownIcon from "../icons/shell/chevron-down";
import ChevronsIcon from "../icons/shell/chevrons-up-down";

/** The `value → words` of every SelectItem under `node` (through groups, arrays and fragments). */
function itemsOf(node: React.ReactNode, out: { value: unknown; label: React.ReactNode }[] = []) {
  React.Children.forEach(node, (c) => {
    if (!React.isValidElement(c)) return;
    const p = c.props as { value?: unknown; children?: React.ReactNode };
    if (c.type === SelectItem) out.push({ value: p.value, label: p.children });
    else if (p.children) itemsOf(p.children, out);
  });
  return out;
}

export function Select<V>({ items, children, ...props }: S.Root.Props<V>) {
  const found = React.useMemo(() => items ?? itemsOf(children), [items, children]);
  return <S.Root data-slot="select" items={found as S.Root.Props<V>["items"]} {...props}>{children}</S.Root>;
}
export function SelectGroup({ className, ...props }: S.Group.Props) {
  return <S.Group data-slot="select-group" className={cn("scroll-my-1", className as string)} {...props} />;
}
export function SelectValue({ className, ...props }: S.Value.Props) {
  return <S.Value data-slot="select-value" className={cn("flex flex-1 text-left", className as string)} {...props} />;
}
export function SelectTrigger({ className, size = "default", children, ...props }: S.Trigger.Props & { size?: "default" | "sm" }) {
  return (
    <S.Trigger data-slot="select-trigger" data-size={size}
      className={cn(fieldBox, "flex w-fit items-center justify-between gap-1.5 pr-2 pl-2.5 whitespace-nowrap data-placeholder:text-placeholder dark:hover:bg-field-hover",
        "data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4", className as string)} {...props}>
      {children}
      <S.Icon className="flex text-muted-foreground"><ChevronDownIcon className="pointer-events-none size-4" /></S.Icon>
    </S.Trigger>
  );
}
export function SelectContent({ className, children, side = "bottom", sideOffset = 4, align = "start", alignOffset = 0, alignItemWithTrigger = false, ...props }: S.Popup.Props & Pick<S.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset" | "alignItemWithTrigger">) {
  const room = useRoom();
  return (
    <S.Portal container={usePortalBox()}>
      <S.Positioner className="isolate z-50" side={side} sideOffset={sideOffset} align={align} alignOffset={alignOffset} alignItemWithTrigger={alignItemWithTrigger} collisionPadding={room}>
        <S.Popup data-slot="select-content" data-raised="" data-align-trigger={alignItemWithTrigger}
          className={cn(menuSurface, "relative min-w-(--anchor-width) data-[align-trigger=true]:animate-none", className as string)} {...props}>
          <S.ScrollUpArrow className="top-0 z-10 flex h-6 w-full cursor-default items-center justify-center bg-popover text-muted-foreground"><ChevronsIcon className="size-3.5" /></S.ScrollUpArrow>
          <S.List>{children}</S.List>
          <S.ScrollDownArrow className="bottom-0 z-10 flex h-6 w-full cursor-default items-center justify-center bg-popover text-muted-foreground"><ChevronsIcon className="size-3.5" /></S.ScrollDownArrow>
        </S.Popup>
      </S.Positioner>
    </S.Portal>
  );
}
export function SelectItem({ className, children, icon, ...props }: S.Item.Props & { icon?: React.ReactNode }) {
  return (
    <S.Item data-slot="select-item" className={cn(row, className as string)} {...props}>
      {icon}
      <S.ItemText className="min-w-0 flex-1 truncate">{children}</S.ItemText>
      <span className="ml-auto flex size-4 shrink-0 items-center justify-center"><S.ItemIndicator><Check /></S.ItemIndicator></span>
    </S.Item>
  );
}
export function SelectLabel({ className, ...props }: S.GroupLabel.Props) {
  return <S.GroupLabel data-slot="select-label" className={cn(label, className as string)} {...props} />;
}
export function SelectSeparator({ className, ...props }: S.Separator.Props) {
  return <S.Separator data-slot="select-separator" className={cn(separator, className as string)} {...props} />;
}
