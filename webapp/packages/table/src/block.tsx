// The 数据表 block in a page (`<datatable src=… table=… view=…>`, L2's registerBlock "dataTable"): the
// file it names, read through the page's backend (`Backend.table`), drawn inline; 全屏 opens the same
// file over the page (the desktop's pane), sharing one session so both show every edit.
import * as React from "react";
import { createPortal } from "react-dom";
import type { BlockSlotProps } from "@quiet/editor";
import { t } from "@quiet/ui/i18n";
import { loadTables } from "./engine";
import { TableFile } from "./store";
import type { TableCall } from "./types";
import { TableView } from "./view";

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

export function DataTableBlock({ block, editor }: BlockSlotProps) {
  const k = block.kind as { t: "dataTable"; src: string; view: string | null; table?: string | null };
  const backend = editor.backend;
  const call = React.useMemo(() => backend ? callOf(backend) : null, [backend]);
  const file = useTableFile(call, k.src, editor.docPath ?? undefined);
  const [full, setFull] = React.useState(false);
  const name = k.src.includes(".assets/") ? undefined : k.src.split("/").pop()?.replace(/\.(sqlite|table)$/i, "");
  if (!backend) return <div className="qt-root flex h-24 items-center justify-center rounded-md border border-border text-sm text-muted-foreground">{t("数据库在这里打不开", "The database can't open here")}</div>;
  if (!file) return <div className="qt-root h-24" data-testid="table-loading" />;
  return (
    <div className="qt-block" contentEditable={false} onKeyDown={e => e.stopPropagation()} onPaste={e => e.stopPropagation()} onCopy={e => e.stopPropagation()} onCut={e => e.stopPropagation()}>
      <TableView file={file} mode="inline" tableName={k.table ?? null} viewName={k.view} name={name} onExpand={() => setFull(true)} />
      {full && createPortal(
        <div className="fixed inset-0 z-50 bg-background" data-testid="table-full">
          <TableView file={file} mode="page" tableName={k.table ?? null} viewName={k.view} name={name} onCollapse={() => setFull(false)} />
        </div>, document.body)}
    </div>
  );
}
