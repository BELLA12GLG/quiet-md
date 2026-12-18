// What every part of the shell reaches: the store, the open documents, the engine, the host's extras.
import { createContext, useContext } from "react";
import type { Engine } from "@quiet/core";
import type { ShellStore } from "./store";
import type { Docs } from "./docs";
import type { ShellBackend } from "./backend";

export interface ShellUi {
  /** 快捷键 (⌘/, docmenu.rs): the drawer of them. */
  shortcuts(open: boolean): void;
  /** 搜索 (⌘J) and 快速打开. */
  search(open: boolean, query?: string): void;
  /** A phone's drawer. */
  drawer(open: boolean): void;
  /** The tree row being renamed (a path), and starting one. */
  rename(path: string | null): void;
  renaming: string | null;
  /** Ask before something that can't be undone. */
  confirm(o: import("./overlays").Confirm): void;
  /** 移动到: pick a folder. */
  moveTo(paths: string[]): void;
  /** 文档信息 of a page. */
  info(path: string | null): void;
  /** 版本历史 of a page. */
  history(path: string | null): void;
  /** 导出 › Markdown's 导出 Markdown 设置 for a page. */
  exportMd(path: string | null): void;
  /** 批量管理 on a folder's page: what is checked (none yet: []), null when it is off. */
  batch: string[] | null;
  setBatch(b: string[] | null): void;
  /** 批量管理 from a top-level folder's menu (local_folders.rs rr-batch, `batch_top`): only its rows check; null,
   *  every row (a folder page's 批量管理, Shift-click). */
  batchTop: string | null;
  /** Into 批量管理 with nothing checked, on `top`'s rows (null: all). */
  startBatch(top: string | null, first?: string[]): void;
  narrow: boolean;
}

export interface ShellCtx {
  store: ShellStore;
  docs: Docs;
  engine: Engine | null;
  backend: ShellBackend;
  ui: ShellUi;
  /** The host's 同步 settings (L6's SyncSettings); none: 设置 says sync comes with the app. */
  syncPanel?: React.ReactNode;
  /** The editor for a page (L2's `<Editor>`), given by the app; none: a read-only preview. */
  Editor?: React.ComponentType<EditorSlotProps>;
  /** A board or 数据库 file's own page (L8's BoardFileView, L7's TablePage), given by the app; none: they open as pages. */
  FileView?: React.ComponentType<FileViewProps>;
}

export interface FileViewProps { path: string; kind: "board" | "table"; dark: boolean }

export interface EditorSlotProps { session: import("@quiet/core").DocSession; path: string; dark: boolean; look: import("./prefs").DocLook; onChange(c: import("@quiet/core").Change): void; rev: number;
  /** A phone's 目录 drawer, opened from the top bar; whether the page has one (the button shows then). */
  outlineOpen?: boolean; onOutlineOpen?(open: boolean): void; onOutlineAvailable?(has: boolean): void;
  /** The page's commands (EditorHooks.onCommands), for the 「…」 menu's 全文评论 and 历史评论. */
  onCommands?(cmds: import("@quiet/editor").EditorCommands | null): void;
  /** Another pane's edits to this page: `apply` subscribed to each Change it made to the shared session. */
  remote?(apply: (c: import("@quiet/core").Change) => void): () => void }

export const Ctx = createContext<ShellCtx | null>(null);
export function useCtx(): ShellCtx { const c = useContext(Ctx); if (!c) throw new Error("outside <Shell>"); return c; }
