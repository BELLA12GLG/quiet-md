// The browser backend's demo and test page: a stand-in for the shell (L5) and the editor (L2)
// over WebBackend, enough to see every part of it work end to end: the folders (cloud, only in
// this browser, on this computer), a page opened, typed into and saved through the engine, pictures
// as blob: URLs, sync between two browsers, offline, signing in, Settings › Sync and E2EE.
// `window.quiet` is the backend, for the end-to-end script (test/e2e.mjs).
import "./styles.css";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, Card, CardContent, Input, Separator } from "@quiet/ui";
import { CloudIcon, FolderIcon, LockIcon, PlusIcon } from "@quiet/ui/icons";
import { setLang, t, useT } from "@quiet/ui/i18n";
import type { Entry, Root } from "@quiet/backend";
import { loadEngine, type DocSessionExt, type EngineExt } from "@quiet/core/engine";
import { WebBackend } from "../src";
import { OfflineNotice, SignIn, SyncBadge, SyncSettings, UnlockCard, useWebState } from "../src/ui";
import { registerOffline } from "../src/offline";

const q = new URLSearchParams(location.search);
const lang = (q.get("lang") ?? "zh") as "zh" | "en";
await setLang(lang);
const backend = new WebBackend({ lang, guides: "/guides/{lang}.bin", library: q.get("library") });
const engine: EngineExt = await loadEngine();
Object.assign(window, { quiet: backend, quietEngine: engine });
registerOffline();

function App() {
  useT();
  const s = useWebState(backend);
  const [view, setView] = useState(() => location.hash.slice(1) || "home");
  useEffect(() => { const f = () => setView(location.hash.slice(1) || "home"); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const go = (v: string) => { location.hash = v; };
  if (view === "sign-in") return <SignIn backend={backend} onSkip={() => go("home")} onServer={() => go("settings")} />;
  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <Sidebar go={go} view={view} />
      <main className="flex min-w-0 flex-1 flex-col overflow-auto bg-background">
        <div className="flex flex-col gap-3 p-4 empty:hidden md:px-10 md:pt-6">
          <OfflineNotice backend={backend} />
          {view !== "settings" && s.user && <UnlockCard backend={backend} state={s} compact />}
        </div>
        {view === "settings" ? <div className="flex justify-center px-4 py-6 md:px-10"><SyncSettings backend={backend} onSignIn={() => go("sign-in")} /></div> : <Workspace />}
      </main>
    </div>
  );
}

function Sidebar({ go, view }: { go: (v: string) => void; view: string }) {
  const s = useWebState(backend);
  const [roots, setRoots] = useState<Root[]>([]);
  useEffect(() => { const f = () => void backend.roots().then(setRoots); f(); return backend.onChange(f); }, [s.opened, s.listed, s.started, s.libraries]);
  return (
    <aside className="flex shrink-0 flex-col gap-1 border-border p-3 md:h-dvh md:w-64 md:border-r">
      <div className="px-2 pb-2 text-sm font-semibold">Quiet</div>
      <nav className="flex flex-col gap-0.5 overflow-auto max-md:max-h-40">
        {roots.map((r) => <button key={r.path} data-testid="root" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-ghost-hover data-[on=true]:bg-ghost-on" data-on={view === "home" && current.root === r.path}
          onClick={() => { current.root = r.path; go("home"); window.dispatchEvent(new Event("quiet-root")); }}>
          {r.kind === "cloud" ? <CloudIcon className="size-4 text-muted-foreground" /> : <FolderIcon className="size-4 text-muted-foreground" />}
          <span className="truncate">{r.name || t("加密的文件夹", "Encrypted folder")}</span>{r.locked && <LockIcon className="ml-auto size-3.5 shrink-0 text-muted-foreground" />}
        </button>)}
      </nav>
      <div className="mt-auto flex flex-col gap-2 pt-3">
        <Separator />
        <SyncBadge backend={backend} />
        <div className="flex gap-1">
          {s.user === null && <Button size="sm" variant="outline" onClick={() => go("sign-in")}>{t("登录", "Sign In")}</Button>}
          <Button size="sm" variant="ghost" data-testid="open-settings" onClick={() => go("settings")}>{t("设置 › 同步", "Settings › Sync")}</Button>
        </div>
      </div>
    </aside>
  );
}

const current: { root: string | null } = { root: null };

function Workspace() {
  const s = useWebState(backend);
  const [root, setRoot] = useState<string | null>(current.root);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [open, setOpen] = useState<Entry | null>(null);
  useEffect(() => { const f = () => setRoot(current.root); addEventListener("quiet-root", f); return () => removeEventListener("quiet-root", f); }, []);
  useEffect(() => { if (!root) void backend.roots().then((r) => { const x = r.find((y) => !y.locked); if (x) { current.root = x.path; setRoot(x.path); } }); }, [root, s.started, s.listed, s.opened]);
  useEffect(() => {
    if (!root) return;
    const f = () => void backend.list(root).then(setEntries).catch(() => setEntries([]));
    f();
    return backend.onChange((p) => { if (!p.length || p.some((x) => x.startsWith(root))) f(); });
  }, [root]);
  const docs = entries.filter((e) => e.kind !== "folder" && e.kind !== "file");
  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div className="flex flex-col gap-0.5 border-border p-3 md:w-64 md:border-r">
        <div className="flex items-center justify-between px-2 pb-1 text-xs text-muted-foreground">{t("页面", "Pages")}
          {root && <Button size="icon-xs" variant="ghost" data-testid="new-page" onClick={async () => { const e = await backend.create(root, t("新页面", "New page"), "doc"); setOpen(e); }}><PlusIcon /></Button>}</div>
        {docs.map((e) => <button key={e.path} data-testid="page" className="truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-ghost-hover data-[on=true]:bg-ghost-on" data-on={open?.path === e.path} onClick={() => setOpen(e)}>{e.icon ? `${e.icon} ` : ""}{e.title || t("未命名", "Untitled")}</button>)}
      </div>
      <div className="min-w-0 flex-1 overflow-auto px-4 py-6 md:px-12">{open ? <Page key={open.path} entry={open} /> : <p className="text-sm text-muted-foreground">{t("选一个页面", "Pick a page")}</p>}</div>
    </div>
  );
}

