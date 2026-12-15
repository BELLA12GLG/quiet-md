// Until the web client's shell (L5, apps/web/src/shell) is on this branch: the folders, their
// pages, and a page in the editor, on a phone's screen. vite.config.ts points `@quiet/shell` here
// only while apps/web/src/shell is missing; the app itself (main.tsx) is the same either way.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import type { Backend, Entry, Root } from "@quiet/backend";
import { loadEngine, type DocSessionExt, type EngineExt } from "@quiet/core/engine";
import type { EditorSlotProps } from "./editor-slot";

export interface ShellProps { backend: Backend; Editor?: React.ComponentType<EditorSlotProps>; FileView?: React.ComponentType<any>; syncPanel?: React.ReactNode }

const scheme = matchMedia("(prefers-color-scheme: dark)");
/** The system's light or dark, followed as it changes (the editor takes it as a prop). */
function useDark() { return useSyncExternalStore((f) => { scheme.addEventListener("change", f); return () => scheme.removeEventListener("change", f); }, () => scheme.matches); }

export function Shell({ backend, Editor, syncPanel }: ShellProps) {
  useT();
  const [engine, setEngine] = useState<EngineExt | null>(null);
  const [roots, setRoots] = useState<Root[]>([]);
  const [root, setRoot] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [page, setPage] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  useEffect(() => { void loadEngine().then(setEngine); }, []);
  useEffect(() => { const f = () => void backend.roots().then((r) => { setRoots(r); setRoot((x) => x ?? r.find((y) => !y.locked && !(y as { fetching?: boolean }).fetching)?.path ?? null); }); f(); return backend.onChange(f); }, [backend]);
  useEffect(() => { if (!root) return; const f = () => void backend.list(root).then(setEntries, () => setEntries([])); f(); return backend.onChange((p) => { if (!p.length || p.some((x) => x.startsWith(root))) f(); }); }, [backend, root]);
  if (settings) return <div className="h-full overflow-y-auto"><div className="mx-auto flex max-w-xl flex-col gap-4 p-4 q-safe-bottom"><Button variant="ghost" className="self-start" onClick={() => setSettings(false)}>‹ {t("返回", "Back")}</Button>{syncPanel}</div></div>;
  if (page && engine && Editor) return <Page backend={backend} engine={engine} path={page} Editor={Editor} back={() => setPage(null)} />;
  const top = entries.filter((e) => !e.parent || !entries.some((x) => x.path === e.parent));
  return (
    <div className="flex h-full flex-col overflow-y-auto bg-background">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-background px-4 py-3">
        <select data-testid="roots" className="min-w-0 flex-1 truncate bg-transparent text-lg font-semibold" value={root ?? ""} onChange={(e) => setRoot(e.target.value)}>
          {roots.map((r) => <option key={r.path} value={r.path} disabled={r.locked || (r as { fetching?: boolean }).fetching}>{r.name}{r.locked ? " 🔒" : (r as { fetching?: boolean }).fetching ? " …" : ""}</option>)}
        </select>
        <Button variant="ghost" size="sm" onClick={() => setSettings(true)}>{t("设置", "Settings")}</Button>
      </header>
      <ul data-testid="pages" className="flex flex-col divide-y divide-border">
        {top.map((e) => <li key={e.path}><button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => e.kind !== "folder" && setPage(e.path)}>
          <span className="w-5 text-center">{e.icon ?? (e.kind === "folder" ? "📁" : "📄")}</span><span className="truncate">{e.title || t("无标题", "Untitled")}</span></button></li>)}
      </ul>
      {root && <div className="p-4"><Button variant="outline" onClick={() => void backend.create(root, "", "doc").then((e) => setPage(e.path))}>{t("新建文档", "New Document")}</Button></div>}
    </div>
  );
}

function Page({ backend, engine, path, Editor, back }: { backend: Backend; engine: EngineExt; path: string; Editor: React.ComponentType<EditorSlotProps>; back(): void }) {
  const [session, setSession] = useState<DocSessionExt | null>(null);
  const isDark = useDark();
  const [rev, setRev] = useState(0);
  const gen = useRef(0);
  const timer = useRef(0);
  useEffect(() => {
    let live = true, s: DocSessionExt | null = null;
    void backend.open(path).then((o) => { if (!live) return; gen.current = o.gen; s = engine.open(o.bytes, "xml", path); setSession(s); });
    return () => { live = false; clearTimeout(timer.current); if (s) { void flush(s); s.dispose(); } };
  }, [backend, engine, path]);
  const flush = async (s: DocSessionExt) => {
    try { gen.current = await backend.save(path, s.serialize(), gen.current); }
    catch (e) { const c = (e as { conflict?: { bytes: Uint8Array; gen: number } }).conflict; if (c) { gen.current = c.gen; s.receive(c.bytes); setRev((r) => r + 1); } else console.error(e); }
  };
  useEffect(() => backend.onChange((p) => { if (p.includes(path) && session) void backend.open(path).then((o) => { if (o.gen !== gen.current) { gen.current = o.gen; session.receive(o.bytes); setRev((r) => r + 1); } }); }), [backend, path, session]);
  const onChange = useMemo(() => () => { clearTimeout(timer.current); timer.current = window.setTimeout(() => session && void flush(session), 500); }, [session]);
  return (
    <div className="flex h-full flex-col bg-background">
      <header className="flex shrink-0 items-center gap-2 px-2 py-2"><Button variant="ghost" onClick={() => { if (session) void flush(session); back(); }}>‹ {t("返回", "Back")}</Button></header>
      {session && <div className="min-h-0 flex-1 overflow-y-auto"><Editor session={session} path={path} dark={isDark} look="feishu" onChange={onChange} rev={rev} backend={backend} /></div>}
    </div>
  );
}
