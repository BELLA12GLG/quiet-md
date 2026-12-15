// The board playground, on the real wasm engine (L1) and the real editor (L2) with the board block
// installed in its slot. ?doc=all-blocks|boards|boards-zh (a document), ?file=trip|trip-zh|all-elements|excalidraw-com
// (a .excalidraw page), ?dark=1, ?lang=en, ?open=<n> (open the n-th board in the document at once),
// ?test=roundtrip (the format round trips; results in window.__roundtrip).
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { loadEngine, type EngineExt } from "@quiet/core/engine";
import type { Backend } from "@quiet/backend";
import { Editor, slots } from "@quiet/editor";
import "@quiet/editor/styles.css";
import { install, BoardFile, useEngine } from "../src";
import "./app.css";
import { roundtrip } from "./roundtrip";
import allBlocks from "../../../../crates/core/tests/fixtures/all-blocks.xml?raw";
import boards from "../../../../shared-mock/guides/src/06-boards.xml?raw";
import boardsZh from "../../../../shared-mock/guides/src/zh/06-boards.xml?raw";
import trip from "../../../../shared-mock/guides/src/06a-trip.excalidraw?raw";
import tripZh from "../../../../shared-mock/guides/src/zh/06a-trip.excalidraw?raw";
import allElements from "../../../../crates/core/tests/fixtures/board/all-elements.excalidraw?raw";
import excalidrawCom from "../../../../crates/core/tests/fixtures/board/excalidraw-com.excalidraw?raw";

const q = new URLSearchParams(location.search);
const DOCS: Record<string, string> = { "all-blocks": allBlocks, boards, "boards-zh": boardsZh };
const FILES: Record<string, string> = { trip, "trip-zh": tripZh, "all-elements": allElements, "excalidraw-com": excalidrawCom };
install(slots);

/** A backend holding pictures in memory (what the block needs of it: assetUrl, putAsset). */
function memoryBackend(): Backend & { assets: Map<string, Uint8Array> } {
  const assets = new Map<string, Uint8Array>();
  const urls = new Map<string, string>();
  const no = () => { throw new Error("not in the playground") };
  return {
    host: "web", assets,
    ready: async () => {}, roots: async () => [], list: async () => [], open: no, save: no, create: no, rename: no, move: no, trash: no, pin: no,
    async assetUrl(_doc, src) {
      let u = urls.get(src);
      if (!u) { const b = assets.get(src); if (!b) throw new Error(`no asset ${src}`); u = URL.createObjectURL(new Blob([b as BlobPart])); urls.set(src, u) }
      return u;
    },
    async putAsset(_doc, name, bytes) { const p = `.assets/${name}`; assets.set(p, bytes); return p },
    search: async () => [], versions: async () => [], version: no, onChange: () => () => {},
    sync: () => ({ signedIn: false, account: null, status: "idle", unsynced: 0 }), onSync: () => () => {}, table: no,
  } as Backend & { assets: Map<string, Uint8Array> };
}

function DocApp({ engine, backend, name, dark, lang }: { engine: EngineExt; backend: Backend; name: string; dark: boolean; lang: string }) {
  const session = useMemo(() => {
    const s = engine.open(new TextEncoder().encode(DOCS[name]!), "xml", name);
    // folded headings opened, so every board is in view (as L2's ?unfold=1)
    const walk = (ids: number[]) => { for (const id of ids) { const b = s.block(id); if (b.folded) s.exec({ op: "toggleFold", block: id }); walk(b.children) } };
    walk(s.roots());
    return s;
  }, [engine, name]);
  useEffect(() => { (window as any).__q = { session, serialize: () => new TextDecoder().decode(session.serialize()), backend } }, [session, backend]);
  useEffect(() => {
    const n = q.get("open");
    if (n == null) return;
    const t = setInterval(() => { const b = document.querySelectorAll<HTMLElement>("[data-board-block]")[+n]; if (b) { clearInterval(t); b.querySelector<HTMLButtonElement>(".qb-edit")?.click() } }, 100);
    return () => clearInterval(t);
  }, []);
  return <div className="h-full overflow-auto"><Editor session={session} backend={backend} docPath="Playground/doc.xml" dark={dark} hooks={{}} /></div>;
}

function App() {
  const [engine, setEngine] = useState<EngineExt | null>(null);
  const [dark, setDark] = useState(q.get("dark") === "1");
  const lang = q.get("lang") ?? "zh";
  const backend = useMemo(memoryBackend, []);
  useEffect(() => { const e = loadEngine(); useEngine(e); void e.then(setEngine) }, []);
  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light" }, [dark]);
  if (!engine) return null;
  if (q.get("test") === "roundtrip") return <Roundtrip />;
  const file = q.get("file");
  return (
    <>
      {file ? <div className="h-full"><BoardFile text={FILES[file]!} dark={dark} lang={lang} onSave={t => { (window as any).__saved = t; console.log("saved", t.length) }} /></div>
        : <DocApp engine={engine} backend={backend} name={q.get("doc") ?? "all-blocks"} dark={dark} lang={lang} />}
      <div id="bar"><button onClick={() => setDark(!dark)}>{dark ? "light" : "dark"}</button></div>
    </>
  );
}

function Roundtrip() {
  const [out, setOut] = useState<string>("running");
  useEffect(() => { roundtrip({ docs: DOCS, files: FILES }).then(r => { (window as any).__roundtrip = r; setOut(JSON.stringify(r, null, 1)) }, e => { (window as any).__roundtrip = { error: String(e) }; setOut(String(e?.stack ?? e)) }) }, []);
  return <pre className="p-4 text-xs whitespace-pre-wrap">{out}</pre>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
