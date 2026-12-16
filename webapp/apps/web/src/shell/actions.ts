// What the menus and keys do, in one place: making, opening, renaming, moving, pinning, deleting,
// 存为模板, copying a page's address. Each goes through the Backend and then the store's refresh.
import type { Entry, Path } from "@quiet/backend";
import { toast } from "@quiet/ui";
import { getLang, t } from "@quiet/ui/i18n";
import type { Engine } from "@quiet/core";
import type { ShellCtx } from "./ctx";
import type { ShellEntry } from "./backend";
import { rootOf, toUrl, type Route } from "./routes";
import { fileHistory, remember } from "./file-history";

export type Make = "doc" | "md" | "table" | "board" | "folder";

export const KIND_GLYPH: Record<Entry["kind"], string> = { doc: "doc", md: "doc-md", board: "whiteboard", table: "doc-table", folder: "folder", file: "file-text" };

export function routeFor(e: ShellEntry): Route { return e.kind === "folder" && !e.note ? { t: "folder", path: e.path } : { t: "doc", path: e.note ?? e.path }; }

export function untitled(kind: Make) {
  return kind === "folder" ? t("新建文件夹", "New Folder") : kind === "board" ? t("画板", "Board") : kind === "table" ? t("未命名数据库", "Untitled database") : "";
}

/** 新建: make it in `parent` (a folder, a page, or a top-level folder's path) and open it; a folder is named at once. */
export async function make(c: ShellCtx, kind: Make, parent: Path, how: { newTab?: boolean } = {}) {
  try {
    const e = await c.backend.create(parent, untitled(kind), kind === "md" ? "md" : kind);
    rememberMade(c, e.path, MADE[kind]);
    await c.store.refresh();
    if (parent !== rootOf(parent)) c.store.toggleExpanded(parent, true);
    if (kind === "folder") { c.ui.rename(e.path); return e; }
    c.store.open({ t: "doc", path: e.path }, how);
    // the new page has the keys, its caret in the title (tree.rs `new_child` focuses the editor)
    if (kind === "doc" || kind === "md") focusNew();
    return e;
  } catch (err) { toast(t("无法新建", "Couldn't create it"), { description: String((err as Error).message ?? err) }, "error"); return null; }
}

/** The web's 新建文件夹 (⌘⇧O, the sidebar's button; local_folders.rs new_folder_dialog): named in the
 *  confirmation, a top-level folder in the cloud when signed in, else kept in this browser. */
export function askNewFolder(c: ShellCtx) {
  c.ui.confirm({
    title: t("新建文件夹", "New Folder"),
    body: c.store.sync.signedIn ? t("文件夹在云端，登录这个账号的设备都会同步它。", "The folder is in the cloud; every device signed in to this account syncs it.")
      : t("文件夹只保存在这个浏览器里。", "The folder is kept in this browser only."),
    action: t("新建", "Create"),
    field: { placeholder: t("文件夹名称", "Folder name") },
    run: (_, text) => void newTopFolder(c, text.trim() || t("新建文件夹", "New Folder")),
  });
}
async function newTopFolder(c: ShellCtx, name: string) {
  try {
    // the new folder in front, as adding one shows it (local_folders.rs); from the start page, in its place
    if (c.backend.newRoot) { const p = await c.backend.newRoot(name); await c.store.refresh(); c.store.open({ t: "folder", path: p }, { replace: c.store.current()?.t === "start" }); return; }
    const r = c.store.roots[0];
    if (!r) return;
    const e = await c.backend.create(r.path, name, "folder");
    rememberMade(c, e.path, MADE.folder);
    await c.store.refresh();
  } catch (err) { toast(t("无法新建", "Couldn't create it"), { description: String((err as Error).message ?? err) }, "error"); }
}

/** file_history.rs's words for a 新建 (folders.rs). */
const MADE: Record<Make, [string, string]> = { doc: ["新建文档", "New document"], md: ["新建 Markdown", "New Markdown"], board: ["新建画板", "New board"], table: ["新建数据库", "New database"], folder: ["新建文件夹", "New folder"] };

/** A 新建 undone: the new thing into the 回收站 (where 恢复 brings it back for 重做). */
function rememberMade(c: ShellCtx, path: Path, [zh, en]: [string, string]) {
  const restore = c.backend.restore;
  if (!restore) return;
  remember(c, {
    label: t(zh, en),
    undo: async () => { await c.docs.saveAll(); await c.backend.trash([path]); c.store.gone([path]); },
    redo: async () => { await restore.call(c.backend, path); },
  });
}

