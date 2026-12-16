// The document library (fdl_core `Store`) in wasm, for the browser backend (L6) to run in its
// Worker, from its own build (quiet_library: the page's engine without the library is a third
// smaller). The library lives in fdl_core's in-memory file system, which the backend fills from
// OPFS (`seed`) and writes back (`journal`). A page goes to the editor as DocxXML whatever its
// file is (`openDoc`) and comes back so (`saveDoc`, with `DocSession.docxml()`): a Markdown
// file keeps what only the library knows of it (column widths, folds, comments) as on the desktop.
import init, * as w from "#library";

export type DocId = string;

export interface LibEntry {
  id: DocId;
  title: string;
  icon: string | null;
  kind: "doc" | "board" | "table";
  markdown: boolean;
  /** A folder (its row opens the folder page). */
  folder: boolean;
  parent: DocId | null;
  pinned: boolean;
  /** 显示引用列表 turned off for this page (its meta's `refs_hidden`). */
  refsHidden: boolean;
  /** 阅读模式 kept for this page (its meta's `reading`). */
  reading: boolean;
  /** 置顶's own order (`pins::cmp`): its fractional key (`Meta::pin_order`), null for a pin placed by when. */
  pinOrder: string | null;
  /** When it was pinned (ms; 0: not known), ordering the pins without a key: newest first, then `modified`, then id. */
  pinnedAt: number;
  /** 在文件夹内置顶 (#735, `Meta::folder_pinned`): first among its siblings whatever the order, in that
   *  order among themselves (the desktop's folder_page.rs `Order::cmp`; `list()` doesn't sort by it). */
  folderPinned: boolean;
  /** Its 文档信息 row's settings (meta `info`). */
  infoRow: InfoRow;
  /** Milliseconds since 1970, as every time here. */
  created: number;
  modified: number;
  /** Its place among its siblings (a top-level page's `root_order` too), 1 first; 0: never placed
   *  by hand, which sorts before the placed ones, most recently changed first (`Meta::place`). */
  order: number;
  /** A folder's 正文, the document of its own name in it. */
  note: string | null;
  tags: string[];
  /** Relative to the library. */
  path: string;
}

export interface OpenedDoc { id: DocId; docxml: string; markdown: boolean; kind: LibEntry["kind"]; title: string }
export interface Saved {
  modified: number;
  /** The page was changed outside since it was opened and the two were merged: the editor takes this (`receive`). */
  merged: string | null;
}
/** A picture of a folder's 瀑布流 (src/masonry/scan.rs `Pic`): its path from the top-level folder, its
 *  file name, its size in pixels (0 × 0 unread: shown square), times in seconds as `Meta`'s. */
export interface Picture { path: string; name: string; w: number; h: number; modified: number; created: number }
/** UTF-16 `[start, end)` ranges of a text to mark as hits. */
export type Marks = [number, number][];
/** Where the editor finds a body hit (`search::hit_anchor`): pass to `DocSession.bodyHit` once the page is open. */
export interface HitAnchor { term: string; line: string; nth: number }
/** 搜索's toggles (区分大小写, 全词匹配, 只搜标题), and `propKeys`: every searched library's `propKeys()`
 *  when several are searched as one. */
export interface SearchOptions { case?: boolean; word?: boolean; titleOnly?: boolean; propKeys?: string[] }
/** A 搜索 result (the desktop's dialog, `fdl_core::search`): `in` "title" (every term in its title, 拼音 or
 *  alias) or "body" (it opens at `anchor`, its first body hit); `snippet` the summary ("" for none) with
 *  its `hits`; `lines`, up to three further hits on later lines (#467), each opening at its `anchor`. */
