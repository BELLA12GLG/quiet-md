// 评论: the pane, the new-comment card, the format bar's button, and what the editor (L2) reads to
// draw commented words. No block of its own: comments ride on text marks and blocks' `comments`.
import type { BlockHost, Registry } from "../host";
import { commentMarkClass, startComment } from "./state";
import { CommentTool, commentShortcut } from "./button";
import { CommentsAside } from "./aside";

export function register(r: Registry) {
  r.registerFormatTool?.(CommentTool);
  r.registerMarkClass?.((e: BlockHost, ids: string[]) => commentMarkClass(e, ids));
  r.registerKeyHandler?.((e: BlockHost, k: KeyboardEvent) => commentShortcut(e, k));
  r.registerAside?.(CommentsAside);
  r.registerCommenter?.((e: BlockHost, at: { blocks?: number[] }) => {
    const ok = startComment(e, at.blocks ? { extra: { blocks: at.blocks } } : undefined);
    if (ok) e.focusComment?.(null);
    return ok;
  });
}
export { CommentsAside } from "./aside";
export { CommentsPanel, CommentHistory, PageComments, UnfoldTab, useOpenCount, COLUMN, COLUMN_MIN_PANE } from "./panel";
export { CommentButton, CommentTool, commentShortcut, isCommentShortcut } from "./button";
export { useCommentState, getCommentState, setCommentState, setActiveComment, commentsChanged, commentMarkClass, commentAt, liveComments, draftRange, startComment, startPageComment, readComments } from "./state";