/** Once the new page's editor is up (it loads beside the shell), the caret into it: at its start, the title. */
function focusNew(tries = 40) {
  const el = document.querySelector<HTMLElement>("[data-testid=pane][data-active] [data-testid=doc-view] [contenteditable=true], [data-testid=doc-view] [contenteditable=true]");
  if (!el) { if (tries > 0) setTimeout(() => focusNew(tries - 1), 50); return; }
  if (el.contains(document.activeElement)) return;
  el.focus({ preventScroll: true });
}

/** 从 CSV 新建数据库: pick a .csv, the table engine turns it into a 数据库 beside the others in `parent` (its first row the columns). */
export async function fromCsv(c: ShellCtx, parent: Path) {
  const b = c.backend;
  if (!b.tableFile || !b.adopt) return;
  const file = await pickFile(".csv,text/csv");
  if (!file) return;
  try {
    const name = file.name.replace(/\.csv$/i, "");
    const at = await b.tableFile(parent, name);
    const { createFromCsv } = await import("@quiet/table");
    await createFromCsv(b, at, name, await file.text());
    const path = await b.adopt(at);
    await c.store.refresh();
    if (parent !== rootOf(parent)) c.store.toggleExpanded(parent, true);
    c.store.open({ t: "doc", path });
  } catch (err) { toast(t("无法导入", "Couldn't import it"), { description: String((err as Error).message ?? err) }, "error"); }
}
function pickFile(accept: string) {
  return new Promise<File | null>((done) => {
    const i = Object.assign(document.createElement("input"), { type: "file", accept });
    i.onchange = () => done(i.files?.[0] ?? null);
    i.addEventListener("cancel", () => done(null));
    i.click();
  });
}

export async function rename(c: ShellCtx, path: Path, title: string) {
  const e = c.store.entry(path);
  if (!e || title.trim() === "" || title === e.title) return;
  try {
    let at = await retitle(c, path, title.trim());
    const was = e.title;
    remember(c, { label: t("重命名", "Rename"), undo: async () => { at = await retitle(c, at, was); }, redo: async () => { at = await retitle(c, at, title.trim()); } });
  } catch (err) { toast(t("无法重命名", "Couldn't rename it"), { description: String((err as Error).message ?? err) }, "error"); }
}
async function retitle(c: ShellCtx, path: Path, title: string): Promise<Path> {
  // an open page's title lives in its session: changed there first, or its next save (and the
  // sidebar following its title line) would put the old one back (SB-008)
  await c.docs.setTitle(path, title);
  const to = await c.backend.rename(path, title);
  await c.store.refresh();
  if (to !== path) c.store.renamed(path, to);
  return to;
}

export async function move(c: ShellCtx, paths: Path[], to: Path, before?: Path, label: [string, string] = ["移动", "Move"]) {
  try {
    const parentNow = (p: Path) => c.store.entry(p)?.parent ?? rootOf(p);
    // where each was: its folder and the one after it there (tree.rs remember_tree_move)
    const was = paths.map((p) => { const parent = parentNow(p), sib = c.store.children(parent).map((x) => x.path); return { p, parent, before: sib[sib.indexOf(p) + 1] as Path | undefined }; });
    await place(c, paths, to, before);
    // within one top-level folder a page keeps its path; across them the host gives it another (not undone here)
    if (paths.every((p) => rootOf(p) === rootOf(to)) && paths.some((p, i) => was[i]!.parent !== to || was[i]!.before !== before))
      remember(c, {
        label: t(label[0], label[1]),
        undo: async () => { for (const w of [...was].reverse()) await place(c, [w.p], w.parent, w.before && !paths.includes(w.before) ? w.before : undefined); },
        redo: async () => { await place(c, paths, to, before); },
      });
  } catch (err) { toast(t("无法移动", "Couldn't move it"), { description: String((err as Error).message ?? err) }, "error"); }
}
async function place(c: ShellCtx, paths: Path[], to: Path, before?: Path) {
  const parentNow = (p: Path) => c.store.entry(p)?.parent ?? rootOf(p);
  const moving = paths.filter((p) => parentNow(p) !== to);
  if (moving.length) await c.backend.move(moving, to, before);
  c.store.place(paths, to, before);
  await c.store.refresh();
  if (to !== rootOf(to)) c.store.toggleExpanded(to, true);
}

