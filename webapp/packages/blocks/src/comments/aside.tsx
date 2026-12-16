// 评论's column in the editor (L2's `registerAside`): the pane at the page's right while the page has
// open threads or a new comment, the page making room for it (comments.rs `comment_column`); folded
// (>>), the 展开评论 tab instead; a narrow window shows the pane's sheet and takes no room.
import { useEffect, useRef, useState } from "react";
import type { BlockHost } from "../host";
import { COLUMN, CommentsPanel, HistoryFloat, UnfoldTab, useNarrow, useOpenCount } from "./panel";
import { commentAt, getCommentState, paneThreads, readComments, setCommentState } from "./state";
import { tr } from "../host";

export function CommentsAside({ editor, tops, setRoom }: { editor: BlockHost; tops: Map<string, number>; setRoom(px: number): void }) {
  const count = useOpenCount(editor);
  const narrow = useNarrow();
  // 评论栏 需要时打开 (comments.rs on_demand): the page opens with the pane folded and no marks in its
  // margin; picking commented words or writing a comment opens it (select_thread, open_draft)
  const demand = editor.doc?.commentPane === "demand";
  const [folded, setFolded] = useState(demand);
  const active = getCommentState(editor).active;
  useEffect(() => { if (active) setFolded(false) }, [active]);
  const column = count > 0 && !narrow && !folded;
  useEffect(() => { setRoom(column ? COLUMN : 0) }, [column, setRoom]);
  // a new comment unfolds the pane (飞书)
  const drafting = !!getCommentState(editor).draft;
  useEffect(() => { if (drafting) setFolded(false) }, [drafting]);
  // #633 (comments.rs sync_anchors): an open thread whose words an edit took away stays (所有评论 marks
  // it 原文已删除) and a toast says so, with 撤销
  const { threads, anchors } = readComments(editor);
  const seen = useRef<{ session: unknown; ids: Set<string> } | null>(null);
  useEffect(() => {
    const ids = new Set(paneThreads(threads, anchors).map(t => t.id));
    const was = seen.current;
    seen.current = { session: editor.session, ids };
    if (!was || was.session !== editor.session) return;
    const open = new Set(threads.filter(t => !t.solved && !t.whole).map(t => t.id));
    if ([...was.ids].some(id => open.has(id) && !ids.has(id)))
      editor.toast?.(tr(editor, "评论的原文已删除"), "info", { label: tr(editor, "撤销"), run: () => editor.exec({ op: "undo" }) }, tr(editor, "评论仍保留，在文件夹「…」菜单的「查看评论」里。"));
  }, [threads, anchors, editor]);
  // a phone has no column listing them: a tap in commented words opens its thread in the sheet, one
  // beside them lets it go (飞书; the demo's onClickPage); a folded pane opens on its thread (select_thread)
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const page = mark.current?.closest(".q-aside")?.parentElement;
    if ((!narrow && !folded) || !page) return;
    const tap = (e: MouseEvent) => {
      if (getSelection()?.isCollapsed === false || (e.target as HTMLElement).closest(".q-aside")) return;
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-comments]");
      const id = el ? commentAt(editor, el.dataset.comments!.split(" ")) : null;
      if (getCommentState(editor).active !== id) setCommentState(editor, { active: id });
    };
    page.addEventListener("click", tap);
    return () => page.removeEventListener("click", tap);
  }, [narrow, folded, editor]);
  const marker = <>
    <span ref={mark} hidden />
    {(!column) && <HistoryFloat editor={editor} />}
  </>;
  if (!count && !narrow) return marker;
  if (folded && !narrow) return <>{marker}<div className="qb-comments-aside-tab"><UnfoldTab editor={editor} onClick={() => setFolded(false)} /></div></>;
  return <>{marker}<CommentsPanel editor={editor} top={tops} onFold={() => { setFolded(true); setCommentState(editor, { active: null }) }} /></>;
}
