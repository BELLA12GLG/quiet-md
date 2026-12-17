// Where files live and how they sync, one implementation per host: the browser (L6: the sync
// Worker over OPFS, fdl_core's Store and sync in wasm), the phone (L9: Tauri, fdl_core natively on
// real files) and the agent panel (L10: MCP tools/call to the local `quiet` CLI). The views only
// know this interface. Kept by the platform line (L6/L9/L10/L11); additions are fine, a change to
// what is here is told to every line first.
//
// Every time here is milliseconds since 1970 (Entry.created / modified, Trashed.deleted, Version.at),
// whatever the host keeps on disk (fdl_core's index has seconds: the host converts).

export type Path = string;

export interface Root { path: Path; name: string; kind: "cloud" | "local" | "device"; locked?: boolean }

export interface Entry {
  path: Path;
  title: string;
  kind: "doc" | "md" | "board" | "table" | "folder" | "file";
  /** The folder a document is the 正文 of, or the parent page. */
  parent: Path | null;
  modified: number;
  created: number;
  pinned: boolean;
  /** 置顶's own order, as the library keeps it (fdl_core pins.rs: the meta's `pin_order`, a fractional key,
   *  synced with the library): null, a pin not placed yet; absent, a backend that doesn't say (the shell
   *  keeps an order of its own). */
  pinOrder?: string | null;
  /** When it was pinned (ms; the meta's `pinned_at`): unplaced pins come newest first. */
  pinnedAt?: number;
  /** 显示引用列表 turned off for this page (the desktop's meta `refs_hidden`, synced). */
  refsHidden?: boolean;
  /** 阅读模式 kept for this page (the desktop's meta `reading`, synced): it opens in reading mode. */
  reading?: boolean;
  /** Its 文档信息 row under the title (the desktop's meta `info`, synced); absent: 修改时间 alone. */
  infoRow?: InfoRow;
  icon: string | null;
  /** The file's generation: a save carries the one it was read at (cloud-sync.md §12.3). */
  gen: number;
  /** Its place among its siblings, a top-level page's `root_order` too: 1 first; 0 (or absent) never
   *  placed by hand, sorted before the placed ones, most recently changed first (fdl_core `Meta::place`). */
  order?: number;
  /** A folder's 正文: the page of its own name in it, opened with the folder. */
  note?: Path | null;
  tags?: string[];
  /** 在文件夹内置顶 (the meta's `folder_pinned`, folder_page.rs): first among its siblings whatever the sort. */
  folderPinned?: boolean;
  /** The file, relative to its top-level folder. */
  file?: string;
}

/** Where a body hit opens (fdl_core `search::hit_anchor`): the editor's `bodyHit(term, line, nth)` finds it. */
/** A picture of a folder's 瀑布流: its path from the top-level folder, its file name, its size in pixels
 *  (0 × 0 unread: shown square), times in seconds. */
export interface Picture { path: string; name: string; w: number; h: number; modified: number; created: number }
export interface HitAnchor { term: string; line: string; nth: number }
export interface SearchOptions { case?: boolean; word?: boolean; titleOnly?: boolean }
/** A 搜索 result. `in`: all its terms in the title, or in the text (opening at `anchor`); `hits`: the
 *  snippet's marks (UTF-16); `lines`: up to three further hits on later lines (#467), each opening at its own;
 *  `block`: the block that matched, where a host knows it and not an anchor. */
export interface SearchHit {
  path: Path; title: string; snippet: string; in?: "title" | "body"; hits?: [number, number][];
  lines?: { text: string; hits: [number, number][]; anchor: HitAnchor | null }[];
  anchor?: HitAnchor | null; tags?: string[]; block?: string;
}
export interface TagLine { under: string | null; prefix: string | null; chips: { tag: string; label: string; count: number; nested: boolean }[] }

export interface Trashed { path: Path; title: string; icon: string | null; deleted: number; parent: Path | null }

export interface Opened { bytes: Uint8Array; gen: number; kind: "xml" | "md" }

export interface SyncState {
  signedIn: boolean;
  /** Who is signed in; `picture` their Google avatar's URL, where there is one (cloud `User.picture`). */
  account: { email: string; name: string; picture?: string | null } | null;
  status: "idle" | "syncing" | "offline" | "error" | "locked";
  message?: string;
  unsynced: number;
  /** Each synced top-level folder that wants a look (cloud/ui/sidebar.rs `mark`), by its path: up to date
   *  it is absent. `line` is what the mark's tooltip says. */
  roots?: Record<Path, RootSync>;
  /** The synced top-level folders up to date (cloud/ui/sidebar.rs `cloud`: the cloud a hovered heading
   *  shows), by path; `encrypted`: end to end. */
  synced?: Record<Path, { encrypted: boolean }>;
  /** The files with edits to review (sidebar.rs 949-956, 有改动待确认), each `<top-level folder>/<file>`. */
  pending?: string[];
}

