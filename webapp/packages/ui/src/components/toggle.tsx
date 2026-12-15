// Toggles and the segmented control (src/design/toolbar.rs, control.rs): shadcn's Toggle and
// ToggleGroup — no fill until the pointer or `pressed` (`muted`, a step up on a raised surface in
// the dark) — and Tabs' list as a segmented control (`muted` track, the picked segment raised).
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Toggle as TogglePrimitive, ToggleGroup as ToggleGroupPrimitive, Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "../lib/utils";

export const toggleVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1 rounded-md text-sm whitespace-nowrap outline-none transition-[color,background-color,box-shadow] " +
    "hover:bg-toggle-hover data-[state=on]:bg-ghost-on focus-visible:ring-[3px] focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-50 " +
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

export function Toggle({ className, variant, size, ...props }: React.ComponentProps<typeof TogglePrimitive.Root> & VariantProps<typeof toggleVariants>) {
  return <TogglePrimitive.Root data-slot="toggle" className={cn(toggleVariants({ variant, size }), className)} {...props} />;
}

const GroupCtx = React.createContext<VariantProps<typeof toggleVariants> & { spacing?: number }>({ size: "sm", variant: "default", spacing: 1 });

/** Toggles side by side; one tab stop, the arrows move between them (Radix). `spacing` 1 = 4px apart. */
export function ToggleGroup({ className, variant, size, spacing = 1, children, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Root> & VariantProps<typeof toggleVariants> & { spacing?: number }) {
  return (
    <ToggleGroupPrimitive.Root data-slot="toggle-group" data-spacing={spacing} className={cn("flex w-fit items-center", className)} style={{ gap: spacing * 4 }} {...props}>
      <GroupCtx.Provider value={{ variant, size, spacing }}>{children}</GroupCtx.Provider>
    </ToggleGroupPrimitive.Root>
  );
}
export function ToggleGroupItem({ className, variant, size, ...props }: React.ComponentProps<typeof ToggleGroupPrimitive.Item> & VariantProps<typeof toggleVariants>) {
  const ctx = React.useContext(GroupCtx);
  return <ToggleGroupPrimitive.Item data-slot="toggle-group-item" className={cn(toggleVariants({ variant: variant ?? ctx.variant, size: size ?? ctx.size }), className)} {...props} />;
}

/** Tabs (Radix): the list is the segmented control; the content goes under it. */
export function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={cn("flex flex-col gap-2", className)} {...props} />;
}
/** The track (`TabsList`: `muted`, `rounded-lg`, p-[3px], h-9). */
export function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List data-slot="tabs-list" className={cn("inline-flex h-9 w-fit items-center justify-center rounded-lg bg-muted p-[3px] text-muted-foreground", className)} {...props} />;
}
/** A segment (`TabsTrigger`: the track's height less 1, `rounded-md`, px-2, a clear 1px border). Picked: `background` with shadow-sm; in the dark `input/30` on an `input` border. */
export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger data-slot="tabs-trigger"
      className={cn("inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm whitespace-nowrap text-foreground/60 transition-[color,box-shadow] outline-none " +
        "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground " +
        "data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm dark:data-[state=active]:border-input dark:data-[state=active]:bg-field " +
        "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4", className)} {...props} />
  );
}
export function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={cn("flex-1 outline-none", className)} {...props} />;
}

export interface SegmentedProps<T extends string> extends Omit<React.ComponentProps<typeof TabsPrimitive.Root>, "value" | "onValueChange" | "defaultValue"> {
  value: T;
  onValueChange: (v: T) => void;
  options: readonly { value: T; label?: React.ReactNode; icon?: React.ReactNode; disabled?: boolean; title?: string }[];
}
/** A segmented control picking one of `options` (`design::Segmented`): Tabs' list without panels. */
export function Segmented<T extends string>({ value, onValueChange, options, className, ...props }: SegmentedProps<T>) {
  return (
    <TabsPrimitive.Root data-slot="segmented" value={value} onValueChange={(v) => onValueChange(v as T)} activationMode="automatic" className={className} {...props}>
      <TabsList>
        {options.map((o) => (
          <TabsTrigger key={o.value} value={o.value} disabled={o.disabled} title={o.title} aria-label={o.label ? undefined : o.title}>{o.icon}{o.label}</TabsTrigger>
        ))}
      </TabsList>
    </TabsPrimitive.Root>
  );
}
