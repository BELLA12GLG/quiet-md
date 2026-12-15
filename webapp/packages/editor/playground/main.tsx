// The editor playground: ?doc=all-blocks|writing|writing-zh|tables-zh|long|empty, ?dark=1, ?look=craft (default feishu), ?unfold=1, ?keybar=1 (the phone key bar without a keyboard), ?engine=mock.
// Until crates/web-core (L1) lands it runs on the mock DocSession in ./mock.
import * as React from "react";
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { DocSession } from "@quiet/core";
import { Editor } from "../src";
import "./app.css";
import { slots } from "../src/registry";
import { attachInput, type InputController, type InputHost, type InputOptions } from "../src/input";

// What L12's harness tests read (window.__q): the view as the input layer's host, its controller and trace.
const probe: { view: InputHost | null; controller: InputController | null; trace: string[] } = { view: null, controller: null, trace: [] };
const input = (host: InputHost, opts: InputOptions) => {
  const c = attachInput(host, { ...opts, trace: l => { probe.trace.push(l); opts.trace?.(l) } });
  probe.view = host; probe.controller = c;
  return c;
};
import "../src/styles.css";
import { mockEngine } from "./mock/session";
import allBlocks from "../../../../crates/core/tests/fixtures/all-blocks.xml?raw";
import writing from "../../../../shared-mock/guides/src/02-writing.xml?raw";
import writingZh from "../../../../shared-mock/guides/src/zh/02-writing.xml?raw";
import tablesZh from "../../../../shared-mock/guides/src/zh/03-tables.xml?raw";

const q = new URLSearchParams(location.search);
const DOCS: Record<string, () => string> = {
  "all-blocks": () => allBlocks,
  writing: () => writing,
  "writing-zh": () => writingZh,
  "tables-zh": () => tablesZh,
  empty: () => "<title></title><p></p>",
  // a long document: ~10 000 words over 2 000 blocks
  long: () => {
    let s = "<title>长文档</title>";
    for (let i = 0; i < 400; i++) {
      s += `<h2>第 ${i + 1} 节</h2>`;
      s += `<p>这是一段用来测性能的正文，<b>加粗</b>、<em>斜体</em>和 <code>code</code> 混在一起。The quick brown fox jumps over the lazy dog ${i}.</p>`;
      s += `<ul><li>列表项一</li><li>列表项二<ul><li>子项</li></ul></li></ul>`;
      s += `<checkbox done="${i % 2 === 0}">待办 ${i}</checkbox>`;
    }
    return s;
  },
};

function App() {
  const [docName, setDoc] = useState(q.get("doc") ?? "all-blocks");
  const [dark, setDark] = useState(q.get("dark") === "1");
  const [look, setLook] = useState<"feishu" | "craft">(q.get("look") === "craft" ? "craft" : "feishu");
  const session: DocSession = useMemo(() => {
    const s = mockEngine.open(new TextEncoder().encode(DOCS[docName]!()), "xml", docName);
    if (q.get("unfold") === "1") { const walk = (ids: number[]) => { for (const id of ids) { const b = s.block(id); if (b.folded) s.exec({ op: "toggleFold", block: id }); walk(b.children) } }; walk(s.roots()) }
    return s;
  }, [docName]);
  useEffect(() => { (window as unknown as { __React: unknown }).__React = React; (window as unknown as { __q: unknown }).__q = { session, slots, get view() { return probe.view }, get controller() { return probe.controller }, trace: probe.trace,
      texts: () => session.roots().map(id => session.block(id).spans.map(s => s.marks.inline ? "\uFFFC" : s.text).join("")), serialize: () => new TextDecoder().decode(session.serialize()) } }, [session]);
  document.body.classList.toggle("dark", dark);
  return (
    <>
      <Editor key={docName} session={session} input={input} dark={dark} look={look} keyBar={new URLSearchParams(location.search).has("keybar") ? "force" : undefined} />
      <div id="bar">
        <select value={docName} onChange={e => { setDoc(e.target.value); history.replaceState(null, "", `?doc=${e.target.value}${dark ? "&dark=1" : ""}`) }}>{Object.keys(DOCS).map(d => <option key={d}>{d}</option>)}</select>
        <button onClick={() => setDark(!dark)}>{dark ? "light" : "dark"}</button>
        <button onClick={() => setLook(look === "feishu" ? "craft" : "feishu")}>{look === "feishu" ? "craft" : "feishu"}</button>
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
