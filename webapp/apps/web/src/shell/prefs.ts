// The shell's settings, kept in this browser (localStorage), as the desktop keeps preferences.json
// and settings.json beside the library: what 设置 changes, the sidebar's width and what is open in
// it, each folder page's view, the tabs and splits to come back to.
import { LANGS, type Lang } from "@quiet/ui/i18n";
export type Look = "light" | "dark" | "system";
export type DocLook = "feishu" | "craft";
/** 显示 › 视图 (folder_header.rs `view_menu`): 宫格 ("card"), 列表, 表格. */
export type FolderView = "card" | "list" | "table";
/** 排序 (folder_page.rs `SORTS`, in its order). */
export type SortKey = "manual" | "title" | "created" | "modified" | "visited" | "kind";
export const SORT_KEYS: SortKey[] = ["manual", "title", "created", "modified", "visited", "kind"];
/** 列表's time columns beside 标题 (folder_page.rs `COLS`). */
export type ListCol = "modified" | "created" | "visited";

/** The 排序 every folder follows (Settings' page_sort, page_sort_dir, folders_first), the sidebar's tree too. */
export interface PageSort { sort: SortKey; desc: boolean; foldersFirst: boolean; hiddenCols: ListCol[] }
/** A folder's own: its view, and 仅此文件夹's sort (folder_page.rs `FolderSorts`), which what is under it follows. */
export interface FolderPrefs { view?: FolderView; own?: { sort: Exclude<SortKey, "manual">; desc: boolean } }

export interface Prefs {
  look: Look;
  lang: string | null;
  docLook: DocLook;
  /** 字号: the document's body size (15 is the desktop's). */
  fontSize: number;
  /** 页面宽度: standard, wide or full. */
  pageWidth: "standard" | "wide" | "full";
  sidebarWidth: number;
  sidebarOpen: boolean;
  /** Sections folded in the sidebar: "pinned", or a top-level folder's path. */
  folded: string[];
  /** Folders open in the sidebar's tree, by path. Only what the person opened: never opened for them. */
  expanded: string[];
  folders: Record<string, FolderPrefs>;
  pageSort: PageSort;
  /** When each page was last opened here (最近访问), by path. */
  visited: Record<string, number>;
  /** 编辑: the typing helpers (`editor::core::Typing`). */
  typing: { mdShortcuts: boolean; autoPair: boolean; smartPunct: boolean; cjkSpacing: boolean; calc: boolean; codeIndent: 0 | 2 | 4; backspaceToTitle: boolean };
  spellCheck: boolean;
  /** Opened lately, newest first (快速打开 lists these before typing). */
  recent: string[];
  /** Shortcuts rebound in 设置 › 快捷键: action → keys. */
  keys: Record<string, string>;
  /** The hand order of a folder's children where the host keeps none (a sidebar drag), by the folder's path. */
  order: Record<string, string[]>;
  /** Pages whose 目录 is pinned open beside them; the rest show its button only, as a page's meta
   *  `catalogue_closed` defaults to true on the desktop (fdl_core store.rs). The desktop keeps it in
   *  the page's meta, which the backend contract doesn't carry yet: here, by path. */
  outlinePinned: string[];
  /** 通用: the name and picture on comments and versions, 启动时打开, 网页搜索. */
  name: string;
  avatar: string | null;
  start: "last" | "folder";
  webSearch: "google" | "bing" | "baidu" | "duckduckgo";
  /** 网络与隐私 › 自动下载网络图片 (settings.rs `remote_images`): off, a web picture waits for a click. */
  remoteImages: boolean;
  /** 外观: 动画, 表情样式, 界面字号. */
  motion: "calm" | "rich";
  emoji: "fluent" | "system";
  uiSize: "small" | "standard" | "large";
  /** 编辑: 插入菜单样式, 快捷新建默认类型. */
  insert: "list" | "tiles";
  quickNew: "last" | "doc" | "md";
}

export const DEFAULTS: Prefs = {
  look: "system", lang: null, docLook: "feishu", fontSize: 15, pageWidth: "standard",
  sidebarWidth: 280, sidebarOpen: true, folded: [], expanded: [], folders: {},
  pageSort: { sort: "manual", desc: false, foldersFirst: true, hiddenCols: [] }, visited: {},
  typing: { mdShortcuts: true, autoPair: false, smartPunct: false, cjkSpacing: false, calc: false, codeIndent: 4, backspaceToTitle: true },
  spellCheck: false, recent: [], keys: {}, order: {}, outlinePinned: [],
  name: "", avatar: null, start: "folder", webSearch: "google", remoteImages: true, motion: "calm", emoji: "fluent", uiSize: "standard", insert: "list", quickNew: "last",
};

/** The direction an order sorts by the first time it is picked (`PageSort::default_dir`). */
export const defaultDesc = (k: SortKey) => !(k === "title" || k === "kind");

const KEY = "quiet.shell.prefs";

export function loadPrefs(storage: Storage | null = globalThis.localStorage ?? null): Prefs {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const p = JSON.parse(raw) as Partial<Prefs>;
    const out = { ...structuredClone(DEFAULTS), ...p, typing: { ...DEFAULTS.typing, ...p.typing }, pageSort: { ...DEFAULTS.pageSort, ...p.pageSort } };
    // a folder's prefs before 2026-12-16 ({view, sort, desc, foldersFirst}): its sort became its own
    for (const [k, v] of Object.entries(out.folders) as [string, FolderPrefs & { sort?: SortKey; desc?: boolean }][]) {
      if (v.sort === undefined) continue;
      out.folders[k] = { view: v.view, ...(v.sort !== "manual" && { own: { sort: v.sort, desc: !!v.desc } }) };
    }
    return out;
  } catch { return structuredClone(DEFAULTS); }
}

export function savePrefs(p: Prefs, storage: Storage | null = globalThis.localStorage ?? null) {
  try { storage?.setItem(KEY, JSON.stringify(p)); } catch { /* full or private: kept for this visit only */ }
}

export const SIDEBAR_MIN = 240, SIDEBAR_MAX = 800, SIDEBAR_MIN_CONTENT = 540;

/** The language picked in Settings, if one was: read before the shell mounts, so the first paint is in it. */
export function savedLang(storage: Storage | null = globalThis.localStorage ?? null): Lang | null {
  try { const l = (JSON.parse(storage?.getItem(KEY) ?? "{}") as Partial<Prefs>).lang; return l && (LANGS as readonly string[]).includes(l) ? l as Lang : null; } catch { return null; }
}
