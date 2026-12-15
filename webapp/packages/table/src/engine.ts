// The table engine in the page: crates/web-core's TableSession (fdl_core::table: the data, its
// undo, queries, formulas), from the page's wasm build (@quiet/core). SQLite is not here: files are
// read and written by the library Worker (`TableCall`, ./worker.ts).
import { loadEngine } from "@quiet/core/engine";
import type { Action, BaseInfo, ExecResult, Id, Meta, Rec, Shown } from "./types";

/** The bindings' TableSession (crates/web-core/src/wasm.rs), before its .d.ts is regenerated. */
interface RawTable {
  base(): string;
  view(t: number, v: number): string;
  records(t: number, ids: Float64Array, fields: Float64Array): string;
  pick(t: number, q: string, limit: number): string;
  formulaCheck(t: number, src: string): string;
  find(t: number, v: number, needle: string): string;
  csv(t: number, v: number, sep: string, ids: Float64Array, fields: Float64Array): string;
  noteCells(t: number): string;
  exec(action: string): string;
  takeSave(): Uint8Array | undefined;
  replace(wire: Uint8Array): void;
  saved(): void;
  rebase(theirs: Uint8Array): void;
  free(): void;
}
interface RawBindings {
  TableSession: { open(wire: Uint8Array): RawTable; blank(name: string, column: string): RawTable };
  tableMeta(): string;
  tableParseCell(field: string, text: string): string;
  tableFormatDate(ms: number, fmt: string, time: boolean): string;
  tableFromCsv(name: string, text: string): Uint8Array;
}

let raw: RawBindings | null = null;
let meta: Meta | null = null;

/** Load the engine once (the page's wasm is shared with the editor). */
export async function loadTables(opts?: Parameters<typeof loadEngine>[0]): Promise<void> {
  if (raw) return;
  const e = await loadEngine(opts);
  raw = e.wasm as unknown as RawBindings;
  meta = JSON.parse(raw.tableMeta());
}
function bindings(): RawBindings { if (!raw) throw new Error("@quiet/table: await loadTables() first"); return raw }
export function tableMeta(): Meta { bindings(); return meta! }
/** A CSV file as a new base (`create`'s body). */
export function tableFromCsv(name: string, text: string): Uint8Array { return bindings().tableFromCsv(name, text) }
export function formatDate(ms: number, fmt: string, time: boolean): string { return bindings().tableFormatDate(ms, fmt, time) }

const f64 = (a: readonly number[]) => Float64Array.from(a);

/** One file's base in memory: every read and edit is synchronous. */
export class TableSession {
  private s: RawTable;
  private constructor(s: RawTable) { this.s = s }
  static open(wire: Uint8Array): TableSession { return new TableSession(bindings().TableSession.open(wire)) }
  static blank(name: string, column: string): TableSession { return new TableSession(bindings().TableSession.blank(name, column)) }
  base(): BaseInfo { return JSON.parse(this.s.base()) }
  view(t: Id, v: Id): Shown { return JSON.parse(this.s.view(t, v)) }
  records(t: Id, ids: readonly Id[], fields: readonly Id[] = []): Rec[] { return JSON.parse(this.s.records(t, f64(ids), f64(fields))) }
  /** What is wrong with a formula as typed (`msg`, its place in chars), or null. */
  formulaCheck(t: Id, src: string): { start: number; end: number; msg: string } | null { return JSON.parse(this.s.formulaCheck(t, src)) }
  pick(t: Id, q: string, limit = 50): [Id, string][] { return JSON.parse(this.s.pick(t, q, limit)) }
  find(t: Id, v: Id, needle: string): [Id, Id][] { return JSON.parse(this.s.find(t, v, needle)) }
  /** The view as CSV (`sep` ","), or the given records × fields as TSV for the clipboard (`sep` "\t"). */
  csv(t: Id, v: Id, sep = ",", ids: readonly Id[] = [], fields: readonly Id[] = []): string { return this.s.csv(t, v, sep, f64(ids), f64(fields)) }
  exec(a: Action): ExecResult { return JSON.parse(this.s.exec(JSON.stringify(a))) }
  takeSave(): Uint8Array | null { return this.s.takeSave() ?? null }
  replace(wire: Uint8Array): void { this.s.replace(wire) }
  /** Every 笔记 cell holding a note, in no view's order or filter: [record, field, href]. */
  noteCells(t: Id): [Id, Id, string][] { return JSON.parse(this.s.noteCells(t)) }
  /** What `takeSave` gave is in the file now. */
  saved(): void { this.s.saved() }
  /** A save was refused (409): `theirs` is the file now; our changes go into it cell by cell and
   *  are left to write (`takeSave` again). Undo stays. */
  rebase(theirs: Uint8Array): void { this.s.rebase(theirs) }
  dispose(): void { this.s.free() }
}
