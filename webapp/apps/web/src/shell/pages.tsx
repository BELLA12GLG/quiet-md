// The pages beside the folders and documents: 回收站 (trash.rs: 标题 / 位置 / 剩余时间, 恢复 and 彻底删除,
// 清空回收站), 评论 (comments_page.rs: every thread of a top-level folder, 未解决 / 已解决 / 全部), 资源
// (assets_page.rs: the pictures and files its pages hold) and 模板 (templates.rs: the 模板 folder).
import { useEffect, useMemo, useState } from "react";
import { Avatar, Button, ContextMenu, ContextMenuTrigger, DropdownMenu, DropdownMenuTrigger, Segmented, Spinner, cn, toast } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import type { Path } from "@quiet/backend";
import type { Thread } from "@quiet/blocks";
import { useCtx, type ShellCtx } from "./ctx";
import { useShell } from "./store";
import { Act, TopBar } from "./topbar";
import { Glyph } from "./glyph";
import { MenuRows, type MenuRow } from "./menus";
import { KIND_GLYPH, askNewFolder, templatesFolder, templatesOf, fromTemplate } from "./actions";
import type { Trashed, ShellEntry } from "./backend";
import { assets } from "./text";
import { when } from "./search";
import emptyTrashL from "../../../../../assets/illus/empty-trash.svg";
import emptyPicturesL from "../../../../../assets/illus/empty-pictures.svg";
import emptyListL from "../../../../../assets/illus/empty-list.svg";
import emptyTrashD from "../../../../../assets/illus/dark/empty-trash.svg";
import emptyPicturesD from "../../../../../assets/illus/dark/empty-pictures.svg";
import emptyListD from "../../../../../assets/illus/dark/empty-list.svg";
import { isDarkNow } from "./theme";
const ART = { trash: [emptyTrashL, emptyTrashD], pictures: [emptyPicturesL, emptyPicturesD], list: [emptyListL, emptyListD] } as const;
const emptyTrash = "trash", emptyPictures = "pictures", emptyList = "list";

const TRASH_DAYS = 30;

function Page({ title, actions, paneFirst, children, testid }: { title: string; actions?: React.ReactNode; paneFirst: boolean; children: React.ReactNode; testid: string }) {
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={testid}>
      <TopBar crumbs={[{ label: title }]} actions={actions} paneFirst={paneFirst} heading />
      <div className="q-scroll min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}

function Empty({ art, text }: { art: keyof typeof ART; text: string }) {
  return <div className="flex h-[calc(100%-48px)] min-h-[300px] flex-col items-center justify-center gap-3 pb-12 text-[13px] text-[var(--q-text-caption)]"><img src={ART[art][isDarkNow() ? 1 : 0]} alt="" className="w-[120px]" />{text}</div>;
}

// ---- no top-level folder open

/** The main area with no top-level folder (local_folders.rs `empty_main`): centred, what a note is and
 *  新建文件夹…, its name asked first. */
export function StartPage({ paneFirst }: { paneFirst: boolean }) {
  useT();
  const c = useCtx();
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="start-page">
      <TopBar crumbs={[]} actions={null} paneFirst={paneFirst} />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 pb-16">
        <img src={ART.list[isDarkNow() ? 1 : 0]} alt="" className="size-[120px]" />
        <div className="mt-4 text-center text-[13px] leading-5 text-[var(--q-text-caption)]">{t("还没有打开任何文件夹。笔记就是文件夹里的文件。", "No folder is open yet. Your notes are the files in a folder.")}</div>
        {c.backend.newRoot && <div className="mt-5 flex gap-2"><Button data-testid="empty-main-open" onClick={() => askNewFolder(c)}>{t("新建文件夹…", "New Folder…")}</Button></div>}
      </div>
    </div>
  );
}

// ---- 回收站