export interface Hit {
  id: DocId; title: string; icon: string | null; in: "title" | "body";
  snippet: string; hits: Marks;
  lines: { text: string; hits: Marks; anchor: HitAnchor | null }[];
  anchor: HitAnchor | null;
  tags: string[];
}
/** A chip of the 标签 line (#592): the tag searched for, what it reads, how many pages, whether tags are under it. */
export interface TagChip { tag: string; label: string; count: number; nested: boolean }
/** What 转换为 Markdown cannot keep (`markdown::Loss`) and the desktop's words for it (docmenu.rs
 *  `loss_label`), for its dialog: 「转换为 Markdown？」 「转换后会丢失：{、-joined}。原文件会移到回收站，可以从那里恢复。」 [转换]. */
export const CONVERT_LOSSES = {
  iconCover: ["文档图标和封面", "document icon and cover"],
  colors: ["文字颜色和背景色", "text and background colors"],
  lineBreaks: ["段内换行", "line breaks within a paragraph"],
  align: ["对齐方式", "alignment"],
  indent: ["缩进", "indentation"],
  headingNumbers: ["标题自动编号", "heading numbering"],
  deepHeadings: ["七到九级标题", "headings below level 6"],
  codeOptions: ["代码块名称和自动换行", "code block names and wrapping"],
  callout: ["高亮块", "callouts"],
  grid: ["分栏", "columns"],
  table: ["表格的合并单元格、单元格背景和格内排版", "merged cells, cell colors and layout inside table cells"],
  imageSize: ["图片尺寸和裁剪", "image sizes and cropping"],
  files: ["文件和视频卡片", "file and video cards"],
  objects: ["提及、日期提醒和按钮", "mentions, date reminders and buttons"],
  board: ["画板", "whiteboards"],
  dataTable: ["数据表", "data tables"],
  countdown: ["倒计时", "countdowns"],
  subPages: ["子页面列表", "subpage lists"],
  unknown: ["无法识别的内容（如书签、电子表格）", "content Quiet doesn't recognize (bookmarks, sheets …)"],
  frontMatter: ["文件开头的 YAML 信息（front matter）", "the YAML front matter at the top of the file"],
} as const satisfies Record<string, readonly [string, string]>;
export type ConvertLoss = keyof typeof CONVERT_LOSSES;

/** A page linking to another (`Library.backlinks`). A part with `link` is a mention: show it as a link to that page. */
export interface Backlink {
  id: DocId; title: string; icon: string | null; kind: string; snippet: string;
  lines: { block: number; text: string; parts: { text: string; link: DocId | null }[] }[];
}
/** `deleted`: milliseconds. */
export interface Trashed { id: DocId; title: string; icon: string | null; deleted: number; parent: DocId | null }
/** `ms`: when it was kept, milliseconds. */
export interface LibVersion { name: string; ms: number; size: number; label: string | null }

let ready: Promise<unknown> | null = null;

/** Loads the Worker's wasm (once); `wasm`: a URL, its bytes or a compiled module, default beside the glue. */
export async function loadLibrary(wasm?: URL | string | BufferSource | WebAssembly.Module): Promise<typeof w> {
  ready ??= wasm ? init({ module_or_path: wasm }) : init();
  await ready;
  return w;
}

/** The words 导入思源笔记 writes into the pages (fdl_core `siyuan::Labels`). */
export interface SiyuanLabels { attributes: string; block: string; name: string; value: string; document: string; query: string; note: string; end: string; links: string }
/** What 导入思源笔记 did (fdl_core `siyuan::Report`): `top`, the folder to show. */
export interface SiyuanReport {
  top: DocId | null; docs: number; failed: string[]; degraded: Record<string, number>;
  block_refs: { doc: string; page: string; text: string }[]; broken_refs: { doc: string; page: string; text: string }[];
  embeds: number; queries: number; databases: string[]; tables: [string, string[]][]; table_losses: Record<string, number>;
  missing_assets: string[]; attributes: number; flashcards: number;
}

export class Library {
  private lib: w.Library;
  private constructor(lib: w.Library) { this.lib = lib }

