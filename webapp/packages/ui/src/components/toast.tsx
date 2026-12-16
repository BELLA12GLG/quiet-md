// Toasts (src/design/toast.rs): Sonner as shadcn ships it, drawn as the desktop draws it — 356 wide,
// padded 16, `rounded-2xl` (R+8), the popover's ring over a lighter drop (`shadow-toast`, level 2);
// a mark by tone (circle-check / octagon-x / info, in the text's colour), the title (line height 1.5),
// an optional description in `muted-foreground` (1.4), neither cut short, an optional action (a
// primary xs button) and cancel; the newest in front, three showing, the rest peeking out until the
// pointer spreads them. 4s, 6s with an action. Sonner's place: bottom-right, 24 in, swiped off to the
// right or down (Sonner's directions for that corner, 45 past); a phone's at the top. Coming and going,
// Sonner's 400ms slide and fade. Put one <Toaster /> in the app's root.
import * as React from "react";
import { Toaster as Sonner, toast as sonner, type ExternalToast } from "sonner";
import { cn } from "../lib/utils";
import { buttonVariants } from "./button";
import CircleCheck from "../icons/editor/circle-check";
import OctagonX from "../icons/editor/octagon-x";
import Info from "../icons/shell/info";

/** Touch screens (a phone) show toasts under the 52px header, as the desktop's touch build does; elsewhere bottom-right, 24 in (Sonner's default). */
function useTouch() {
  const q = typeof window === "undefined" ? null : window.matchMedia("(pointer: coarse)");
  const [touch, setTouch] = React.useState(!!q?.matches);
  React.useEffect(() => { if (!q) return; const f = () => setTouch(q.matches); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, [q]);
  return touch;
}
export function Toaster({ position, offset, ...props }: React.ComponentProps<typeof Sonner>) {
  const touch = useTouch();
  return (
    <Sonner position={position ?? (touch ? "top-center" : "bottom-right")} offset={offset ?? (touch ? 60 : 24)} mobileOffset={offset ?? (touch ? 60 : 24)} gap={14} visibleToasts={3} closeButton={false}
      icons={{ success: <CircleCheck className="size-4" />, error: <OctagonX className="size-4" />, info: <Info className="size-4" /> }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: "group flex w-[356px] items-center gap-1.5 rounded-2xl bg-popover p-4 text-[13px] text-popover-foreground shadow-toast",
          icon: "flex size-4 shrink-0 items-center",
          content: "flex min-w-0 flex-1 flex-col gap-0.5",
          title: "leading-[1.5]",
          description: "leading-[1.4] text-muted-foreground",
          actionButton: cn(buttonVariants({ variant: "primary", size: "xs" }), "ml-2 shrink-0 self-center"),
          cancelButton: cn(buttonVariants({ variant: "outline", size: "xs" }), "ml-2 shrink-0 self-center"),
          closeButton: "absolute -top-[7px] -left-[7px] flex size-5 items-center justify-center rounded-full bg-popover text-foreground shadow-toast [&_svg]:size-3",
        },
      }}
      style={{ "--width": "356px" } as React.CSSProperties} {...props} />
  );
}

export type ToastTone = "success" | "error" | "info";
export interface ToastOptions extends ExternalToast {
  /** A button on the right; clicking it also closes the toast. */
  action?: { label: React.ReactNode; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void };
  /** Stays until a button closes it (a downloaded update). */
  lasting?: boolean;
}
/** Shows a toast: `toast("已删除", { action: { label: "撤销", onClick } })`, `toast.error(…)`. The same text again moves the old one to the front instead of stacking. */
export function toast(title: React.ReactNode, opts: ToastOptions = {}, tone: ToastTone = "info") {
  const { lasting, ...rest } = opts;
  const id = rest.id ?? (typeof title === "string" ? `${tone}:${title}` : undefined);
  return sonner[tone](title, { duration: lasting ? Infinity : rest.action ? 6000 : 4000, ...rest, id });
}
toast.success = (title: React.ReactNode, opts?: ToastOptions) => toast(title, opts, "success");
toast.error = (title: React.ReactNode, opts?: ToastOptions) => toast(title, opts, "error");
toast.info = (title: React.ReactNode, opts?: ToastOptions) => toast(title, opts, "info");
toast.dismiss = sonner.dismiss;
