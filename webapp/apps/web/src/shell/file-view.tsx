// Boards and 数据库 files on their own page (the app passes `FileView={FileSlot}` to `<Shell>`):
// L8's BoardFileView reads and writes the .excalidraw through the backend, L7's TablePage the
// .sqlite through `backend.table`.
import { BoardFileView } from "@quiet/board";
import { TablePage } from "@quiet/table";
import { getLang } from "@quiet/ui/i18n";
import { useCtx, type FileViewProps } from "./ctx";

export function FileSlot({ path, kind, dark }: FileViewProps) {
  const c = useCtx();
  const lang = getLang() === "zh" ? "zh-CN" : getLang();
  return kind === "board"
    ? <BoardFileView backend={c.backend} path={path} dark={dark} lang={lang} />
    : <div className="h-full overflow-hidden"><TablePage backend={c.backend} path={path} /></div>;
}
