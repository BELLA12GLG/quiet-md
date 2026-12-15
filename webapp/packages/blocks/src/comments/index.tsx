// 评论: the pane, the new-comment card, the format bar's button, and what the editor (L2) reads to
// draw commented words. No block of its own: comments ride on text marks and blocks' `comments`.
import type { BlockHost, Registry } from "../host";
import { commentMarkClass, getCommentState, setCommentState, startComment, startPageComment, useCommentState } from "./state";
import { CommentTool, commentShortcut } from "./button";
import { CommentsAside } from "./aside";
import { PageComments } from "./panel";

// 全文评论 at the page's end: open for a page draft (the 文档 menu's 全文评论) as comments.rs `page_open`
function PageEnd({ editor }: { editor: BlockHost }) { return <PageComments editor={editor} open={!!useCommentState(editor).draft?.page} /> }

export function register(r: Registry) {
  r.registerFormatTool?.(CommentTool);
  r.registerMarkClass?.((e: BlockHost, ids: string[]) => commentMarkClass(e, ids));
  r.registerKeyHandler?.((e: BlockHost, k: KeyboardEvent) => commentShortcut(e, k));
  r.registerAside?.(CommentsAside);
  r.registerPageEnd?.(PageEnd);
  // the 文档 menu's 全文评论 and 历史评论 (docmenu.rs: start_page_comment, toggle_history)
  r.registerCommand?.("pageComment", (e: BlockHost) => { startPageComment(e); e.focusComment?.(null) });
  r.registerCommand?.("commentHistory", (e: BlockHost) => setCommentState(e, { history: !getCommentState(e).history }));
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
