// 搜索 (src/search.rs), ⌘J: a dialog 540 wide over a scrim — the query at body size with 区分大小写 /
// 全词匹配 / 只搜标题 beside it, then 最近浏览 until something is typed, then the results (the title in
// 13 semibold with its hits, the hit in the text, the folders it is in and when it changed), and a
// footer "支持 ↑↓ 键选择、Enter 键打开". Titles match by pinyin too (the backend's search). On a phone
// the whole window, the field at the top with 取消 beside it.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Dialog, DialogContent, DialogTitle, Segmented, Spinner, Tip, cn } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import type { Path } from "@quiet/backend";
import { useCtx } from "./ctx";
import { useShell } from "./store";
import { Glyph } from "./glyph";
import { KIND_GLYPH, routeFor } from "./actions";
import type { ShellEntry } from "./backend";
import { rootOf } from "./routes";

interface Hit { path: Path; title: string; snippet: string; block?: string }
interface Opts { case: boolean; word: boolean; title: boolean }

export function when(ms: number) {
  if (!ms) return "";
  const d = new Date(ms), now = new Date();
  const day = 86400000, diff = now.getTime() - ms;
  if (diff < 60000) return t("刚刚", "Just now");
  if (diff < 3600000) return t("{0} 分钟前", "{0} min ago", [Math.floor(diff / 60000)]);
  if (d.toDateString() === now.toDateString()) return t("今天 {0}", "Today {0}", [d.toTimeString().slice(0, 5)]);
  if (diff < 2 * day && new Date(now.getTime() - day).toDateString() === d.toDateString()) return t("昨天 {0}", "Yesterday {0}", [d.toTimeString().slice(0, 5)]);
  if (d.getFullYear() === now.getFullYear()) return t("{0}月{1}日", "{1} {0}", [d.getMonth() + 1, d.getDate()]);
  return d.toISOString().slice(0, 10);
}

function finder(q: string, o: Opts): (s: string) => [number, number][] {
  if (!q) return () => [];
  const esc = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(o.word ? `\\b${esc}\\b` : esc, o.case ? "gu" : "giu");
  return (s) => [...s.matchAll(re)].map((m) => [m.index!, m.index! + m[0].length]);
}

function Marked({ text, hits }: { text: string; hits: [number, number][] }) {
  if (!hits.length) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let at = 0;
  hits.forEach(([a, b], i) => { out.push(text.slice(at, a), <mark key={i} className="bg-transparent text-[var(--q-link,#3370ff)]">{text.slice(a, b)}</mark>); at = b; });
  out.push(text.slice(at));
  return <>{out}</>;
}

