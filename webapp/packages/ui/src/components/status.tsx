// Where something stands (src/design/status.rs): shadcn's Progress, Avatar, Spinner and Alert, and
// the dot that says a thing needs the person.
import * as React from "react";
import { Progress as P } from "@base-ui/react/progress";
import { Avatar as A } from "@base-ui/react/avatar";
import { cn } from "../lib/utils";
import { CHIP_SLOTS } from "../tokens";

/** A bar filled to `value` (0–1): shadcn's Base UI track (`h-1.5 rounded-full bg-muted`; `well`, a step
 *  up on a raised surface in the dark), the run `primary`; `then` a second run after it in `primary/45`. */
export function Progress({ value, then = 0, className, ...props }: Omit<P.Root.Props, "value"> & { value: number; then?: number }) {
  const v = Math.max(0, Math.min(1, value)), w = Math.max(0, Math.min(1 - v, then));
  return (
    <P.Root data-slot="progress" value={v * 100} className={cn("relative h-1.5 w-full overflow-hidden rounded-full bg-well", className as string)} {...props}>
      <P.Track className="absolute inset-0"><P.Indicator data-slot="progress-indicator" className="absolute inset-y-0 left-0 bg-primary transition-[width] duration-500" style={{ width: `${v * 100}%` }} /></P.Track>
      {w > 0 && <div className="absolute inset-y-0 bg-primary/45 transition-all duration-500" style={{ left: `${v * 100}%`, width: `${w * 100}%` }} />}
    </P.Root>
  );
}

/** A person: the initial, the picture over it when there is one. shadcn's Avatar: the initial in
 *  `muted-foreground` on `muted`, regular, text-sm (text-xs under 28); a 1px `border` ring over it
 *  (`after:`, darkening a picture, lightening in the dark). `tint`: the initial in one of the option
 *  colours, picked by the name (ours: comments tell people apart), with no ring. */
export function Avatar({ name, src, size = 32, tint = false, className, ...props }: A.Root.Props & { name: string; src?: string; size?: number; tint?: boolean }) {
  const initial = ([...name.trim()][0] ?? "?").toUpperCase();
  const slot = [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7) % 9;
  return (
    <A.Root data-slot="avatar" className={cn("relative flex shrink-0 rounded-full select-none", !tint && "after:absolute after:inset-0 after:rounded-full after:border after:border-border after:mix-blend-darken dark:after:mix-blend-lighten", className as string)} style={{ width: size, height: size }} {...props}>
      {src && <A.Image data-slot="avatar-image" src={src} className="aspect-square size-full rounded-full object-cover" />}
      <A.Fallback data-slot="avatar-fallback" className={cn("flex size-full items-center justify-center rounded-full", size < 28 ? "text-xs" : "text-sm", tint ? "bg-(--a-bg) text-(--a-fg)" : "bg-muted text-muted-foreground")}
        style={tint ? ({ "--a-bg": `var(--p-chip-${slot % CHIP_SLOTS})`, "--a-fg": `var(--p-chip-${slot % CHIP_SLOTS}-text)` } as React.CSSProperties) : undefined}>{initial}</A.Fallback>
    </A.Root>
  );
}

/** Something under way: a thin open ring turning once a second, `muted-foreground`. */
export function Spinner({ size = 16, className, ...props }: React.ComponentProps<"svg"> & { size?: number }) {
  return (
    <svg role="status" aria-label="Loading" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      className={cn("animate-spin text-muted-foreground", className)} {...props}><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
  );
}

/** A small round mark: amber (`warning`) for "needs you", or any colour. */
export function StatusDot({ color, className, style, ...props }: React.ComponentProps<"span"> & { color?: string }) {
  return <span data-slot="status-dot" className={cn("inline-block size-2 shrink-0 rounded-full bg-warning", className)} style={{ ...(color ? { background: color } : {}), ...style }} {...props} />;
}

/** A sentence that needs the person, with what to do about it (`Alert`: `rounded-lg border px-4 py-3`, the title and the words
 *  2 apart and both 20 a line, as shadcn's `grid gap-0.5` in text-sm; the amber dot, actions under the text). `plain`: no frame (in a popover or a card row). */
export function Notice({ title, children, actions, plain, className, ...props }: Omit<React.ComponentProps<"div">, "title"> & { title?: React.ReactNode; actions?: React.ReactNode; plain?: boolean }) {
  return (
    <div role="alert" data-slot="notice" className={cn("flex gap-2.5 text-sm", !plain && "rounded-lg border px-4 py-3", className)} {...props}>
      <StatusDot className="mt-1.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {title && <div className="leading-5">{title}</div>}
        <div className={cn("leading-5", title && "text-muted-foreground")}>{children}</div>
        {actions && <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}
