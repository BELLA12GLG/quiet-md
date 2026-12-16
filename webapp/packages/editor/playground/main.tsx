// The editor playground: ?doc=all-blocks|extra|writing|writing-zh|tables-zh|long|empty, ?dark=1, ?look=craft (default feishu), ?unfold=1,
// ?keybar=1 (the phone key bar without a keyboard), ?engine=mock (the mock DocSession in ./mock instead of fdl_core in wasm, L1),
// ?blocks=0 (without L3's rich blocks, @quiet/blocks: the editor's own fallbacks), ?trace=1 (the input layer's events
// and ops on the page, for a real phone or tablet with no inspector).
import type { Backlink, DocPrefs, InfoRow } from "../src/api";
import * as React from "react";
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Change, DocSession } from "@quiet/core";
import { Editor } from "../src";
import "./app.css";
import { slots } from "../src/registry";
import { attachInput, type InputController, type InputHost, type InputOptions } from "../src/input";

// What L12's harness tests read (window.__q): the view as the input layer's host, its controller and trace.
const probe: { view: InputHost | null; controller: InputController | null; trace: string[] } = { view: null, controller: null, trace: [] };
const input = (host: InputHost, opts: InputOptions) => {
  const c = attachInput(host, { ...opts, trace: l => { probe.trace.push(l); opts.trace?.(l); traceOut?.(l) } });
  probe.view = host; probe.controller = c;
  return c;
};
import "../src/styles.css";

let traceOut: ((l: string) => void) | null = null;
if (new URLSearchParams(location.search).has("trace")) {
  const pre = document.createElement("pre");
  pre.style.cssText = "position:fixed;left:0;right:0;top:32vh;max-height:30vh;overflow:auto;margin:0;padding:4px 8px;font:10px/1.35 ui-monospace,monospace;background:rgba(255,255,220,.95);color:#333;z-index:9999;pointer-events:none;white-space:pre-wrap";
  document.body.append(pre);
  const t0 = performance.now();
  traceOut = l => { pre.textContent = `${((performance.now() - t0) / 1000).toFixed(2)} ${l}\n` + (pre.textContent ?? "").slice(0, 6000) };
}
import { mockEngine } from "./mock/session";
import { loadEngine } from "@quiet/core/engine";
import { install } from "@quiet/blocks";
import "@quiet/blocks/styles.css";
import { install as installBoard } from "@quiet/board";
import "@quiet/board/styles.css";
import "../../blocks/gallery/tokens.snapshot.css";
import { mockBackend } from "./backend";
import extra from "../../blocks/gallery/extra.xml?raw";
import allBlocks from "../../../../crates/core/tests/fixtures/all-blocks.xml?raw";
import writing from "../../../../shared-mock/guides/src/02-writing.xml?raw";
import writingZh from "../../../../shared-mock/guides/src/zh/02-writing.xml?raw";
import welcomeZh from "../../../../shared-mock/guides/src/zh/01-welcome.xml?raw";
import tablesZh from "../../../../shared-mock/guides/src/zh/03-tables.xml?raw";

const q = new URLSearchParams(location.search);
type Engine = { open(bytes: Uint8Array, kind: "xml" | "md", name: string): DocSession; highlight(code: string, lang: string): { from: number; to: number; cls: string }[] };
const enginePromise: Promise<Engine> = (q.get("engine") === "mock" ? Promise.resolve(mockEngine) : loadEngine().catch(e => { console.warn("wasm engine unavailable, on the mock", e); return mockEngine }))
  .then(e => { ENGINE = e; if (q.get("blocks") !== "0") { install(slots, { engine: e }); installBoard(slots) } return e });
const DOCS: Record<string, () => string> = {
  "all-blocks": () => allBlocks,
  extra: () => extra,
  writing: () => writing,
  "writing-zh": () => writingZh,
  "welcome-zh": () => welcomeZh,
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
  const [engine, setEngine] = useState<Engine | null>(null);
  useEffect(() => { void enginePromise.then(e => setEngine(() => e)) }, []);
  return engine ? <Playground engine={engine} /> : null;
}

