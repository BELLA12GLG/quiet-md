// Boards and 数据库 files on their own page (the app passes `FileView={FileSlot}` to `<Shell>`):
// L8's BoardFileView reads and writes the .excalidraw through the backend, L7's TablePage the
// .sqlite through `backend.table` (and a 笔记 column's notes as pages, in the app's editor).
import { BoardFileView, TablePage } from "./lazy";
import { getLang } from "@quiet/ui/i18n";
import { useCtx, type FileViewProps } from "./ctx";

export function FileSlot({ path, kind, dark }: FileViewProps) {
  const c = useCtx();
  const lang = getLang() === "zh" ? "zh-CN" : getLang();
  const Editor = c.Editor;
  return kind === "board"
    ? <BoardFileView backend={c.backend} path={path} dark={dark} lang={lang} />
    : <div className="h-full overflow-hidden"><TablePage backend={c.backend} path={path} name={c.store.entry(path)?.title} engine={c.engine}
      noteEditor={Editor ? (session, p, onChange) => <Editor session={session} path={p} dark={dark} look="feishu" onChange={onChange} rev={0} /> : undefined}
      onOpenDoc={p => c.store.open({ t: "doc", path: p })} onLibraryChange={() => void c.store.refresh()} /></div>;
}