function Page({ entry }: { entry: Entry }) {
  const [doc, setDoc] = useState<DocSessionExt | null>(null);
  const [rev, setRev] = useState(0);
  const gen = useRef(0);
  const [line, setLine] = useState("");
  useEffect(() => {
    let d: DocSessionExt | null = null, alive = true;
    const load = async () => { const o = await backend.open(entry.path); if (!alive) return; gen.current = o.gen; d?.dispose(); d = engine.open(o.bytes, "xml", entry.title); setDoc(d); setRev((r) => r + 1); };
    void load();
    const off = backend.onChange((p) => { if (p.includes(entry.path)) void load(); });
    return () => { alive = false; off(); d?.dispose(); };
  }, [entry.path]);
  const add = async () => {
    if (!doc || !line) return;
    const units = doc.units(), last = units[units.length - 1]!;
    const len = doc.block(last).spans.reduce((n, s) => n + s.text.length, 0);
    doc.exec({ op: "select", selection: { anchor: { block: last, offset: len }, head: { block: last, offset: len } } });
    doc.exec({ op: "enter" });
    doc.exec({ op: "insertText", text: line });
    setLine(""); setRev((r) => r + 1);
    try { gen.current = await backend.save(entry.path, new TextEncoder().encode(doc.docxml()), gen.current); }
    catch (e: any) { if (e?.conflict) { doc.receive(e.conflict.bytes); gen.current = e.conflict.gen; setRev((r) => r + 1); } else throw e; }
  };
  if (!doc) return null;
  return (
    <article data-testid="doc" data-rev={rev} className="mx-auto flex max-w-[720px] flex-col gap-3">
      <h1 className="text-2xl font-semibold">{doc.title().map((s) => s.text).join("") || entry.title}</h1>
      {doc.roots().slice(0, 80).map((id) => <Block key={id} doc={doc} id={id} path={entry.path} />)}
      <Card className="mt-4"><CardContent className="flex gap-2">
        <Input data-testid="append" value={line} onChange={(e) => setLine(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void add(); }} placeholder={t("在文末加一段…", "Add a paragraph at the end…")} />
        <Button onClick={() => void add()}>{t("添加", "Add")}</Button>
      </CardContent></Card>
    </article>
  );
}

function Block({ doc, id, path }: { doc: DocSessionExt; id: number; path: string }) {
  const b = doc.block(id);
  const text = b.spans.map((s) => s.text).join("");
  const [src, setSrc] = useState<string | null>(null);
  const img = b.kind.t === "image" ? b.kind.src : null;
  useEffect(() => { if (img) void backend.assetUrl(path, img).then(setSrc).catch(() => setSrc(null)); }, [img, path]);
  if (img) return src ? <img data-testid="picture" src={src} className="max-w-full rounded-md" alt="" /> : <div className="h-24 rounded-md bg-muted" />;
  if (b.kind.t === "heading") return <h2 className="pt-2 text-lg font-semibold">{text}</h2>;
  if (!text && !b.children.length) return null;
  return <div className="text-[15px] leading-7">{text}{b.children.length > 0 && <div className="pl-5">{b.children.slice(0, 20).map((c) => <Block key={c} doc={doc} id={c} path={path} />)}</div>}</div>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);