  /** The library at `root` in the in-memory file system (seed its files first, `seed`); `settings`:
   *  the app's settings folder there. `loadLibrary` first. */
  static open(root: string, settings = "/settings"): Library {
    return new Library(w.Library.open(root, settings));
  }
  list(): LibEntry[] { return JSON.parse(this.lib.list()) }
  /** 搜索 as the desktop's dialog: `q` as typed (`tag:读书`, `#读书`, `状态:在读` narrow), titles first, then
   *  bodies; at most `limit`. Several top-level folders: merge their title hits, then their body hits. */
  search(q: string, limit = 50, options: SearchOptions = {}): Hit[] { return JSON.parse(this.lib.search(q, limit, JSON.stringify(options))) }
  /** The 属性 names its pages use (a `key:value` word is a filter where some page has that 属性). */
  propKeys(): string[] { return this.lib.propKeys() }
  /** Each page's tags, for the 标签 line and `#…` completion over every top-level folder at once. */
  pageTags(): string[][] { return JSON.parse(this.lib.pageTags()) }
  /** The tags with how many pages carry each, most used first (`pages`: every library's `pageTags()` together). */
  static tagCounts(pages: string[][]): { tag: string; count: number }[] { return JSON.parse(w.Library.tagCounts(JSON.stringify(pages))) }
  /** The 标签 line over the results for the field's text `raw` (search.rs `search_tags`): with nothing typed
   *  the top level; after `tag:读书 ` what is nested under it (`under`, the path 标签 › 读书); while `#…` /
   *  `tag:…` is typed, what it completes to. At most 12 chips; null: no line. */
  static tagLine(pages: string[][], raw: string): { under: string | null; chips: TagChip[] } | null { return JSON.parse(w.Library.tagLine(JSON.stringify(pages), raw)) }
  /** A chip picked, or Tab on the first (`tagPrefix` not null): the field's next text (`tag:读书 `…). */
  static pickTag(raw: string, tag: string): string { return w.Library.pickTag(raw, tag) }
  /** The tag being typed at the end of the field (`#读` → "读"; "" just after `#`); null when none. */
  static tagPrefix(raw: string): string | null { return w.Library.tagPrefix(raw) ?? null }
  /** 反向引用 (the desktop's app.rs `sync_links`): the pages whose @文档 mentions or 数据表 笔记 cells point
   *  at `id`, in the library's order. Found by id, so a renamed page still is; a line's titles are the
   *  pages' titles now. `lines`: one per block (`block`: its place in the page, to open it there). */
  backlinks(id: DocId): Backlink[] { return JSON.parse(this.lib.backlinks(id)) }
  openDoc(id: DocId): OpenedDoc { return JSON.parse(this.lib.openDoc(id)) }
  saveDoc(id: DocId, docxml: string): Saved { return JSON.parse(this.lib.saveDoc(id, docxml)) }
  closeDoc(id: DocId): void { this.lib.closeDoc(id) }
  create(kind: "doc" | "md" | "board" | "table" | "folder", title: string, parent?: DocId | null): DocId { return this.lib.create(kind, title, parent ?? "") }
  /** 导入思源笔记: a `.sy.zip` export under `parent`; `wrap` names the folder several notebooks go in. */
  importSiyuan(zip: Uint8Array, name: string, parent: DocId | null, labels: SiyuanLabels, wrap: string): SiyuanReport { return JSON.parse(this.lib.importSiyuan(zip, name, parent ?? "", JSON.stringify(labels), wrap)) }
  rename(id: DocId, title: string): void { this.lib.rename(id, title) }
  /** A drop: into folder `parent` (null: the top), before `before` (one of its children; left out:
   *  last); the siblings are numbered by hand, as the desktop's sidebar does. */
  move(id: DocId, parent: DocId | null, before?: DocId | null): void { this.lib.moveTo(id, parent ?? "", before ?? "") }
  /** The same into another top-level folder: the page, or the folder with all it holds, and the
   *  pictures and attachments they use. */
  moveAcross(to: Library, id: DocId, parent: DocId | null, before?: DocId | null): void { this.lib.moveAcross(to.lib, id, parent ?? "", before ?? "") }
  pin(id: DocId, on: boolean): void { this.lib.setPinned(id, on) }
  /** 瀑布流's pictures (the desktop's masonry `scan`): those in `folder` (null: the top-level folder) and,
   *  `deep` (显示子文件夹里的图片), in the folders under it a scan goes into (12 deep, at most 20,000),
   *  less those a page shows (its own, not the folder's). In no order; sizes read from the files' headers
   *  (a picture still in OPFS: its first bytes alone), remembered by length and time. */
  pictures(folder: DocId | null, deep: boolean): Picture[] { return JSON.parse(this.lib.pictures(folder ?? "", deep)) }
  /** 在文件夹内置顶 on or off (#735), in its meta, synced. */
  setFolderPinned(id: DocId, on: boolean): void { this.lib.setFolderPinned(id, on) }
  /** A pin's place in 置顶 (pin_drag.rs: `set_pin(id, Some(Some(key)))`), pinning it if it was not. */
  setPinKey(id: DocId, key: string): void { this.lib.setPinKey(id, key) }
  /** The keys to write for 置顶 in the order wanted (`pins::keys_for`): `order` is every top-level folder's
   *  pins together, `[id, pinOrder]` in the order wanted (the ids opaque: 「root#id」 is fine); back,
   *  `[id, key]` for each that changes, to write with `setPinKey` in its own library. */
  static pinKeysFor(order: [string, string | null][]): [string, string][] { return JSON.parse(w.Library.pinKeysFor(JSON.stringify(order))) }
  /** The key that puts a new pin on top of 置顶 (`pins::top_key`, app.rs `toggle_pin`): `keys`, every pin's
   *  `pinOrder` in 置顶's order. Pin with `setPinKey(id, pinTopKey(…))`, as the desktop does. */
  static pinTopKey(keys: (string | null)[]): string { return w.Library.pinTopKey(JSON.stringify(keys)) }