/** 在文件夹内置顶 (app.rs toggle_folder_pin): first in its folder's page and the sidebar, told so. */
export async function folderPin(c: ShellCtx, path: Path, on: boolean) {
  await c.backend.setFolderPinned!(path, on); await c.store.refresh();
  toast(on ? t("已在文件夹内置顶", "Pinned in its folder") : t("已取消在文件夹内置顶", "Unpinned in its folder"));
}
export async function pin(c: ShellCtx, path: Path, on: boolean) { await c.backend.pin(path, on); await c.store.refresh(); }

export function askDelete(c: ShellCtx, paths: Path[]) {
  const first = c.store.entry(paths[0]);
  const folder = first?.kind === "folder" && !first.note;
  const title = paths.length > 1 ? t("是否删除所选的 {} 项？", "Delete the {} selected items?", [paths.length]) : t("是否删除：{}？", "Delete {}?", [first?.title || t("未命名", "Untitled")]);
  const inside = folder ? [...c.store.byPath.values()].filter((e) => c.store.isUnder(e.path, paths[0]!)).length : 0;
  c.ui.confirm({
    title, destructive: true, action: t("删除", "Delete"),
    body: inside > 0 ? t("包括其中的 {} 篇文档。删除的内容将进入回收站，30 天后自动彻底删除", "Including the {} pages in it. Deleted items go to the trash and are removed for good after 30 days.", [inside]) : t("删除的内容将进入回收站，30 天后自动彻底删除", "Deleted items go to the trash and are removed for good after 30 days."),
    run: () => void del(c, paths),
  });
}

export async function del(c: ShellCtx, paths: Path[]) {
  await c.docs.saveAll();
  await c.backend.trash(paths);
  c.store.gone(paths);
  await c.store.refresh();
  const restore = c.backend.restore;
  const step = restore && { label: t("删除", "Delete"),
    undo: async () => { for (const p of paths) await restore.call(c.backend, p); },
    redo: async () => { await c.docs.saveAll(); await c.backend.trash(paths); c.store.gone(paths); } };
  if (step) remember(c, step);
  // the toast's 撤销 is ⌘Z's for this step (while it is the newest)
  const undo = step ? { label: t("撤销", "Undo"), onClick: () => void fileHistory(c, false, step) } : undefined;
  toast(t("已移到回收站", "Moved to the trash"), { action: undo }, "success");
}

/** 转换为 Markdown / 转换为 Quiet 文档 (docmenu.rs `ask_convert`): the page saved first; what the other
 *  format would drop asked about, listed (none: at once). */
export async function askConvert(c: ShellCtx, path: Path, markdown: boolean) {
  if (!c.backend.convert) return;
  await c.docs.save(path);
  let losses: string[] = [];
  try { losses = markdown ? await c.backend.convertLosses?.(path, markdown) ?? [] : []; }
  catch (e) { toast(t("转换失败：{}", "Couldn’t convert: {}", [String((e as Error)?.message ?? e)]), {}, "error"); return; }
  if (!losses.length) return void convert(c, path, markdown);
  // the words for them, in the library's chunk (loaded only when there is something to list)
  const { CONVERT_LOSSES } = await import("@quiet/core/library");
  const zh = t("中", "en") === "中";
  const names = losses.map((k) => { const w = (CONVERT_LOSSES as Record<string, readonly [string, string]>)[k]; return w ? w[zh ? 0 : 1] : k; });
  c.ui.confirm({
    title: markdown ? t("转换为 Markdown？", "Convert to Markdown?") : t("转换为 Quiet 文档？", "Convert to a Quiet document?"),
    body: t("转换后会丢失：{}。原文件会移到回收站，可以从那里恢复。", "Converting drops {}. The original goes to the trash, where you can restore it.", [names.join(zh ? "、" : ", ")]),
    action: t("转换", "Convert"),
    run: () => void convert(c, path, markdown),
  });
}

