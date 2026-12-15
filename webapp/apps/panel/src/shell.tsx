// The panel's view: the folders and pages of this computer's library beside the open page, in the
// editor (L2) with the rich blocks (L3). Narrow (a side panel is often 400–600 px) it is one column:
// the list, or the page with a way back. Until the web app's shell (L5) lands this is the panel's own;
// then the panel mounts that with this backend.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DocSession } from "@quiet/core";
import type { Conflict, Entry, Path, Root } from "@quiet/backend";
import { Editor } from "@quiet/editor";
import { Button, Spinner } from "@quiet/ui";
import { ChevronLeftIcon, EditorDocIcon as FileIcon, FolderIcon, PlusIcon } from "@quiet/ui/icons";
import { t, useT } from "@quiet/ui/i18n";
import type { PanelBackend } from "./backend";
import type { McpHost } from "./host";

export interface Engine { open(bytes: Uint8Array, kind: "xml" | "md", name: string): DocSession }

const SAVE_AFTER = 400;
const wide = () => matchMedia("(min-width: 720px)").matches;

export function Shell({ backend, host, engine, dark }: { backend: PanelBackend; host: McpHost; engine: Engine; dark: boolean }) {
  useT();
  const [roots, setRoots] = useState<Root[]>([]);
  const [root, setRoot] = useState<Path | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [open, setOpen] = useState<Path | null>(null);
  const [isWide, setWide] = useState(wide);
  useEffect(() => { const m = matchMedia("(min-width: 720px)"), f = () => setWide(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  useEffect(() => { void backend.roots().then((r) => { setRoots(r); setRoot((x) => x ?? r[0]?.path ?? null); }); }, [backend]);
  const refresh = useCallback(() => { if (root) void backend.list(root).then(setEntries).catch(() => setEntries([])); }, [backend, root]);
  useEffect(() => { refresh(); return backend.onChange((ps) => { if (root && ps.some((p) => p === root || p.startsWith(root + "#"))) refresh(); }); }, [backend, root, refresh]);

  // A document the agent named (open_quiet's `path`, a CLI path or a title): once the folders are here.
  const want = useRef<string | null>(backend.boot?.open ?? null);
  useEffect(() => {
    const show = (p: unknown) => { if (typeof p === "string" && p) { want.current = p; void resolve(); } };
    const offs = [host.listen("ui/notifications/tool-input", (p) => show((p.arguments as { path?: string } | undefined)?.path)), host.listen("ui/notifications/tool-result", (p) => show((p.structuredContent as { path?: string } | undefined)?.path))];
    return () => offs.forEach((f) => f());
  }, [host]);
  const resolve = useCallback(async () => {
    const w = want.current;
    if (!w) return;
    const hit = await backend.op<{ root: Path; path: Path } | null>("resolve", { path: w }).catch(() => null);
    if (hit) { want.current = null; setRoot(hit.root); setOpen(hit.path); }
  }, [backend]);
  useEffect(() => { if (roots.length) void resolve(); }, [roots, resolve]);

  const byPath = useMemo(() => new Map(entries.map((e) => [e.path, e])), [entries]);
  const current = open ? byPath.get(open) ?? null : null;
  // The open page is the model's context: the agent knows what the user is looking at.
  useEffect(() => {
    if (!current) return;
    host.modelContext([{ title: current.title || t("未命名", "Untitled"), text: `The user has the Quiet document "${current.title}" open in the panel (${current.path}).` }]);
  }, [host, current?.path, current?.title]);

  const list = (
    <Pages entries={entries} roots={roots} root={root} open={open} onRoot={(r) => { setRoot(r); setOpen(null); }} onOpen={setOpen}
      onNew={async () => { if (!root) return; const e = await backend.create(root, t("新页面", "New page"), "doc"); refresh(); setOpen(e.path); }} />
  );
  const page = open ? <Page key={open} backend={backend} engine={engine} path={open} title={current?.title ?? ""} dark={dark} entries={byPath} onOpen={setOpen} onBack={isWide ? undefined : () => setOpen(null)} /> : null;
  if (!isWide) return <div className="flex h-dvh flex-col bg-background text-foreground">{page ?? list}</div>;
  return (
    <div className="flex h-dvh bg-background text-foreground">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border">{list}</aside>
      <main className="min-w-0 flex-1 overflow-auto">{page ?? <p className="p-8 text-sm text-muted-foreground">{t("选一个页面", "Pick a page")}</p>}</main>
    </div>
  );
}

function Pages({ entries, roots, root, open, onRoot, onOpen, onNew }: { entries: Entry[]; roots: Root[]; root: Path | null; open: Path | null; onRoot: (r: Path) => void; onOpen: (p: Path) => void; onNew: () => void }) {
  // Pages under their folders and parent pages, as the sidebar nests them.
  const kids = useMemo(() => { const m = new Map<Path | null, Entry[]>(); for (const e of entries) { const k = e.parent; m.set(k, [...(m.get(k) ?? []), e]); } return m; }, [entries]);
  const rows: { e: Entry; depth: number }[] = [];
  const walk = (p: Path | null, d: number) => { for (const e of (kids.get(p) ?? []).sort((a, b) => Number(b.pinned) - Number(a.pinned))) { rows.push({ e, depth: d }); if (d < 6) walk(e.path, d + 1); } };
  walk(null, 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-0.5 p-2">
        {roots.map((r) => <button key={r.path} data-testid="root" data-on={r.path === root} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-medium hover:bg-ghost-hover data-[on=true]:bg-ghost-on" onClick={() => onRoot(r.path)}><FolderIcon className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{r.name}</span></button>)}
      </div>
      <div className="flex items-center justify-between px-4 pt-1 pb-1 text-xs text-muted-foreground">{t("页面", "Pages")}<Button size="icon-xs" variant="ghost" data-testid="new-page" aria-label={t("新建页面", "New Page")} onClick={onNew}><PlusIcon /></Button></div>
      <nav className="flex min-h-0 flex-1 flex-col gap-px overflow-auto px-2 pb-3">
        {rows.map(({ e, depth }) => e.kind === "folder"
          ? <div key={e.path} className="flex items-center gap-2 px-2 pt-2 pb-0.5 text-xs text-muted-foreground" style={{ paddingLeft: 8 + depth * 14 }}><FolderIcon className="size-3.5" /><span className="truncate">{e.title}</span></div>
          : <button key={e.path} data-testid="page" data-on={e.path === open} style={{ paddingLeft: 8 + depth * 14 }} className="flex items-center gap-2 rounded-md py-1.5 pr-2 text-left text-sm hover:bg-ghost-hover data-[on=true]:bg-ghost-on" onClick={() => onOpen(e.path)}>
              {e.icon ? <span className="w-4 shrink-0 text-center">{e.icon}</span> : <FileIcon className="size-4 shrink-0 text-muted-foreground" />}<span className="truncate">{e.title || t("未命名", "Untitled")}</span></button>)}
      </nav>
    </div>
  );
}

/** One page: opened, edited, saved a moment after each change, and taken in again when it changes outside. */
function Page({ backend, engine, path, title, dark, entries, onOpen, onBack }: { backend: PanelBackend; engine: Engine; path: Path; title: string; dark: boolean; entries: Map<Path, Entry>; onOpen: (p: Path) => void; onBack?: () => void }) {
  const [session, setSession] = useState<DocSession | null>(null);
  const [view, setView] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const gen = useRef(0);
  const dirty = useRef(false), saving = useRef<Promise<void> | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const root = path.slice(0, path.indexOf("#"));

  useEffect(() => {
    let alive = true, s: DocSession | null = null;
    backend.open(path).then((o) => { if (!alive) return; gen.current = o.gen; s = engine.open(o.bytes, o.kind, title); setSession(s); }, (e) => setError(String(e?.message ?? e)));
    return () => { alive = false; if (timer.current) { clearTimeout(timer.current); void save(); } void (saving.current ?? Promise.resolve()).then(() => { void backend.close(path); s?.dispose(); }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const save = useCallback(async () => {
    timer.current = null;
    if (!session || !dirty.current) return;
    await saving.current;
    dirty.current = false;
    const run = (async () => {
      try { gen.current = await backend.save(path, session.serialize(), gen.current); }
      catch (e) {
        const c = e as Conflict;
        if (c?.conflict && c.saved) { session.receive(c.conflict.bytes); gen.current = c.conflict.gen; setView((v) => v + 1); }
        else { dirty.current = true; setError(String((e as Error)?.message ?? e)); }
      }
    })();
    saving.current = run;
    await run;
    saving.current = null;
  }, [backend, path, session]);

  // Changed outside (the agent, the desktop app): read again and merged in (`receive`: three-way, against
  // what the page was opened at), edits made here meanwhile kept. Reading it again moves the server's
  // baseline to the file as it is now, so what is read is always merged in, never dropped: a save of the
  // page without it would then overwrite it.
  useEffect(() => backend.onChange(async (ps) => {
    if (!session || !ps.includes(path)) return;
    try {
      while (saving.current) await saving.current;
      const o = await backend.open(path);
      gen.current = o.gen;
      const c = session.receive(o.bytes);
      if (c.blocks.length || c.removed.length || c.structure || c.title) setView((v) => v + 1);
    } catch (e) { console.error("[panel] taking in a change", e); }
  }), [backend, path, session]);

  const hooks = useMemo(() => ({
    openDoc: (id: string) => onOpen(`${root}#${id}`),
    docTitle: (id: string) => entries.get(`${root}#${id}`)?.title ?? null,
    docIcon: (id: string) => entries.get(`${root}#${id}`)?.icon ?? null,
    openLink: (href: string) => window.dispatchEvent(new CustomEvent("quiet-open-link", { detail: href })),
  }), [entries, onOpen, root]);

  if (error && !session) return <p className="p-8 text-sm text-destructive">{error}</p>;
  if (!session) return <div className="flex justify-center p-10"><Spinner /></div>;
  return (
    <div data-testid="doc" className="flex min-h-full flex-col">
      {onBack && <div className="sticky top-0 z-10 flex items-center gap-1 bg-background/90 px-2 py-1.5 backdrop-blur"><Button size="sm" variant="ghost" onClick={onBack}><ChevronLeftIcon />{t("全部页面", "All Pages")}</Button></div>}
      <Editor key={view} session={session} backend={backend} docPath={path} dark={dark} hooks={hooks} className="flex-1"
        onChange={() => { dirty.current = true; if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => void save(), SAVE_AFTER); }} />
    </div>
  );
}
