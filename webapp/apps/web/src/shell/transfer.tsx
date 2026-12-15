// 导入 / 导出 in the browser, as transfer.rs does them on the desktop: 导出 › Markdown with its 导出
// Markdown 设置 (仅文本 or 所有内容: the pictures in `<name>.assets/`, packed with the .md into a zip, the
// browser's one download), and the 新建 menu's 导入: Markdown (and .txt) files, a folder (copied in:
// its Markdown and DocxXML, sub-folders kept, hidden folders, node_modules and target skipped, pictures
// a note shows brought along), DocxXML files. 从其他应用导入… needs the disk: not here.
import { useState } from "react";
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Label, RadioGroup, RadioGroupItem, toast } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import type { Entry, Path } from "@quiet/backend";
import type { ShellCtx } from "./ctx";
import { rootOf } from "./routes";

type Wasm = { markdownToDocxml(md: string): string; exportMarkdown?(bytes: Uint8Array, kind: string, name: string, assets?: string | null, library?: string | null): string; toMarkdown(bytes: Uint8Array, kind: string, name: string): string };

/** A file name the systems take: no separators or reserved characters (transfer.rs `file_name`). */
export function fileName(title: string) { return (title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").trim() || t("未命名", "Untitled")).slice(0, 120); }

export function save(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---- 导出 › Markdown

export function ExportMdDialog({ c, path, close }: { c: ShellCtx; path: Path | null; close(): void }) {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!path) return;
    setBusy(true);
    try { await exportMarkdown(c, path, all); close(); }
    catch { toast(t("导出失败，请重试", "Export failed. Please try again."), {}, "error"); }
    setBusy(false);
  };
  return (
    <Dialog open={!!path} onOpenChange={(v) => { if (!v) { close(); setAll(false); } }}>
      <DialogContent className="sm:max-w-[520px]" data-testid="export-md">
        <DialogHeader><DialogTitle>{t("导出 Markdown 设置", "Markdown Export Settings")}</DialogTitle></DialogHeader>
        <div className="flex flex-wrap items-center gap-x-10 gap-y-3 text-sm">
          <span className="text-muted-foreground">{t("内容范围", "Content")}</span>
          <RadioGroup value={all ? "all" : "text"} onValueChange={(v) => setAll(v === "all")} className="flex flex-wrap gap-x-6 gap-y-3">
            <div className="flex items-center gap-2"><RadioGroupItem value="text" id="export-md-text" data-testid="export-md-text" /><Label htmlFor="export-md-text">{t("仅文本（不含图片和附件）", "Text only (no images or attachments)")}</Label></div>
            <div className="flex items-center gap-2"><RadioGroupItem value="all" id="export-md-all" data-testid="export-md-all" /><Label htmlFor="export-md-all">{t("所有内容", "Everything")}</Label></div>
          </RadioGroup>
        </div>
        <DialogFooter>
          <Button variant="outline" className="min-w-20" onClick={close}>{t("取消", "Cancel")}</Button>
          <Button className="min-w-20" data-testid="export-md-ok" disabled={busy} onClick={() => void go()}>{t("导出", "Export")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The page as it is now (its unsaved edits too) as Markdown: a .md, or with 所有内容 and pictures a .zip
 *  of the .md and `<name>.assets/` (markdown.rs `export_to`). */
export async function exportMarkdown(c: ShellCtx, path: Path, all: boolean) {
  const e = c.store.entry(path);
  const title = e?.title ?? "";
  const d = await c.docs.open(path, title);
  const w = (await c.docs.engine as unknown as { wasm: Wasm }).wasm;
  const name = fileName(title);
  const bytes = d.session.serialize(), kind = e?.kind === "md" ? "md" : "xml";
  const out: { text: string; files: { src: string; rel: string }[]; generated: { rel: string; text: string }[] } = w.exportMarkdown
    ? JSON.parse(w.exportMarkdown(bytes, kind, title, all ? `${name}.assets` : null, c.store.root(path)?.path ?? null))
    : { text: w.toMarkdown(bytes, kind, title), files: [], generated: [] };
  if (!all || (!out.files.length && !out.generated.length)) return save(`${name}.md`, out.text, "text/markdown");
  const enc = new TextEncoder();
  const entries: { name: string; bytes: Uint8Array }[] = [{ name: `${name}.md`, bytes: enc.encode(out.text) }];
  for (const g of out.generated) entries.push({ name: g.rel, bytes: enc.encode(g.text) });
  let missing = 0;
  for (const f of out.files) {
    try { entries.push({ name: f.rel, bytes: new Uint8Array(await (await fetch(await c.backend.assetUrl(path, f.src))).arrayBuffer()) }); }
    catch { missing++; }
  }
  save(`${name}.zip`, zip(entries) as BlobPart, "application/zip");
  if (missing) toast(t("已导出，{n} 个图片或附件复制失败", "Exported; {n|one:# image or attachment|other:# images or attachments} failed to copy", { n: missing }), {}, "error");
}

/** A zip of `files`, stored (pictures are compressed already, the text is small). */
export function zip(files: { name: string; bytes: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let at = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.bytes), n = f.bytes.length;
    const local = new Uint8Array(30 + name.length), v = new DataView(local.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true);
    v.setUint32(14, crc, true); v.setUint32(18, n, true); v.setUint32(22, n, true); v.setUint16(26, name.length, true);
    local.set(name, 30);
    const cen = new Uint8Array(46 + name.length), cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, n, true); cv.setUint32(24, n, true); cv.setUint16(28, name.length, true); cv.setUint32(42, at, true);
    cen.set(name, 46);
    parts.push(local, f.bytes); central.push(cen);
    at += local.length + n;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, size, true); ev.setUint32(16, at, true);
  const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let o = 0; for (const x of all) { out.set(x, o); o += x.length; }
  return out;
}
let table: Uint32Array | null = null;
function crc32(b: Uint8Array) {
  if (!table) { table = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[i] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---- 导入

const MARKDOWN = ["md", "markdown", "mdown", "mdx", "mark", "txt"];
const PICTURE = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "heic"];
/** 导入文件夹 refuses folders with more documents than this (transfer.rs `IMPORT_FOLDER_LIMIT`). */
const FOLDER_LIMIT = 2000;
/** Bigger files are not documents (`IMPORT_FILE_LIMIT`). */
const FILE_LIMIT = 32 * 1024 * 1024;
const ext = (n: string) => n.slice(n.lastIndexOf(".") + 1).toLowerCase();
const stem = (n: string) => { const b = n.slice(n.lastIndexOf("/") + 1); const i = b.lastIndexOf("."); return (i > 0 ? b.slice(0, i) : b).trim(); };
const importable = (n: string) => MARKDOWN.includes(ext(n)) || ext(n) === "xml";

function pick(accept: string, opts: { multiple?: boolean; folder?: boolean } = {}) {
  return new Promise<File[]>((done) => {
    const i = Object.assign(document.createElement("input"), { type: "file", accept, multiple: !!opts.multiple });
    if (opts.folder) i.webkitdirectory = true;
    i.onchange = () => done(Array.from(i.files ?? []));
    i.addEventListener("cancel", () => done([]));
    i.click();
  });
}

/** Pictures the note shows that came with it (`![](a.png)`, Obsidian's `![[a.png]]`), as the library's
 *  own: put beside the page and the text pointed at them (transfer.rs `wiki_images`, `localize_images_in`). */
async function bringPictures(c: ShellCtx, doc: Path, text: string, dir: string, pictures: Map<string, File>): Promise<string> {
  if (!pictures.size) return text;
  const find = (src: string) => {
    const s = decodeURIComponent(src.split(/[?#]/)[0]!).replace(/^\.\//, "");
    const parts = [...(dir ? dir.split("/") : []), ...s.split("/")], at: string[] = [];
    for (const p of parts) p === ".." ? at.pop() : at.push(p);
    return pictures.get(at.join("/")) ?? pictures.get(`name:${s.slice(s.lastIndexOf("/") + 1)}`);
  };
  const put = async (f: File) => c.backend.putAsset(doc, f.name, new Uint8Array(await f.arrayBuffer()));
  const out: string[] = [];
  let last = 0;
  for (const m of text.matchAll(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]|!\[([^\]]*)\]\(<?([^)\s>]+)>?(\s+"[^"]*")?\)/g)) {
    const f = find(m[1] ?? m[3]!);
    if (!f || /^[a-z]+:/i.test(m[1] ?? m[3]!)) continue;
    // the library's own source (`.assets/…`), as a Markdown link wants it: spaces and the like escaped once
    const src = (await put(f)).split("/").map((p) => encodeURIComponent(decodeURIComponent(p))).join("/");
    out.push(text.slice(last, m.index!), `![${m[2] ?? ""}](${src}${m[4] ?? ""})`);
    last = m.index! + m[0].length;
  }
  return out.join("") + text.slice(last);
}

/** One file as a document in `parent`: Markdown (and .txt) as a Markdown page, DocxXML as a page. */
async function importFile(c: ShellCtx, parent: Path, f: File, dir = "", pictures = new Map<string, File>()): Promise<Entry> {
  if (f.size > FILE_LIMIT) throw new Error("too big");
  const md = MARKDOWN.includes(ext(f.name));
  const made = await c.backend.create(parent, stem(f.name), md ? "md" : "doc");
  let text = (await f.text()).replace(/^﻿/, "");
  if (md) text = await bringPictures(c, made.path, text, dir, pictures);
  // a Markdown file as it was (its lines kept); DocxXML as the page
  if (md && c.backend.writeFile) await c.backend.writeFile(made.path, new TextEncoder().encode(text));
  else if (md) await c.backend.save(made.path, new TextEncoder().encode((await c.docs.engine as unknown as { wasm: Wasm }).wasm.markdownToDocxml(text)), made.gen);
  else await c.backend.save(made.path, new TextEncoder().encode(text), made.gen);
  return made;
}

async function done(c: ShellCtx, parent: Path, open: Path | null, folder = false) {
  await c.store.refresh();
  if (parent !== rootOf(parent)) c.store.toggleExpanded(parent, true);
  if (open) c.store.open(folder ? { t: "folder", path: open } : { t: "doc", path: open });
}
const failed = (err: unknown) => toast(t("无法导入", "Couldn't import it"), { description: String((err as Error)?.message ?? err) }, "error");

/** 导入 Markdown 文件… (and 导入 DocxXML…): the files picked, each a new page in `parent`; the last opens. */
export async function importFiles(c: ShellCtx, parent: Path, kind: "md" | "xml") {
  const files = await pick(kind === "md" ? MARKDOWN.map((x) => `.${x}`).join(",") : ".xml,application/xml,text/xml", { multiple: true });
  if (!files.length) return;
  let last: Path | null = null, bad = 0;
  for (const f of files) { try { last = (await importFile(c, parent, f)).path; } catch { bad++; } }
  await done(c, parent, last);
  if (bad) failed(t("{n} 个文件没能导入", "{n|one:# file|other:# files} couldn’t be imported", { n: bad }));
}

/** 导入文件夹…: a copy of the folder picked, in `parent`; its Markdown and DocxXML by sub-folder, hidden
 *  folders, node_modules and target left out (transfer.rs `scan_folder`), the pictures notes show brought in. */
export async function importFolder(c: ShellCtx, parent: Path) {
  const files = await pick("", { folder: true });
  if (!files.length) return;
  const rel = (f: File) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
  const kept = files.filter((f) => rel(f).split("/").every((p, i, a) => !p.startsWith(".") && (i === a.length - 1 || (p !== "node_modules" && p !== "target"))));
  const docs = kept.filter((f) => importable(f.name)).sort((a, b) => rel(a).localeCompare(rel(b)));
  if (!docs.length) return toast(t("这个文件夹里没有可以导入的 Markdown 或 DocxXML 文件", "There are no Markdown or DocxXML files in this folder to import"), {}, "error");
  if (docs.length > FOLDER_LIMIT) return toast(t("文件夹里的文档太多（{n} 个），一次最多导入 {max} 个", "That folder has too many documents ({n}); up to {max} can be imported at once", { n: docs.length, max: FOLDER_LIMIT }), {}, "error");
  const pictures = new Map<string, File>();
  for (const f of kept) if (PICTURE.includes(ext(f.name))) { pictures.set(rel(f), f); if (!pictures.has(`name:${f.name}`)) pictures.set(`name:${f.name}`, f); }
  const folders = new Map<string, Path>();
  const folderOf = async (dir: string): Promise<Path> => {
    if (!dir) return parent;
    const have = folders.get(dir);
    if (have) return have;
    const up = await folderOf(dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "");
    const made = (await c.backend.create(up, dir.slice(dir.lastIndexOf("/") + 1), "folder")).path;
    folders.set(dir, made);
    return made;
  };
  let bad = 0;
  try {
    for (const f of docs) {
      const r = rel(f), dir = r.includes("/") ? r.slice(0, r.lastIndexOf("/")) : "";
      try { await importFile(c, await folderOf(dir), f, dir, pictures); } catch { bad++; }
    }
  } catch (err) { failed(err); }
  const top = rel(docs[0]!).split("/")[0]!;
  await done(c, parent, folders.get(top) ?? null, true);
  if (bad) failed(t("{n} 个文件没能导入", "{n|one:# file|other:# files} couldn’t be imported", { n: bad }));
}

// ---- a board's 导出 (docmenu.rs: PNG / SVG… and Excalidraw)

type BoardApi = { getSceneElements(): readonly unknown[]; getAppState(): Record<string, unknown>; getFiles(): Record<string, unknown>; updateScene(s: { appState: Record<string, unknown> }): void };
/** The Excalidraw on the page showing board `path` (excalidraw-view.tsx hangs its API on its root). */
function boardApi(path: Path): BoardApi | null {
  const view = document.querySelector(`[data-testid="file-view"][data-path="${CSS.escape(path)}"] [data-board-editor]`) ?? document.querySelector("[data-board-editor]");
  return (view as (Element & { __api?: BoardApi }) | null)?.__api ?? null;
}

/** PNG / SVG…: Excalidraw's own 导出图片 dialog (board/chrome/export.rs `open`: the picture, its background, scale, PNG or SVG). */
export function boardImage(path: Path) { boardApi(path)?.updateScene({ appState: { openDialog: { name: "imageExport" } } }); }

/** Excalidraw: the scene as a `.excalidraw` file with its pictures inside (export.rs `save_scene`), opened by excalidraw.com or another Quiet. */
export function boardScene(c: ShellCtx, path: Path) {
  const api = boardApi(path);
  if (!api) return;
  const app = api.getAppState();
  const file = { type: "excalidraw", version: 2, source: "https://quiet.md", elements: api.getSceneElements().filter((e) => !(e as { isDeleted?: boolean }).isDeleted),
    appState: { gridSize: app.gridSize ?? null, viewBackgroundColor: app.viewBackgroundColor ?? "#ffffff" }, files: api.getFiles() };
  save(`${fileName(c.store.entry(path)?.title ?? "")}.excalidraw`, JSON.stringify(file, null, 2), "application/json");
}
