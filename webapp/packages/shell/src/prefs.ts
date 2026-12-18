// The shell's settings, kept in this browser (localStorage), as the desktop keeps preferences.json
// and settings.json beside the library: what 设置 changes, the sidebar's width and what is open in
// it, each folder page's view, the tabs and splits to come back to.
import { LANGS, type Lang } from "@quiet/ui/i18n";
export type Look = "light" | "dark" | "system";
/** 文档主题 (themes.rs BUNDLED): the four the desktop ships, by its ids. */
export type DocLook = "craft" | "feishu" | "notion" | "obsidian";
/** 显示 › 视图 (folder_header.rs `view_menu`): 宫格 ("card"), 列表, 表格. */
import type { MasonryLook } from "./masonry-layout";
export type FolderView = "card" | "list" | "table" | "masonry";
/** 排序 (folder_page.rs `SORTS`, in its order). */
export type SortKey = "manual" | "title" | "created" | "modified" | "visited" | "kind";
export const SORT_KEYS: SortKey[] = ["manual", "title", "created", "modified", "visited", "kind"];
/** 列表's time columns beside 标题 (folder_page.rs `COLS`). */
export type ListCol = "modified" | "created" | "visited";

/** The 排序 every folder follows (Settings' page_sort, page_sort_dir, folders_first), the sidebar's tree too. */
export interface PageSort { sort: SortKey; desc: boolean; foldersFirst: boolean; hiddenCols: ListCol[] }
/** A folder's own: its view, and 仅此文件夹's sort (folder_page.rs `FolderSorts`), which what is under it follows. */
/** `masonry`: its 瀑布流's 大小 and 间距 (0–1) and 显示子文件夹里的图片 (masonry/mod.rs Look). */
export interface FolderPrefs { view?: FolderView; own?: { sort: Exclude<SortKey, "manual">; desc: boolean }; masonry?: MasonryLook }

export interface Prefs {
  look: Look;
  lang: string | null;
  docLook: DocLook;
  /** 外观 › 文档 as the desktop's Preferences keeps them (settings.rs appearance_page, themes.rs):
   *  正文字号 "" (the theme's), "small" / "large" / "xlarge" (−1 / +2 / +4 on it) or a size in pt
   *  ("17", 12–28); 行高 "" / "compact" (1.4) / "loose" (1.85) or a multiple ("1.7", 1.2–2.5); 段间距 "" /
   *  "compact" / "loose" or pt ("12", 0–40); 标题 "" / "small" / "hidden". */
  docSize: string;
  lineHeight: string;
  paraGap: string;
  /** 默认页宽: standard, wide or full. */
  pageWidth: "standard" | "wide" | "full";
  titleSize: "" | "small" | "hidden";
  /** 文档信息 / 文档属性 under the title, both off as the desktop's. */
  docInfo: boolean;
  docProps: boolean;
  /** 文档大纲: its side, or none (hide_outline / outline_right). */
  outline: "left" | "right" | "off";
  /** 界面字体 / 文档字体 / 代码字体: a family's name, "" the system's (界面) or the theme's. */
  uiFont: string;
  docFont: string;
  codeFont: string;
  /** 第二字体 (fallback_family): what 文档字体 / 代码字体 lack comes from it first; "" the system's. */
  fallbackFont: string;
  /** The font lists' 收藏 (font_favorites, one list for the three) and 最近使用 by list (recent_*_fonts: newest first, 10 kept). */
  fontFavorites: string[];
  fontRecent: { ui: string[]; doc: string[]; code: string[]; fallback: string[] };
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
  /** The top-level folders' order, dragged by their headings under 手动排序 (sidebar_drag.rs `arrange_tops`);
   *  one not in it after the others, in the host's order. */
  topOrder: string[];
  /** 置顶's own order, dragged in its list (sidebar.rs pins, `end_pin_drag`); a pin not in it after the others. */
  pinOrder: string[];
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
  /** 点击文件夹名时展开 (settings.rs folder_name_unfolds, #736): a folder's name folds and unfolds it as it opens
   *  its page; off, only its arrow does. */
  folderNameUnfolds: boolean;
  /** 搜索范围 (search.rs #744): the top-level folder in front only, where there are several. */
  searchHere: boolean;
  /** 隐藏引用列表 without asking (its 「不再提示」; settings.rs refs_hide_no_ask). */
  refsHideNoAsk: boolean;
  /** 编辑 as settings.rs editing_page, the desktop's names and defaults: Vim, 代码块自动换行, 粘贴其他应用的
   *  内容 (只粘贴文字), 平滑光标 / 打字机模式 / 段落聚焦, 插入图片的默认宽度 ("" 原始大小, "25", "half",
   *  "75", "fit") and 对齐 ("" 居中, "left"), 评论栏 ("" 始终显示, "demand" 需要时打开). */
  vim: boolean;
  codeWrap: boolean;
  pastePlain: boolean;
  smoothCaret: boolean;
  typewriter: boolean;
  paraFocus: boolean;
  imageWidth: "" | "25" | "half" | "75" | "fit";
  imageAlign: "" | "left";
  commentPane: "" | "demand";
  /** The colour panel's (overlays.rs), this device's alone as the desktop's preferences.json keeps them:
   *  最近使用 (custom_colors: up to 8, newest first, no twice), 我的配色 (color_presets: up to 8 pairs, ⌃⌥1–8),
   *  the colours last put on (last_colors, ⌘⌥H). */
  customColors: string[];
  colorPresets: { text: string | null; bg: string | null }[];
  lastColors: { text: string | null; bg: string | null } | null;
}