/** The conversion itself (docmenu.rs `convert_doc`): same path, so the open page is read again in its new format. */
async function convert(c: ShellCtx, path: Path, markdown: boolean) {
  try {
    await c.docs.save(path);
    const { warnings } = await c.backend.convert!(path, markdown);
    await c.store.refresh();
    await c.docs.reload(path);
    if (warnings.length) for (const w of warnings) toast(w, {}, "error");
    else toast(markdown ? t("已转换为 Markdown", "Converted to Markdown") : t("已转换为 Quiet 文档", "Converted to a Quiet document"), {}, "success");
  } catch (e) { toast(t("转换失败：{}", "Couldn’t convert: {}", [String((e as Error)?.message ?? e)]), {}, "error"); }
}

/** 隐藏引用列表 / 显示引用列表 (app.rs ask_refs): asked first; hiding can skip that with 不再提示. Kept in
 *  the page's meta (refs_hidden), synced. */
export function askRefs(c: ShellCtx, path: Path, show: boolean) {
  if (!c.backend.setRefsHidden) return;
  const set = () => void c.backend.setRefsHidden!(path, !show).then(() => c.store.refresh(), (e) => toast(String((e as Error)?.message ?? e), {}, "error"));
  if (!show && c.store.prefs.refsHideNoAsk) return set();
  c.ui.confirm(show
    ? { title: t("是否显示引用列表？", "Show the references?"), body: t("选择显示后，协作者可再次查看本文的引用列表。", "Collaborators will see this page's references again."), action: t("显示", "Show"), run: set }
    : { title: t("是否隐藏引用列表？", "Hide the references?"), body: t("选择隐藏后，协作者将无法查看本文的引用列表。如需重新显示，可点击文档右上角的更多按钮“...”，打开“显示引用列表”开关。", "Collaborators won't see this page's references. To show them again, turn on Show References in the … menu at the page's top right."),
        action: t("隐藏", "Hide"), noAsk: false, run: (no) => { if (no) c.store.setPrefs((p) => { p.refsHideNoAsk = true; }); set(); } });
}

/** 批量操作's most at once (sidebar.rs BATCH_LIMIT). */
export const BATCH_LIMIT = 50;

/** 批量操作's rows: the tree's, in its order, every folder open (sidebar.rs `Tree::rows(|_| true)`), under
 *  `top` alone when it is given; a top-level folder itself is not one. */
export function batchScope(c: ShellCtx, top: Path | null): Path[] {
  const out: Path[] = [];
  const walk = (p: Path) => { for (const e of c.store.sorted(p)) { out.push(e.path); if (e.kind === "folder") walk(e.path); } };
  for (const r of c.store.roots) if (!top || r.path === top) walk(r.path);
  return out;
}

/** The checked rows without the ones inside another checked one (tree.rs `outermost`): what a copy, a move
 *  or a delete takes. */
export function outermost(c: ShellCtx, paths: Path[]): Path[] {
  const here = paths.filter((p) => c.store.entry(p));
  return here.filter((p) => !here.some((q) => q !== p && c.store.isUnder(p, q)));
}

/** 移到最前 / 移到最后 in 批量操作 (tree.rs `batch_to_end`): the checked rows to the start or the end of the
 *  rows they are among, one group per parent; only in 手动排序. */
export function batchToEnd(c: ShellCtx, paths: Path[], last: boolean) {
  const ids = outermost(c, paths);
  const parentOf = (p: Path) => c.store.entry(p)?.parent ?? rootOf(p);
  const parents = [...new Set(ids.map(parentOf))];
  if (parents.some((p) => c.store.orderOf(p).sort !== "manual")) {
    toast(t("当前按自动顺序排列", "Pages are sorted automatically"), { description: t("在文件夹页的「显示」里选「手动排序」后可以拖动", "Choose Manual order in a folder's View menu to drag them") });
    return;
  }
  for (const parent of parents) {
    const rows = c.store.sorted(parent).map((e) => e.path);
    const group = rows.filter((p) => ids.includes(p));
    const before = last ? undefined : rows.find((p) => !ids.includes(p));
    if (!last && !before) continue;
    c.store.place(group, parent, before);
  }
}

/** What the library could not carry over in a copy (a link it could not point at the copy…): each said, as
 *  the desktop's error toasts. */
function warn(warnings: string[]) { for (const w of warnings) toast(w, {}, "error"); }

/** 创建副本 beside the page (`Store::duplicate` in the core): a folder with all that is in it, its 正文
 *  renamed with it, the links among the copies pointing at the copies. A backend without it: page by page. */
