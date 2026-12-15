// Boards and 数据库 files on their own page (the app passes `FileView={FileSlot}` to `<Shell>`):
// L8's BoardFileView reads and writes the .excalidraw through the backend, L7's TablePage the
// .sqlite through `backend.table`.
import { useMemo } from "react";
import type { Backend, Path } from "@quiet/backend";
import { BoardFileView, fileToScene, sceneToFile } from "@quiet/board";
import { TablePage } from "@quiet/table";
import { getLang } from "@quiet/ui/i18n";
import { useCtx, type FileViewProps } from "./ctx";

export function FileSlot({ path, kind, dark }: FileViewProps) {
  const c = useCtx();
  const lang = getLang() === "zh" ? "zh-CN" : getLang();
  const board = useMemo(() => boardFiles(c.backend), [c.backend]);
  return kind === "board"
    ? <BoardFileView backend={board} path={path} dark={dark} lang={lang} />
    : <div className="h-full overflow-hidden"><TablePage backend={c.backend} path={path} /></div>;
}

/** The library opens a board file as a page of one `<whiteboard>` block (its DocxXML) and saves it so;
 *  BoardFileView wants the .excalidraw file's text. Until the contract says which (asked of L6/L8),
 *  this takes the scene out on open as the file (the engine's boardFile) and puts it back, as a
 *  scene, in the same wrapper on save. */
function boardFiles(b: Backend): Backend {
  const wrap = new Map<Path, [string, string]>();
  const RE = /^([\s\S]*?<whiteboard\b[^>]*>)([\s\S]*)(<\/whiteboard>\s*)$/;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const unwrap = async (path: Path, bytes: Uint8Array) => {
    const s = dec.decode(bytes), m = RE.exec(s);
    if (!m) { wrap.delete(path); return bytes; }
    wrap.set(path, [m[1]!, m[3]!]);
    return enc.encode(await sceneToFile(m[2]!));
  };
  return new Proxy(b, {
    get(t, k, r) {
      if (k === "open") return async (path: Path) => { const o = await t.open(path); return { ...o, bytes: await unwrap(path, o.bytes) }; };
      if (k === "save") return async (path: Path, bytes: Uint8Array, gen: number) => {
        const w = wrap.get(path);
        return t.save(path, w ? enc.encode(w[0] + await fileToScene(dec.decode(bytes)) + w[1]) : bytes, gen);
      };
      const v = Reflect.get(t, k, r);
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
}