/** What 导入思源笔记 did (fdl_core `siyuan::Report`), `top` the folder to show. */
/** A page linking to another (`Backend.backlinks`). */
/** 设置 › 版本历史, as `Backend.localHistory` reads it. */
export interface LocalHistory { keep: boolean; limit: number; count: number; bytes: number }

export interface Backlink {
  path: Path; title: string; icon: string | null; kind: string; snippet: string;
  lines: { block: number; text: string; parts: { text: string; link: Path | null }[] }[];
}

export interface SiyuanImport {
  top: Path | null; docs: number; failed: string[]; degraded: Record<string, number>;
  block_refs: { doc: string; page: string; text: string }[]; broken_refs: { doc: string; page: string; text: string }[];
  embeds: number; queries: number; databases: string[]; tables: [string, string[]][]; table_losses: Record<string, number>;
  missing_assets: string[]; attributes: number; flashcards: number;
}

export interface RootSync { state: "syncing" | "downloading" | "paused" | "offline" | "attention"; line: string }

export interface Version { id: string; at: number; device: string; size: number }

/** What `save` rejects with. `saved`: the host has already merged the edit in (three-way, against the
 *  gen it was opened at) and written the merge: take `conflict` in as the document's new state, no
 *  further save needed. Without it the save didn't happen: merge `conflict` and save again. */
export interface Conflict { conflict: Opened; saved?: boolean }

/** A copy made (创建副本, 存为模板, 从模板新建): its path; what went wrong without failing it (a link
 *  left pointing at the original), to toast. */
export interface Copied { path: Path; warnings: string[] }

