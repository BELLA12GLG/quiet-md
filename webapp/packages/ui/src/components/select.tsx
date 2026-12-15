// shadcn's Select (src/design/field.rs `Field::select`): the trigger is a field's box with a 16px
// `muted-foreground` chevron (pl-2.5 pr-2, gap-1.5); the list hangs under it as a menu (Radix's
// `position="popper"`, sideOffset 4), its rows ticked at the end.
import * as React from "react";
import { Select as S } from "radix-ui";
import { cn } from "../lib/utils";
import { fieldBox } from "./field";
import { menuSurface, row, label, separator, Check } from "./menu-parts";
import ChevronDownIcon from "../icons/shell/chevron-down";
import ChevronsIcon from "../icons/shell/chevrons-up-down";

export const Select = (props: React.ComponentProps<typeof S.Root>) => <S.Root data-slot="select" {...props} />;
export const SelectGroup = S.Group;
export const SelectValue = S.Value;

export function SelectTrigger({ className, size = "default", children, ...props }: React.ComponentProps<typeof S.Trigger> & { size?: "default" | "sm" }) {
  return (
    <S.Trigger data-slot="select-trigger" data-size={size}
      className={cn(fieldBox, "flex w-fit items-center justify-between gap-1.5 pr-2 pl-2.5 whitespace-nowrap data-[placeholder]:text-placeholder dark:hover:bg-field-hover",
        "data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-2",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4", className)} {...props}>
      {children}
      <S.Icon asChild><ChevronDownIcon className="size-4 text-muted-foreground" /></S.Icon>
    </S.Trigger>
  );
}

export function SelectContent({ className, children, position = "popper", sideOffset = 4, align = "start", ...props }: React.ComponentProps<typeof S.Content>) {
  return (
    <S.Portal>
      <S.Content data-slot="select-content" data-raised="" position={position} sideOffset={sideOffset} align={align}
        className={cn(menuSurface, "relative max-h-(--radix-select-content-available-height) origin-(--radix-select-content-transform-origin)",
          position === "popper" && "min-w-(--radix-select-trigger-width)", className)} {...props}>
        <S.ScrollUpButton className="flex h-6 items-center justify-center text-muted-foreground"><ChevronsIcon className="size-3.5" /></S.ScrollUpButton>
        <S.Viewport className={cn(position === "popper" && "w-full min-w-(--radix-select-trigger-width) scroll-my-1")}>{children}</S.Viewport>
        <S.ScrollDownButton className="flex h-6 items-center justify-center text-muted-foreground"><ChevronsIcon className="size-3.5" /></S.ScrollDownButton>
      </S.Content>
    </S.Portal>
  );
}
export function SelectItem({ className, children, icon, ...props }: React.ComponentProps<typeof S.Item> & { icon?: React.ReactNode }) {
  return (
    <S.Item data-slot="select-item" className={cn(row, className)} {...props}>
      {icon}
      <S.ItemText>{children}</S.ItemText>
      <span className="ml-auto flex size-4 shrink-0 items-center justify-center"><S.ItemIndicator><Check /></S.ItemIndicator></span>
    </S.Item>
  );
}
export function SelectLabel({ className, ...props }: React.ComponentProps<typeof S.Label>) {
  return <S.Label data-slot="select-label" className={cn(label, className)} {...props} />;
}
export function SelectSeparator({ className, ...props }: React.ComponentProps<typeof S.Separator>) {
  return <S.Separator data-slot="select-separator" className={cn(separator, className)} {...props} />;
}