export function TrashPage({ root, paneFirst }: { root: Path; paneFirst: boolean }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const [list, setList] = useState<Trashed[] | null>(null);
  const [rev, setRev] = useState(0);
  const roots = s.roots;
  useEffect(() => {
    let live = true;
    const all = roots.map((r) => c.backend.listTrash?.(r.path).catch(() => []) ?? Promise.resolve([]));
    void Promise.all(all).then((x) => live && setList(x.flat().sort((a, b) => b.deleted - a.deleted)));
    return () => { live = false; };
  }, [c, roots, rev]);
  const left = (d: number) => { const sec = Math.max(0, d / 1000 + TRASH_DAYS * 86400 - Date.now() / 1000); return sec < 86400 ? t("即将彻底删除", "Deleted soon") : t("{0} 天", "{0} days", [Math.ceil(sec / 86400)]); };
  const where = (x: Trashed) => { const p = x.parent && s.entry(x.parent); return p ? p.title : s.root(x.path)?.name ?? t("我的文档", "My Documents"); };
  // 恢复 asks first (trash.rs Confirm::Restore); a page whose folder is gone comes back at the top, and the toast says so
  const restore = (x: Trashed) => c.ui.confirm({
    title: t("确认恢复？", "Restore?"), body: t("确认后将恢复至原位置", "It goes back where it was."), action: t("恢复", "Restore"),
    run: async () => {
      const moved = await c.backend.restore?.(x.path);
      await s.refresh(); setRev((r) => r + 1);
      toast(t("恢复成功", "Restored"), moved ? { description: t("原位置已删除的文档放在了“我的文档”", "Pages whose folder is gone are in My documents") } : {}, "success");
    },
  });
  // trash.rs Confirm::Purge (a row's 彻底删除) and Confirm::EmptyTrash (清空回收站), as the desktop's words:
  // which one by where it was asked, not by how many it takes (one page left is still 清空)
  const purge = (xs: Trashed[], all: boolean) => c.ui.confirm({
    title: all ? t("确认清空回收站？", "Empty the Trash?") : t("确认彻底删除？", "Delete permanently?"),
    body: all ? t("回收站中的 {0} 项将被彻底删除，无法恢复", "The {0} item(s) in the Trash will be deleted permanently. This cannot be undone.", [xs.length])
      : t("彻底删除后，该页面及其子页面将无法恢复", "Once deleted, the page and its subpages can't be recovered"),
    action: all ? t("清空", "Empty") : t("删除", "Delete"), destructive: true,
    run: async () => { for (const x of xs) await c.backend.purge?.(x.path); setRev((r) => r + 1); toast(all ? t("已清空回收站", "Trash emptied") : t("已彻底删除", "Deleted"), {}, "success"); },
  });
  const rowMenu = (x: Trashed): MenuRow[] => [
    { label: t("恢复", "Restore"), icon: "restore", run: () => void restore(x) },
    { label: t("彻底删除", "Delete Permanently"), icon: "bin", destructive: true, run: () => purge([x], false) },
  ];
  const actions = <>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="mr-1 text-[14px]" />}>{t("{0} 天后自动删除", "Delete after {0} days", [TRASH_DAYS])}<Glyph name="chevron-down" size={14} /></DropdownMenuTrigger>
      <MenuRows kind="dropdown" align="end" rows={[{ label: t("{0} 天后", "After {0} days", [TRASH_DAYS]), checked: true, run: () => {} }, { label: t("在网页版里由文件夹所在的设备决定", "Set by the folder's own device"), disabled: true }]} />
    </DropdownMenu>
    {/* trash.rs: 自动删除, then 清空回收站, then 搜索 (the global one: the trash has no search of its own) */}
    {list && list.length > 0 && <Button variant="ghost" size="sm" className="mr-1" onClick={() => purge(list, true)} data-testid="trash-empty"><Glyph name="bin" size={16} />{t("清空回收站", "Empty Trash")}</Button>}
    <Act icon="search" label={t("搜索", "Search")} shortcut="⌘ J" onClick={() => c.ui.search(true)} />
  </>;
  return (
    <Page title={t("回收站", "Trash")} actions={actions} paneFirst={paneFirst} testid="trash-page">
      {!list ? <div className="flex h-40 items-center justify-center"><Spinner /></div> : list.length === 0 ? <Empty art={emptyTrash} text={t("回收站暂无内容", "The trash is empty")} /> : (
        <div className="px-6 pt-2 pb-10">
          <div className="text-[12px] leading-5 text-[var(--q-text-caption)]">{t("删除的内容在回收站里保留 {0} 天，之后自动彻底删除。", "Deleted items stay here for {0} days, then go for good.", [TRASH_DAYS])}</div>
          <div className="mt-3 flex h-9 items-center border-b-[0.5px] border-[var(--q-line-sheet)] px-3 text-[12px] text-[var(--q-text-caption)]">
            <span className="flex-1">{t("标题", "Title")}</span>{!c.ui.narrow && <span className="w-[168px]">{t("位置", "Location")}</span>}<span className="w-[120px] sm:w-[168px]">{t("剩余时间", "Time Left")}</span><span className="w-8" />
          </div>
          {list.map((x) => (
            <ContextMenu key={x.path}>
              <ContextMenuTrigger render={<div className="group flex h-11 items-center rounded-[9px] px-3 text-[13px] hover:bg-[var(--q-sidebar-hover)]" data-testid="trash-row" />}>
                  <span className="mr-2.5 flex size-5 flex-none items-center justify-center">{x.icon ? <span className="text-[16px]">{x.icon}</span> : <Glyph name="doc" size={16} className="text-[var(--q-icon)]" />}</span>
                  <span className="min-w-0 flex-1 truncate text-[var(--q-text)]">{x.title || t("未命名", "Untitled")}</span>
                  {!c.ui.narrow && <span className="w-[168px] truncate text-[var(--q-text-caption)]">{where(x)}</span>}
                  <span className="w-[120px] text-[var(--q-text-caption)] sm:w-[168px]">{left(x.deleted)}</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" aria-label={t("更多", "More")} className="opacity-0 group-hover:opacity-100 data-popup-open:opacity-100" />}><Glyph name="ellipsis" size={16} /></DropdownMenuTrigger>
                    <MenuRows kind="dropdown" rows={rowMenu(x)} align="end" />
                  </DropdownMenu>
                </ContextMenuTrigger>
              <MenuRows kind="context" rows={rowMenu(x)} />
            </ContextMenu>
          ))}
        </div>
      )}
    </Page>
  );
}