export interface Backend {
  readonly host: "web" | "mobile" | "panel";
  /** Whether what is written is kept (the web: OPFS with sync access handles, as the backend actually
   *  writes; false: memory only, lost with the tab, 「不能本地保存」). Absent: always kept (a disk). On
   *  the web undefined until the backend has started (`ready()` doesn't wait for it: watch its state). */
  readonly persistent?: boolean;
  ready(): Promise<void>;
  roots(): Promise<Root[]>;
  list(root: Path): Promise<Entry[]>;
  open(path: Path): Promise<Opened>;
  /** Write a document; resolves with the new gen, or rejects with a `Conflict`. */
  save(path: Path, bytes: Uint8Array, baseGen: number): Promise<number>;
  create(folder: Path, title: string, kind: Entry["kind"]): Promise<Entry>;
  rename(path: Path, title: string): Promise<Path>;
  /** A drop: into folder `to` (a folder, a page, or a top-level folder's path; another top-level
   *  folder than the one they are in is fine, their pictures and attachments go along), before
   *  `before` (one of `to`'s children; left out: last), in the order given. */
  move(paths: Path[], to: Path, before?: Path): Promise<void>;
  trash(paths: Path[]): Promise<void>;
  pin(path: Path, on: boolean): Promise<void>;
  /** 置顶 dragged into the order `paths` (every pin, across the top-level folders), written to the library as
   *  the desktop does (pins.rs `keys_for`: the moved pin alone, mostly), so it syncs; false where the library
   *  can't keep it yet (the shell keeps the order itself then). */
  setPinOrder?(paths: Path[]): Promise<boolean>;
  /** 显示引用列表 off (the list's ×, 「不再提示」 being the page's own) or on again (its page menu), as
   *  the desktop's app.rs `set_refs_hidden`: in the page's meta, synced; the entry's `refsHidden` after. */
  setRefsHidden?(path: Path, hidden: boolean): Promise<void>;
  /** 阅读模式 on or off for the page (⌃⌥V / ⌃⌥E, its menu), kept in its meta and synced as the desktop's
   *  `Meta::reading`; the entry's `reading` after. */
  setReading?(path: Path, on: boolean): Promise<void>;
  /** 文档信息 (docinfo.rs `open_doc_info`) of the page as saved: times in ms (created: its front matter's
   *  date first), 字数 / 字符数 counted as the desktop and `quiet info` count them (the title too), its size
   *  in bytes with the pictures and attachments it shows, and its row's settings. Save an open page
   *  first (the desktop flushes), or count its unsaved text with `DocSession.stats`. */
  docInfo?(path: Path): Promise<DocInfo>;
  /** 选择要展示的文档信息 / 隐藏文档信息 / 展示文档信息: the page's row, kept in its meta and synced as the
   *  desktop's `set_info_row` keeps it; the entry's `infoRow` after. */
  setInfoRow?(path: Path, row: InfoRow): Promise<void>;
  /** 斜杠菜单 › 数据库 (the desktop's editor/view.rs `new_table_file`): a blank table (「未命名数据库」,
   *  「文本 1」… in the interface's language) as `<uuid>.sqlite` in the assets of `page`'s top-level folder,
   *  synced, not a page of its own. The `<datatable src>` for it (from the library's top, as the desktop
   *  writes it: `.assets/<uuid>.sqlite`), for `EditorHooks.newDataTable`. */
  newTableAsset?(page: Path): Promise<string>;
  /** A picture or attachment as a URL the page can show (blob: on the web). */
  assetUrl(doc: Path, src: string): Promise<string>;
  putAsset(doc: Path, name: string, bytes: Uint8Array): Promise<string>;
  /** 导入思源笔记 (a `.sy.zip` export) under `at`: the folder to show and what changed form. */
  importSiyuan?(at: Path, name: string, zip: Uint8Array, labels: Record<string, string>, wrap: string): Promise<SiyuanImport>;
  /** A page's file written as it is, not as the page (导入 Markdown 文件 keeps the file's own text). */
  writeFile?(path: Path, bytes: Uint8Array): Promise<number>;
  /** 反向引用: the pages whose @文档 mentions (or 数据表 笔记 cells) point at `path`, in the library's order,
   *  as the desktop lists them (app.rs `sync_links`). Found by id, so a renamed or moved page still is; a
   *  line's titles are the pages' titles now. `lines`: one per block, `block` its place in the page (to
   *  open it there); a part with `link` is a mention of that page. */
  backlinks?(path: Path): Promise<Backlink[]>;
  /** 搜索 (the desktop's dialog, fdl_core::search): every title hit across the top-level folders, then every
   *  body hit, `limit` in all. `options`: 区分大小写, 全词匹配, 只搜标题. */
  search(query: string, limit?: number, options?: SearchOptions): Promise<SearchHit[]>;
  /** 搜索's 标签 line for the field's text `raw` (#592): the chips (the top level; under `under` after
   *  `tag:读书 `; completions while one is typed, `prefix` it), 12 at most; null: none. */
  tagLine?(raw: string): Promise<TagLine | null>;
  /** A chip picked (or Tab on the first while `prefix`), or a part of the path over the chips: the field's next text. */
  pickTag?(raw: string, tag: string): Promise<string>;
  /** 在文件夹内置顶 on or off (folder_page.rs: the meta's `folder_pinned`). */
  setFolderPinned?(path: Path, on: boolean): Promise<void>;
  /** 瀑布流's pictures (masonry/scan.rs): those in `folder` (a top-level folder or a folder entry) and,
   *  `deep`, under it, less those a page shows; in no order. */
  pictures?(folder: Path, deep: boolean): Promise<Picture[]>;
  versions(path: Path): Promise<Version[]>;
  version(path: Path, id: string): Promise<Opened>;

