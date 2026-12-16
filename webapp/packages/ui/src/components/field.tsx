// Form fields (src/design/field.rs): shadcn's Input, Textarea, Label and the Field parts. An
// `input` hairline with shadow-xs, `rounded-md`, px-2.5, white in the light (`input/30` in the
// dark); with the keyboard in it a `ring` edge and a 3px `ring/50` halo; `aria-invalid` a
// `destructive` edge and halo; disabled, 50%.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";

export const fieldBox =
  "w-full min-w-0 rounded-md border border-input bg-field text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none " +
  "placeholder:text-placeholder selection:bg-selection disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 " +
  "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring " +
  "aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40";

export const inputVariants = cva(cn(fieldBox, "px-2.5 py-1 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:text-foreground"), {
  variants: { size: { default: "h-9", sm: "h-8" } },
  defaultVariants: { size: "default" },
});

export interface InputProps extends Omit<React.ComponentProps<"input">, "size">, VariantProps<typeof inputVariants> {}
/** One line (`Field`): h-9 in forms and dialogs, `size="sm"` (h-8) in a menu's search or a panel line. */
export function Input({ className, type, size, ...props }: InputProps) {
  return <input type={type} data-slot="input" className={cn(inputVariants({ size }), className)} {...props} />;
}

/** More than a line (`Textarea`: px-2.5 py-2, at least 64 tall); grows with its content where the browser can. */
export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(fieldBox, "flex field-sizing-content min-h-16 px-2.5 py-2", className)} {...props} />;
}

/** A field's label (text-sm `leading-none`, `foreground`); 50% beside a disabled control. */
/** shadcn's Base UI Label is a plain `<label>` (Radix's stopped a double-click selecting text; Base UI has no Label part). */
export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    // eslint-disable-next-line jsx-a11y/label-has-associated-control
    <label data-slot="label"
      className={cn("flex items-center gap-2 text-sm leading-none select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50", className)} {...props} />
  );
}

/** A label over its control, 12 apart (shadcn's `.cn-field` gap-3, the desktop's `label_gap`); `orientation="horizontal"` puts the control after. */
export function Field({ className, orientation = "vertical", disabled, ...props }: React.ComponentProps<"div"> & { orientation?: "vertical" | "horizontal"; disabled?: boolean }) {
  return <div role="group" data-slot="field" data-orientation={orientation} data-disabled={disabled || undefined}
    className={cn("group flex gap-(--g-label-gap)", orientation === "vertical" ? "flex-col" : "flex-row items-center", className)} {...props} />;
}
/** A caption under a field (`FieldDescription`: text-sm, `muted-foreground`, `leading-normal`). */
export function FieldDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="field-description" className={cn("text-sm leading-normal text-muted-foreground", className)} {...props} />;
}
/** What is wrong with the value (`FieldError`: `destructive`). */
export function FieldError({ className, ...props }: React.ComponentProps<"p">) {
  return <p role="alert" data-slot="field-error" className={cn("text-sm text-destructive", className)} {...props} />;
}
/** Fields one under another, 28 apart (shadcn's FieldGroup gap-7, the desktop's `field_group_gap`); a group
 *  inside another, or `nested` (one in a popover), 16 (`popover_gap`, shadcn's `*:data-[slot=field-group]:gap-4`). */
export function FieldGroup({ className, nested, ...props }: React.ComponentProps<"div"> & { nested?: boolean }) {
  return <div data-slot="field-group" className={cn("flex w-full flex-col *:data-[slot=field-group]:gap-(--g-popover-gap)", nested ? "gap-(--g-popover-gap)" : "gap-(--g-field-group-gap)", className)} {...props} />;
}