// ---- reading every page of a top-level folder (评论, 资源)

function useEachPage<T>(c: ShellCtx, root: Path, read: (s: import("@quiet/core").DocSession, e: ShellEntry) => T[], deps: unknown[]): (T & { e: ShellEntry })[] | null {
  const [out, setOut] = useState<(T & { e: ShellEntry })[] | null>(null);
  useEffect(() => {
    let live = true;
    setOut(null);
    const pages = (c.store.entries.get(root) ?? []).filter((e) => e.kind === "doc" || e.kind === "md");
    void (async () => {
      const acc: (T & { e: ShellEntry })[] = [];
      for (const e of pages) {
        if (!live || !c.engine) return;
        const open = c.docs.get(e.path);
        try {
          if (open) { for (const x of read(open.session, e)) acc.push({ ...x, e }); continue; }
          const o = await c.backend.open(e.path);
          const sess = c.engine.open(o.bytes, o.kind, e.title);
          try { for (const x of read(sess, e)) acc.push({ ...x, e }); } finally { sess.dispose(); }
        } catch { /* a page that won't open is left out */ }
      }
      if (live) setOut(acc);
    })();
    return () => { live = false; };
  }, [c, root, ...deps]);
  return out;
}

// ---- 评论

export function CommentsPage({ root, paneFirst }: { root: Path; paneFirst: boolean }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const [filter, setFilter] = useState<"open" | "solved" | "all">("open");
  const all = useEachPage(c, root, (sess) => ((sess as { threads?: () => Thread[] }).threads?.() ?? []).map((th) => ({ th })), [s.snapshot()]);
  const shown = useMemo(() => (all ?? []).filter(({ th }) => filter === "all" || (filter === "open" ? !th.solved : !!th.solved))
    .sort((a, b) => (b.th.replies.at(-1)?.at ?? 0) - (a.th.replies.at(-1)?.at ?? 0)), [all, filter]);
  const name = s.root(root)?.name ?? "";
  return (
    <Page title={name ? `${t("所有评论", "All comments")} · ${name}` : t("所有评论", "All comments")} paneFirst={paneFirst} testid="comments-page"
      actions={<Segmented value={filter} onValueChange={setFilter} options={[{ value: "open", label: t("未解决", "Open") }, { value: "solved", label: t("已解决", "Resolved") }, { value: "all", label: t("全部", "All") }]} />}>
      <div className="mx-auto max-w-[760px] px-6 pt-2 pb-12">
        {!all ? <div className="flex h-40 items-center justify-center"><Spinner /></div>
          : shown.length === 0 ? <Empty art={emptyList} text={{ open: t("没有未解决的评论", "No open comments"), solved: t("没有已解决的评论", "No resolved comments"), all: t("还没有评论", "No comments yet") }[filter]} />
          : shown.map(({ th, e }) => {
            const first = th.replies[0];
            const label = th.whole ? t("全文评论", "On the page") : !th.anchored ? t("原文已删除", "Text deleted") : null;
            return (
              <button key={`${e.path}:${th.id}`} data-testid="comment-card" onClick={() => s.open({ t: "doc", path: e.path })}
                className="mb-3 block w-full rounded-[14px] bg-[var(--q-bg-body)] p-4 text-left shadow-[0_0_0_0.5px_var(--q-line-sheet)] hover:shadow-[0_0_0_0.5px_var(--q-line-sheet),var(--shadow-sheet)]">
                <div className="flex items-center gap-1.5 text-[12px] text-[var(--q-text-caption)]">
                  <Glyph name={KIND_GLYPH[e.kind]} size={14} /><span className="truncate">{e.title || t("未命名", "Untitled")}</span>
                  {th.solved && <span className="ml-auto flex-none">{t("已解决", "Resolved")}</span>}
                </div>
                <div className={cn("mt-2 border-l-2 pl-2 text-[13px] leading-5", !th.anchored ? "border-[var(--q-line-sheet)] text-[var(--q-text-caption)] line-through" : "border-[var(--p-highlight-yellow,#f5c400)] text-[var(--q-text-caption)]")}>
                  {label ?? th.quote}
                </div>
                {th.replies.map((r) => (
                  <div key={r.id} className="mt-3 flex gap-2">
                    <Avatar name={r.author || "?"} size={24} tint />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2 text-[12px]"><span className="font-semibold text-[var(--q-text)]">{r.author}</span><span className="text-[var(--q-text-caption)]">{when(r.at)}</span></div>
                      <div className="text-[13px] leading-5 text-[var(--q-text)]">{r.spans.map((x) => x.text).join("")}</div>
                    </div>
                  </div>
                ))}
                {!first && <div className="mt-2 text-[12px] text-[var(--q-text-caption)]">{t("（空评论）", "(empty)")}</div>}
              </button>
            );
          })}
      </div>
    </Page>
  );
}

