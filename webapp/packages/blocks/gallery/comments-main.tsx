// 评论's own gallery page (comments.html): all-blocks.xml in the real engine, the page and the pane
// side by side (src/comments/demo.tsx). ?theme=dark. The main gallery shows it at ?panel=comments.
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { loadEngine } from "@quiet/core/engine";
import type { BlockId, Change, Op } from "@quiet/core";
import type { BlockHost, BlocksOp, BlocksSession } from "../src/host";
import { CommentsDemo } from "../src/comments/demo";
import { mockBackend } from "./backend";
import { withExtras } from "./extras";
import allBlocks from "../../../../crates/core/tests/fixtures/all-blocks.xml?raw";
import "./ui.css";
import "./tokens.snapshot.css";
import "../src/styles.css";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";
document.body.style.margin = "0";

function App() {
  const [host, setHost] = useState<BlockHost | null>(null);
  useEffect(() => {
    loadEngine().then(engine => {
      const session = withExtras(engine.open(new TextEncoder().encode(allBlocks), "xml", "gallery.xml")) as BlocksSession;
      const ls = new Map<BlockId, Set<() => void>>();
      const host: BlockHost = {
        session, backend: mockBackend, path: "画廊/全部块.xml", user: "韩梅梅",
        exec(op: BlocksOp) { const c = session.exec(op as Op) as Change & { comment?: string }; for (const id of c.blocks) ls.get(id)?.forEach(l => l()); (window as any).__last = c; return c },
        subscribe(id, l) { let s = ls.get(id); if (!s) ls.set(id, (s = new Set())); s.add(l); return () => { s!.delete(l) } },
      };
      // the fixture's folded 二级标题 hides the rest of the page from the caret (Core::units), so
      // nothing after it could be selected and commented: opened, as the desktop shots show it
      for (const id of session.roots()) { const b = session.block(id); if (b.folded && b.kind.t === "heading") host.exec({ op: "toggleFold", block: id }) }
      (window as any).__host = host;
      setHost(host);
    });
  }, []);
  return host ? <CommentsDemo editor={host} /> : <div>载入引擎…</div>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
