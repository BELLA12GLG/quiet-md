// 导入 / 导出 in the browser, as transfer.rs does them on the desktop: 导出 › Markdown with its 导出
// Markdown 设置 (仅文本 or 所有内容: the pictures in `<name>.assets/`, packed with the .md into a zip, the
// browser's one download), and the 新建 menu's 导入: Markdown (and .txt) files, a folder (copied in:
// its Markdown and DocxXML, sub-folders kept, hidden folders, node_modules and target skipped, pictures
// a note shows brought along), DocxXML files. 从其他应用导入… needs the disk: not here.
import { useState } from "react";
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Label, RadioGroup, RadioGroupItem, toast } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import type { Entry, Path, SiyuanImport } from "@quiet/backend";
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

// ---- 导入思源笔记 (siyuan.rs)

/** The words the import writes into the pages (siyuan.rs `labels`). */
const siyuanLabels = () => ({
  attributes: t("思源笔记属性", "SiYuan attributes"), block: t("块", "Block"), name: t("属性", "Attribute"), value: t("值", "Value"),
  document: t("文档", "Document"), query: t("思源笔记嵌入块（查询结果没有导入）：", "SiYuan embed (its query results were not imported):"),
  note: t("文档", "Document"), end: t("（结束）", " (end)"), links: t("（链接）", " (links)"),
});

/** 导入 › 思源笔记…: a `.sy.zip` export into `parent`, one notebook a folder (several in a 思源笔记 folder);
 *  then the toast (siyuan.rs `summary`) and, when something changed form, the 导入报告 page there. */
export async function importSiyuan(c: ShellCtx, parent: Path) {
  const [f] = await pick(".zip,application/zip");
  if (!f || !c.backend.importSiyuan) return;
  if (!f.name.toLowerCase().endsWith(".sy.zip")) return toast(t("这不是思源笔记的导出包（.sy.zip）", "That isn’t a SiYuan export (.sy.zip)"), {}, "error");
  const id = toast(t("正在导入…", "Importing…"), { lasting: true });
  try {
    const r = await c.backend.importSiyuan(parent, f.name, new Uint8Array(await f.arrayBuffer()), siyuanLabels(), t("思源笔记", "SiYuan"));
    let show = r.top;
    if (r.top && noteworthy(r)) {
      const made = await c.backend.create(r.top, t("思源笔记导入报告", "SiYuan Import Report"), "doc");
      await c.backend.save(made.path, new TextEncoder().encode(reportXml(r)), made.gen);
      show = made.path;
    }
    toast.dismiss(id);
    const text = t("已复制 {n} 篇思源笔记文档，原文件保持原样", "{n|one:Copied # SiYuan document|other:Copied # SiYuan documents}; the originals stay as they were", { n: r.docs })
      + (r.failed.length ? t("，{n} 篇导入失败", "{n|one:, # failed|other:, # failed}", { n: r.failed.length }) : "");
    toast(text, {}, r.failed.length ? "error" : "success");
    await c.store.refresh();
    if (show) c.store.open(show === r.top ? { t: "folder", path: show } : { t: "doc", path: show });
  } catch (e) { toast.dismiss(id); failed(e); }
}

const noteworthy = (r: SiyuanImport) => Object.keys(r.degraded).length > 0 || r.block_refs.length > 0 || r.broken_refs.length > 0 || r.databases.length > 0 || r.tables.length > 0
  || r.queries > 0 || r.missing_assets.length > 0 || r.failed.length > 0 || r.flashcards > 0;

