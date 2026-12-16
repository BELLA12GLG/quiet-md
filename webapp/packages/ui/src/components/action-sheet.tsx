// A phone's action sheet (iOS's UIAlertController .actionSheet; the desktop's trash.rs `action_sheet`): a
// destructive question rises from the bottom, small and centred over its actions in one card, 取消 apart in
// its own below, both clear of the home indicator. Built on the Drawer (shadcn's, on Base UI), so it slides
// in, is swiped down or tapped beside to cancel, traps the focus and takes Esc as the Drawer does.
//
// Differences from the Drawer it is made of: no sheet edge to edge — the popup is see-through and the cards
// float 8 in from the screen's edges (`--drawer-inset` would move the whole sheet; padding keeps the swipe
// geometry as it is); the role is `alertdialog`, as a confirm's; no swipe handle (the cards are the target).
//
//   <ActionSheet open onOpenChange={…}>
//     <ActionSheetContent>
//       <ActionSheetGroup>
//         <ActionSheetHeader title="是否删除：X？" description="…" />
//         <ActionSheetItem destructive onClick={…}>删除</ActionSheetItem>
//       </ActionSheetGroup>
//       <ActionSheetCancel>取消</ActionSheetCancel>
//     </ActionSheetContent>
//   </ActionSheet>
import * as React from "react"
import { cn } from "../lib/utils"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "./drawer"

function ActionSheet(props: React.ComponentProps<typeof Drawer>) {
  return <Drawer data-slot="action-sheet" swipeDirection="down" {...props} />
}

function ActionSheetContent({ className, children, ...props }: React.ComponentProps<typeof DrawerContent>) {
  return (
    <DrawerContent
      role="alertdialog"
      data-slot="action-sheet-content"
      className={cn(
        "bg-transparent px-2 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] shadow-none after:hidden data-[swipe-direction=down]:rounded-none data-[swipe-direction=down]:border-t-0",
        className
      )}
      {...props}
    >
      <div className="flex flex-col gap-2">{children}</div>
    </DrawerContent>
  )
}

/** A card of the sheet: the question and its actions, hairlines between them. */
function ActionSheetGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="action-sheet-group"
      className={cn("flex flex-col divide-y divide-border overflow-hidden rounded-[calc(var(--radius)+2px)] bg-popover", className)}
      {...props}
    />
  )
}

/** The question: small, muted and centred, as iOS sets an action sheet's title and message. */
function ActionSheetHeader({ title, description, className, ...props }: Omit<React.ComponentProps<"div">, "title"> & { title: React.ReactNode; description?: React.ReactNode }) {
  return (
    <div data-slot="action-sheet-header" className={cn("flex flex-col items-center gap-1 px-4 py-3.5 text-center", className)} {...props}>
      <DrawerTitle className="text-[13px] leading-[18px] font-semibold text-muted-foreground">{title}</DrawerTitle>
      {description && <DrawerDescription className="text-[13px] leading-[18px] text-muted-foreground">{description}</DrawerDescription>}
    </div>
  )
}

/** One action: 56 high, 19 across as iOS's; `destructive` in red. */
function ActionSheetItem({ className, destructive, ...props }: React.ComponentProps<"button"> & { destructive?: boolean }) {
  return (
    <button
      type="button"
      data-slot="action-sheet-item"
      data-destructive={destructive ? "" : undefined}
      className={cn("h-14 w-full text-[19px] outline-none active:bg-accent disabled:opacity-50", destructive ? "text-destructive" : "text-foreground", className)}
      {...props}
    />
  )
}

/** 取消, in a card of its own under the others, in bold: it closes the sheet. */
function ActionSheetCancel({ className, ...props }: React.ComponentProps<typeof DrawerClose>) {
  return (
    <div className="overflow-hidden rounded-[calc(var(--radius)+2px)] bg-popover">
      <DrawerClose
        data-slot="action-sheet-cancel"
        className={cn("h-14 w-full text-[19px] font-semibold text-foreground outline-none active:bg-accent", className)}
        {...props}
      />
    </div>
  )
}

export { ActionSheet, ActionSheetContent, ActionSheetGroup, ActionSheetHeader, ActionSheetItem, ActionSheetCancel }