export function Search({ open, initial }: { open: boolean; initial?: string }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const [q, setQ] = useState(initial ?? "");
  const [o, setO] = useState<Opts>({ case: false, word: false, title: false });
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) { setQ(initial ?? ""); setSel(0); } }, [open, initial]);
  useEffect(() => {
    const k = q.trim();
    if (!k) { setHits(null); return; }
    let live = true;
    setBusy(true);
    const h = setTimeout(() => {
      c.backend.search(k, 60).then((r) => { if (live) { setHits(r); setSel(0); setBusy(false); } }, () => live && setBusy(false));
    }, 80);
    return () => { live = false; clearTimeout(h); };
  }, [q, c.backend]);

  const find = useMemo(() => finder(q.trim(), o), [q, o]);
  // 搜索范围 (search.rs search_scopes, #744): with two top-level folders or more, all of them or the one in
  // front (the page's, else the first); with one there is no choice
  const cur = s.current();
  const front = cur && "path" in cur ? rootOf(cur.path) : cur && "root" in cur ? cur.root : s.roots[0]?.path;
  const scope = s.roots.length > 1 ? s.root(front ?? "") ?? s.roots[0] : null;
  const here = !!scope && s.prefs.searchHere;
  const inScope = (p: Path) => !here || rootOf(p) === scope!.path;
  const rows = useMemo(() => {
    if (hits === null) return s.prefs.recent.map((p) => s.entry(p)).filter((e): e is ShellEntry => !!e && inScope(e.path)).slice(0, 20).map((e) => ({ e, hit: null as Hit | null }));
    // one row a page (the first hit in it), a title hit before a text hit
    const seen = new Set<Path>();
    const out: { e: ShellEntry; hit: Hit | null }[] = [];
    for (const h of hits) {
      if (seen.has(h.path) || !inScope(h.path)) continue;
      const e = s.entry(h.path);
      if (!e) continue;
      const inTitle = find(e.title).length > 0;
      if (o.title && !inTitle) continue;
      if ((o.case || o.word) && !inTitle && find(h.snippet).length === 0) continue;
      seen.add(h.path);
      out.push({ e, hit: h });
    }
    // folders whose name matches (the search covers pages)
    for (const e of s.byPath.values()) if (e.kind === "folder" && !seen.has(e.path) && inScope(e.path) && find(e.title).length) { seen.add(e.path); out.push({ e, hit: null }); }
    return out;
  }, [hits, s.prefs.recent, find, o, s.snapshot(), here, scope?.path]);

  const pathLine = (e: ShellEntry) => [s.root(e.path)?.name, ...s.ancestors(e.path).map((a) => a.title)].filter(Boolean).join(" › ");
  const go = (i: number, newTab = false) => {
    const r = rows[i];
    if (!r) return;
    const route = routeFor(r.e);
    s.open(route.t === "doc" && r.hit?.block ? { ...route, block: r.hit.block } : route, { newTab });
    c.ui.search(false);
  };
  const key = (ev: React.KeyboardEvent) => {
    if (ev.key === "ArrowDown") { ev.preventDefault(); setSel((x) => Math.min(rows.length - 1, x + 1)); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
    else if (ev.key === "Enter" && !ev.nativeEvent.isComposing) { ev.preventDefault(); go(sel, ev.metaKey || ev.ctrlKey); }
    // a phone's page has no dialog to take Esc (a tablet's keyboard): as 取消
    else if (ev.key === "Escape" && c.ui.narrow && !ev.nativeEvent.isComposing) { ev.preventDefault(); c.ui.search(false); }
  };
  useEffect(() => { list.current?.querySelector(`[data-index="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const phone = c.ui.narrow;
  const field = (
    <div className={cn("flex flex-none items-center", phone ? "h-[52px] gap-2 px-3" : "h-[46px] pr-2 pl-3")}>
      <div className={cn("flex min-w-0 flex-1 items-center", phone && "h-9 rounded-[10px] bg-[var(--q-sidebar-hover)] px-2.5")}>
        <Glyph name="search" size={phone ? 16 : 17.5} className={cn("flex-none text-[var(--q-text-caption)]", phone ? "mr-1.5" : "mr-2.5 ml-1")} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={key} data-testid="search-input"
          placeholder={t("搜索文档", "Search")} className="min-w-0 flex-1 bg-transparent pl-0.5 text-[15px] leading-[22px] text-[var(--q-text)] outline-none placeholder:text-[var(--q-text-caption)]" />
        {q && <Button variant="ghost" size="icon-xs" aria-label={t("清除", "Clear")} onClick={() => setQ("")}><Glyph name="search-clear" size={14} /></Button>}
      </div>
      {phone ? <Button variant="ghost" size="sm" onClick={() => c.ui.search(false)}>{t("取消", "Cancel")}</Button> : (
        <div className="ml-2 flex flex-none items-center gap-0.5">
          {([["case", "Aa", t("区分大小写", "Match case")], ["word", "ab", t("全词匹配", "Match whole word")], ["title", "T", t("只搜标题", "Titles only")]] as const).map(([k, g, tip]) => (
            <Tip key={k} label={tip} side="bottom"><Button variant="ghost" size="icon-xs" aria-label={tip} selected={o[k]} aria-pressed={o[k]} className={cn("w-6 text-[12px] font-semibold", k === "word" && "underline")} onClick={() => setO((x) => ({ ...x, [k]: !x[k] }))}>{g}</Button></Tip>
          ))}
        </div>
      )}
    </div>
  );
  const body = (
    <div ref={list} className="q-scroll min-h-0 flex-1 overflow-y-auto px-1.5 pt-1 pb-1.5" data-testid="search-results">
      {hits === null && rows.length > 0 && <div className="flex h-9 items-end px-3 pb-1.5 text-[12px] leading-[18px] text-[var(--q-text-caption)]">{t("最近浏览", "Recently viewed")}</div>}
      {busy && hits === null && <div className="flex h-24 items-center justify-center"><Spinner /></div>}
      {hits !== null && rows.length === 0 && !busy && <div className="m-2 px-2.5 py-6 text-center text-[12px] text-[var(--q-text-caption)]">{t("没有找到「{0}」", "No results for “{0}”", [q.trim()])}</div>}
      {rows.map(({ e, hit }, i) => {
        const glyph = e.kind === "folder" && !e.note ? "folder" : KIND_GLYPH[e.kind];
        const snip = hit?.snippet && hit.snippet !== e.title ? hit.snippet : "";
        const line = pathLine(e);
        return (
          <div key={e.path} data-index={i} data-testid="search-row" onMouseMove={() => setSel(i)} onClick={(ev) => go(i, ev.metaKey || ev.ctrlKey)}
            className={cn("flex cursor-default items-start rounded-[9px] py-2 pr-2 pl-3", !phone && i === sel && "bg-[var(--q-sidebar-hover)]")}>
            <span className="mt-[-2px] mr-2.5 flex size-6 flex-none items-center justify-center">{e.icon && glyph !== "folder" ? <span className="text-[20px] leading-none">{e.icon}</span> : <Glyph name={glyph} size={18} className="text-[var(--q-icon)]" />}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] leading-5 font-semibold text-[var(--q-text)]"><Marked text={e.title || t("未命名", "Untitled")} hits={find(e.title)} /></div>
              {snip && <div className="line-clamp-2 text-[12px] leading-5 text-[var(--q-text)]"><Marked text={snip} hits={find(snip)} /></div>}
              <div className="mt-0.5 flex h-5 items-center overflow-hidden text-[12px] leading-5 whitespace-nowrap text-[var(--q-text-caption)]">
                {(e as ShellEntry).tags?.slice(0, 3).map((g) => <span key={g} className="mr-1 max-w-[120px] flex-none truncate rounded px-1 bg-[var(--q-sidebar-hover)]">#{g}</span>)}
                {line && <span className="flex min-w-0 shrink items-center truncate"><Glyph name="folder" size={12} className="mr-1 flex-none" />{line}</span>}
                <span className="min-w-2 flex-1" />
                <span className="flex-none opacity-70">{when(e.modified)}</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
  if (phone) return open ? (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--q-bg-body)]" data-testid="search-page" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      {field}{body}
    </div>
  ) : null;
  return (
    <Dialog open={open} onOpenChange={(v) => c.ui.search(v)}>
      <DialogContent closable={false} aria-describedby={undefined} className="top-[135px] translate-y-0 flex h-[min(630px,calc(100vh-170px))] w-[540px] max-w-[calc(100vw-32px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[540px]" data-testid="search-dialog">
        <DialogTitle className="sr-only">{t("搜索", "Search")}</DialogTitle>
        {field}
        <div className="h-px flex-none bg-[var(--q-line-sheet)]" />
        {body}
        <div className="flex h-9 flex-none items-center border-t-[0.5px] border-[var(--q-line-sheet)] pr-2 pl-3.5 text-[12px] leading-[18px] text-[var(--q-text-caption)]"><span className="min-w-0 flex-1 truncate">{t("支持 ↑↓ 键选择、Enter 键打开", "Use ↑↓ to select, Enter to open")}</span>
          {scope && <Segmented className="flex-none" data-testid="search-scope" value={here ? "here" : "all"} onValueChange={(v) => s.setPrefs((p) => { p.searchHere = v === "here"; })}
            options={[{ value: "all", label: t("全部文件夹", "All folders") }, { value: "here", label: scope.name }]} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { rootOf };
