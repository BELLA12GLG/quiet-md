// Toggles and the segmented control (src/design/toolbar.rs, control.rs): shadcn's Toggle and
// ToggleGroup — no fill until the pointer or `pressed` (`muted`, a step up on a raised surface in
// the dark) — and Tabs' list as a segmented control (`muted` track, the picked segment raised).
//
// On Base UI (upstream/base-vega/toggle.tsx, toggle-group.tsx, tabs.tsx): a ToggleGroup's `value` is
// an array (`multiple` lets more than one be pressed), a pressed toggle carries `data-pressed`, the
// picked tab `data-active`; the arrows move between the items (one tab stop). Differences from
// shadcn's, and why: the fills are the desktop's tokens (`toggle-hover`, `ghost-on`: a step up on a
// raised surface in the dark) where shadcn's are `muted`; the default size is `sm` (a toolbar's: the
// desktop's toggles are 32); the tabs' picked segment is `field` (`input/30`) on an `input` edge in
// the dark, as the desktop's segmented control; a segmented control picks as the arrows move
// (`activateOnFocus`), being one control, not tabs over panels.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cn } from "../lib/utils";

export const toggleVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1 rounded-md text-sm whitespace-nowrap outline-none transition-[color,background-color,box-shadow] " +
    "hover:bg-toggle-hover data-pressed:bg-ghost-on focus-visible:ring-[3px] focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-50 " +
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border border-input bg-background shadow-xs focus-visible:border-ring dark:bg-transparent",
      },
      size: {
        default: "h-9 min-w-9 px-2.5 has-[>svg:first-child]:has-[>:not(svg)]:pl-2",
        sm: "h-8 min-w-8 px-2.5 has-[>svg:first-child]:has-[>:not(svg)]:pl-1.5",
        lg: "h-10 min-w-10 px-2.5 has-[>svg:first-child]:has-[>:not(svg)]:pl-2",
      },
    },
    // a toolbar's: sm
    defaultVariants: { variant: "default", size: "sm" },
  },
);

export function Toggle({ className, variant, size, ...props }: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return <TogglePrimitive data-slot="toggle" className={cn(toggleVariants({ variant, size }), className as string)} {...props} />;
}

const GroupCtx = React.createContext<VariantProps<typeof toggleVariants> & { spacing?: number }>({ size: "sm", variant: "default", spacing: 1 });
/** Toggles side by side; one tab stop, the arrows move between them. `spacing` 1 = 4px apart. */
export function ToggleGroup({ className, variant, size, spacing = 1, children, ...props }: ToggleGroupPrimitive.Props & VariantProps<typeof toggleVariants> & { spacing?: number }) {
  return (
    <ToggleGroupPrimitive data-slot="toggle-group" data-spacing={spacing} className={cn("flex w-fit items-center", className as string)} style={{ gap: spacing * 4 }} {...props}>
      <GroupCtx.Provider value={{ variant, size, spacing }}>{children}</GroupCtx.Provider>
    </ToggleGroupPrimitive>
  );
}
/** A toggle in a group: Base UI's Toggle with a `value`. */
export function ToggleGroupItem({ className, variant, size, ...props }: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  const ctx = React.useContext(GroupCtx);
  return <TogglePrimitive data-slot="toggle-group-item" className={cn(toggleVariants({ variant: variant ?? ctx.variant, size: size ?? ctx.size }), className as string)} {...props} />;
}

/** Tabs: the list is the segmented control; the panels go under it. */
export function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("flex flex-col gap-2", className as string)} {...props} />;
}
/** The track (`TabsList`: `muted`, `rounded-lg`, p-[3px], h-9). */
export function TabsList({ className, ...props }: TabsPrimitive.List.Props) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn("inline-flex h-9 w-fit items-center justify-center rounded-lg bg-muted p-[3px] text-muted-foreground", className as string)} {...props} />;
}
/** A segment (`TabsTrigger`: the track's height less 1, `rounded-md`, px-2, a clear 1px border). Picked: `background` with shadow-sm; in the dark `input/30` on an `input` border. */
export function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab data-slot="tabs-trigger"
      className={cn("inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm whitespace-nowrap text-foreground/60 transition-[color,box-shadow] outline-none " +
        "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground " +
        "data-active:bg-background data-active:text-foreground data-active:shadow-sm dark:data-active:border-input dark:data-active:bg-field " +
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4", className as string)} {...props} />
  );
}
export function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return <TabsPrimitive.Panel data-slot="tabs-content" className={cn("flex-1 outline-none", className as string)} {...props} />;
}

export interface SegmentedProps<T extends string> extends Omit<TabsPrimitive.Root.Props, "value" | "onValueChange" | "defaultValue"> {
  value: T;
  onValueChange: (v: T) => void;
  options: readonly { value: T; label?: React.ReactNode; icon?: React.ReactNode; disabled?: boolean; title?: string }[];
}
/** A segmented control picking one of `options` (`design::Segmented`): Tabs' list without panels. */
export function Segmented<T extends string>({ value, onValueChange, options, className, "aria-label": name, "aria-labelledby": by, "aria-describedby": about, ...props }: SegmentedProps<T>) {
  // the name goes to the tablist (what a screen reader stops on), not the wrapper
  return (
    <TabsPrimitive.Root data-slot="segmented" value={value} onValueChange={(v) => onValueChange(v as T)} className={className} {...props}>
      <TabsList activateOnFocus aria-label={name} aria-labelledby={by} aria-describedby={about}>
        {options.map((o) => (
          <TabsTrigger key={o.value} value={o.value} disabled={o.disabled} title={o.title} aria-label={o.label ? undefined : o.title}>{o.icon}{o.label}</TabsTrigger>
        ))}
      </TabsList>
    </TabsPrimitive.Root>
  );
}
