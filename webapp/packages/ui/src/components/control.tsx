// Choice controls (src/design/control.rs): shadcn's Checkbox, RadioGroup, Switch, Slider on Radix,
// and the colour Swatch (ours). The ring of the keyboard is shadcn's: `ring` edge, 3px `ring/50`.
import * as React from "react";
import { Checkbox as CheckboxPrimitive, RadioGroup as RadioPrimitive, Switch as SwitchPrimitive, Slider as SliderPrimitive } from "radix-ui";
import { cn } from "../lib/utils";

const ring = "outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring";

/** 16px, corners 4, on an `input` hairline with shadow-xs; on, `primary` with a 14px tick; some of a set, a dash. */
export function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root data-slot="checkbox"
      className={cn("peer size-4 shrink-0 rounded-[4px] border border-input bg-field shadow-xs transition-shadow disabled:cursor-not-allowed disabled:opacity-50 " +
        "data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground " +
        "data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground", ring, className)} {...props}>
      <CheckboxPrimitive.Indicator data-slot="checkbox-indicator" className="grid place-content-center text-current">
        {props.checked === "indeterminate"
          ? <svg viewBox="0 0 14 14" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M3.5 7h7" /></svg>
          : <svg viewBox="0 0 18 18" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><polyline points="3.5 9.5 7 13.5 14.5 4.5" /></svg>}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export function RadioGroup({ className, ...props }: React.ComponentProps<typeof RadioPrimitive.Root>) {
  return <RadioPrimitive.Root data-slot="radio-group" className={cn("grid gap-3", className)} {...props} />;
}
/** A 16px disc on an `input` hairline (`input/30` in the dark); picked, `primary` with an 8px dot. */
export function RadioGroupItem({ className, ...props }: React.ComponentProps<typeof RadioPrimitive.Item>) {
  return (
    <RadioPrimitive.Item data-slot="radio-group-item"
      className={cn("aspect-square size-4 shrink-0 rounded-full border border-input bg-field shadow-xs transition-shadow disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary", ring, className)} {...props}>
      <RadioPrimitive.Indicator data-slot="radio-group-indicator" className="flex items-center justify-center">
        <span className="size-2 rounded-full bg-primary-foreground" />
      </RadioPrimitive.Indicator>
    </RadioPrimitive.Item>
  );
}

/** 32×18.4: `primary` on, `input` off (`input/80` in the dark); the thumb `background`, in the dark `foreground` off and `primary-foreground` on. */
export function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root data-slot="switch"
      className={cn("peer inline-flex h-[18.4px] w-8 shrink-0 items-center rounded-full border border-transparent shadow-xs transition-all disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-switch-off", ring, className)} {...props}>
      <SwitchPrimitive.Thumb data-slot="switch-thumb"
        className="pointer-events-none block size-4 rounded-full bg-background ring-0 transition-transform data-[state=checked]:translate-x-[calc(100%-2px)] data-[state=unchecked]:translate-x-0 rtl:data-[state=checked]:-translate-x-[calc(100%-2px)] dark:data-[state=checked]:bg-primary-foreground dark:data-[state=unchecked]:bg-foreground" />
    </SwitchPrimitive.Root>
  );
}

/** A 6px `muted` track, `primary` up to the value; a 16px thumb on a `primary` hairline with a 4px `ring/50` halo under the pointer and the keyboard. */
export function Slider({ className, defaultValue, value, min = 0, max = 100, ...props }: React.ComponentProps<typeof SliderPrimitive.Root>) {
  const values = React.useMemo(() => (Array.isArray(value) ? value : Array.isArray(defaultValue) ? defaultValue : [min, max]), [value, defaultValue, min, max]);
  return (
    <SliderPrimitive.Root data-slot="slider" defaultValue={defaultValue} value={value} min={min} max={max}
      className={cn("relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col", className)} {...props}>
      <SliderPrimitive.Track data-slot="slider-track" className="relative grow overflow-hidden rounded-full bg-muted data-[orientation=horizontal]:h-1.5 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1.5">
        <SliderPrimitive.Range data-slot="slider-range" className="absolute bg-primary data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full" />
      </SliderPrimitive.Track>
      {values.map((_, i) => (
        <SliderPrimitive.Thumb key={i} data-slot="slider-thumb"
          className="block size-4 shrink-0 rounded-full border border-primary bg-background shadow-sm transition-[color,box-shadow] hover:ring-4 hover:ring-focus-ring focus-visible:ring-4 focus-visible:ring-focus-ring focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50" />
      ))}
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
