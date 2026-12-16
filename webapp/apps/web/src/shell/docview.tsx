// A page in a pane: its header (the path, 新建, 搜索, "…" with docmenu.rs's rows) over the editor (L2's
// `<Editor>`, handed in by the app as `Editor`); without one, the page read-only. The session is the
// Docs' (one per page), so two panes on one page edit as one and each redraws on the other's change.
import { useCallback, useEffect, useState } from "react";
import type { EditorCommands } from "@quiet/editor";
import type { Change } from "@quiet/core";
import { t, useT } from "@quiet/ui/i18n";
import { Spinner, cn } from "@quiet/ui";
import type { Path } from "@quiet/backend";
import { useCtx } from "./ctx";
import { SHORTCUTS, keysOf, type Action } from "./keys";

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
import { useShell } from "./store";
import { Act, ActMenu, TopBar, crumbsFor } from "./topbar";
import { createRows, type MenuRow } from "./menus";
import { boardImage, boardScene } from "./transfer";
import { askDelete, askRefs, canSaveTemplate, copyLink, copyMarkdown, download, duplicate, make, pin, saveTemplate, switchReading, takesChildren } from "./actions";
import type { OpenDoc } from "./docs";
import { ThumbBlockView } from "./readonly";
import { isDarkNow } from "./theme";

export function DocView({ path, block, hit, paneFirst, paneId }: { path: Path; block?: string; hit?: string; paneFirst: boolean; paneId: string }) {
  const c = useCtx();
  const kind = c.store.entry(path)?.kind;
  if (c.FileView && (kind === "board" || kind === "table")) return <FileView path={path} kind={kind} paneFirst={paneFirst} />;
  return <PageView path={path} block={block} hit={hit} paneFirst={paneFirst} paneId={paneId} />;
}

/** A board or 数据库 file: the same header (path, 新建, 搜索, "…"), the file's own view filling the rest. */
function FileView({ path, kind, paneFirst }: { path: Path; kind: "board" | "table"; paneFirst: boolean }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const e = s.entry(path);
  const View = c.FileView!;
  const rows: MenuRow[] = [
    { label: t("移动到", "Move To"), icon: "folder-input", run: () => c.ui.moveTo([path]) },
    { label: e?.pinned ? t("从“置顶”移除", "Remove from Pinned") : t("添加到“置顶”", "Add to Pinned"), icon: e?.pinned ? "pin-off" : "pin", run: () => void pin(c, path, !e?.pinned) },
    "sep",
    // docmenu.rs 59-61: 创建副本 · 存为模板 | 导出 › (a 画板) | 文档信息 (a 画板) · 版本历史 | 删除; the web's 复制链接
    // and 下载 with them
    { label: t("创建副本", "Duplicate"), icon: "copy", run: () => void duplicate(c, path) },
    ...(canSaveTemplate(c, path) ? [{ label: t("存为模板", "Save as Template"), icon: "template", testid: "dm-template", run: () => void saveTemplate(c, path) }] : []),
    { label: t("复制链接", "Copy Link"), icon: "link", run: () => void copyLink(c, { t: "doc", path }) },
    "sep",
    ...(kind === "board" ? [{ label: t("导出", "Export"), icon: "export", sub: [
      { label: "PNG / SVG…", run: () => boardImage(path) },
      { label: "Excalidraw", run: () => boardScene(c, path) },
      { label: t("下载", "Download"), run: () => void download(c, path) },
    ] }] : [{ label: t("下载", "Download"), icon: "export", run: () => void download(c, path) }]),
    "sep",
    ...(kind === "board" ? [{ label: t("文档信息", "Document Info"), icon: "doc-info", testid: "dm-info", run: () => c.ui.info(path) }] : []),
    { label: t("版本历史", "Version History"), icon: "history", testid: "dm-history", run: () => c.ui.history(path) },
    "sep",
    { label: t("删除", "Delete"), icon: "bin", destructive: true, run: () => askDelete(c, [path]) },
  ];
  const actions = <>
    <ActMenu icon="plus" label={t("新建", "New")} rows={createRows(c, e?.parent ?? s.root(path)?.path ?? path, { newTab: !c.ui.narrow })} testid="doc-new" />
    <Act icon="search" label={t("搜索", "Search")} shortcut="⌘ J" onClick={() => c.ui.search(true)} testid="open-search" />
    <ActMenu icon="ellipsis" label={t("更多", "More")} rows={rows} testid="doc-more" width="lg" />
  </>;
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="file-view" data-kind={kind} data-path={path}>
      <TopBar crumbs={crumbsFor(c, path)} actions={actions} paneFirst={paneFirst} />
      {/* isolate: the view's own layers (Excalidraw's at z 100) stay under the shell's drawer and dialogs */}
      <div className="relative isolate min-h-0 flex-1">{e ? <View key={path} path={path} kind={kind} dark={isDarkNow()} /> : null}</div>
    </div>
  );
}