export async function duplicate(c: ShellCtx, path: Path) {
  const e = c.store.entry(path);
  if (!e) return;
  const title = t("{} 副本", "{} copy", [e.title || t("未命名", "Untitled")]);
  let made: { path: Path } | null;
  try {
    if (c.backend.duplicate) { const r = await c.backend.duplicate(path, title); warn(r.warnings); made = r; }
    else made = c.engine ? await copyTree(c, path, e.parent ?? rootOf(path), title) : null;
  } catch (err) { toast(t("无法创建副本", "Couldn't duplicate it"), { description: String((err as Error).message ?? err) }, "error"); return; }
  await c.store.refresh();
  if (made) toast(t("已创建副本", "Duplicated"), {}, "success");
}

/** Whether 新建子文档 is offered on `path` (tree.rs `takes_children`): a Quiet document of the library (not
 *  a Markdown file, a 画板 or a 数据库), or a folder whose 正文 is a page; not a top-level folder. */
export function takesChildren(c: ShellCtx, path: Path): boolean {
  const e = c.store.entry(path);
  if (!e || c.store.root(path)?.path === path) return false;
  if (e.kind === "folder") { const n = e.note ? c.store.entry(e.note) : null; return !!e.note && (!n || n.kind === "doc" || n.kind === "md"); }
  return e.kind === "doc";
}

/** The templates folder's names the core knows (`fdl_core::template::FOLDER_NAMES`, case aside): the menus
 *  find it at once from the listing; making and filling it goes through the backend. */
export const TEMPLATE_NAMES = ["模板", "Templates", "Template", "範本", "範本庫", "テンプレート", "템플릿", "Modèles", "Plantillas", "Şablonlar", "Mẫu", "القوالب"];
const isTemplates = (title: string) => TEMPLATE_NAMES.some((n) => n.toLowerCase() === title.toLowerCase());
export function templatesFolder(c: ShellCtx, root: Path) {
  return c.store.children(root).find((e) => e.kind === "folder" && !e.note && isTemplates(e.title)) ?? null;
}
export function templatesOf(c: ShellCtx, root: Path) {
  const f = templatesFolder(c, root);
  // pages and folders both (templates.rs: a folder template makes the whole group at once)
  return f ? c.store.children(f.path) : [];
}

/** One page's copy in `parent`, named `title`: a document through the engine (its title in it is the new
 *  one), a 画板 or a 数据库 as its file is. */
async function copyPage(c: ShellCtx, from: Path, parent: Path, title: string) {
  const e = c.store.entry(from);
  if (!e || !c.engine || e.kind === "folder") return null;
  const o = await c.backend.open(from);
  const made = await c.backend.create(parent, title, e.kind);
  if (e.kind === "doc" || e.kind === "md") {
    const s = c.engine.open(o.bytes, o.kind, title);
    const ext = s as typeof s & { docxml?: () => string };
    await c.backend.save(made.path, ext.docxml ? new TextEncoder().encode(ext.docxml()) : s.serialize(), made.gen);
    s.dispose();
  } else await c.backend.save(made.path, o.bytes, made.gen);
  await c.backend.rename(made.path, title).catch(() => made.path);
  return made;
}

/** `from` copied into `parent` as `title` (folders.rs `copy_into`): a folder with its 正文 (a page of its
 *  name in it) and everything under it, in order; a page as `copyPage`. What can't be read is left out. */
async function copyTree(c: ShellCtx, from: Path, parent: Path, title: string): Promise<{ path: Path } | null> {
  const e = c.store.entry(from);
  if (!e) return null;
  if (e.kind !== "folder") return copyPage(c, from, parent, title).catch(() => null);
  const made = await c.backend.create(parent, title, "folder");
  if (e.note) await copyPage(c, e.note, made.path, title).catch(() => null);
  for (const k of c.store.children(from)) await copyTree(c, k.path, made.path, k.title || t("未命名", "Untitled"));
  return made;
}

/** Whether `path` can be saved as a template (templates.rs `can_save_as_template`): a page or a folder, not
 *  a templates folder at the top of its folder, nor a top-level folder. */
export function canSaveTemplate(c: ShellCtx, path: Path): boolean {
  const e = c.store.entry(path);
  if (!e || c.store.root(path)?.path === path) return false;
  return !(e.kind === "folder" && isTemplates(e.title) && !e.parent);
}