/** What a degraded 思源 type became (siyuan.rs `degraded_name`). */
function degradedName(key: string): string {
  const fixed: Record<string, [string, string]> = {
    "kbd": ["键盘按键（kbd）→ 行内代码", "Keyboard keys (kbd) → inline code"], "sup / sub": ["上标、下标 → 普通文字", "Superscript, subscript → plain text"],
    "inline-memo": ["行内备注 → 文字后的灰色括注", "Inline memos → gray note after the text"], "file-annotation-ref": ["PDF 标注引用 → 普通文字", "PDF annotation references → plain text"],
    "NodeTabs": ["标签页 → 加粗的页名和缩进的内容", "Tabs → bold tab name with its content indented"], "NodeMindmap": ["思维导图 → 无序列表", "Mind maps → bulleted list"],
    "NodeHTMLBlock": ["HTML 块 → HTML 代码块", "HTML blocks → HTML code blocks"], "NodeIFrame": ["iframe → 链接", "iframes → links"], "NodeWidget": ["挂件 → 链接", "Widgets → links"],
    "NodeVideo": ["没有找到文件的视频、音频 → 链接", "Video and audio without their file → links"], "NodeAudio": ["没有找到文件的视频、音频 → 链接", "Video and audio without their file → links"],
    "NodeSuperBlock col": ["分栏里的分栏 → 依次排列", "Columns inside columns → one after another"], "NodeAttributeView": ["没有找到数据的数据库 → 数据库 ID", "Databases without their data → database ID"],
    "NodeFootnotesDef": ["脚注 → [^n] 文字", "Footnotes → [^n] text"], "NodeFootnotesRef": ["脚注 → [^n] 文字", "Footnotes → [^n] text"],
    "NodeInlineHTML": ["行内 HTML → 文字", "Inline HTML → text"], "NodeEmojiImg": ["自定义表情 → 文字", "Custom emoji → text"],
  };
  if (fixed[key]) return t(...fixed[key]);
  if (key.startsWith("NodeCodeBlock ")) return t("{a} 图表 → 代码块", "{a} charts → code blocks", { a: key.slice(14) });
  return t("{a} → 文字或其中的块", "{a} → its text or blocks", { a: key });
}

/** What of a database became the nearest 数据表 setting (siyuan.rs `table_loss_name`). */
function tableLossName(key: string): string {
  const fixed: Record<string, [string, string]> = {
    "template": ["模板列 → 导入时算出的文字", "Template fields → the text they showed at import"], "location": ["位置列 → 文字", "Location fields → text"],
    "date-range": ["带结束时间的日期 → 日期列和后面的「（结束）」列", "Dates with an end → the date and an “(end)” field after it"],
    "asset-link": ["资源列里的网址 → 后面的「（链接）」列", "Web links in asset fields → a “(links)” field after it"],
    "bound-block": ["绑定到普通块的行 → 只保留行的文字", "Rows bound to a block that is not a document → their text only"],
    "relation-missing": ["关联到没有导入的数据库 → 文字", "Relations to a database not imported → text"], "rollup-missing": ["经由这种关联的汇总 → 文字", "Rollups through such a relation → text"],
    "filter:group": ["混用「且」「或」的筛选组 → 只保留外层", "Filter groups mixing and/or → the outer group only"], "group-method": ["按区间或日期分组 → 按值分组", "Grouping by range or date → by value"],
    "conditional-colors": ["条件着色 → 未保留", "Conditional colors → not kept"], "view:gallery": ["画廊视图 → 高行表格视图", "Gallery views → grid views with tall rows"],
    "view:list": ["列表视图 → 表格视图", "List views → grid views"], "view:kanban": ["没有按单选分组的看板 → 表格视图", "Kanban views not grouped by a single select → grid views"],
    "view:calendar": ["没有日期列的日历 → 表格视图", "Calendar views without a date field → grid views"],
  };
  if (fixed[key]) return t(...fixed[key]);
  const pre = (p: string) => key.startsWith(p) ? key.slice(p.length) : null;
  if (pre("rollup:") !== null) return t("汇总「{a}」→ 列出所有值", "Rollup “{a}” → listing every value", { a: pre("rollup:")! });
  if (pre("calc:") !== null) return t("列底统计「{a}」→ 未保留", "Column calculation “{a}” → not kept", { a: pre("calc:")! });
  if (pre("filter:") !== null) return t("筛选条件「{a}」→ 去掉了", "Filter condition “{a}” → removed", { a: pre("filter:")! });
  if (pre("view:") !== null) return t("{a} 视图 → 表格视图", "{a} views → grid views", { a: pre("view:")! });
  return key;
}

