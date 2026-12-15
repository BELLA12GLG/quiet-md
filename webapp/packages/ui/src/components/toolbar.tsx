// Toolbars (src/design/toolbar.rs): a popover's face (p-1, gap 4) holding Toggles, ghost Buttons
// (sm) and separators; ButtonGroup joins a split button. Nothing in a toolbar casts a shadow:
// pressed, open and picked are the `muted` fill at the buttons' radius. On Base UI's Toolbar (shadcn
// has no Toolbar of its own; this follows Base UI's anatomy and shadcn's ButtonGroup): one tab stop,
// the arrow keys move along it, disabled items stay focusable so the keys don't skip them.
// Wider than the window (a phone), it scrolls sideways and never wraps (`max-w-[calc(100vw-16px)]`:
// 8 from either edge, `design::hang`).
import * as React from "react";
import { Toolbar as TB } from "@base-ui/react/toolbar";
import { cn } from "../lib/utils";

/** The floating bar (the selected-text toolbar): 40 tall with sm items. `floating={false}` lays it flat in a page. */
export function Toolbar({ className, floating = true, ...props }: TB.Root.Props & { floating?: boolean }) {
  return <TB.Root data-slot="toolbar" data-raised={floating ? "" : undefined}
    className={cn("flex w-fit max-w-[calc(100vw-16px)] items-center gap-1 overflow-x-auto overscroll-x-contain scrollbar-none", floating && "rounded-md bg-popover p-1 text-popover-foreground shadow-popover", className as string)} {...props} />;
}
/** A toolbar's button: `render` gives it a look (`render={<Button variant="ghost" size="icon-sm" />}`, `render={<Toggle />}`). */
export const ToolbarButton = (props: TB.Button.Props) => <TB.Button data-slot="toolbar-button" {...props} />;
export const ToolbarGroup = (props: TB.Group.Props) => <TB.Group data-slot="toolbar-group" {...props} />;
export const ToolbarLink = (props: TB.Link.Props) => <TB.Link data-slot="toolbar-link" {...props} />;
export const ToolbarInput = (props: TB.Input.Props) => <TB.Input data-slot="toolbar-input" {...props} />;
/** A 1px rule standing between groups, 16 tall (`ButtonGroupSeparator`). */
export function ToolbarSeparator({ className, ...props }: TB.Separator.Props) {
  return <TB.Separator data-slot="toolbar-separator" className={cn("mx-0.5 h-4 w-px shrink-0 bg-border", className as string)} {...props} />;
}
/** Buttons joined into one control (a split button): the inner corners squared, one edge between. */
export function ButtonGroup({ className, orientation = "horizontal", ...props }: React.ComponentProps<"div"> & { orientation?: "horizontal" | "vertical" }) {
  return (
    <div role="group" data-slot="button-group" data-orientation={orientation}
      className={cn("flex w-fit items-stretch [&>*]:focus-visible:relative [&>*]:focus-visible:z-10",
        orientation === "horizontal" ? "[&>*:not(:first-child)]:rounded-l-none [&>*:not(:last-child)]:rounded-r-none [&>[data-variant=outline]:not(:first-child)]:border-l-0"
          : "flex-col [&>*:not(:first-child)]:rounded-t-none [&>*:not(:last-child)]:rounded-b-none [&>[data-variant=outline]:not(:first-child)]:border-t-0", className)} {...props} />
  );
}
export function ButtonGroupSeparator({ className, orientation = "vertical", ...props }: React.ComponentProps<"div"> & { orientation?: "horizontal" | "vertical" }) {
  return <div role="separator" data-slot="button-group-separator" className={cn("shrink-0 self-stretch bg-input", orientation === "vertical" ? "w-px" : "h-px", className)} {...props} />;
}