// ---- 资源

export function AssetsPage({ root, paneFirst }: { root: Path; paneFirst: boolean }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const [kind, setKind] = useState<"image" | "file">("image");
  const all = useEachPage(c, root, (sess) => assets(sess), [s.snapshot()]);
  const shown = (all ?? []).filter((a) => a.image === (kind === "image"));
  return (
    <Page title={`${t("资源", "Assets")} · ${s.root(root)?.name ?? ""}`} paneFirst={paneFirst} testid="assets-page"
      actions={<Segmented value={kind} onValueChange={setKind} options={[{ value: "image", label: t("图片", "Pictures") }, { value: "file", label: t("附件", "Files") }]} />}>
      {!all ? <div className="flex h-40 items-center justify-center"><Spinner /></div>
        : shown.length === 0 ? <Empty art={emptyPictures} text={kind === "image" ? t("还没有图片", "No pictures yet") : t("还没有附件", "No files yet")} />
        : kind === "image" ? (
          <div className="grid gap-4 px-6 pt-2 pb-12" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))" }}>
            {shown.map((a, i) => <AssetTile key={i} doc={a.e} src={a.src} name={a.name} onOpen={() => s.open({ t: "doc", path: a.e.path, block: String(a.block) })} />)}
          </div>
        ) : (
          <div className="px-6 pt-2 pb-12">{shown.map((a, i) => (
            <button key={i} onClick={() => s.open({ t: "doc", path: a.e.path, block: String(a.block) })} className="flex h-11 w-full items-center gap-2.5 rounded-[9px] px-3 text-left text-[13px] hover:bg-[var(--q-sidebar-hover)]">
              <Glyph name="file-text" size={16} className="text-[var(--q-icon)]" /><span className="min-w-0 flex-1 truncate text-[var(--q-text)]">{a.name}</span>
              <span className="truncate text-[12px] text-[var(--q-text-caption)]">{a.e.title}</span>
            </button>
          ))}</div>
        )}
    </Page>
  );
}

