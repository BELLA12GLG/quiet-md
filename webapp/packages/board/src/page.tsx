// A `.excalidraw` file opened on its own (the desktop's `open_board_file`): the board fills the
// page. Its text is the official JSON; edits are written back as the desktop writes the file
// (`Board::file_json` through `boardFile`), so the desktop and excalidraw.com open it as is.
// Pictures inside the file stay inside it (a file carries its own `files`, data URLs and all).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Backend } from "@quiet/backend";
import { BoardEditor } from "./editor";
import { fileJson, fileToScene } from "./convert";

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
 *  conflict taking the other side's version and opening that). */
export function BoardFileView({ backend, path, dark, lang, readOnly, onClose }: { backend: Backend; path: string; dark: boolean; lang?: string; readOnly?: boolean; onClose?(): void }) {
  const [doc, setDoc] = useState<{ text: string; gen: number; n: number } | null>(null);
  const gen = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const load = useCallback(async () => {
    const o = await backend.open(path);
    gen.current = o.gen;
    setDoc(d => ({ text: new TextDecoder().decode(o.bytes), gen: o.gen, n: (d?.n ?? 0) + 1 }));
  }, [backend, path]);
  useEffect(() => { void load() }, [load]);
  // another device (or tab) changed it: open what it wrote
  useEffect(() => backend.onChange(paths => { if (paths.includes(path)) void backend.open(path).then(o => { if (o.gen !== gen.current) void load() }) }), [backend, path, load]);
  const onSave = useCallback((text: string) => {
    queue.current = queue.current.then(async () => {
      try { gen.current = await backend.save(path, new TextEncoder().encode(text), gen.current) }
      catch (e) { if ((e as { conflict?: unknown })?.conflict) await load(); else console.error("board file save", e) }
    });
  }, [backend, path, load]);
  if (!doc) return <div className="qb-file" />;
  return <BoardFile key={doc.n} text={doc.text} dark={dark} lang={lang} readOnly={readOnly} onSave={onSave} onClose={onClose} />;
}
