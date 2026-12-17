// Choice controls (src/design/control.rs): shadcn's Checkbox, RadioGroup, Switch, Slider on Radix,
// and the colour Swatch (ours). The ring of the keyboard is shadcn's: `ring` edge, 3px `ring/50`.
//
// On Base UI (upstream/base-vega/checkbox.tsx, radio-group.tsx, switch.tsx, slider.tsx): on is
// `data-checked`, off `data-unchecked`. Differences from shadcn's, and why: the box's fill is `field`
// (white in the light, `input/30` in the dark, the desktop's field token) where shadcn's is clear;
// the tick is the desktop's (a 1.75 stroke on 18, Nucleo's) rather than lucide's; `checked` also takes
// "indeterminate" (Radix's way, the batch bar's 全选 uses it) for Base UI's `indeterminate`; the
// switch is shadcn's Nova 32×18.4 (Vega's is the same) with the desktop's off colour `switch-off`.
import * as React from "react";
import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "../lib/utils";

const ring = "outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring";

/** 16px, corners 4, on an `input` hairline with shadow-xs; on, `primary` with a 14px tick; some of a set, a dash. */
export function Checkbox({ className, checked, ...props }: Omit<CheckboxPrimitive.Root.Props, "checked"> & { checked?: boolean | "indeterminate" }) {
  const some = checked === "indeterminate";
  return (
    <CheckboxPrimitive.Root data-slot="checkbox" checked={some ? false : checked} indeterminate={some || props.indeterminate}
      className={cn("peer relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input bg-field shadow-xs transition-shadow data-disabled:cursor-not-allowed data-disabled:opacity-50 " +
        "data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground " +
        "data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground", ring, className as string)} {...props}>
      <CheckboxPrimitive.Indicator data-slot="checkbox-indicator" className="grid place-content-center text-current">
        {some
          ? <svg viewBox="0 0 14 14" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M3.5 7h7" /></svg>
          : <svg viewBox="0 0 18 18" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><polyline points="3.5 9.5 7 13.5 14.5 4.5" /></svg>}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export function RadioGroup({ className, ...props }: RadioGroupPrimitive.Props) {
  return <RadioGroupPrimitive data-slot="radio-group" className={cn("grid gap-3", className as string)} {...props} />;
}
/** A 16px disc on an `input` hairline (`input/30` in the dark); picked, `primary` with an 8px dot. */
export function RadioGroupItem({ className, ...props }: RadioPrimitive.Root.Props) {
  return (
    <RadioPrimitive.Root data-slot="radio-group-item"
      className={cn("relative flex aspect-square size-4 shrink-0 items-center justify-center rounded-full border border-input bg-field shadow-xs transition-shadow data-disabled:cursor-not-allowed data-disabled:opacity-50 data-checked:border-primary data-checked:bg-primary", ring, className as string)} {...props}>
      <RadioPrimitive.Indicator data-slot="radio-group-indicator" className="flex items-center justify-center">
        <span className="size-2 rounded-full bg-primary-foreground" />
      </RadioPrimitive.Indicator>
    </RadioPrimitive.Root>
  );
}

/** 32×18.4: `primary` on, `input` off (`input/80` in the dark); the thumb `background`, in the dark `foreground` off and `primary-foreground` on. */
export function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root data-slot="switch"
      className={cn("peer inline-flex h-[18.4px] w-8 shrink-0 items-center rounded-full border border-transparent shadow-xs transition-all data-disabled:cursor-not-allowed data-disabled:opacity-50 data-checked:bg-primary data-unchecked:bg-switch-off", ring, className as string)} {...props}>
      <SwitchPrimitive.Thumb data-slot="switch-thumb"
        className="pointer-events-none block size-4 rounded-full bg-background ring-0 transition-transform data-checked:translate-x-[calc(100%-2px)] data-unchecked:translate-x-0 rtl:data-checked:-translate-x-[calc(100%-2px)] dark:data-checked:bg-primary-foreground dark:data-unchecked:bg-foreground" />
    </SwitchPrimitive.Root>
  );
}

/** A 6px `muted` track, `primary` up to the value; a 16px thumb on a `primary` hairline with a 4px `ring/50` halo under the pointer and the keyboard.
 *  shadcn's as is, but the thumb's face is `background` (shadcn `bg-white`: white on the dark too) and its halo our `focus-ring`. */
export function Slider({ className, defaultValue, value, min = 0, max = 100, ...props }: SliderPrimitive.Root.Props) {
  const values = Array.isArray(value) ? value : Array.isArray(defaultValue) ? defaultValue : [min, max];
  return (
    <SliderPrimitive.Root data-slot="slider" className={cn("data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full", className as string)} defaultValue={defaultValue} value={value} min={min} max={max} thumbAlignment="edge" {...props}>
      <SliderPrimitive.Control className="relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-40 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col">
        <SliderPrimitive.Track data-slot="slider-track" className="relative grow overflow-hidden rounded-full bg-muted select-none data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5">
          <SliderPrimitive.Indicator data-slot="slider-range" className="bg-primary select-none data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full" />
        </SliderPrimitive.Track>
        {values.map((_, i) => (
          <SliderPrimitive.Thumb key={i} data-slot="slider-thumb"
            className="block size-4 shrink-0 rounded-full border border-primary bg-background shadow-sm ring-focus-ring transition-[color,box-shadow] select-none hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50" />
        ))}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export interface SwatchProps extends Omit<React.ComponentProps<"button">, "color"> {
  /** The colour: any CSS colour, e.g. `var(--p-chip-3)`. */
  fill: string;
  picked?: boolean;
  size?: number;
}
/** A colour to pick (ours): `fill` on a square at `rounded-sm` with a 1px `border` hairline; picked, a 2px `ring`. Children sit on the colour (a ✓). */
export function Swatch({ fill, picked, size = 22, className, style, children, ...props }: SwatchProps) {
  return (
    <button type="button" data-slot="swatch" aria-pressed={picked} data-picked={picked || undefined}
      className={cn("relative inline-flex shrink-0 items-center justify-center rounded-sm border border-border outline-none transition-shadow focus-visible:ring-[3px] focus-visible:ring-focus-ring data-[picked]:border-2 data-[picked]:border-ring", className)}
      style={{ width: size, height: size, background: fill, ...style }} {...props}>{children}</button>
  );
}