/** 存为模板: a copy in the top-level folder's 模板 folder (made the first time). */
export async function saveTemplate(c: ShellCtx, path: Path) {
  const e = c.store.entry(path);
  if (!e) return;
  let made: { path: Path } | null = null;
  if (c.backend.saveAsTemplate) {
    // `Store::save_as_template`: under its own name in the templates folder, made as 模板 / Templates the first time
    try { const r = await c.backend.saveAsTemplate(path, t("模板", "Templates")); warn(r.warnings); made = r; } catch { made = null; }
  } else {
    const root = rootOf(path);
    let f = templatesFolder(c, root);
    if (!f) { f = await c.backend.create(root, t("模板", "Templates"), "folder"); await c.store.refresh(); }
    made = await copyTree(c, path, f.path, e.title || t("未命名", "Untitled"));
  }
  await c.store.refresh();
  if (!made) { toast(t("存为模板失败", "Could not save as a template"), {}, "error"); return; }
  toast(t("已存为模板，在「新建 › 从模板新建」里使用", "Saved as a template: find it under New › From Template"), {}, "success");
}

/** 从模板新建: a copy of the template in `parent`, opened. */
export async function fromTemplate(c: ShellCtx, tpl: Path, parent: Path) {
  const e = c.store.entry(tpl);
  let made: { path: Path } | null;
  try {
    // `Store::from_template`: the name's and the body's placeholders filled ({{date}}, {{星期}}, {{title}}…),
    // the weekday in Chinese when the interface is
    if (c.backend.fromTemplate) { const r = await c.backend.fromTemplate(tpl, parent, getLang().startsWith("zh")); warn(r.warnings); made = r; }
    else made = await copyTree(c, tpl, parent, e?.title || t("未命名", "Untitled"));
  } catch (err) { toast(t("无法从模板新建", "Couldn't create from the template"), { description: String((err as Error).message ?? err) }, "error"); return; }
  if (!made) return;
  await c.store.refresh();
  const m = c.store.entry(made.path);
  c.store.open(m ? routeFor(m) : { t: "doc", path: made.path });
}

export function link(c: ShellCtx, r: Route) { return new URL(toUrl(r, c.store.roots), location.href).href; }

export async function copyLink(c: ShellCtx, r: Route) {
  try { await navigator.clipboard.writeText(link(c, r)); toast(t("已复制链接", "Link copied"), {}, "success"); }
  catch { toast(t("无法复制", "Couldn't copy"), {}, "error"); }
}

/** 复制为 Markdown (docmenu.rs CopyMd): the page as it is now, unsaved edits too, through the engine's export. */
export async function copyMarkdown(c: ShellCtx, path: Path) {
  try {
    const e = c.store.entry(path);
    const d = await c.docs.open(path, e?.title ?? "");
    const engine = await c.docs.engine as Engine & { wasm?: { toMarkdown(bytes: Uint8Array, kind: string, name: string): string } };
    if (!engine.wasm) throw new Error("no Markdown export");
    await navigator.clipboard.writeText(engine.wasm.toMarkdown(d.session.serialize(), e?.kind === "md" ? "md" : "xml", e?.title ?? ""));
    toast(t("已复制为 Markdown", "Copied as Markdown"), {}, "success");
  } catch { toast(t("无法复制", "Couldn't copy"), {}, "error"); }
}

/** 下载: the page's file as the host has it (DocxXML or Markdown). */
export async function download(c: ShellCtx, path: Path) {
  const e = c.store.entry(path);
  if (!e) return;
  const o = await c.backend.open(path);
  const name = `${e.title || "Untitled"}.${o.kind === "md" ? "md" : "xml"}`;
  const url = URL.createObjectURL(new Blob([o.bytes as BlobPart], { type: o.kind === "md" ? "text/markdown" : "application/xml" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 阅读模式 on or off for a page (⌃⌥V / ⌃⌥E, 视图 › 阅读模式, its E): kept in its meta, with the desktop's toast. */
export function switchReading(c: ShellCtx, path: Path, on: boolean) {
  if (c.store.reading(path) === on) return;
  c.store.setReading(path, on);
  toast.success(on ? t("已切换为阅读模式", "Switched to reading mode") : t("已切换为编辑模式", "Switched to edit mode"));
}
