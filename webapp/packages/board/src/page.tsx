// A `.excalidraw` file opened on its own (the desktop's `open_board_file`): the board fills the
// page. Its text is the official JSON; edits are written back as the desktop writes the file
// (`Board::file_json` through `boardFile`), so the desktop and excalidraw.com open it as is.
// Pictures inside the file stay inside it (a file carries its own `files`, data URLs and all).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Backend } from "@quiet/backend";
import { BoardEditor } from "./editor";
import { fileJson, fileToScene } from "./convert";

/** A page of one board block, as the library opens a board file: what comes before the scene, the scene, what comes after. */
const PAGE = /^([\s\S]*?<whiteboard\b[^>]*>)([\s\S]*)(<\/whiteboard>\s*)$/;

export interface BoardFileProps {
  /** The file's text. */
  text: string;
  dark: boolean;
  lang?: string;
  readOnly?: boolean;
  /** The file's new text (debounced; only when the drawing changed). */
  onSave(text: string): void;
  onClose?(): void;
}

export function BoardFile(p: BoardFileProps) {
  const [standin, setStandin] = useState<string | null>(null);
  useEffect(() => { fileToScene(p.text).then(setStandin, () => setStandin(null)) }, [p.text]);
  const save = useRef(p.onSave);
  save.current = p.onSave;
  const onScene = useCallback((scene: string) => { void fileJson(scene).then(t => save.current(t)) }, []);
  return (
    <div className="qb-file" data-theme={p.dark ? "dark" : "light"}>
      <BoardEditor scene={p.text} isFile standin={standin} host={{ backend: null, docPath: null }} dark={p.dark} lang={p.lang} readOnly={p.readOnly} onScene={onScene} onClose={p.onClose} />
    </div>
  );
}

/** A board file in the library, opened and saved through the backend (its gen carried, a
 *  conflict taking the other side's version and opening that). The library opens a board as it
 *  opens every page, DocxXML: a page of one `<whiteboard>` block holding the scene, its pictures
 *  by path (`.assets/…`); that scene goes to the editor as a board block's does, with the backend
 *  to resolve the pictures, and comes back in the same wrapper. A backend handing over the file's
 *  own text (`{"type":"excalidraw"…}`) gets the file view above. */
export function BoardFileView({ backend, path, dark, lang, readOnly, onClose }: { backend: Backend; path: string; dark: boolean; lang?: string; readOnly?: boolean; onClose?(): void }) {
  const [doc, setDoc] = useState<{ text: string; gen: number; n: number } | null>(null);
  const gen = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const wrap = useRef<[string, string] | null>(null);
  const load = useCallback(async () => {
    const o = await backend.open(path);
    gen.current = o.gen;
    const text = new TextDecoder().decode(o.bytes), m = PAGE.exec(text);
    wrap.current = m ? [m[1]!, m[3]!] : null;
    setDoc(d => ({ text: m ? m[2]! : text, gen: o.gen, n: (d?.n ?? 0) + 1 }));
  }, [backend, path]);
  useEffect(() => { void load() }, [load]);
  // another device (or tab) changed it: open what it wrote
  useEffect(() => backend.onChange(paths => { if (paths.includes(path)) void backend.open(path).then(o => { if (o.gen !== gen.current) void load() }) }), [backend, path, load]);
  const onSave = useCallback((text: string) => {
    const w = wrap.current, out = w ? w[0] + text + w[1] : text;
    queue.current = queue.current.then(async () => {
      try { gen.current = await backend.save(path, new TextEncoder().encode(out), gen.current) }
      catch (e) { if ((e as { conflict?: unknown })?.conflict) await load(); else console.error("board file save", e) }
    });
  }, [backend, path, load]);
  if (!doc) return <div className="qb-file" />;
  if (wrap.current) return (
    <div className="qb-file" data-theme={dark ? "dark" : "light"}>
      <BoardEditor key={doc.n} scene={doc.text} standin={doc.text} host={{ backend, docPath: path }} dark={dark} lang={lang} readOnly={readOnly} onScene={onSave} onClose={onClose ?? (() => {})} />
    </div>
  );
  return <BoardFile key={doc.n} text={doc.text} dark={dark} lang={lang} readOnly={readOnly} onSave={onSave} onClose={onClose} />;
}
