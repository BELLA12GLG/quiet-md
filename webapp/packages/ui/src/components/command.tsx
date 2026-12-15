// shadcn's Command (cmdk): a search field over a filtered list of menu rows — the command palette,
// a picker that searches (关联、移动到…). In a dialog it is the palette (`CommandDialog`: no ✕).
import * as React from "react";
import { Command as C } from "cmdk";
import { cn } from "../lib/utils";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "./dialog";
import { commandRow, separator, MenuShortcut } from "./menu-parts";
import SearchIcon from "../icons/shell/search";

export function Command({ className, ...props }: React.ComponentProps<typeof C>) {
  return <C data-slot="command" className={cn("flex h-full w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground", className)} {...props} />;
}
export function CommandDialog({ title = "Command palette", description = "Search for a command to run…", children, className, ...props }: Omit<React.ComponentProps<typeof Dialog>, "children"> & { title?: string; description?: string; className?: string; children?: React.ReactNode }) {
  return (
    <Dialog {...props}>
      <DialogContent closable={false} className={cn("overflow-hidden p-0 sm:max-w-lg", className)}>
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        <Command className="**:data-[slot=command-input-wrapper]:h-12 [&_[cmdk-group]]:px-1">{children}</Command>
      </DialogContent>
    </Dialog>
  );
}
export function CommandInput({ className, ...props }: React.ComponentProps<typeof C.Input>) {
  return (
    <div data-slot="command-input-wrapper" className="flex h-10 items-center gap-2 border-b-[0.5px] border-border px-3">
      <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
      <C.Input data-slot="command-input" className={cn("flex h-full w-full bg-transparent text-sm outline-hidden placeholder:text-placeholder disabled:cursor-not-allowed disabled:opacity-50", className)} {...props} />
    </div>
  );
}
export function CommandList({ className, ...props }: React.ComponentProps<typeof C.List>) {
  return <C.List data-slot="command-list" className={cn("max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto p-1", className)} {...props} />;
}
export function CommandEmpty(props: React.ComponentProps<typeof C.Empty>) {
  return <C.Empty data-slot="command-empty" className="py-6 text-center text-sm text-muted-foreground" {...props} />;
}
export function CommandGroup({ className, ...props }: React.ComponentProps<typeof C.Group>) {
  return <C.Group data-slot="command-group" className={cn("overflow-hidden text-foreground [&_[cmdk-group-heading]]:flex [&_[cmdk-group-heading]]:h-7 [&_[cmdk-group-heading]]:items-center [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground", className)} {...props} />;
}
export function CommandSeparator({ className, ...props }: React.ComponentProps<typeof C.Separator>) {
  return <C.Separator data-slot="command-separator" className={cn(separator, className)} {...props} />;
}
export function CommandItem({ className, ...props }: React.ComponentProps<typeof C.Item>) {
  return <C.Item data-slot="command-item" className={cn(commandRow, "data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground", className)} {...props} />;
}
export const CommandShortcut = MenuShortcut;