  /** 显示引用列表 off (the list's ×) or on again, kept in the page's meta and synced, as the desktop. */
  setRefsHidden(id: DocId, hidden: boolean): void { this.lib.setRefsHidden(id, hidden) }
  /** 阅读模式 on or off, kept in the page's meta and synced, as the desktop's `Meta::reading`. */
  setReading(id: DocId, on: boolean): void { this.lib.setReading(id, on) }
  /** The page's file at `path` (the vfs path) is about to be written over by sync: `previous`, its text
   *  now, kept as a version first (`Store::keep_replaced`, the desktop's `objects::before_sync`), with
   *  本机版本历史 on and within 保留份数. False: not one of this folder's pages (nothing kept). */
  keepReplaced(path: string, previous: string): boolean { return this.lib.keepReplaced(path, previous) }
  /** 文档信息 (docinfo.rs): times in ms (created: its front matter's date first), 字数 / 字符数 as `quiet info`
   *  counts them (the title too), size in bytes with the pictures and attachments it shows, the row's settings. */
  docInfo(id: DocId): DocInfo { return JSON.parse(this.lib.docInfo(id)) }
  /** The page's 文档信息 row, kept in its meta and synced (the desktop's `set_info_row`). */
  setInfoRow(id: DocId, row: InfoRow): void { this.lib.setInfoRow(id, row.hidden, row.created, row.modified) }
  /** 斜杠菜单 › 数据库 (view.rs `new_table_file`): a blank table (`name`, its columns `column 1`…) as
   *  `.assets/<uuid>.sqlite` in this library, not a page of its own; the `<datatable src>` naming it. */
  newTableAsset(name: string, column: string): string { return this.lib.newTableAsset(name, column) }
  trash(id: DocId): void { this.lib.trash(id) }
  /** Whether it landed at the top because the page it was under is gone. */
  restore(id: DocId): boolean { return this.lib.restore(id) }
  purge(id: DocId): void { this.lib.purge(id) }
  listTrash(): Trashed[] { return JSON.parse(this.lib.listTrash()) }
  versions(id: DocId): LibVersion[] { return JSON.parse(this.lib.versions(id)) }
  /** A version as DocxXML. */
  version(id: DocId, name: string): string { return this.lib.version(id, name) }
  /** 保存当前版本: false when the newest version already has this text. */
  saveVersion(id: DocId): boolean { return this.lib.saveVersion(id) }
  /** 恢复 a version (the present kept as one first); the page as it now is, as DocxXML. */
  restoreVersion(id: DocId, name: string): string { return this.lib.restoreVersion(id, name) }
  /** 设置 › 版本历史 (the desktop's settings.rs `history_rows`): 保存本机历史版本, on unless turned off. */
  keepsHistory(): boolean { return this.lib.keepsHistory() }
  /** Off keeps the versions there (they can be cleared); only new ones stop. */
  setKeepsHistory(on: boolean): void { this.lib.setKeepsHistory(on) }
  /** 保留份数, 1–30 (20 unless set). */
  historyLimit(): number { return this.lib.historyLimit() }
  /** Clamped to 1–30, the number kept back; fewer trims each page's versions to it now, the newest kept. */
  setHistoryLimit(n: number): number { return this.lib.setHistoryLimit(n) }
  /** What 清除本机历史版本 would delete (its dialog's 「{count} 个版本（{size}）将被删除，无法恢复。」). */
  historyUsage(): { count: number; bytes: number } { return JSON.parse(this.lib.historyUsage()) }
  /** 清除本机历史版本: every version kept here, named ones too; the pages and the cloud's history stay. */
  clearHistory(): void { this.lib.clearHistory() }
  /** 导入最新的开始指南: `bundle` (/guides/{lang}.bin) as a new folder `title` (「Quiet 指南」/「Quiet
   *  Guide」, numbered when taken) first at this library's top, what is here untouched. Its id. */
  importGuides(bundle: Uint8Array, title: string): DocId { return this.lib.importGuides(bundle, title) }
  /** 删除 a version (the desktop's history.rs `delete_selected_version`). */
  deleteVersion(id: DocId, name: string): void { this.lib.deleteVersion(id, name) }
  /** What 转换为 Markdown would drop (`CONVERT_LOSSES` has the words); none for 转换为 Quiet 文档. */
  convertLosses(id: DocId, markdown: boolean): ConvertLoss[] { return JSON.parse(this.lib.convertLosses(id, markdown)) }
  /** 转换为 Markdown / 转换为 Quiet 文档 (`Store::convert`): the same id, the old file in the 回收站, its text
   *  before kept as a version. `warnings` (diagnostics) are shown instead of 「已转换为 …」. */
  convert(id: DocId, markdown: boolean): { warnings: string[] } { return JSON.parse(this.lib.convert(id, markdown)) }
  /** 创建副本 (`Store::duplicate`): a copy of `id` named `title` (「<标题> 副本」) beside it, a folder with all it
   *  holds, what the pages copied mention of each other pointing at the copies. A link left at the original
   *  is one of `warnings`, not a failure. */
  duplicate(id: DocId, title: string): { id: DocId; warnings: string[] } { return JSON.parse(this.lib.duplicate(id, title)) }
  /** 存为模板 (`Store::save_as_template`): a copy of `id` under its own name in the templates folder, made as
   *  `folderName` (模板 / Templates) when there is none. */
  saveAsTemplate(id: DocId, folderName: string): { id: DocId; warnings: string[] } { return JSON.parse(this.lib.saveAsTemplate(id, folderName)) }
  /** 从模板新建 (`Store::from_template`): a copy of template `id` in `parent`, its names and pages with their
   *  placeholders ({{date}}, {{星期}}, {{title}}…) filled at `now` (ms; default: now), weekdays in Chinese
   *  for `zh`, the links between the pages copied pointing at the copies. */
  fromTemplate(id: DocId, parent: DocId | null, zh: boolean, now = Date.now()): { id: DocId; warnings: string[] } {
    return JSON.parse(this.lib.fromTemplate(id, parent ?? "", Math.floor(now / 1000), zh))
  }
  /** The templates folder (模板 / Templates… at this library's top, `template::FOLDER_NAMES`), made as `make`
   *  when there is none and `make` is given; null when there is none. */
  templatesFolder(make?: string): DocId | null { return this.lib.templatesFolder(make ?? "") || null }
  /** 从模板新建's list: the templates folder's pages and folders, in its order. */
  templates(): DocId[] { return this.lib.templates() }
  /** What went wrong quietly (a file it could not read…), since last asked. */
  warnings(): string[] { return this.lib.warnings() }
  dispose(): void { this.lib.free() }