export const DEFAULTS: Prefs = {
  look: "system", lang: null, docLook: "feishu", docSize: "", lineHeight: "", paraGap: "", pageWidth: "standard",
  titleSize: "", docInfo: false, docProps: false, outline: "left", uiFont: "", docFont: "", codeFont: "", fallbackFont: "", fontFavorites: [], fontRecent: { ui: [], doc: [], code: [], fallback: [] },
  sidebarWidth: 280, sidebarOpen: true, folded: [], expanded: [], folders: {},
  pageSort: { sort: "manual", desc: false, foldersFirst: true, hiddenCols: [] }, visited: {},
  typing: { mdShortcuts: true, autoPair: false, smartPunct: false, cjkSpacing: false, calc: false, codeIndent: 4, backspaceToTitle: true },
  spellCheck: false, recent: [], keys: {}, order: {}, topOrder: [], pinOrder: [], outlinePinned: [],
  name: "", avatar: null, start: "last", webSearch: "google", remoteImages: true, motion: "calm", emoji: "fluent", uiSize: "standard", insert: "list", quickNew: "last", refsHideNoAsk: false, folderNameUnfolds: true, searchHere: false,
  vim: false, codeWrap: false, pastePlain: false, smoothCaret: false, typewriter: false, paraFocus: false, imageWidth: "", imageAlign: "", commentPane: "",
  customColors: [], colorPresets: [], lastColors: null,
};

/** The direction an order sorts by the first time it is picked (`PageSort::default_dir`). */
export const defaultDesc = (k: SortKey) => !(k === "title" || k === "kind");

const KEY = "quiet.shell.prefs";

export function loadPrefs(storage: Storage | null = globalThis.localStorage ?? null): Prefs {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const p = JSON.parse(raw) as Partial<Prefs>;
    const out = { ...structuredClone(DEFAULTS), ...p, typing: { ...DEFAULTS.typing, ...p.typing }, fontRecent: { ...DEFAULTS.fontRecent, ...p.fontRecent }, pageSort: { ...DEFAULTS.pageSort, ...p.pageSort } };
    // 字号 before 2026-12-16, a size in px (14 / 15 / 17 / 19): the desktop's presets by name
    const old = (p as { fontSize?: number }).fontSize;
    if (old !== undefined && p.docSize === undefined) out.docSize = ({ 14: "small", 17: "large", 19: "xlarge" } as Record<number, string>)[old] ?? "";
    delete (out as { fontSize?: number }).fontSize;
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