/** 思源笔记导入报告 as DocxXML (siyuan.rs `report_page`). */
function reportXml(r: SiyuanImport): string {
  const x = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const out: string[] = [`<title>${x(t("思源笔记导入报告", "SiYuan Import Report"))}</title>`];
  const p = (s: string) => out.push(`<p>${x(s)}</p>`), h2 = (s: string) => out.push(`<h2>${x(s)}</h2>`);
  const list = (items: string[]) => out.push(`<ul>${items.map((s) => `<li>${s}</li>`).join("")}</ul>`);
  const plain = (items: string[]) => list(items.map(x));
  const refs = (v: SiyuanImport["block_refs"]) => list(v.map((r) => `<cite type="doc" doc-id="${x(r.page)}" file-type="docx">${x(r.doc)}</cite>${x(t("：", ": ") + r.text)}`));
  const n = (o: Record<string, number>, name: (k: string) => string) => plain(Object.entries(o).map(([k, v]) => t("{a}：{n} 处", "{a}: {n}", { a: name(k), n: v })));
  p(t("从思源笔记导入了 {n} 篇文档。", "{n|one:Imported # document from SiYuan.|other:Imported # documents from SiYuan.}", { n: r.docs }));
  if (Object.keys(r.degraded).length) {
    h2(t("换成相近格式的内容", "Content in the nearest form"));
    p(t("这些内容 Quiet 没有对应的格式，换成了最接近的写法，文字都还在。", "Quiet has no form for these, so they use the nearest one; their text is all there."));
    n(r.degraded, degradedName);
  }
  if (r.block_refs.length) {
    h2(t("改为链接到标题或文档的块引用", "Block references now linking to a heading or document"));
    p(t("这些引用指向文档里的某一块。Quiet 只能链接到文档或标题，所以改为链接到块上方最近的标题，没有标题时链接到块所在的文档，引用的文字不变；同一文档里又没有标题可链的保留为文字。", "These referenced one block in a document. Quiet links to documents and headings only, so they link to the nearest heading above the block, or to its document when there is none, and keep their text; those within the same document with no heading to link to stay text."));
    refs(r.block_refs);
  }
  if (r.broken_refs.length) {
    h2(t("找不到目标的引用", "References without a target"));
    p(t("引用的块不在这次导入的内容里，保留了引用的文字。", "The block they referenced was not in what was imported; their text stays."));
    refs(r.broken_refs);
  }
  if (r.tables.length) {
    h2(t("导入成数据表的数据库", "Databases now data tables"));
    p(t("数据库成了数据表文件，放在所在笔记本的文件夹里；原来的位置嵌入了对应的表和视图。字段、选项、关联、汇总、视图的筛选排序分组都已带过来。", "Each database is now a data table file in its notebook’s folder, embedded where it was with its table and view. Fields, options, relations, rollups and each view’s filters, sorts and groups came along."));
    plain(r.tables.map(([, names]) => names.join(t("、", ", "))));
    if (Object.keys(r.table_losses).length) {
      p(t("这些设置数据表没有对应的做法，换成了最接近的：", "Data tables have no counterpart for these, so they use the nearest one:"));
      n(r.table_losses, tableLossName);
    }
  }
  if (r.databases.length) {
    h2(t("转成静态表格的数据库", "Databases turned into static tables"));
    p(t("这些数据库没能做成数据表文件，在原来的位置成了普通表格，内容是导入时视图里显示的样子，不会再随数据更新。", "These databases could not become data table files, so each is an ordinary table where it was, showing what its view showed at import; it no longer updates."));
    plain(r.databases);
  }
  if (r.embeds + r.queries > 0) {
    h2(t("嵌入块", "Embeds"));
    const items: string[] = [];
    if (r.embeds) items.push(t("{n} 个按块 ID 嵌入的块复制了一份内容", "{n|one:# embed by block ID is now a copy of its content|other:# embeds by block ID are now copies of their content}", { n: r.embeds }));
    if (r.queries) items.push(t("{n} 个查询嵌入块保留了查询语句，没有导入查询结果", "{n|one:# query embed keeps its query; its results were not imported|other:# query embeds keep their queries; their results were not imported}", { n: r.queries }));
    plain(items);
  }
  if (r.missing_assets.length) { h2(t("没有找到的图片和附件", "Images and files not found")); plain(r.missing_assets); }
  if (r.failed.length) { h2(t("未能导入的文档", "Documents not imported")); plain(r.failed); }
  if (r.flashcards) {
    h2(t("闪卡", "Flashcards"));
    p(t("{n} 个块在思源里是闪卡。内容照常导入了，卡包和复习记录没有导入，Quiet 没有闪卡。", "{n|one:# block was a flashcard in SiYuan. Its content is here; its deck and reviews were not imported, as Quiet has no flashcards.|other:# blocks were flashcards in SiYuan. Their content is here; their decks and reviews were not imported, as Quiet has no flashcards.}", { n: r.flashcards }));
  }
  if (r.attributes) {
    h2(t("属性", "Attributes"));
    p(t("{n} 个属性（命名、别名、备注、书签、标签和自定义属性）列在各自文档末尾折叠的「思源笔记属性」标题下。", "{n|one:# attribute (name, alias, memo, bookmark, tags and custom attributes) is listed under the folded “SiYuan attributes” heading at the end of its document.|other:# attributes (names, aliases, memos, bookmarks, tags and custom attributes) are listed under the folded “SiYuan attributes” heading at the end of their documents.}", { n: r.attributes }));
  }
  return out.join("\n") + "\n";
}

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
