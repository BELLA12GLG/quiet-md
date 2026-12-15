// The reading view on its own (what a shared link's page will be): ?doc=all-blocks|extra|writing-zh|tables-zh,
// ?dark=1, ?look=craft, ?unfold=1 (every fold open, for screenshots). The document is opened by the engine, taken as JSON (`snapshot`) and drawn from
// the JSON (`fromSnapshot`), as a page served from a share record would. Imports only @quiet/editor/read.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReadView, fromSnapshot, slots, snapshot, type ReadDoc } from "@quiet/editor/read";
import "../src/styles.css";
import "./app.css";
import { loadEngine } from "@quiet/core/engine";
import { install } from "@quiet/blocks";
import "@quiet/blocks/styles.css";
import { install as installBoard } from "@quiet/board";
import "@quiet/board/styles.css";
import "../../blocks/gallery/tokens.snapshot.css";
import { mockBackend } from "./backend";
import extra from "../../blocks/gallery/extra.xml?raw";
import allBlocks from "../../../../crates/core/tests/fixtures/all-blocks.xml?raw";
import writingZh from "../../../../shared-mock/guides/src/zh/02-writing.xml?raw";
import tablesZh from "../../../../shared-mock/guides/src/zh/03-tables.xml?raw";

const DOCS: Record<string, string> = { "all-blocks": allBlocks, extra, "writing-zh": writingZh, "tables-zh": tablesZh };
const q = new URLSearchParams(location.search);
const dark = q.has("dark"), look = q.get("look") === "craft" ? "craft" : "feishu";
document.body.classList.toggle("dark", dark);
document.documentElement.dataset.theme = dark ? "dark" : "light";
document.documentElement.dataset.docTheme = look;

function App() {
  const [doc, setDoc] = useState<ReadDoc | null>(null);
  useEffect(() => {
    void loadEngine().then(engine => {
      install(slots, { engine }); installBoard(slots);
      const s = engine.open(new TextEncoder().encode(DOCS[q.get("doc") ?? "all-blocks"] ?? allBlocks), "xml", "doc.xml");
      const json = JSON.stringify(snapshot(s));
      s.dispose();
      (window as unknown as { __snapshotBytes: number }).__snapshotBytes = json.length;
      const snap = JSON.parse(json) as ReturnType<typeof snapshot>;
      if (q.has("unfold")) for (const b of Object.values(snap.blocks)) b.folded = false;
      setDoc(fromSnapshot(snap));
    });
  }, []);
  return doc ? <ReadView doc={doc} backend={mockBackend} docPath="playground/doc.xml" dark={dark} look={look} /> : null;
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
