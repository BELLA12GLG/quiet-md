// shadcn's Popover on Base UI (upstream/base-vega/popover.tsx; src/design/menu.rs `Popover::padded`):
// a floating panel holding a form or a picker, hung on its trigger's measured edge (side bottom,
// align start, sideOffset 4, flipping when it doesn't fit), affectUI's edge, padded 16 with 16
// between its fields. Base UI moves the keys into it on open and back on close, Esc and a press
// outside close it.
//
// Differences from shadcn's, and why: align `start` (shadcn `center`): the desktop hangs everything
// from its trigger's start edge (`design::hang`); `shadow-popover` for `shadow-md ring-1` (affectUI's
// edge); `padded={false}` for a picker that lays out its own insides; 8 from the window and above a
// phone's keyboard (hang.ts) rather than 5, and never wider than the window less those 8s (a
// wide panel on a phone, GM-011); `PopoverAnchor` (Radix had one, Base UI takes `anchor`
// on the Positioner): an element to hang from other than the trigger. `AnchoredPopover` is ours:
// a popover on a rectangle (a text selection, a caret), not an element.
import * as React from "react";
import { Popover as P } from "@base-ui/react/popover";
import { cn } from "../lib/utils";
import { surface, motion } from "./menu-parts";
import { keepFocus, useRoom } from "./hang";
import { usePortalBox } from "./theme";

type Anchor = P.Positioner.Props["anchor"];
const AnchorCtx = React.createContext<{ el: Element | null; set: (e: Element | null) => void } | null>(null);

export function Popover(props: P.Root.Props) {
  const [el, set] = React.useState<Element | null>(null);
  return <AnchorCtx.Provider value={{ el, set }}><P.Root data-slot="popover" {...props} /></AnchorCtx.Provider>;
}
export const PopoverTrigger = (props: P.Trigger.Props) => <P.Trigger data-slot="popover-trigger" {...props} />;
export const PopoverClose = (props: P.Close.Props) => <P.Close data-slot="popover-close" {...props} />;
/** What the popover hangs from instead of its trigger: `render` gives the element (a cell's outline, a point). */
export function PopoverAnchor({ render }: { render: React.ReactElement<{ ref?: React.Ref<Element> }> }) {
  const ctx = React.useContext(AnchorCtx);
  // the element's own ref too (a block measures its anchor): both get it
  const own = render.props.ref;
  const set = ctx?.set;
  const ref = React.useCallback((el: Element | null) => {
    set?.(el);
    if (typeof own === "function") own(el); else if (own) (own as React.RefObject<Element | null>).current = el;
  }, [own, set]);
  return React.cloneElement(render, { ref, "data-slot": "popover-anchor" } as object);
}

type PositionerProps = Pick<P.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset" | "collisionPadding" | "collisionAvoidance" | "anchor" | "sticky" | "positionMethod">;
export interface PopoverContentProps extends P.Popup.Props, PositionerProps {
  /** p-4 with 16 between the parts (a form); false for a picker that lays out its own insides. */
  padded?: boolean;
}

export function PopoverContent({ className, align = "start", alignOffset = 0, side = "bottom", sideOffset = 4, collisionPadding, collisionAvoidance, anchor, sticky, positionMethod, padded = true, ...props }: PopoverContentProps) {
  const ctx = React.useContext(AnchorCtx);
  const room = useRoom();
  return (
    <P.Portal container={usePortalBox()}>
      <P.Positioner className="isolate z-50" align={align} alignOffset={alignOffset} side={side} sideOffset={sideOffset}
        collisionPadding={collisionPadding ?? room} collisionAvoidance={collisionAvoidance} anchor={anchor ?? ctx?.el ?? undefined} sticky={sticky} positionMethod={positionMethod}>
        <P.Popup data-slot="popover-content" data-raised=""
          className={cn(surface, motion, "w-72 max-w-[calc(100vw-16px)] max-h-(--available-height) origin-(--transform-origin) text-sm", padded && "flex flex-col gap-4 p-4", className as string)} {...props} />
      </P.Positioner>
    </P.Portal>
  );
}
export function PopoverHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="popover-header" className={cn("flex flex-col gap-1 text-sm", className)} {...props} />;
}
/** shadcn: `font-medium`; the desktop has regular weight only. */
export function PopoverTitle({ className, ...props }: P.Title.Props) {
  return <P.Title data-slot="popover-title" className={cn("leading-none", className as string)} {...props} />;
}
export function PopoverDescription({ className, ...props }: P.Description.Props) {
  return <P.Description data-slot="popover-description" className={cn("text-muted-foreground", className as string)} {...props} />;
}

// ---- on a rectangle

/** A rectangle in the window to hang from, moving with `el` (the block it sits in) when the page
 *  scrolls or reflows: its offset from `el` stays what it was when made (the editor's `follow`). */
export function follow(rect: DOMRect, el?: Element | null): { getBoundingClientRect: () => DOMRect; contextElement?: Element } {
  if (!el) return { getBoundingClientRect: () => rect };
  const at = el.getBoundingClientRect();
  return {
    contextElement: el,
    getBoundingClientRect: () => { const now = el.getBoundingClientRect(); return new DOMRect(rect.x + now.x - at.x, rect.y + now.y - at.y, rect.width, rect.height); },
  };
}

export interface AnchoredPopoverProps extends Omit<PopoverContentProps, "anchor"> {
  open: boolean;
  onOpenChange?: P.Root.Props["onOpenChange"];
  /** Where it hangs: the selection's or the caret's rectangle in the window. */
  rect: DOMRect | null;
  /** The element the rectangle moves with (its block); see `follow`. */
  within?: Element | null;
  /** Leave the keys where they are (the editor's caret): no focus moved in on open or back on close,
   *  and a press on the popup's face doesn't take it (its own fields still do). Default true. */
  keepKeys?: boolean;
}
/** A popover on a rectangle rather than a trigger (the format bar, the slash menu, a link card):
 *  Base UI's Positioner on a virtual element, with all of PopoverContent's hanging rules. */
export function AnchoredPopover({ open, onOpenChange, rect, within, keepKeys = true, onMouseDown, ...props }: AnchoredPopoverProps) {
  const anchor = React.useMemo<Anchor>(() => (rect ? follow(rect, within) : null), [rect, within]);
  return (
    <P.Root open={open && !!rect} onOpenChange={onOpenChange} modal={false}>
      <PopoverContent anchor={anchor} initialFocus={keepKeys ? false : undefined} finalFocus={keepKeys ? false : undefined}
        onMouseDown={(e) => { if (keepKeys) keepFocus(e); onMouseDown?.(e); }} {...props} />
    </P.Root>
  );
}