function Playground({ engine }: { engine: Engine }) {
  const [docName, setDoc] = useState(q.get("doc") ?? "all-blocks");
  const [dark, setDark] = useState(q.get("dark") === "1");
  const LOOKS = ["feishu", "craft", "notion", "obsidian"] as const;
  const [look, setLook] = useState<(typeof LOOKS)[number]>(LOOKS.find(l => l === q.get("look")) ?? "feishu");
  // ?rerender=1: a parent that re-renders on every key and every change, passing fresh hooks and
  // onChange each time (as a shell that keeps the caret's line in its state would)
  const rerender = q.get("rerender") === "1";
  const [renders, setRenders] = useState(0);
  useEffect(() => {
    if (!rerender) return;
    const bump = () => setRenders(n => n + 1);
    for (const t of ["keydown", "input", "compositionupdate", "selectionchange"]) document.addEventListener(t, bump, true);
    return () => { for (const t of ["keydown", "input", "compositionupdate", "selectionchange"]) document.removeEventListener(t, bump, true) };
  }, [rerender]);
  (window as unknown as { __renders: number }).__renders = renders;
  const session: DocSession = useMemo(() => {
    const s = engine.open(new TextEncoder().encode(DOCS[docName]!()), "xml", docName);
    if (q.get("unfold") === "1") { const walk = (ids: number[]) => { for (const id of ids) { const b = s.block(id); if (b.folded) s.exec({ op: "toggleFold", block: id }); walk(b.children) } }; walk(s.roots()) }
    return s;
  }, [docName, engine]);
  useEffect(() => { (window as unknown as { __React: unknown }).__React = React; (window as unknown as { __q: unknown }).__q = { session, slots, get view() { return probe.view }, get controller() { return probe.controller }, trace: probe.trace,
      texts: () => session.roots().map(id => session.block(id).spans.map(s => s.marks.inline ? "\uFFFC" : s.text).join("")), serialize: () => new TextDecoder().decode(session.serialize()) } }, [session]);
  // ?split=1: a second pane on the same session, each told the other's Changes (remote), as the shell does
  const split = q.get("split") === "1";
  const bus = useMemo(() => [new Set<(c: Change) => void>(), new Set<(c: Change) => void>()] as const, [session]);
  const remotes = useMemo(() => bus.map(set => (apply: (c: Change) => void) => { set.add(apply); return () => { set.delete(apply) } }), [bus]);
  const tell = useMemo(() => [0, 1].map(i => (c: Change) => { for (const a of bus[1 - i]!) a(c) }), [bus]);
  document.body.classList.toggle("dark", dark);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.docTheme = look;
  return (
    <>
      {split && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", height: "100vh" }}>
        {[0, 1].map(i => <div key={i} data-pane={i} style={{ overflow: "auto", borderLeft: i ? "1px solid #8884" : undefined }}>
          <Editor session={session} backend={mockBackend} docPath="playground/doc.xml" hooks={HOOKS} onChange={tell[i]} remote={remotes[i]} input={input} dark={dark} look={look} />
        </div>)}
      </div>}
      {!split && <Editor key={docName} session={session} backend={mockBackend} docPath="playground/doc.xml" hooks={rerender ? { ...HOOKS } : q.has("outlineOpen") ? { ...HOOKS, outlineOpen: true } : HOOKS} onChange={rerender ? () => setRenders(n => n + 1) : undefined} input={input} dark={dark} look={look} keyBar={new URLSearchParams(location.search).has("keybar") ? "force" : undefined} />}
      <div id="bar">
        <select value={docName} onChange={e => { setDoc(e.target.value); history.replaceState(null, "", `?doc=${e.target.value}${dark ? "&dark=1" : ""}`) }}>{Object.keys(DOCS).map(d => <option key={d}>{d}</option>)}</select>
        <button onClick={() => setDark(!dark)}>{dark ? "light" : "dark"}</button>
        <select value={look} onChange={e => setLook(e.target.value as typeof look)}>{LOOKS.map(l => <option key={l}>{l}</option>)}</select>
      </div>
    </>
  );
}

// ?p.size=large&p.line=loose&p.title=small…: 设置 › 外观 › 文档 as the shell passes it (EditorHooks.doc)
const DOC_PREFS = (() => {
  const keys = [...q.keys()].filter(k => k.startsWith("p."));
  if (!keys.length) return undefined;
  const d: Record<string, string | boolean> = { size: "", line: "", gap: "", width: "standard", font: "", codeFont: "", title: "", imageWidth: "", imageAlign: "", commentPane: "" };
  for (const k of keys) { const v = q.get(k)!; d[k.slice(2)] = v === "1" ? true : v === "0" ? false : v }
  return d as unknown as DocPrefs;
})();

let ENGINE: Engine | null = null;
let INFO_ROW: InfoRow = { hidden: false, created: false, modified: true };

const HOOKS = {
  user: "韩梅梅",
  doc: DOC_PREFS,
  // 文档信息: made three days ago, changed yesterday; what the row shows kept here as the shell keeps it in meta
  docInfo: () => ({ created: Math.floor(Date.now() / 1000) - 3 * 86400, modified: Math.floor(Date.now() / 1000) - 86400, row: INFO_ROW }),
  setInfoRow: (r: InfoRow) => { INFO_ROW = r; console.info("setInfoRow", JSON.stringify(r)) },
  // 文档属性 edited through the wasm engine's props:: (the mock has none: read-only)
  engine: () => ENGINE as never,
  // the page's commands, for tests (window.__cmds); ?ro=1 the page in 阅读模式 (E: back, here a reload)
  onCommands: (c: unknown) => { (window as unknown as { __cmds: unknown }).__cmds = c },
  ...(q.get("ro") === "1" && { reading: true, setReading: (on: boolean) => { if (!on) location.search = location.search.replace("ro=1", "ro=0") } }),
  openDoc: (id: string) => console.info("openDoc", id),
  docTitle: (id: string) => ({ "d-guide": "入门指南（实时标题）", p1: "会议纪要", p2: "读书笔记", f1: "工作" } as Record<string, string>)[id] ?? null,
  docIcon: (id: string) => (id === "d-guide" ? "📘" : null),
  subPages: () => [{ id: "p1", title: "会议纪要", icon: "📝" }, { id: "p2", title: "读书笔记", icon: null }],
  // a 数据库 file as the shell would make it (no library here: its block shows it missing)
  newDataTable: async () => "Playground.assets/new.sqlite",
  backlinks: (): Backlink[] => [
    { id: "p1", title: "会议纪要", lines: [{ block: 3, line: [["周会上提到 ", null], ["入门指南（实时标题）", "d-guide"], [" 的第二节，下周再过一遍。", null]] }, { block: 7, line: [["待办：整理进 ", null], ["读书笔记", "p2"]] }] },
    { id: "p2", title: "读书笔记", lines: [{ block: 1, line: [["摘自本文。", null]] }] },
  ],
  hideRefs: () => console.info("hideRefs"),
  mentionDocs: () => [
    { id: "d-guide", title: "入门指南（实时标题）", icon: null, modified: 3, opened: 9, path: "Quiet 指南" },
    { id: "p1", title: "会议纪要", icon: "📝", modified: 5, path: "工作 › 周会" },
    { id: "p2", title: "读书笔记", icon: null, modified: 4 },
    { id: "f1", title: "工作", icon: null, folder: true, top: true, modified: 6 },
  ],
};

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
