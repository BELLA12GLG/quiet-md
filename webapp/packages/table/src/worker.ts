// The library Worker's side of `Backend.table` (L6 mounts it): SQLite in wasm (crates/web-core's
// `tableCall`, fdl_core::table::serve over `table::sqlite`) on the library's in-memory files, which
// the Worker mirrors to OPFS like any other file (`vfsJournal` / `takeJournal`): a commit is one
// write of the file there, and cloud sync carries it as the file it is (cloud-sync.md; no new protocol).
import type { TableArgs, TableReply } from "./types";

/** `tableCall` from the Worker's wasm build (@quiet/core's #library, feature `library`). */
export type RawTableCall = (op: string, path: string, query: string, body: Uint8Array) => TableReply;

/**
 * Answer one call. `resolve` maps the page's path (a block's `src`, relative to the library of
 * page `doc`; or a standalone table's own path) to the Worker's file (`/Local/<name>/…`).
 */
export function answerTable(call: RawTableCall, op: string, args: TableArgs, resolve: (path: string, doc?: string) => string): TableReply {
  const q: Record<string, string> = {};
  if (args.base !== undefined) q.base = args.base;
  if (args.from !== undefined) q.from = args.from;
  if (args.to !== undefined) q.to = args.to;
  return call(op, resolve(args.path, args.doc), JSON.stringify(q), args.body ?? new Uint8Array());
}
