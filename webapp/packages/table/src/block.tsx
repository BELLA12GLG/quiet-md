// The 数据表 block in a page (`<datatable src=… table=… view=…>`, L2's registerBlock "dataTable"): the
// file it names, read through the page's backend (`Backend.table`), drawn inline; 全屏 opens the same
// file over the page (the desktop's pane), sharing one session so both show every edit.
import * as React from "react";
import { Dialog, DialogContent, DialogTitle } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import { loadTables } from "./engine";
import { TableFile } from "./store";
import type { TableCall } from "./types";
import { TableView } from "./view";
import type { RenderBlock } from "@quiet/core";
import type { Backend } from "@quiet/backend";

/** The page's backend as the table's file calls. */
export function callOf(backend: { table(call: string, args: unknown): Promise<unknown> }): TableCall {
  return (call, args) => backend.table(call, args) as ReturnType<TableCall>;
}

/** One open file for a component's life. */
export function useTableFile(call: TableCall | null, path: string, doc?: string, readOnly = false) {
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => { let on = true; void loadTables().then(() => on && setReady(true)); return () => { on = false } }, []);
  const [file, setFile] = React.useState<TableFile | null>(null);
  React.useEffect(() => {
    if (!ready || !call || !path) return;
    const f = TableFile.open(call, path, doc, readOnly);
    setFile(f);
    return () => { f.release(); setFile(null) };
  }, [ready, call, path, doc, readOnly]);
  return file;
}

/** What a 数据库 block needs from the editor (L2's EditorApi has both; structural, as @quiet/board's
 *  BoardHost, so this package sits beside the editor rather than on it). */
export interface TableHost { readonly backend: Backend | null; readonly docPath: string | null }
export interface TableSlotProps { block: RenderBlock; editor: TableHost; selected?: boolean }

export function DataTableBlock({ block, editor }: TableSlotProps) {
  const k = block.kind as { t: "dataTable"; src: string; view: string | null; table?: string | null };
  const backend = editor.backend;
  const call = React.useMemo(() => backend ? callOf(backend) : null, [backend]);
  const file = useTableFile(call, k.src, editor.docPath ?? undefined);
  const [full, setFull] = React.useState(false);
  // where the keys were when 全屏 was pressed (its button): they go back there on leaving
  const back = React.useRef<HTMLElement | null>(null);
  const name = k.src.includes(".assets/") ? undefined : k.src.split("/").pop()?.replace(/\.(sqlite|table)$/i, "");
  if (!backend) return <div className="qt-root flex h-24 items-center justify-center rounded-md border border-border text-sm text-muted-foreground">{t("数据库在这里打不开", "The database can't open here")}</div>;
  if (!file) return <div className="qt-root h-24" data-testid="table-loading" />;
  return (
    <div className="qt-block" contentEditable={false} onKeyDown={e => e.stopPropagation()} onPaste={e => e.stopPropagation()} onCopy={e => e.stopPropagation()} onCut={e => e.stopPropagation()}>
      <TableView file={file} mode="inline" tableName={k.table ?? null} viewName={k.view} name={name} onExpand={() => { back.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setFull(true) }} />
      {/* 全屏 (the desktop's datatable.rs `open_table`): a Dialog over the window, its focus kept inside and
          given back to 全屏 on leaving. Esc goes to the table first (a popup, 搜索, 记录详情, the selection,
          each take theirs and stop it); one nothing in the table wanted leaves */}
      <Dialog open={full} onOpenChange={(o, d) => { if (o) return; if (d.reason === "escape-key") { d.cancel(); return } setFull(false) }}>
        <DialogContent closable={false} data-table-full="" data-testid="table-full"
          // the keys on the table itself, as the desktop's `v.focus` (not its first button)
          initialFocus={() => document.querySelector<HTMLElement>("[data-table-full] [data-testid=grid-keys]") ?? true}
          finalFocus={() => back.current?.isConnected ? back.current : true}
          className="inset-0 top-0 left-0 block h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 gap-0 overflow-hidden rounded-none bg-background p-0 shadow-none sm:max-w-none data-open:zoom-in-100 data-closed:zoom-out-100"
          onKeyDown={e => {
            if (e.key !== "Escape" || e.defaultPrevented || e.nativeEvent.isComposing) return;
            const at = e.target instanceof Element ? e.target : null;
            if (at?.closest("[role=menu], [role=listbox], [data-slot=popover-content], [role=dialog]:not([data-table-full])")) return;
            e.preventDefault(); setFull(false);
          }}>
          <DialogTitle className="sr-only">{name ?? t("数据库", "Database")}</DialogTitle>
          <TableView file={file} mode="page" tableName={k.table ?? null} viewName={k.view} name={name} onCollapse={() => setFull(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
