// The 画板 (L8, with Excalidraw) and 数据库 (L7) packages, 设置 and the sign-in page load when a page first needs them, not
// with the app: a first visit opens on the guides without them. Their blocks are registered with
// the editor at once, as stand-ins that draw the real block once its package is in.
import { Suspense, lazy, type ComponentType } from "react";

type Board = typeof import("@quiet/board");
type Table = typeof import("@quiet/table");
let board: Promise<Board> | null = null, table: Promise<Table> | null = null;
/** The table package once loaded: what changed outside reaches the tables showing it (App.tsx). */
export let tableNow: Table | null = null;
export const loadBoard = () => board ??= import("@quiet/board");
type Slots = { registerBlock(t: string, C: ComponentType<any>): void };
let slots: Slots | null = null;
export const loadTable = () => table ??= import("@quiet/table").then((m) => { tableNow = m; if (slots) m.install(slots); return m; });

/** A block (or page) of a package not loaded yet: nothing while it comes (a moment), then the real one. */
function later<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  const L = lazy(async () => ({ default: await load() }));
  return (p: P) => <Suspense fallback={null}><L {...p} /></Suspense>;
}

export const BoardBlock = later(() => loadBoard().then((m) => m.BoardBlock as ComponentType<any>));
export const DataTableBlock = later(() => loadTable().then((m) => m.DataTableBlock as ComponentType<any>));
export const BoardFileView = later(() => loadBoard().then((m) => m.BoardFileView));
export const TablePage = later(() => loadTable().then((m) => m.TablePage));
/** The sign-in page and Settings › 同步 (with its QR code), the first time either shows. */
export const SignIn = later(() => import("@quiet/backend-web/ui").then((m) => m.SignIn));
export const SyncSettings = later(() => import("@quiet/backend-web/ui").then((m) => m.SyncSettings));
/** 设置 (settings.tsx), the first time it opens. */
export const SettingsView = later(() => import("./settings").then((m) => m.SettingsView));

/** The editor's 画板 and 数据库 blocks; the table's own `install` (its pagehide flush) once it loads. */
export function installLater(s: Slots) {
  slots = s;
  s.registerBlock("board", BoardBlock);
  s.registerBlock("dataTable", DataTableBlock);
  if (tableNow) tableNow.install(s);
}
