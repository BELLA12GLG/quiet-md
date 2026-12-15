// The 数据库 playground. URL:
//   ?view=page&file=Databases/Reading list.sqlite   a table file full page (the default)
//   ?view=doc                                        the data-table guide page in the editor, its <datatable> block inline
//   &theme=dark  &lang=en|zh (the guides' Chinese files with zh)
// window.__t (the e2e's): flush() writes what is pending; read(path) the bytes the Worker holds.
import "./app.css";
import * as React from "react";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Toaster, TooltipProvider } from "@quiet/ui";
import { setLang } from "@quiet/ui/i18n";
import { Editor, slots } from "@quiet/editor";
import "@quiet/editor/styles.css";
import { loadEngine } from "@quiet/core/engine";
import type { Backend } from "@quiet/backend";
import type { DocSession } from "@quiet/core";
import { install, loadTables, TablePage, flushAll, TableSession } from "../src";
import type { TableArgs, TableReply } from "../src/types";
import readingList from "../../../../shared-mock/library/Databases/Reading list.sqlite?url";
import guideIndex from "../../../../shared-mock/library/Databases/Guide index.sqlite?url";
import readingWeek from "../../../../shared-mock/library/.assets/guides/tables/reading-week.sqlite?url";
import readingWeekZh from "../../../../shared-mock/library/.assets/guides/tables/reading-week-zh.sqlite?url";
import readingListZh from "../../../../shared-mock/library-zh/数据库/阅读清单.sqlite?url";
import guideIndexZh from "../../../../shared-mock/library-zh/数据库/指南目录.sqlite?url";
import guideDoc from "../../../../shared-mock/library/Databases/Databases： records, fields and filters.xml?raw";
import guideDocZh from "../../../../shared-mock/library-zh/数据库/数据库：记录、字段与筛选.xml?raw";

const q = new URLSearchParams(location.search);
const lang = q.get("lang") === "en" ? "en" : "zh";
const dark = q.get("theme") === "dark";
document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
document.body.classList.toggle("dark", dark);

// ---- the Worker and the page's backend (only `table` matters here)
const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
let seq = 0;
const waiting = new Map<number, (d: { ok: boolean; reply?: TableReply; body?: Uint8Array | null; error?: string }) => void>();
worker.onmessage = e => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); w?.(e.data) };
function ask<T>(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
  const id = ++seq;
  return new Promise((ok, no) => { waiting.set(id, d => d.ok ? ok(d as T) : no(new Error(d.error))); worker.postMessage({ ...msg, id }, transfer) });
}
const tableCall = async (call: string, args: unknown): Promise<TableReply> => (await ask<{ reply: TableReply }>({ kind: "call", call, args: args as TableArgs })).reply;
const backend = new Proxy({ host: "web", table: tableCall } as Record<string, unknown>, {
  get: (o, k) => k in o ? o[k as string] : k === "then" ? undefined : () => Promise.resolve(null),
}) as unknown as Backend;

const FILES: [string, string][] = [
  ["Databases/Reading list.sqlite", readingList], ["Databases/Guide index.sqlite", guideIndex],
  [".assets/guides/tables/reading-week.sqlite", readingWeek], [".assets/guides/tables/reading-week-zh.sqlite", readingWeekZh],
  ["数据库/阅读清单.sqlite", readingListZh], ["数据库/指南目录.sqlite", guideIndexZh],
];
async function seed() {
  const files = await Promise.all(FILES.map(async ([p, url]) => [p, new Uint8Array(await (await fetch(url)).arrayBuffer())] as [string, Uint8Array]));
  await ask({ kind: "seed", files });
}

(window as unknown as { __t: unknown }).__t = {
  flush: () => flushAll(),
  read: async (path: string) => { const r = await ask<{ body: Uint8Array | null }>({ kind: "read", path }); return r.body ? Array.from(r.body) : null },
  call: tableCall,
  /** The file as the Worker's SQLite has it now, opened afresh: the first record's first cell. */
  reopen: async (path: string) => {
    const r = await tableCall("load", { path });
    if (!r.body) return null;
    const s = TableSession.open(r.body);
    const t = s.base().tables[0]!, v = t.views[0]!;
    const shown = JSON.parse(JSON.stringify(s.view(t.id, v.id)));
    const rec = s.records(t.id, [shown.records[0]], [t.fields[0]!.id])[0]!;
    s.dispose();
    return rec.cells[t.fields[0]!.id]?.d ?? null;
  },
};

function DocView() {
  const [session, setSession] = useState<DocSession | null>(null);
  useEffect(() => {
    void loadEngine().then(e => setSession(e.open(new TextEncoder().encode(lang === "zh" ? guideDocZh : guideDoc), "xml", "guide")));
  }, []);
  if (!session) return null;
  return <div className="pg-page"><Editor session={session} backend={backend} docPath={lang === "zh" ? "数据库/数据库：记录、字段与筛选.xml" : "Databases/Databases： records, fields and filters.xml"} dark={dark} /></div>;
}

function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => { void Promise.all([seed(), loadTables(), setLang(lang)]).then(() => setReady(true)) }, []);
  if (!ready) return null;
  const view = q.get("view") ?? "page";
  const file = q.get("file") ?? (lang === "zh" ? "数据库/阅读清单.sqlite" : "Databases/Reading list.sqlite");
  return (
    <TooltipProvider>
      {view === "doc" ? <DocView /> : <div className="h-full"><TablePage backend={backend} path={file} /></div>}
      <Toaster />
      <span id="pg-ready" hidden />
    </TooltipProvider>
  );
}

install(slots);
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
void React;