  /** A page with no title is named this on disk (the interface's 未命名文档, `tr(strings, "未命名文档")`);
   *  for every library in this Worker. */
  static setUntitled(name: string): void { w.Library.setUntitled(name) }

  // ---- the in-memory file system (one per Worker, so static: the library's files go in before `open`)

  /** A file as it is on disk already (from OPFS): not a change to write back. */
  static seed(path: string, bytes: Uint8Array): void { w.vfsSeed(path, bytes) }
  static read(path: string): Uint8Array | null { return w.vfsRead(path) ?? null }
  static write(path: string, bytes: Uint8Array): void { w.vfsWrite(path, bytes) }
  static remove(path: string): boolean { return w.vfsRemove(path) }
  /** Names in a folder, a folder's ending in `/`. */
  static readDir(path: string): string[] { return w.vfsList(path) }
  /** A file left in OPFS (`len` bytes, changed at `modifiedMs`), read through the loader when used. */
  static seedBacked(path: string, len: number, modifiedMs: number): void { w.vfsSeedBacked(path, len, modifiedMs) }
  /** Files left in OPFS are read by the Worker's global `quietRead(key)`: synchronous, a Uint8Array or null. */
  static setLoader(): void { w.vfsSetLoader() }
  /** Let go of a file's bytes now kept in OPFS as `path`; false if it changed length or is open. */
  static evict(path: string, len: number): boolean { return w.vfsEvict(path, len) }
  /** The OPFS key of a file not read into memory yet (after a rename or move: where it was). */
  static backingKey(path: string): string | null { return w.vfsBackingKey(path) ?? null }
  /** Start recording the files the library writes or removes; `journal()` hands them over. */
  static record(on = true): void { w.vfsJournal(on) }
  /** The paths written or removed since last asked: read each (`read`; null: removed) into OPFS. */
  static journal(): string[] { return w.takeJournal() }

