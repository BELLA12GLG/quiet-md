// What the menus and keys do, in one place: making, opening, renaming, moving, pinning, deleting,
// 存为模板, copying a page's address. Each goes through the Backend and then the store's refresh.
import type { Entry, Path } from "@quiet/backend";
import { toast } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import type { Engine } from "@quiet/core";
import type { ShellCtx } from "./ctx";
import type { ShellEntry } from "./backend";
import { rootOf, toUrl, type Route } from "./routes";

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
    await c.store.refresh();
    if (parent !== rootOf(parent)) c.store.toggleExpanded(parent, true);
    if (kind === "folder") { c.ui.rename(e.path); return e; }
    c.store.open({ t: "doc", path: e.path }, how);
    // the new page has the keys, its caret in the title (tree.rs `new_child` focuses the editor)
    if (kind === "doc" || kind === "md") focusNew();
    return e;
  } catch (err) { toast(t("无法新建", "Couldn't create it"), { description: String((err as Error).message ?? err) }, "error"); return null; }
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
    // an open page's title lives in its session: saved first, then the renamed file merged back into
    // it, or the session's next save would put the old title back (SB-008)
    await c.docs.save(path);
    const to = await c.backend.rename(path, title.trim());
    await c.docs.reload(to);
    await c.store.refresh();
    if (to !== path) c.store.renamed(path, to);
  } catch (err) { toast(t("无法重命名", "Couldn't rename it"), { description: String((err as Error).message ?? err) }, "error"); }
}

export async function move(c: ShellCtx, paths: Path[], to: Path, before?: Path) {
  try {
    const parentNow = (p: Path) => c.store.entry(p)?.parent ?? rootOf(p);
    const moving = paths.filter((p) => parentNow(p) !== to);
    if (moving.length) await c.backend.move(moving, to, before);
    c.store.place(paths, to, before);
    await c.store.refresh();
    if (to !== rootOf(to)) c.store.toggleExpanded(to, true);
  } catch (err) { toast(t("无法移动", "Couldn't move it"), { description: String((err as Error).message ?? err) }, "error"); }
}

export async function pin(c: ShellCtx, path: Path, on: boolean) { await c.backend.pin(path, on); await c.store.refresh(); }

export function askDelete(c: ShellCtx, paths: Path[]) {
  const first = c.store.entry(paths[0]);
  const folder = first?.kind === "folder" && !first.note;
  const title = paths.length > 1 ? t("是否删除所选的 {} 项？", "Delete the {} selected items?", [paths.length]) : t("删除「{}」？", "Delete “{}”?", [first?.title || t("未命名", "Untitled")]);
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
  const undo = c.backend.restore ? { label: t("撤销", "Undo"), onClick: async () => { for (const p of paths) await c.backend.restore!(p); await c.store.refresh(); } } : undefined;
  toast(t("已移到回收站", "Moved to the trash"), { action: undo }, "success");
}

export async function duplicate(c: ShellCtx, path: Path) {
  const e = c.store.entry(path);
  if (!e || !c.engine) return;
  const o = await c.backend.open(path);
  const made = await c.backend.create(e.parent ?? rootOf(path), t("{} 副本", "{} copy", [e.title]), e.kind);
  const s = c.engine.open(o.bytes, o.kind, e.title);
  const ext = s as typeof s & { docxml?: () => string };
  await c.backend.save(made.path, ext.docxml ? new TextEncoder().encode(ext.docxml()) : s.serialize(), made.gen);
  s.dispose();
  // the copy keeps the original's text but takes its own name
  await c.backend.rename(made.path, t("{} 副本", "{} copy", [e.title])).catch(() => {});
  await c.store.refresh();
  toast(t("已创建副本", "Duplicated"), {}, "success");
}

/** The templates folder of a top-level folder (模板 / Templates at its top, `fdl_core::template`), made on demand. */
export const TEMPLATE_NAMES = ["模板", "Templates"];
export function templatesFolder(c: ShellCtx, root: Path) {
  return c.store.children(root).find((e) => e.kind === "folder" && !e.note && TEMPLATE_NAMES.includes(e.title)) ?? null;
}
export function templatesOf(c: ShellCtx, root: Path) {
  const f = templatesFolder(c, root);
  return f ? c.store.children(f.path).filter((e) => e.kind !== "folder" || !!e.note) : [];
}

async function copyInto(c: ShellCtx, from: Path, parent: Path, title: string) {
  const e = c.store.entry(from);
  if (!e || !c.engine) return null;
  const o = await c.backend.open(from);
  const made = await c.backend.create(parent, title, e.kind === "folder" ? "doc" : e.kind);
  const s = c.engine.open(o.bytes, o.kind, title);
  const ext = s as typeof s & { docxml?: () => string; setTitle?: (t: string) => void };
  await c.backend.save(made.path, ext.docxml ? new TextEncoder().encode(ext.docxml()) : s.serialize(), made.gen);
  s.dispose();
  await c.backend.rename(made.path, title).catch(() => made.path);
  return made;
}

/** 存为模板: a copy in the top-level folder's 模板 folder (made the first time). */
export async function saveTemplate(c: ShellCtx, path: Path) {
  const e = c.store.entry(path);
  if (!e) return;
  const root = rootOf(path);
  let f = templatesFolder(c, root);
  if (!f) { f = await c.backend.create(root, t("模板", "Templates"), "folder"); await c.store.refresh(); }
  await copyInto(c, path, f.path, e.title || t("未命名", "Untitled"));
  await c.store.refresh();
  toast(t("已存为模板，在「新建 › 从模板新建」里使用", "Saved as a template: find it under New › From Template"), {}, "success");
}

/** 从模板新建: a copy of the template in `parent`, opened. */
export async function fromTemplate(c: ShellCtx, tpl: Path, parent: Path) {
  const e = c.store.entry(tpl);
  const made = await copyInto(c, tpl, parent, e?.title || t("未命名", "Untitled"));
  if (!made) return;
  await c.store.refresh();
  c.store.open({ t: "doc", path: made.path });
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
