// What opens over a page: the confirmation before something can't be undone, 移动到 (a folder picker),
// 文档信息 (docinfo.rs: 概览, 文档统计, 存储位置) and 版本历史 (history.rs: the versions down the right,
// the one picked in the page's place, 显示改动 against the one before it, 返回当前 / 恢复到此版本).
import { loc } from "./text";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  Button, Checkbox, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input, Segmented, Spinner, Switch, cn, toast } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import type { Path, Version } from "@quiet/backend";
import { useCtx } from "./ctx";
import { useShell } from "./store";
import { Glyph } from "./glyph";
import { move } from "./actions";
import { counts, diff, lines, textOf, type Op } from "./text";
import { rootOf } from "./routes";
import { when } from "./search";

/** `noAsk`: a 「不再提示」 box under the text (trash.rs: 隐藏引用列表), its state given to `run`. `field`: a
 *  text field under it (the web's 新建文件夹: 文件夹名称), its text given to `run`; ↩ in it is the action. */
export interface Confirm { title: string; body?: string; action: string; destructive?: boolean; noAsk?: boolean; field?: { placeholder: string; value?: string }; run(noAsk: boolean, text: string): void }

export function ConfirmDialog({ ask, close }: { ask: Confirm | null; close(): void }) {
  const [noAsk, setNoAsk] = useState(false);
  const [text, setText] = useState("");
  useEffect(() => { setNoAsk(false); setText(ask?.field?.value ?? ""); }, [ask]);
  // ↩ answers with the button that has the focus (trash.rs `autofocus`): the action, unless it deletes or
  // empties, where 取消 has it (Radix's AlertDialog focuses Cancel), so a stray ↩ never throws anything away;
  // a dialog with a field gives the field the focus, and ↩ there is the action
  const okBtn = useRef<HTMLButtonElement>(null), cancel = useRef<HTMLButtonElement>(null), input = useRef<HTMLInputElement>(null);
  const ok = () => { ask?.run(noAsk, text); close(); };
  // A phone confirms a destructive step as iOS does (trash.rs action_sheet): the question small and centred
  // over the red action, 取消 apart below it, both clear of the home indicator; a tap beside them cancels
  const narrow = useCtx().ui.narrow;
  if (ask && narrow && ask.destructive && ask.noAsk === undefined && !ask.field) return (
    <AlertDialog open onOpenChange={(v) => !v && close()}>
      <AlertDialogContent data-testid="confirm" data-sheet="" initialFocus={cancel}
        className="inset-0 top-0 left-0 flex max-h-none max-w-none translate-x-0 translate-y-0 flex-col justify-end gap-2 rounded-none bg-transparent p-2 pb-[max(8px,env(safe-area-inset-bottom))] shadow-none data-open:zoom-in-100 data-open:slide-in-from-bottom-4 sm:max-w-none"
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        <div className="flex flex-col overflow-hidden rounded-[calc(var(--radius)+2px)] bg-popover">
          <div className="flex flex-col items-center gap-1 px-4 py-3.5 text-center text-[13px] text-muted-foreground">
            <AlertDialogTitle className="text-[13px] font-semibold text-muted-foreground">{ask.title}</AlertDialogTitle>
            {ask.body && <AlertDialogDescription className="text-[13px] leading-[18px]">{ask.body}</AlertDialogDescription>}
          </div>
          <div className="h-px bg-border" />
          <button ref={okBtn} className="h-14 w-full text-[19px] text-destructive" data-testid="confirm-ok" onClick={ok}>{ask.action}</button>
        </div>
        <div className="overflow-hidden rounded-[calc(var(--radius)+2px)] bg-popover">
          <button ref={cancel} className="h-14 w-full text-[19px] font-semibold text-foreground" data-testid="confirm-cancel" onClick={close}>{t("取消", "Cancel")}</button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
  return (
    <AlertDialog open={!!ask} onOpenChange={(v) => !v && close()}>
      <AlertDialogContent data-testid="confirm" initialFocus={ask?.field ? input : ask?.destructive ? cancel : okBtn}>
        <AlertDialogHeader>
          <AlertDialogTitle>{ask?.title}</AlertDialogTitle>
          {ask?.body && <AlertDialogDescription>{ask.body}</AlertDialogDescription>}
        </AlertDialogHeader>
        {ask?.field && <Input ref={input} autoFocus value={text} placeholder={ask.field.placeholder} aria-label={ask.field.placeholder} data-testid="confirm-field"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); ok(); } }} />}
        <AlertDialogFooter>
          {ask?.noAsk !== undefined && <label className="mr-auto flex items-center gap-1.5 text-sm text-foreground">
            <Checkbox checked={noAsk} onCheckedChange={(v) => setNoAsk(!!v)} data-testid="confirm-no-ask" />{t("不再提示", "Don't ask again")}
          </label>}
          <AlertDialogCancel ref={cancel} data-testid="confirm-cancel">{t("取消", "Cancel")}</AlertDialogCancel>
          <AlertDialogAction ref={okBtn} variant={ask?.destructive ? "destructive" : "primary"} data-testid="confirm-ok" onClick={ok}>{ask?.action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---- 移动到

export function MoveToDialog({ paths, close }: { paths: Path[] | null; close(): void }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const [to, setTo] = useState<Path | null>(null);
  const [open, setOpen] = useState<Set<Path>>(new Set());
  const [q, setQ] = useState("");
  useEffect(() => { if (paths) { setTo(null); setQ(""); setOpen(new Set(s.roots.map((r) => r.path))); } }, [paths]);
  // tree.rs render_move_dialog: the pages moved and all under them are not in the tree at all
  const hidden = (p: Path) => !!paths?.some((x) => x === p || s.isUnder(p, x));
  const folders = (parent: Path) => s.children(parent).filter((e) => e.kind === "folder" && !e.note && !hidden(e.path));
  // 从「{}」移动到 when they all come from one top-level folder (tree.rs move_source), else 移动到…
  const tops = new Set((paths ?? []).map(rootOf));
  const from = tops.size === 1 ? s.root([...tops][0]!)?.name ?? null : null;
  const k = q.trim().toLowerCase();
  const row = (path: Path, selected: boolean) => cn("flex h-[30px] mb-0.5 flex-none items-center rounded-[9px] pr-[5px] text-[length:var(--ui-font)] cursor-default",
    selected ? "bg-[var(--q-fill-hover-strong)]" : "hover:bg-[var(--q-fill-hover)]");
  const node = (path: Path, label: string, depth: number): React.ReactNode => {
    const kids = folders(path);
    const on = open.has(path);
    return (
      <div key={path}>
        <div onClick={() => setTo(path)} data-testid="move-target" data-title={label} className={row(path, to === path)} style={{ paddingLeft: 16 + depth * 20 }}>
          <button className={cn("mr-2 flex size-5 flex-none items-center justify-center rounded-[5px]", kids.length ? "hover:bg-[var(--q-fill-hover-strong)]" : "invisible")}
            onClick={(e) => { e.stopPropagation(); setOpen((x) => { const n = new Set(x); if (n.has(path)) n.delete(path); else n.add(path); return n; }); }}>
            <Glyph name="tree-triangle" size={10} className={cn("text-[var(--q-icon-muted)] transition-transform", on && "rotate-90")} />
          </button>
          <Glyph name="folder" size={16} className="flex-none text-[var(--q-icon)]" />
          <span className="ml-[9px] min-w-0 flex-1 truncate">{label}</span>
        </div>
        {on && kids.map((e) => node(e.path, e.title || t("未命名", "Untitled"), depth + 1))}
      </div>
    );
  };
  // searching: every folder whose name has it, flat (the top-level folders' too)
  const hits = k ? [...s.roots.map((r) => ({ path: r.path, title: r.name })), ...[...s.byPath.values()]
    .filter((e) => e.kind === "folder" && !e.note && !hidden(e.path)).map((e) => ({ path: e.path, title: e.title || t("未命名", "Untitled") }))]
    .filter((x) => x.title.toLowerCase().includes(k)) : [];
  const search = (
    <div className="relative mx-2 mt-3 mb-2.5">
      <Glyph name="search" size={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--q-icon-muted)]" />
      <Input size="sm" className="pl-8" placeholder={t("搜索", "Search")} value={q} onChange={(e) => setQ(e.target.value)} data-testid="move-search" />
    </div>
  );
  return (
    <Dialog open={!!paths} onOpenChange={(v) => !v && close()}>
      <DialogContent className="sm:max-w-[828px]" data-testid="move-dialog">
        <DialogHeader><DialogTitle>{from ? t("从「{0}」移动到", "Move from {0} to", [from]) : t("移动到…", "Move to…")}</DialogTitle></DialogHeader>
        <div className="flex h-[512px] max-h-[60vh] flex-col overflow-hidden rounded-[var(--radius-md,8px)] border border-border sm:flex-row">
          {/* where they're from, as a sidebar reads: grey, the source a quiet pill (a phone: the search alone, above) */}
          <div className="flex flex-none flex-col bg-[var(--q-bg-overlay)] sm:w-[240px]">
            {search}
            {from && <div className="mx-2 mb-2 hidden h-[30px] items-center rounded-[9px] bg-[var(--q-fill-hover-strong)] px-2.5 text-[length:var(--ui-font)] sm:flex" data-testid="move-from">
              <Glyph name="folder" size={15} className="text-[var(--q-icon)]" /><span className="ml-2 truncate">{from}</span></div>}
          </div>
          <div className="q-scroll min-h-0 min-w-0 flex-1 overflow-y-auto border-t border-border px-2 py-3 sm:border-t-0 sm:border-l" data-testid="move-tree">
            {!k ? s.roots.map((r) => node(r.path, r.name, 0))
              : hits.length ? hits.map((x) => <div key={x.path} onClick={() => setTo(x.path)} data-testid="move-target" data-title={x.title} className={row(x.path, to === x.path)} style={{ paddingLeft: 16 }}>
                  <Glyph name="folder" size={16} className="flex-none text-[var(--q-icon)]" /><span className="ml-[9px] min-w-0 flex-1 truncate">{x.title}</span></div>)
              : <div className="flex justify-center pt-20 text-[length:var(--ui-font)] text-[var(--q-text-caption)]" data-testid="move-none">{t("无搜索结果", "No results")}</div>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close} data-testid="move-cancel">{t("取消", "Cancel")}</Button>
          <Button disabled={!to} data-testid="move-ok" onClick={() => { if (to && paths) void move(c, paths, to).then(() => toast(t("移动成功", "Moved"), {}, "success")); close(); }}>{t("确定", "OK")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---- 文档信息

export function InfoDialog({ path, close }: { path: Path | null; close(): void }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const e = s.entry(path);
  // docinfo.rs open_doc_info: the page saved first (the desktop flushes), then the engine's count (doc_stats, the
  // title in it) and size (the file with its pictures and attachments); a backend without it, counted here
  const [stat, setStat] = useState<{ words: number; chars: number; size: number; created?: number } | null>(null);
  useEffect(() => {
    if (!path || !c.engine) { setStat(null); return; }
    let live = true;
    void (async () => {
      if (c.backend.docInfo) {
        await c.docs.save(path);
        const i = await c.backend.docInfo(path);
        if (live) setStat({ words: i.words, chars: i.chars, size: i.size, created: i.created });
        return;
      }
      const d = c.docs.get(path);
      const o = await c.backend.open(path);
      const text = (d ? lines(d.session) : textOf(c.engine!, o.bytes, o.kind).lines).map((l) => l.text).join("\n");
      if (live) setStat({ ...counts(text), size: o.bytes.length });
    })().catch(() => live && setStat(null));
    return () => { live = false; };
  }, [path, c]);
  const created = stat?.created ?? e?.created;
  const size = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(2)} KB` : `${(n / 1048576).toFixed(2)} MB`;
  const tile = (label: string, value: string, big = false) => (
    <div className="flex h-10 min-w-0 items-center gap-4 rounded-[10px] bg-[var(--q-sidebar-hover)] px-4" style={{ height: big ? 44 : 40 }}>
      <span className="flex-none text-[13px] text-[var(--q-text-caption)]">{label}</span>
      <span className={cn("min-w-0 truncate text-[var(--q-text)]", big ? "text-[20px] font-semibold tabular-nums" : "text-[13px]")}>{value}</span>
    </div>
  );
  const head = (x: string) => <div className="mb-2.5 text-[13px] font-semibold text-[var(--q-text)]">{x}</div>;
  const where = path ? [s.root(path)?.name, ...s.ancestors(path).map((a) => a.title), e?.title].filter(Boolean).join(" / ") : "";
  return (
    <Dialog open={!!path} onOpenChange={(v) => !v && close()}>
      <DialogContent className="flex h-[min(560px,calc(100vh-80px))] flex-col gap-0 p-0 sm:max-w-[840px]" data-testid="info-dialog">
        <DialogHeader className="flex h-[72px] flex-none flex-row items-center border-b-[0.5px] border-[var(--q-line-sheet)] px-6"><DialogTitle className="text-[16px] font-normal">{t("文档信息", "Document information")}</DialogTitle></DialogHeader>
        <div className="flex min-h-0 flex-1">
          {!c.ui.narrow && <nav className="w-[222px] flex-none border-r-[0.5px] border-[var(--q-line-sheet)] p-3">
            <div className="flex h-8 items-center gap-2 rounded-[8px] bg-[var(--q-sidebar-hover)] px-2 text-[13px] text-[var(--q-text)]"><Glyph name="list" size={16} />{t("信息与数据", "Info & data")}</div>
          </nav>}
          {!e ? null : <div className="q-scroll min-w-0 flex-1 overflow-y-auto px-6 pt-6 pb-6">
            {head(t("概览", "Overview"))}
            <div className="grid grid-cols-2 gap-3">{tile(t("创建时间", "Created"), created ? new Date(created).toLocaleDateString(loc(), { year: "numeric", month: "long", day: "numeric" }) : "—")}{tile(t("最近修改", "Modified"), when(e.modified) || "—")}</div>
            <div className="mt-6">{head(t("文档统计", "Statistics"))}</div>
            {stat ? <div className="grid grid-cols-2 gap-3">{tile(t("总字数", "Words"), String(stat.words), true)}{tile(t("总字符数", "Characters"), String(stat.chars), true)}{tile(t("大小", "Size"), size(stat.size), true)}</div> : <Spinner />}
            <div className="mt-6">{head(t("存储位置", "Location"))}</div>
            <div className="rounded-[10px] bg-[var(--q-sidebar-hover)] px-4 py-3">
              <div className="truncate text-[13px] text-[var(--q-text)]">{where}</div>
              <div className="mt-0.5 text-[12px] text-[var(--q-text-caption)]">{s.root(rootOf(path!))?.kind === "cloud" ? t("云端文件夹：在所有登录的设备上同步。", "A cloud folder: synced to every signed-in device.") : t("在「{0}」文件夹里：保存在这个浏览器中", "In “{0}”: kept in this browser", [s.root(rootOf(path!))?.name ?? ""])}</div>
            </div>
          </div>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---- 版本历史

export function HistoryView({ path, close }: { path: Path; close(): void }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const e = s.entry(path);
  const [list, setList] = useState<Version[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [changes, setChanges] = useState(true);
  const [view, setView] = useState<{ title: string; ops: Op[] } | null>(null);
  const [n, reload] = useState(0);
  useEffect(() => {
    let live = true;
    c.backend.versions(path).then((v) => { if (!live) return; const sorted = [...v].sort((a, b) => b.at - a.at); setList(sorted); setPick((p) => p ?? sorted[0]?.id ?? null); }, () => live && setList([]));
    return () => { live = false; };
  }, [c, path, n]);
  // 保存当前版本 (history.rs): what is open saved first, so the version is what the page shows
  const saveNow = async () => {
    await c.docs.saveAll();
    const made = await c.backend.saveVersion!(path);
    toast(made ? t("已保存当前版本", "Version saved") : t("和最新的版本一样，没有再存", "Same as the newest version"));
    reload((x) => x + 1);
  };
  useEffect(() => {
    if (!pick || !list || !c.engine) return;
    let live = true;
    const i = list.findIndex((v) => v.id === pick);
    void (async () => {
      const now = await c.backend.version(path, pick);
      const cur = textOf(c.engine!, now.bytes, now.kind);
      const prevV = list[i + 1];
      const prev = changes && prevV ? textOf(c.engine!, (await c.backend.version(path, prevV.id)).bytes, "xml") : null;
      const a = prev ? prev.lines.map((l) => l.text) : cur.lines.map((l) => l.text);
      if (live) setView({ title: cur.title, ops: diff(a, cur.lines.map((l) => l.text)) });
    })().catch(() => live && setView({ title: "", ops: [] }));
    return () => { live = false; };
  }, [pick, list, changes, c, path]);
  const restore = async () => {
    if (!pick || !c.backend.restoreVersion) return;
    await c.docs.save(path);
    const o = await c.backend.restoreVersion(path, pick);
    c.docs.replace(path, o.bytes, o.gen);
    await s.refresh();
    toast(t("已恢复到所选版本", "Restored that version"), {}, "success");
    close();
  };
  // 另存副本 (history.rs `version_as_copy`): the picked version as a page of its own beside this one,
  // named after which version it is (「标题（14:05）」), opened in the history's place
  const drop = async () => {
    if (!pick) return;
    try { await c.backend.deleteVersion!(path, pick); setPick(null); reload((x) => x + 1); }
    catch (e) { toast(String((e as Error)?.message ?? e), {}, "error"); }
  };
  const asCopy = async () => {
    const v = list?.find((x) => x.id === pick);
    if (!v || !e || !c.engine) return;
    const o = await c.backend.version(path, v.id);
    const hhmm = new Date(v.at).toTimeString().slice(0, 5);
    const title = t("{0}（{1}）", "{0} ({1})", [textOf(c.engine, o.bytes, o.kind).title || e.title || t("未命名", "Untitled"), hhmm]);
    const made = await c.backend.create(e.parent ?? rootOf(path), title, e.kind === "md" ? "md" : "doc");
    // the version's file as it was; the new name then given it as a rename does (the title inside too)
    await c.backend.save(made.path, o.bytes, made.gen);
    await c.backend.rename(made.path, title).catch(() => made.path);
    await s.refresh();
    close();
    s.open({ t: "doc", path: made.path });
  };
  const days = useMemo(() => {
    const g = new Map<string, Version[]>();
    for (const v of list ?? []) {
      const d = new Date(v.at), now = new Date();
      const key = d.toDateString() === now.toDateString() ? t("今天", "Today") : new Date(now.getTime() - 86400000).toDateString() === d.toDateString() ? t("昨天", "Yesterday") : d.toLocaleDateString(loc(), { month: "long", day: "numeric" });
      g.set(key, [...(g.get(key) ?? []), v]);
    }
    return [...g];
  }, [list]);
  const latest = list?.[0]?.id;
  const looking = !!pick && pick !== latest;
  return (
    <div className="pointer-events-none absolute inset-0 z-20" data-testid="history">
      {looking && (
        <div className="pointer-events-auto absolute inset-y-0 left-0 right-[316px] flex flex-col bg-[var(--q-bg-body)]" data-testid="history-view">
          <div className="flex h-12 flex-none items-center gap-2 px-4">
            <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--q-text-caption)]">{list && pick ? new Date(list.find((v) => v.id === pick)!.at).toLocaleString(loc(), { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }) : ""}</span>
            <label className="flex items-center gap-2 text-[13px] text-[var(--q-text)]"><Switch checked={changes} onCheckedChange={setChanges} />{t("显示改动", "Show changes")}</label>
            <Button variant="outline" size="sm" onClick={() => setPick(latest ?? null)} data-testid="history-back">{t("返回当前", "Back to now")}</Button>
            <Button variant="outline" size="sm" onClick={() => void asCopy()} data-testid="history-copy">{t("另存副本", "Save as copy")}</Button>
            {/* history.rs: 删除 beside 另存副本, the version looked at gone at once (the page itself unchanged) */}
            {c.backend.deleteVersion && <Button variant="destructive" size="sm" onClick={() => void drop()} data-testid="history-delete">{t("删除", "Delete")}</Button>}
            {c.backend.restoreVersion && <Button size="sm" onClick={() => c.ui.confirm({ title: t("恢复到此版本？", "Restore this version?"), body: t("当前内容会先存成一个版本，之后仍可在历史里找回。", "What's there now is kept as a version first, so it can be found again."), action: t("恢复到此版本", "Restore this version"), run: () => void restore() })} data-testid="history-restore">{t("恢复到此版本", "Restore this version")}</Button>}
          </div>
          <div className="q-scroll min-h-0 flex-1 overflow-y-auto">
            {!view ? <div className="flex h-40 items-center justify-center"><Spinner /></div> : (
              <div className="mx-auto max-w-[820px] px-10 pt-8 pb-16">
                <h1 className="mb-6 text-[36px] leading-[44px] font-bold text-[var(--q-text)]">{view.title || t("未命名", "Untitled")}</h1>
                {view.ops.map((o, i) => (
                  <p key={i} className={cn("min-h-6 rounded px-1 text-[16px] leading-[26px] whitespace-pre-wrap",
                    o.t === "add" && "bg-[color-mix(in_srgb,#34c759_16%,transparent)]", o.t === "del" && "bg-[color-mix(in_srgb,#ff3b30_12%,transparent)] text-[var(--q-text-caption)] line-through", o.t === "same" && "text-[var(--q-text)]")}>{o.text || "\u00a0"}</p>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      <aside className="pointer-events-auto absolute top-14 right-2 bottom-2 flex w-[300px] flex-col overflow-hidden rounded-[14px] bg-[var(--q-bg-body)] shadow-[0_0_0_0.5px_var(--q-line-sheet),0_8px_28px_rgb(0_0_0/0.10)]" data-testid="history-panel">
        <div className="flex h-12 flex-none items-center justify-between pr-2 pl-3.5 pt-1"><span className="text-[15px] font-semibold text-[var(--q-text)]">{t("版本历史", "Version history")}</span>
          <Button variant="ghost" size="icon-sm" aria-label={t("关闭", "Close")} onClick={close}><Glyph name="x" size={16} /></Button></div>
        <div className="flex-none px-3.5 pb-2">
          <Segmented className="w-full [&_[role=tablist]]:w-full [&_[role=tab]]:flex-1" value="all" onValueChange={() => {}} options={[{ value: "all", label: t("全部 {0}", "All {0}", [list?.length ?? 0]) }, { value: "named", label: t("已命名 {0}", "Named {0}", [0]), disabled: true }]} />
        </div>
        <div className="q-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {!list ? <div className="flex h-24 items-center justify-center"><Spinner /></div>
            : list.length === 0 ? <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <Glyph name="history" size={28} className="text-[var(--q-text-caption)]" />
                <div className="mt-3 text-[13px] font-semibold text-[var(--q-text)]">{t("还没有历史版本", "No versions yet")}</div>
                <div className="mt-1.5 text-[12px] leading-[18px] text-[var(--q-text-caption)]">{t("编辑时每 5 分钟自动保存一份。", "A version is kept every 5 minutes while you edit.")}</div>
              </div>
            : days.map(([day, vs]) => (
              <div key={day}>
                <div className="px-3 pt-3 pb-1 text-[12px] font-semibold text-[var(--q-text-caption)]">{day}</div>
                {vs.map((v) => (
                  <button key={v.id} onClick={() => setPick(v.id)} data-testid="history-row"
                    className={cn("flex w-full flex-col rounded-[9px] px-3 py-2 text-left", pick === v.id ? "bg-[var(--q-sidebar-selected)]" : "hover:bg-[var(--q-sidebar-hover)]")}>
                    <span className="text-[13px] text-[var(--q-text)]">{new Date(v.at).toLocaleTimeString(loc(), { hour: "2-digit", minute: "2-digit" })}{v.id === latest && <span className="ml-2 text-[12px] text-[var(--q-text-caption)]">{t("当前版本", "Current")}</span>}</span>
                    <span className="text-[12px] text-[var(--q-text-caption)]">{v.device || t("你", "You")}</span>
                  </button>
                ))}
              </div>
            ))}
        </div>
        {c.backend.saveVersion && <div className="flex flex-none items-center border-t-[0.5px] border-[var(--q-line-sheet)] px-3 py-2.5">
          <Button variant="outline" size="sm" onClick={() => void saveNow()} data-testid="history-save">{t("保存当前版本", "Save this version")}</Button>
        </div>}
      </aside>
    </div>
  );
}