function PageView({ path, block, hit, paneFirst, paneId }: { path: Path; block?: string; hit?: string; paneFirst: boolean; paneId: string }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const e = s.entry(path);
  const [held, setDoc] = useState<OpenDoc | null>(c.docs.get(path));
  // only this page's session: the last page's, still held while this one loads (⌥N, a link), would
  // take the keys under this page's path and be saved into its file (SB-008)
  const doc = held?.path === path ? held : c.docs.get(path);
  const [err, setErr] = useState<string | null>(null);
  const [rev, setRev] = useState(0);
  useEffect(() => {
    let live = true;
    setErr(null);
    c.docs.retain(path);
    c.docs.open(path, e?.title ?? "").then((d) => { if (live) { setDoc(d); setRev(d.rev); } }, (x) => {
      if (!live) return;
      // a page the library doesn't have (gone, or a browser that kept nothing over a reload): its tab goes
      // to the folder page, no path in an error (store.gone)
      if (!c.store.entry(path)) return c.store.gone([path]);
      setErr(String((x as Error).message ?? x));
    });
    // another pane's edits reach the editor as Changes (`remote` below); a page changed from outside redraws afresh
    const off = c.docs.onEdit((p, from, ch) => { if (p === path && from !== paneId && !ch) setRev((r) => r + 1); });
    return () => { live = false; off(); c.docs.release(path); };
    // c.docs, not c: the context is made afresh on every store change (a title typed changes it each key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.docs, path, paneId]);
  const edited = useCallback((ch: Change) => c.docs.edited(path, ch, paneId), [c.docs, path, paneId]);
  // the same page in another pane: each Change it made to the shared session, for this editor to redraw (Editor.remote)
  const remote = useCallback((apply: (ch: Change) => void) => c.docs.onEdit((p, from, ch) => { if (p === path && from !== paneId && ch) apply(ch); }), [c.docs, path, paneId]);
  // a phone's 目录: a drawer from the top bar's button, which shows while the page has headings
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [hasOutline, setHasOutline] = useState(false);
  const [cmds, onCommands] = useState<EditorCommands | null>(null);
  // the route's ?block= (反向引用's line, a search hit, an image in 图片和附件): there once the editor is up
  useEffect(() => { if (cmds && block) cmds.reveal(/^\d+$/.test(block) ? Number(block) : block); }, [cmds, block]);
  // the route's ?hit= (a 搜索 hit in the text): the editor finds and selects it (DocSession.bodyHit), where it can
  useEffect(() => {
    if (!cmds || !hit) return;
    const go = (cmds as { revealHit?(a: { term: string; line: string; nth: number }): void }).revealHit;
    try { go?.(JSON.parse(hit)); } catch { /* not an anchor */ }
  }, [cmds, hit]);
  useEffect(() => { setOutlineOpen(false); }, [path]);
  // 页面设置's width is this window's (docmenu.rs set_page_width), else 设置 › 默认页宽
  const width = s.view.width ?? s.prefs.pageWidth;
  const reading = s.reading(path);
  const keyOf = (id: Action) => { const sc = SHORTCUTS().flatMap((g) => g.rows).find((r) => r.id === id); return sc ? keysOf(s.prefs, sc).join(" ") : undefined; };
  const rows: MenuRow[] = [
    // 页面设置 ›: the width for this window, 全文首行缩进 (the editor's)
    { label: t("页面设置", "Page Setup"), icon: "page-width", subWidth: "auto", testid: "dm-page-setup", sub: [
      { node: <WidthCards width={width} pick={(w) => s.setView((v) => { v.width = w; })} /> },
      ...(cmds?.indentAll ? ["sep" as const, { label: t("全文首行缩进", "Indent All Paragraphs"), icon: "indent-increase", run: () => cmds.indentAll!() }] : []),
    ] },
    // 视图 › (docmenu.rs sub_items, a document's): 阅读模式, 打字机模式, 段落聚焦, 专注模式; 显示引用列表, 标记阅读位置
    { label: t("视图", "View"), icon: "eye", sub: [
      { label: t("阅读模式", "Reading Mode"), icon: "eye-open", checked: reading, shortcut: keyOf("read"), run: () => switchReading(c, path, !reading), testid: "dm-read" },
      { label: t("打字机模式", "Typewriter Mode"), icon: "valign-middle", checked: s.prefs.typewriter, shortcut: mac ? "⌘ ⌃ T" : "Alt Shift T", run: () => s.setPrefs((p) => { p.typewriter = !p.typewriter; }), testid: "dm-typewriter" },
      { label: t("段落聚焦", "Paragraph Focus"), icon: "pen-line", checked: s.prefs.paraFocus, shortcut: mac ? "⌘ ⇧ F" : "Ctrl Shift F", run: () => s.setPrefs((p) => { p.paraFocus = !p.paraFocus; }), testid: "dm-paragraph-focus" },
      ...(!c.ui.narrow ? [{ label: s.view.focus ? t("退出专注模式", "Exit Focus Mode") : t("进入专注模式", "Enter Focus Mode"), icon: "expand", shortcut: keyOf("focus"), run: () => s.setView((v) => { v.focus = !v.focus; }), testid: "dm-focus-toggle" }] : []),
      ...(c.backend.setRefsHidden || cmds?.markPlace ? ["sep" as const] : []),
      ...(c.backend.setRefsHidden ? [{ label: t("显示引用列表", "Show References"), icon: "list", checked: !e?.refsHidden, run: () => askRefs(c, path, !!e?.refsHidden), testid: "dm-refs" }] : []),
      ...(cmds?.markPlace ? [{ label: t("标记阅读位置", "Mark Place"), icon: "pin", run: () => cmds.markPlace!(), testid: "dm-mark" }] : []),
    ] },
    // 查找和替换 (docmenu.rs Find, after 页面设置 / 视图): the page's own box, as ⌘⇧H
    ...(cmds ? [{ label: t("查找和替换", "Find and Replace"), icon: "text-search", shortcut: "⌘ ⇧ H", run: () => cmds.find(true) }] : []),
    "sep",
    { label: t("移动到", "Move To"), icon: "folder-input", run: () => c.ui.moveTo([path]) },
    { label: e?.pinned ? t("从“置顶”移除", "Remove from Pinned") : t("添加到“置顶”", "Add to Pinned"), icon: e?.pinned ? "pin-off" : "pin", run: () => void pin(c, path, !e?.pinned) },
    // docmenu.rs: 新建子文档 under a page that takes one (`takes_children`), not a Markdown file
    ...(takesChildren(c, path) ? [{ label: t("新建子文档", "New child page"), icon: "plus", run: () => void make(c, "doc", path) }] : []),
    "sep",
    // no 在新窗口中打开: docmenu.rs leaves it out on the web and a phone (one window)
    { label: t("创建副本", "Duplicate"), icon: "copy", run: () => void duplicate(c, path) },
    { label: t("存为模板", "Save as Template"), icon: "template", run: () => void saveTemplate(c, path) },
    "sep",
    // 复制 › as docmenu.rs's (复制为 Markdown; no file paths on the web), and the web's own link
    { label: t("复制", "Copy"), icon: "copy", sub: [
      { label: t("复制为 Markdown", "Copy as Markdown"), icon: "doc-md", shortcut: "⌘ ⇧ C", run: () => void copyMarkdown(c, path) },
      { label: t("复制链接", "Copy Link"), icon: "link", run: () => void copyLink(c, { t: "doc", path }) },
    ] },
    // 导出 › as docmenu.rs's (no PDF: printing.rs needs the app's WebKit), and the web's own 下载
    { label: t("导出", "Export"), icon: "export", sub: [
      { label: "Markdown", run: () => c.ui.exportMd(path) },
      { label: t("下载", "Download"), run: () => void download(c, path) },
      "sep",
      { label: t("打印", "Print"), run: () => window.print() },
    ] },
    "sep",
    { label: t("文档信息", "Document Info"), icon: "info", run: () => c.ui.info(path) },
    { label: t("版本历史", "Version history"), icon: "history", run: () => c.ui.history(path) },
    // 全文评论 and 历史评论 (docmenu.rs: the editor's start_page_comment / toggle_history); until the editor
    // gives its commands, 历史评论 is the top-level folder's page of them
    ...(cmds ? [{ label: t("全文评论", "Comment on page"), icon: "comment", run: () => cmds.pageComment() }] : []),
    { label: t("历史评论", "Comment history"), icon: "comment", run: () => cmds ? cmds.commentHistory() : s.open({ t: "comments", root: s.root(path)?.path ?? path }) },
    "sep",
    { label: t("删除", "Delete"), icon: "bin", destructive: true, run: () => askDelete(c, [path]) },
    // in no other menu: here, with its key (docmenu.rs Item::Shortcuts)
    // (not on a phone: no keyboard, no room for the drawer)
    ...(!c.ui.narrow ? ["sep" as const, { label: t("快捷键", "Shortcuts"), icon: "keyboard", shortcut: keyOf("shortcuts"), run: () => c.ui.shortcuts(true), testid: "dm-shortcuts" }] : []),
  ];
  const actions = <>
    {c.ui.narrow && hasOutline && <Act icon="catalogue-list" label={t("目录", "Outline")} onClick={() => setOutlineOpen((o) => !o)} selected={outlineOpen} testid="open-outline" />}
    <ActMenu icon="plus" label={t("新建", "New")} rows={createRows(c, e?.parent ?? s.root(path)?.path ?? path, { newTab: !c.ui.narrow })} testid="doc-new" />
    <Act icon="search" label={t("搜索", "Search")} shortcut="⌘ J" onClick={() => c.ui.search(true)} testid="open-search" />
    <ActMenu icon="ellipsis" label={t("更多", "More")} rows={rows} testid="doc-more" width="lg" />
  </>;
  const dark = isDarkNow();
  const Editor = c.Editor;
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="doc-view" data-path={path}>
      <TopBar crumbs={crumbsFor(c, path)} actions={actions} paneFirst={paneFirst} />
      <div className={cn("q-scroll relative min-h-0 flex-1 overflow-y-auto", `q-width-${width}`, reading && "q-reading")} data-testid="doc-scroll">
        {err ? <div className="p-10 text-[14px] text-[var(--q-text-caption)]">{t("无法打开这篇文档", "Couldn't open this document")}: {err}</div>
          : !doc ? <div className="flex h-40 items-center justify-center"><Spinner /></div>
          : Editor ? <Editor key={`${path}:${doc.rev}`} session={doc.session} path={path} dark={dark} look={s.prefs.docLook} rev={rev} onChange={edited} remote={remote}
              outlineOpen={outlineOpen} onOutlineOpen={setOutlineOpen} onOutlineAvailable={setHasOutline} onCommands={onCommands} />
          : <ThumbBlockView session={doc.session} path={path} />}
      </div>
    </div>
  );
}

/** 页面设置's top (docmenu.rs width_panel): 为当前窗口选择合适页宽 over three cards, 标准 / 较宽 / 全宽 (标准,
 *  not 默认: 设置 › 默认页宽 may be another), each a page with its lines as wide as the width; the picked one
 *  wears the focus ring; ← → pick the one before or after, as a radio group's arrows. */
function WidthCards({ width, pick }: { width: "standard" | "wide" | "full"; pick(w: "standard" | "wide" | "full"): void }) {
  const order = ["standard", "wide", "full"] as const;
  const label = { standard: t("标准", "Standard"), wide: t("较宽", "Wide"), full: t("全宽", "Full Width") };
  const line = { standard: 20, wide: 28, full: 38 };
  return (
    <div className="flex min-w-[238px] flex-col gap-3 p-4" data-testid="pw-panel">
      <div className="text-xs leading-[18px] whitespace-nowrap text-muted-foreground">{t("为当前窗口选择合适页宽", "Pick the page width for this window")}</div>
      <div role="radiogroup" aria-label={t("页宽", "Page width")} className="grid auto-cols-fr grid-flow-col gap-3"
        onKeyDown={(e) => {
          const at = order.indexOf(width), to = e.key === "ArrowLeft" || e.key === "ArrowUp" ? at - 1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? at + 1 : null;
          if (to === null) return;
          e.preventDefault(); e.stopPropagation();
          const w = order[Math.max(0, Math.min(order.length - 1, to))]!;
          pick(w);
          (e.currentTarget.querySelector(`[data-width=${w}]`) as HTMLElement | null)?.focus();
        }}>
        {order.map((w) => {
          const on = w === width;
          return (
            <button key={w} role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-width={w} data-testid={`pw-${w}`} onClick={() => pick(w)}
              className={cn("flex h-[66px] min-w-16 flex-col items-center rounded-md border bg-popover px-2 pt-1 outline-none",
                on ? "border-ring ring-[3px] ring-ring/50" : "border-border hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50")}>
              <span className="flex h-7 w-[46px] flex-col items-center gap-0.5 rounded-[2px] bg-muted pt-[7px]">
                {[0, 1, 2, 3].map((i) => <span key={i} className={cn("h-0.5 flex-none", on ? "bg-foreground" : "bg-muted-foreground")} style={{ width: line[w] }} />)}
              </span>
              <span className={cn("mt-1.5 text-xs leading-[18px] whitespace-nowrap", on ? "text-foreground" : "text-muted-foreground")}>{label[w]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