  // What a host may lack (the agent panel, a read-only folder): the views hide what needs a missing one.
  /** The editor closed the page. */
  close?(path: Path): Promise<void>;
  listTrash?(root: Path): Promise<Trashed[]>;
  /** Out of 回收站; true when it went to the top because the folder it was in is gone. */
  restore?(path: Path): Promise<boolean>;
  purge?(path: Path): Promise<void>;
  /** 恢复: the present kept as a version first; the page as it now is. */
  restoreVersion?(path: Path, id: string): Promise<Opened>;
  /** 保存当前版本: false when the newest version already has this text. */
  saveVersion?(path: Path): Promise<boolean>;
  /** 设置 › 编辑 › 版本历史 (the desktop's settings.rs `history_rows`), every top-level folder's history
   *  here at once: 保存本机历史版本, 保留份数 (1–30, 20 unless set), what 清除本机历史版本 would delete. */
  localHistory?(): Promise<LocalHistory>;
  /** Off (asked first: 「不再保存本机历史版本？」) keeps the versions there; only new ones stop. On at once. */
  setKeepsHistory?(on: boolean): Promise<void>;
  /** Clamped to 1–30, the number kept back; fewer trims each page's versions to it now, the newest kept. */
  setHistoryLimit?(n: number): Promise<number>;
  /** 清除本机历史版本 (asked first, with `localHistory`'s count and bytes): every version kept in this
   *  browser, named ones too. The pages and the cloud's history stay (not `clearHistory`, the cloud's). */
  clearLocalHistory?(): Promise<void>;
  /** 关于 › 导入最新的开始指南 (the desktop's transfer.rs `import_guides`): this build's guides, in the
   *  interface's language, as a new folder 「Quiet 指南」/「Quiet Guide」 (numbered when taken) first at
   *  the top of `root` (else the first top-level folder); what is there stays as it was. The folder,
   *  to show in the sidebar with its first page opened (toast 「已导入「{folder}」到「{root}」」). */
  importGuides?(root?: Path): Promise<Path>;
  /** 删除 a version (版本历史's row menu; history.rs `delete_selected_version`). */
  deleteVersion?(path: Path, id: string): Promise<void>;
  /** What 转换为 Markdown would drop (keys of @quiet/core's `CONVERT_LOSSES`): none, convert straight away;
   *  some, ask first, listing them (docmenu.rs `ask_convert`). Always none to a Quiet document. */
  convertLosses?(path: Path, markdown: boolean): Promise<string[]>;
  /** 转换为 Markdown / 转换为 Quiet 文档 (the desktop's `Store::convert`): the page written in the other
   *  format beside it under the same path (its id kept, so its place, settings, history and the links to it
   *  stay), its text before kept as a version, the old file in the 回收站. The open page is to be opened
   *  again. `warnings`: shown instead of 「已转换为 Markdown」/「已转换为 Quiet 文档」. */
  convert?(path: Path, markdown: boolean): Promise<{ warnings: string[] }>;
  /** 创建副本 (the desktop's `Store::duplicate`, docmenu.rs `copy_docs`): a copy of `path` named `title`
   *  (「<标题> 副本」) beside it — a page of any kind, or a folder with all it holds (its 正文 named after the
   *  copy); what the pages copied mention of each other points at the copies. `warnings`: toasted. */
  duplicate?(path: Path, title: string): Promise<Copied>;
  /** 存为模板 (templates.rs `save_as_template`): a copy of `path` (a page or a folder) under its own name in
   *  its top-level folder's templates folder, made as `folderName` (tr「模板」「Templates」) when there is none. */
  saveAsTemplate?(path: Path, folderName: string): Promise<Copied>;
  /** 从模板新建 (templates.rs `new_from_template`): a copy of `template` (one of `templates(root)`) in `parent`
   *  (a folder or the top-level folder, the template's own), its names and pages with their placeholders
   *  filled now (`template::fill_doc`); `zh`: weekdays in Chinese (a Chinese interface). */
  fromTemplate?(template: Path, parent: Path, zh: boolean): Promise<Copied>;
  /** The templates folder of top-level folder `root` (模板 / Templates… at its top, any of the core's
   *  `template::FOLDER_NAMES`), made as `make` when there is none and `make` is given (打开模板文件夹). */
  templatesFolder?(root: Path, make?: string): Promise<Path | null>;
  /** 从模板新建's list for a page made in `root`: its templates folder's pages and folders, in its order. */
  templates?(root: Path): Promise<Path[]>;
  /** A new top-level folder (the browser: one kept in this browser). */
  newRoot?(name: string): Promise<Path>;
  renameRoot?(root: Path, name: string): Promise<void>;
  /** 打开文件夹…: a folder on this device picked with the system's picker and edited where it is
   *  (a browser on a computer: File System Access; Android: the Storage Access Framework); a root
   *  of kind "device". Its path, or null when the picker was closed. Present only where it works. */
  addFolder?(): Promise<Path | null>;
  /** 不再在 Quiet 中打开: such a folder no longer opened here (its files stay where they are). */
  forgetFolder?(root: Path): Promise<void>;
  /** Changes made elsewhere (sync, another tab, the desktop app, an agent). */
  onChange(cb: (paths: Path[]) => void): () => void;
  sync(): SyncState;
  onSync(cb: (s: SyncState) => void): () => void;
  /** 数据库: the table engine's calls (fdl_core `table`), bytes in and out. */
  table(call: string, args: unknown): Promise<unknown>;
}

/** store::InfoRow: what a page's 文档信息 row under the title shows (修改时间 alone by default). */
export interface InfoRow { hidden: boolean; created: boolean; modified: boolean }
/** Backend.docInfo. */
export interface DocInfo { created: number; modified: number; words: number; chars: number; size: number; row: InfoRow }
