// 评论: the pane, the new-comment card, the format bar's button, and what the editor (L2) reads to
// draw commented words. No block of its own: comments ride on text marks and blocks' `comments`.
import type { Registry } from "../host";

export function register(_r: Registry) {}
export { CommentsPanel, CommentHistory, PageComments, UnfoldTab, useOpenCount, COLUMN, COLUMN_MIN_PANE } from "./panel";
export { CommentButton, isCommentShortcut } from "./button";
export { useCommentState, getCommentState, setCommentState, setActiveComment, commentsChanged, commentMarkClass, commentAt, liveComments, draftRange, startComment, startPageComment, readComments } from "./state";
