// Dialogs (src/design/dialog.rs): shadcn's Dialog and AlertDialog on Base UI (upstream/base-vega/
// dialog.tsx, alert-dialog.tsx), a card over the window dimmed `black/10` (and blurred, which the
// desktop can't). The keyboard stays inside (Base UI's focus trap) and goes back on close; Esc
// cancels. A phone's keyboard up, the dialog sits in what is left above it (`dvh`).
//
// Differences from shadcn's, and why: `bg-overlay` (the desktop's dimming token, black/10 in the
// light) for `bg-black/10`; `shadow-dialog` (the popover's 0.5px ring over a deeper drop, 阴影层级)
// for `ring-1 ring-foreground/10`; centred in the dynamic viewport (`top-[50dvh]`) and scrolling
// when taller than it, so a phone's keyboard doesn't hide the buttons; `closable` (the ✕) is
// shadcn's `showCloseButton`; titles in regular weight (the desktop has no medium). An alert's
// `AlertDialogAction` is a plain button as in shadcn's Base UI version: it doesn't close the dialog
// by itself (Radix's did), the caller closes it when the action is done.
import * as React from "react";
import { Dialog as D } from "@base-ui/react/dialog";
import { AlertDialog as AD } from "@base-ui/react/alert-dialog";
import { Button } from "./button";
import { usePortalBox } from "./theme";
import { cn } from "../lib/utils";
import { type ButtonVariant } from "./button";
import XIcon from "../icons/shell/x";

const overlay = "fixed inset-0 z-50 bg-overlay backdrop-blur-xs duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0";
const content =
  "fixed top-[50dvh] left-[50%] z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-6 overflow-y-auto rounded-xl bg-popover p-6 text-popover-foreground shadow-dialog outline-none duration-100 " +
  "data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95";

export const Dialog = (props: D.Root.Props) => <D.Root data-slot="dialog" {...props} />;
export const DialogTrigger = (props: D.Trigger.Props) => <D.Trigger data-slot="dialog-trigger" {...props} />;
export const DialogClose = (props: D.Close.Props) => <D.Close data-slot="dialog-close" {...props} />;
export const DialogPortal = D.Portal;
export function DialogOverlay({ className, ...props }: D.Backdrop.Props) {
  return <D.Backdrop data-slot="dialog-overlay" className={cn(overlay, className as string)} {...props} />;
}
/** The card; `closable` (default) puts a ghost ✕ (32, 16 in from the top and the right) in its corner. */
export function DialogContent({ className, children, closable = true, ...props }: D.Popup.Props & { closable?: boolean }) {
  return (
    <D.Portal container={usePortalBox()}>
      <DialogOverlay />
      <D.Popup data-slot="dialog-content" data-raised="" className={cn(content, "sm:max-w-md", className as string)} {...props}>
        {children}
        {closable && (
          <D.Close data-slot="dialog-close" render={<Button variant="ghost" size="icon-sm" className="absolute top-4 right-4" />}>
            <XIcon /><span className="sr-only">Close</span>
          </D.Close>
        )}
      </D.Popup>
    </D.Portal>
  );
}
export function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-header" className={cn("flex flex-col gap-2 text-left", className)} {...props} />;
}
export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-footer" className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />;
}
export function DialogTitle({ className, ...props }: D.Title.Props) {
  return <D.Title data-slot="dialog-title" className={cn("text-sm leading-none", className as string)} {...props} />;
}
export function DialogDescription({ className, ...props }: D.Description.Props) {
  return <D.Description data-slot="dialog-description" className={cn("text-sm text-muted-foreground", className as string)} {...props} />;
}

// ---- AlertDialog: a question answered by its buttons (cancel `outline` before the action); no ✕.

export const AlertDialog = (props: AD.Root.Props) => <AD.Root data-slot="alert-dialog" {...props} />;
export const AlertDialogTrigger = (props: AD.Trigger.Props) => <AD.Trigger data-slot="alert-dialog-trigger" {...props} />;
export function AlertDialogContent({ className, ...props }: AD.Popup.Props) {
  return (
    <AD.Portal container={usePortalBox()}>
      <AD.Backdrop data-slot="alert-dialog-overlay" className={overlay} />
      <AD.Popup data-slot="alert-dialog-content" data-raised="" className={cn(content, "sm:max-w-lg", className as string)} {...props} />
    </AD.Portal>
  );
}
export function AlertDialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="alert-dialog-header" className={cn("flex flex-col gap-1.5 text-left", className)} {...props} />;
}
export function AlertDialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="alert-dialog-footer" className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />;
}
export function AlertDialogTitle({ className, ...props }: AD.Title.Props) {
  return <AD.Title data-slot="alert-dialog-title" className={cn("text-lg leading-none", className as string)} {...props} />;
}
export function AlertDialogDescription({ className, ...props }: AD.Description.Props) {
  return <AD.Description data-slot="alert-dialog-description" className={cn("text-sm text-muted-foreground", className as string)} {...props} />;
}
export function AlertDialogAction({ variant = "primary", ...props }: React.ComponentProps<typeof Button> & { variant?: ButtonVariant }) {
  return <Button data-slot="alert-dialog-action" variant={variant} {...props} />;
}
export function AlertDialogCancel({ variant = "outline", ...props }: AD.Close.Props & { variant?: ButtonVariant }) {
  return <AD.Close data-slot="alert-dialog-cancel" render={<Button variant={variant} />} {...props} />;
}
