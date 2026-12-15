// The table engine's shapes as the wasm session gives them (crates/web-core/src/table.rs, which
// serializes fdl_core::table::model with serde): ids are numbers below 2^53.
export type Id = number;

export type FieldType =
  | "text" | "single_select" | "multi_select" | "person" | "date" | "attachment" | "number" | "checkbox" | "url" | "formula" | "lookup"
  | "auto_number" | "phone" | "email" | "location" | "barcode" | "progress" | "currency" | "rating"
  | "link" | "created_time" | "modified_time" | "note";

export interface SelectOption { id: Id; name: string; color: number }
export type NumberStyle = "plain" | "thousands" | "percent";
export type DateFmt = "slash" | "dash" | "month_day" | "us" | "eu" | "cn" | "cn_month_day";
export type Rollup = "values" | "unique" | "sum" | "average" | "min" | "max" | "count" | "count_all" | "concat";

export interface FieldOpts {
  options?: SelectOption[]; precision?: number | null; style?: NumberStyle; currency?: string; date?: DateFmt; time?: boolean;
  max?: number; formula?: string; link_table?: Id | null; single?: boolean; back?: Id | null; via?: Id | null; target?: Id | null;
  rollup?: Rollup; prefix?: string; default?: string; unique?: boolean;
}
export interface Field { id: Id; name: string; ty: FieldType; opts: FieldOpts; desc: string }

export interface Attachment { path: string; name: string }
/** `table::Value` as serde writes it (externally tagged). */
export type Value =
  | "Empty"
  | { Text: string } | { Number: number | string } | { Bool: boolean } | { Date: number } | { Select: Id[] }
  | { Links: Id[] } | { Files: Attachment[] } | { List: Value[] } | { Error: string };

export type RowHeight = "short" | "medium" | "tall" | "extra_tall" | "fit";
export type ViewKind = "grid" | "kanban" | "calendar" | "gantt" | "form";
export type FilterOp = "is" | "is_not" | "contains" | "not_contains" | "empty" | "not_empty" | "gt" | "ge" | "lt" | "le" | "before" | "after";
export type DateRef = "exact" | "today" | "tomorrow" | "yesterday" | "this_week" | "last_week" | "next_week" | "this_month" | "last_month" | "next_month" | "past7" | "next7" | "past30" | "next30";
export type Stat = "count" | "filled" | "empty" | "unique" | "percent_filled" | "percent_empty" | "sum" | "average" | "min" | "max" | "earliest" | "latest" | "checked" | "unchecked";

export interface Cond { field: Id; op: FilterOp; value?: string; date?: DateRef }
export interface Filter { all: boolean; conds: Cond[] }
export interface SortBy { field: Id; desc?: boolean }
export interface ColorRule { filter: Filter; color: number }
export interface ViewOpts {
  order: Id[]; hidden: Id[]; widths: Record<string, number>; nowrap?: Id[]; frozen: number; row_height: RowHeight;
  filter: Filter; sorts: SortBy[]; groups: SortBy[]; stats: Record<string, Stat>; colors: ColorRule[];
  stack: Id | null; cover: Id | null; date: Id | null; end: Id | null; folded: string[];
}
export interface View { id: Id; name: string; kind: ViewKind; opts: ViewOpts }

export interface TableInfo { id: Id; name: string; count: number; fields: Field[]; views: View[] }
export interface BaseInfo { rev: number; canUndo: boolean; canRedo: boolean; dirty: boolean; tables: TableInfo[] }

export interface Group { level: number; field: Id; label: string; value: Value; key: string; count: number; folded: boolean }
export type Row = { r: Id; n: number; c: number | null } | { g: Group };
export interface Shown {
  table: Id; view: Id; rows: Row[]; records: Id[]; stats: Record<string, string>;
  kanban: { option: Id | null; records: Id[] }[] | null;
}
export interface Cell { v: Value; d: string; l?: [Id, string][]; note?: string }
export interface Rec { id: Id; created: number; modified: number; createdBy: string | null; updatedBy: string | null; auto: number; cells: Record<string, Cell> }

export interface TypeMeta {
  ty: FieldType; label: string; group: string; computed: boolean; select: boolean; numeric: boolean; textual: boolean; date: boolean;
  keyable: boolean; copies: boolean; filters: { op: FilterOp; label: string; value: boolean }[]; stats: { stat: Stat; label: string }[]; defaults: FieldOpts;
}
export interface Meta {
  types: TypeMeta[]; rowHeights: { h: RowHeight; label: string; px: number }[]; dates: { fmt: DateFmt; sample: string }[];
  dateRefs: { ref: DateRef; label: string }[]; rollups: { rollup: Rollup; label: string }[];
  views: { kind: ViewKind; label: string; short: string }[]; widths: { default: number; primary: number; min: number };
  functions: { name: string; group: string; sig: string; desc: string }[];
}

/** An edit (`TableSession::exec`): `op` and its arguments. */
export type Action = { op: string; t?: Id; joined?: boolean; [k: string]: unknown };
export interface ExecResult { changed: boolean; ids?: Id[]; id?: Id | null }

/** `Backend.table(call, args)`: the file calls (crates/core/src/table/serve.rs, PANEL.md "数据表"). */
export interface TableArgs {
  /** The file: relative to the library (a block's `src`), resolved against `doc`'s library when given. */
  path: string;
  doc?: string;
  /** `save`: the stamp read (`*`: row by row whatever is there). */
  base?: string;
  from?: string; to?: string;
  body?: Uint8Array;
}
export interface TableReply { status: number; body?: Uint8Array; stamp?: string; count?: number; error?: string }
export type TableCall = (call: "load" | "save" | "create" | "stamp" | "is" | "text" | "notes" | "rewrite" | "replace", args: TableArgs) => Promise<TableReply>;

export const valueOf = {
  text: (v: Value): string | null => typeof v === "object" && "Text" in v ? v.Text : null,
  num: (v: Value): number | null => typeof v === "object" && "Number" in v ? Number(v.Number) : null,
  bool: (v: Value): boolean => typeof v === "object" && "Bool" in v ? v.Bool : false,
  date: (v: Value): number | null => typeof v === "object" && "Date" in v ? v.Date : null,
  select: (v: Value): Id[] => typeof v === "object" && "Select" in v ? v.Select : [],
  links: (v: Value): Id[] => typeof v === "object" && "Links" in v ? v.Links : [],
  files: (v: Value): Attachment[] => typeof v === "object" && "Files" in v ? v.Files : [],
  error: (v: Value): string | null => typeof v === "object" && "Error" in v ? v.Error : null,
};