function AssetTile({ doc, src, name, onOpen }: { doc: ShellEntry; src: string; name: string; onOpen(): void }) {
  const c = useCtx();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let live = true; c.backend.assetUrl(doc.path, src).then((u) => live && setUrl(u), () => {}); return () => { live = false; }; }, [c, doc.path, src]);
  return (
    <button onClick={onOpen} className="group flex flex-col text-left" data-testid="asset-tile">
      <div className="aspect-[4/3] w-full overflow-hidden rounded-[12px] bg-[var(--q-sidebar-hover)] shadow-[0_0_0_0.5px_var(--q-line-sheet)]">
        {url && <img src={url} alt={name} className="size-full object-cover transition-transform group-hover:scale-[1.02]" />}
      </div>
      <div className="mt-1.5 truncate text-[12px] text-[var(--q-text)]">{name}</div>
      <div className="truncate text-[11px] text-[var(--q-text-caption)]">{doc.title}</div>
    </button>
  );
}

// ---- 模板

export function TemplatesPage({ paneFirst }: { paneFirst: boolean }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const groups = s.roots.map((r) => ({ r, folder: templatesFolder(c, r.path), list: templatesOf(c, r.path) }));
  return (
    <Page title={t("模板", "Templates")} paneFirst={paneFirst} testid="templates-page">
      <div className="mx-auto max-w-[760px] px-6 pt-2 pb-12">
        <p className="mb-6 text-[13px] leading-5 text-[var(--q-text-caption)]">{t("模板是顶层文件夹里「模板」文件夹中的文档，像普通文档一样编辑和同步。在文档的「…」里选「存为模板」，就会放进这里。", "Templates are the pages in a top-level folder's Templates folder, edited and synced like any page. 'Save as Template' in a page's … puts one here.")}</p>
        {groups.map(({ r, folder, list }) => (
          <section key={r.path} className="mb-8">
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="text-[13px] font-semibold text-[var(--q-text-caption)]">{r.name}</h2>
              {folder && <Button variant="ghost" size="sm" onClick={() => s.open({ t: "folder", path: folder.path })}>{t("打开模板文件夹", "Open Templates Folder")}</Button>}
            </div>
            {list.length === 0 ? <div className="rounded-[14px] px-4 py-5 text-[13px] text-[var(--q-text-caption)] shadow-[0_0_0_0.5px_var(--q-line-sheet)]">{t("还没有模板，先把文档存为模板", "No templates yet")}</div> : (
              <div className="overflow-hidden rounded-[14px] shadow-[0_0_0_0.5px_var(--q-line-sheet)] [&>*+*]:border-t-[0.5px] [&>*+*]:border-[var(--q-line-sheet)]">
                {list.map((e) => (
                  <div key={e.path} className="flex h-14 items-center gap-3 px-4">
                    <Glyph name={KIND_GLYPH[e.kind]} size={18} className="text-[var(--q-icon)]" />
                    <span className="min-w-0 flex-1 truncate text-[14px] text-[var(--q-text)]">{e.title || t("未命名", "Untitled")}</span>
                    <Button variant="ghost" size="sm" onClick={() => s.open({ t: "doc", path: e.path })}>{t("编辑", "Edit")}</Button>
                    <Button variant="outline" size="sm" onClick={() => void fromTemplate(c, e.path, r.path)}>{t("使用", "Use")}</Button>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </Page>
  );
}
