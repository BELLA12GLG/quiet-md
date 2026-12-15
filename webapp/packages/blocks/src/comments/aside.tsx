// 评论's column in the editor (L2's `registerAside`): the pane at the page's right while the page has
// open threads or a new comment, the page making room for it (comments.rs `comment_column`); folded
// (>>), the 展开评论 tab instead; a narrow window shows the pane's sheet and takes no room.
import { useEffect, useState } from "react";
import type { BlockHost } from "../host";
import { COLUMN, CommentsPanel, UnfoldTab, useNarrow, useOpenCount } from "./panel";
import { getCommentState, setCommentState } from "./state";

export function CommentsAside({ editor, tops, setRoom }: { editor: BlockHost; tops: Map<string, number>; setRoom(px: number): void }) {
  const count = useOpenCount(editor);
  const narrow = useNarrow();
  const [folded, setFolded] = useState(false);
  const column = count > 0 && !narrow && !folded;
  useEffect(() => { setRoom(column ? COLUMN : 0) }, [column, setRoom]);
  // a new comment unfolds the pane (飞书)
  const drafting = !!getCommentState(editor).draft;
  useEffect(() => { if (drafting) setFolded(false) }, [drafting]);
  if (!count && !narrow) return null;
  if (folded && !narrow) return <div className="qb-comments-aside-tab"><UnfoldTab editor={editor} onClick={() => setFolded(false)} /></div>;
  return <CommentsPanel editor={editor} top={tops} onFold={() => { setFolded(true); setCommentState(editor, { active: null }) }} />;
}