  // ---- what sync left to settle (fdl_core `remote::cloud::conflict`, records under `local_data_dir()`)

  /** 待确认的改动 of the top-level folder at `root`, `key` its cloud library's id, oldest first. */
  static conflicts(key: string, root: string): ConflictPending[] { return JSON.parse(w.conflicts(key, root)) }
  /** A document's records (`path` in its folder): what was kept and the other side's blocks, for the bars over it. */
  static conflictsOf(key: string, path: string): ConflictRecord[] { return JSON.parse(w.conflictsOf(key, path)) }
  /** A pick on a record (its `record` path) of the folder at `root`: applied to the file, the record gone. */
  static settle(root: string, record: string, pick: "mine" | "theirs" | "both"): void { w.settleConflict(root, record, pick) }
}

/** fdl_core `conflict::Pending`: a record on its file as it is now. */
export interface ConflictPending { record: string; path: string; device: string; time: number; places: number; reverse: boolean; outside: boolean; gone: boolean }
/** fdl_core `conflict::Conflict` with where it is kept (`record`): `theirs` the other side's whole file, base64. */
export interface ConflictRecord { record: string; path: string; theirs: string; theirs_device: string; regions: { parent: number[]; start: number; len: number; ours: string; theirs: string; head?: boolean }[]; time: number; reverse?: boolean; outside?: boolean }

/** store::InfoRow: what a page's 文档信息 row under the title shows (修改时间 alone by default). */
export interface InfoRow { hidden: boolean; created: boolean; modified: boolean }
/** Library.docInfo. */
export interface DocInfo { created: number; modified: number; words: number; chars: number; size: number; row: InfoRow }
