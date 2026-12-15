// 评论 in the format bar (划选加评论, 飞书's last button): a new comment on what is selected.
import type { BlockHost } from "../host";
import { tr } from "../host";
import { Button, Tooltip } from "../ui/index";
import { Icon } from "../ui/icon";
import { startComment } from "./state";

/** ⌘⌥M (Ctrl+Alt+M elsewhere): 评论 on the selection. `e.code`, as ⌥ changes the key's letter on a Mac. */
export const isCommentShortcut = (e: KeyboardEvent | React.KeyboardEvent) =>
  e.code === "KeyM" && e.altKey && !e.shiftKey && (navigator.platform.startsWith("Mac") ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);

/** The format bar's button. `onEmpty`: nothing selected (the editor says 先选中文字或块). `onStart`: a
 *  draft was started (the editor opens the pane, or the sheet on a phone). */
export function CommentButton({ editor, onStart, onEmpty, className }: { editor: BlockHost; onStart?(): void; onEmpty?(): void; className?: string }) {
  const mac = typeof navigator !== "undefined" && navigator.platform.startsWith("Mac");
  return <Tooltip label={`${tr(editor, "评论")} (${mac ? "⌘ + ⌥ + M" : "Ctrl + Alt + M"})`}>
    <Button size="icon" aria-label={tr(editor, "评论")} className={className}
      // the page's selection stays while the button is pressed
      onMouseDown={e => e.preventDefault()}
      onClick={() => (startComment(editor) ? onStart?.() : onEmpty?.())}><Icon name="editor/comment" size={16} /></Button>
  </Tooltip>;
}
