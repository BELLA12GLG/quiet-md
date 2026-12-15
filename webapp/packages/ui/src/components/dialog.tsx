// Dialogs (src/design/dialog.rs): shadcn's Dialog and AlertDialog, a card over the window dimmed
// `black/10` (and blurred, which the desktop can't). `popover` on the dialog's edge (`shadow-dialog`:
// the popover's ring over a deeper drop), `rounded-xl`, p-6, gap-6 between header, body and footer,
// 448 wide (an alert 512). The keyboard stays inside (Radix's focus trap) and goes back on close;
// Esc cancels. A phone's keyboard up, the dialog sits in what is left above it (`dvh`).
import * as React from "react";
import { Dialog as D, AlertDialog as AD } from "radix-ui";
import { cn } from "../lib/utils";
import { buttonVariants, type ButtonVariant } from "./button";
import XIcon from "../icons/shell/x";

const overlay = "fixed inset-0 z-50 bg-overlay backdrop-blur-xs data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0";
const content =
  "fixed top-[50dvh] left-[50%] z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-6 overflow-y-auto rounded-xl bg-popover p-6 text-popover-foreground shadow-dialog outline-none duration-200 " +
  "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95";

export const Dialog = (props: React.ComponentProps<typeof D.Root>) => <D.Root data-slot="dialog" {...props} />;
export const DialogTrigger = (props: React.ComponentProps<typeof D.Trigger>) => <D.Trigger data-slot="dialog-trigger" {...props} />;
export const DialogClose = (props: React.ComponentProps<typeof D.Close>) => <D.Close data-slot="dialog-close" {...props} />;
export const DialogPortal = D.Portal;
export function DialogOverlay({ className, ...props }: React.ComponentProps<typeof D.Overlay>) {
  return <D.Overlay data-slot="dialog-overlay" className={cn(overlay, className)} {...props} />;
}
/** The card; `closable` (default) puts a ghost ✕ (32, 16 in from the top and the right) in its corner. */
export function DialogContent({ className, children, closable = true, ...props }: React.ComponentProps<typeof D.Content> & { closable?: boolean }) {
  return (
    <D.Portal>
      <DialogOverlay />
      <D.Content data-slot="dialog-content" data-raised="" className={cn(content, "sm:max-w-md", className)} {...props}>
        {children}
        {closable && (
          <D.Close data-slot="dialog-close" aria-label="Close" className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "absolute top-4 right-4")}>
            <XIcon />
          </D.Close>
        )}
      </D.Content>
    </D.Portal>
  );
}
export function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-header" className={cn("flex flex-col gap-2 text-left", className)} {...props} />;
}
export function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dialog-footer" className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />;
}
export function DialogTitle({ className, ...props }: React.ComponentProps<typeof D.Title>) {
  return <D.Title data-slot="dialog-title" className={cn("text-sm leading-none", className)} {...props} />;
}
export function DialogDescription({ className, ...props }: React.ComponentProps<typeof D.Description>) {
  return <D.Description data-slot="dialog-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

// ---- AlertDialog: a question answered by its buttons (cancel `outline` before the action); no ✕.

export const AlertDialog = (props: React.ComponentProps<typeof AD.Root>) => <AD.Root data-slot="alert-dialog" {...props} />;
export const AlertDialogTrigger = (props: React.ComponentProps<typeof AD.Trigger>) => <AD.Trigger data-slot="alert-dialog-trigger" {...props} />;
export function AlertDialogContent({ className, ...props }: React.ComponentProps<typeof AD.Content>) {
  return (
    <AD.Portal>
      <AD.Overlay data-slot="alert-dialog-overlay" className={overlay} />
      <AD.Content data-slot="alert-dialog-content" data-raised="" className={cn(content, "sm:max-w-lg", className)} {...props} />
    </AD.Portal>
  );
}
export function AlertDialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="alert-dialog-header" className={cn("flex flex-col gap-1.5 text-left", className)} {...props} />;
}
export function AlertDialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="alert-dialog-footer" className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />;
}
export function AlertDialogTitle({ className, ...props }: React.ComponentProps<typeof AD.Title>) {
  return <AD.Title data-slot="alert-dialog-title" className={cn("text-lg leading-none", className)} {...props} />;
}
export function AlertDialogDescription({ className, ...props }: React.ComponentProps<typeof AD.Description>) {
  return <AD.Description data-slot="alert-dialog-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
export function AlertDialogAction({ className, variant = "primary", ...props }: React.ComponentProps<typeof AD.Action> & { variant?: ButtonVariant }) {
  return <AD.Action className={cn(buttonVariants({ variant }), className)} {...props} />;
}
export function AlertDialogCancel({ className, ...props }: React.ComponentProps<typeof AD.Cancel>) {
  return <AD.Cancel className={cn(buttonVariants({ variant: "outline" }), className)} {...props} />;
}
