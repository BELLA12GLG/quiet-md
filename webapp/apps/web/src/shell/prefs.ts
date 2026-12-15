// The shell's settings, kept in this browser (localStorage), as the desktop keeps preferences.json
// and settings.json beside the library: what 设置 changes, the sidebar's width and what is open in
// it, each folder page's view, the tabs and splits to come back to.
import { LANGS, type Lang } from "@quiet/ui/i18n";
export type Look = "light" | "dark" | "system";
export type DocLook = "feishu" | "craft";
export type FolderView = "card" | "list";
export type SortKey = "manual" | "modified" | "created" | "title";

export interface FolderPrefs { view: FolderView; sort: SortKey; desc: boolean; foldersFirst: boolean }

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
  typing: { mdShortcuts: true, autoPair: false, smartPunct: false, cjkSpacing: false, calc: false, codeIndent: 4, backspaceToTitle: true },
  spellCheck: false, recent: [], keys: {}, order: {}, outlinePinned: [],
  name: "", avatar: null, start: "folder", webSearch: "google", remoteImages: true, motion: "calm", emoji: "fluent", uiSize: "standard", insert: "list", quickNew: "last",
};

export const FOLDER_DEFAULT: FolderPrefs = { view: "card", sort: "manual", desc: false, foldersFirst: true };

const KEY = "quiet.shell.prefs";

export function loadPrefs(storage: Storage | null = globalThis.localStorage ?? null): Prefs {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const p = JSON.parse(raw) as Partial<Prefs>;
    return { ...structuredClone(DEFAULTS), ...p, typing: { ...DEFAULTS.typing, ...p.typing } };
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
