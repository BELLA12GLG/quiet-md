// 数据库 (数据表) on the web: the desktop's 数据表 (src/table/) over the same engine (fdl_core::table in
// wasm) and the same files (.sqlite, read and written by the library Worker with SQLite in wasm).
//
//   import { install, TablePage } from "@quiet/table";
//   import "@quiet/table/styles.css";
//   install(slots);                                  // the editor draws <datatable> blocks
//   <TablePage backend={backend} path="Databases/Reading list.sqlite" />   // a table file opened full page
//
// The Worker answers `Backend.table` with `answerTable` (@quiet/table/worker).
import * as React from "react";
import type { DocSession, Engine } from "@quiet/core";
import { Notes, type NotesBackend } from "./notes";
import type { slots as Slots } from "@quiet/editor";
import { DataTableBlock, callOf, useTableFile } from "./block";
import { TableView } from "./view";

export { loadTables, tableMeta, TableSession, formatDate } from "./engine";
export { TableFile, flushAll, filesChanged } from "./store";
export { TableView, type TableViewProps } from "./view";
export { Grid } from "./grid";
export { DataTableBlock, callOf, useTableFile } from "./block";
export * from "./types";

/** Register the "dataTable" block with the editor (L2's slots). */
export function install(slots: Pick<typeof Slots, "registerBlock">) {
  slots.registerBlock("dataTable", DataTableBlock);
  if (typeof window !== "undefined") window.addEventListener("pagehide", () => { void import("./store").then(s => s.flushAll()) });
}

/** A 数据库 file full page (a standalone table opened from the sidebar). */
export function TablePage({ backend, path, readOnly, onClose, name, engine, noteEditor, onOpenDoc, onLibraryChange }: {
  backend: { table(call: string, args: unknown): Promise<unknown> } & Partial<NotesBackend>; path: string; readOnly?: boolean; onClose?: () => void;
  /** The table's title (the file's name without its extension when not given). */
  name?: string;
  /** For 笔记 columns: the engine that opens a note, and how a note is drawn (the app's page editor); 整页打开. */
  engine?: Pick<Engine, "open"> | null;
  noteEditor?: (session: DocSession, path: string, onChange: () => void) => React.ReactNode;
  onOpenDoc?: (path: string) => void;
  /** The table made, trashed or brought back a note (the sidebar looks again). */
  onLibraryChange?: () => void;
}) {
  const call = React.useMemo(() => callOf(backend), [backend]);
  const file = useTableFile(call, path, undefined, readOnly);
  // a table of the library (a backend that lists folders) can have notes
  const notes = React.useMemo(() => backend.list && backend.roots && backend.create && backend.open && backend.save && backend.trash ? new Notes(backend as NotesBackend, path) : null, [backend, path]);
  const openSession = React.useMemo(() => engine ? async (bytes: Uint8Array, kind: "xml" | "md", p: string) => engine.open(bytes, kind, p.split("/").pop() ?? "") : undefined, [engine]);
  const latest = React.useRef(onLibraryChange); latest.current = onLibraryChange;
  if (notes) notes.onLibrary = () => latest.current?.();
  if (!file) return <div className="qt-root h-full" data-testid="table-loading" />;
  return <TableView file={file} mode="page" name={name ?? path.split("/").pop()?.replace(/\.(sqlite|table)$/i, "")} readOnly={readOnly} onCollapse={onClose}
    notes={notes} noteEditor={noteEditor} openSession={openSession} onOpenDoc={onOpenDoc} />;
}

/** A CSV file as a new 数据库 file at `path` (导入 CSV): the base the desktop makes of one, written by the Worker. */
export async function createFromCsv(backend: { table(call: string, args: unknown): Promise<unknown> }, path: string, name: string, text: string) {
  const { loadTables: load } = await import("./engine");
  await load();
  const { tableFromCsv } = await import("./engine");
  const r = await callOf(backend)("create", { path, body: tableFromCsv(name, text) });
  if (r.status !== 200) throw new Error(r.error ?? `create ${r.status}`);
}

export { Notes, noteHref, noteRel, notesDir, type NotesBackend } from "./notes";
