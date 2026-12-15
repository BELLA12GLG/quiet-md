// What opens over a page: the confirmation before something can't be undone, 移动到 (a folder picker),
// 文档信息 (docinfo.rs: 概览, 文档统计, 存储位置) and 版本历史 (history.rs: the versions down the right,
// the one picked in the page's place, 显示改动 against the one before it, 返回当前 / 恢复到此版本).
import { useEffect, useMemo, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input, Spinner, Switch, cn, toast } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import type { Path, Version } from "@quiet/backend";
import { useCtx } from "./ctx";
import { useShell } from "./store";
import { Glyph } from "./glyph";
import { move } from "./actions";
import { counts, diff, lines, textOf, type Op } from "./text";
import { rootOf } from "./routes";
import { when } from "./search";

export interface Confirm { title: string; body?: string; action: string; destructive?: boolean; run(): void }

export function ConfirmDialog({ ask, close }: { ask: Confirm | null; close(): void }) {
  return (
    <AlertDialog open={!!ask} onOpenChange={(v) => !v && close()}>
      <AlertDialogContent data-testid="confirm">
        <AlertDialogHeader>
          <AlertDialogTitle>{ask?.title}</AlertDialogTitle>
          {ask?.body && <AlertDialogDescription>{ask.body}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("取消", "Cancel")}</AlertDialogCancel>
          <AlertDialogAction variant={ask?.destructive ? "destructive" : "primary"} data-testid="confirm-ok" onClick={() => { ask?.run(); close(); }}>{ask?.action}</AlertDialogAction>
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
  const blocked = (p: Path) => !!paths?.some((x) => x === p || s.isUnder(p, x));
  const folders = (parent: Path) => s.children(parent).filter((e) => e.kind === "folder" && !e.note);
  const k = q.trim().toLowerCase();
  const node = (path: Path, label: string, depth: number, isRoot = false): React.ReactNode => {
    const kids = folders(path);
    const on = open.has(path) || !!k;
    const hit = !k || label.toLowerCase().includes(k);
    const sub = on ? kids.map((e) => node(e.path, e.title || t("未命名", "Untitled"), depth + 1)) : [];
    if (!hit && !sub.some(Boolean)) return null;
    return (
      <div key={path}>
        {hit && <div onClick={() => !blocked(path) && setTo(path)} data-testid="move-target"
          className={cn("flex h-[30px] items-center gap-1.5 rounded-[9px] pr-2 text-[13px]", blocked(path) ? "opacity-40" : "cursor-default hover:bg-[var(--q-sidebar-hover)]", to === path && "bg-[var(--q-sidebar-selected)]")}
          style={{ paddingLeft: 6 + depth * 14 }}>
          <button className={cn("flex size-4 items-center justify-center", !kids.length && "invisible")} onClick={(e) => { e.stopPropagation(); setOpen((x) => { const n = new Set(x); if (n.has(path)) n.delete(path); else n.add(path); return n; }); }}>
            <Glyph name={on ? "chevron-down" : "chevron-right"} size={10} className="text-[var(--q-sidebar-chevron)]" />
          </button>
          <Glyph name="folder" size={16} className="text-[var(--q-icon)]" />
          <span className={cn("truncate", isRoot && "font-semibold")}>{label}</span>
        </div>}
        {sub}
      </div>
    );
  };
  return (
    <Dialog open={!!paths} onOpenChange={(v) => !v && close()}>
      <DialogContent className="sm:max-w-[440px]" data-testid="move-dialog">
        <DialogHeader><DialogTitle>{t("移动到", "Move To")}</DialogTitle></DialogHeader>
        <Input placeholder={t("搜索文件夹", "Search folders")} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="q-scroll -mx-2 h-[320px] overflow-y-auto px-2">{s.roots.map((r) => node(r.path, r.name, 0, true))}</div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>{t("取消", "Cancel")}</Button>
          <Button disabled={!to} data-testid="move-ok" onClick={() => { if (to && paths) void move(c, paths, to).then(() => toast(t("已移动", "Moved"), {}, "success")); close(); }}>{t("移动", "Move")}</Button>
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
  const [stat, setStat] = useState<{ words: number; chars: number; size: number } | null>(null);
  useEffect(() => {
    if (!path || !c.engine) { setStat(null); return; }
    let live = true;
    void (async () => {
      const d = c.docs.get(path);
      const o = await c.backend.open(path);
      const text = (d ? lines(d.session) : textOf(c.engine!, o.bytes, o.kind).lines).map((l) => l.text).join("\n");
      if (live) setStat({ ...counts(text), size: o.bytes.length });
    })().catch(() => live && setStat(null));
    return () => { live = false; };
  }, [path, c]);
  const date = (ms: number) => ms ? new Date(ms).toLocaleString(undefined, { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
  const size = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
  const tile = (label: string, value: string, big = false) => (
    <div className="min-w-0 flex-1 rounded-[12px] bg-[var(--q-sidebar-hover)] px-3.5 py-3">
      <div className="text-[12px] text-[var(--q-text-caption)]">{label}</div>
      <div className={cn("mt-1 truncate text-[var(--q-text)]", big ? "text-[20px] font-semibold tabular-nums" : "text-[13px]")}>{value}</div>
    </div>
  );
  const head = (x: string) => <div className="mb-2 text-[13px] font-semibold text-[var(--q-text-caption)]">{x}</div>;
  return (
    <Dialog open={!!path} onOpenChange={(v) => !v && close()}>
      <DialogContent className="sm:max-w-[520px]" data-testid="info-dialog">
        <DialogHeader><DialogTitle>{t("文档信息", "Document information")}</DialogTitle></DialogHeader>
        {!e ? null : <div className="flex flex-col gap-6">
          <div>{head(t("概览", "Overview"))}<div className="flex gap-2">{tile(t("创建时间", "Created"), date(e.created))}{tile(t("最近修改", "Modified"), when(e.modified) || "—")}</div></div>
          <div>{head(t("文档统计", "Statistics"))}{stat ? <div className="flex gap-2">{tile(t("总字数", "Words"), stat.words.toLocaleString(), true)}{tile(t("总字符数", "Characters"), stat.chars.toLocaleString(), true)}{tile(t("大小", "Size"), size(stat.size), true)}</div> : <Spinner />}</div>
          <div>{head(t("存储位置", "Location"))}
            <div className="rounded-[12px] bg-[var(--q-sidebar-hover)] px-3.5 py-3 text-[13px] text-[var(--q-text)]">
              <div className="flex items-center gap-1.5"><Glyph name="folder" size={14} className="text-[var(--q-icon)]" />{[s.root(path!)?.name, ...s.ancestors(path!).map((a) => a.title)].filter(Boolean).join(" › ")}</div>
              {e.file && <div className="mt-1 truncate font-mono text-[12px] text-[var(--q-text-caption)]">{e.file}</div>}
              <div className="mt-1 text-[12px] text-[var(--q-text-caption)]">{s.root(rootOf(path!))?.kind === "cloud" ? t("云端文件夹：在所有登录的设备上同步。", "A cloud folder: synced to every signed-in device.") : t("保存在这个浏览器里。", "Kept in this browser.")}</div>
            </div>
          </div>
        </div>}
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
  useEffect(() => {
    let live = true;
    c.backend.versions(path).then((v) => { if (!live) return; const sorted = [...v].sort((a, b) => b.at - a.at); setList(sorted); setPick((p) => p ?? sorted[0]?.id ?? null); }, () => live && setList([]));
    return () => { live = false; };
  }, [c, path]);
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
  const days = useMemo(() => {
    const g = new Map<string, Version[]>();
    for (const v of list ?? []) {
      const d = new Date(v.at), now = new Date();
      const key = d.toDateString() === now.toDateString() ? t("今天", "Today") : new Date(now.getTime() - 86400000).toDateString() === d.toDateString() ? t("昨天", "Yesterday") : d.toLocaleDateString(undefined, { month: "long", day: "numeric" });
      g.set(key, [...(g.get(key) ?? []), v]);
    }
    return [...g];
  }, [list]);
  return (
    <div className="absolute inset-0 z-20 flex bg-[var(--q-bg-body)]" data-testid="history">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 flex-none items-center gap-2 border-b-[0.5px] border-[var(--q-line-sheet)] px-4">
          <span className="min-w-0 flex-1 truncate text-[14px] text-[var(--q-text)]">{e?.title || t("未命名", "Untitled")}</span>
          <label className="flex items-center gap-2 text-[13px] text-[var(--q-text)]"><Switch checked={changes} onCheckedChange={setChanges} />{t("显示改动", "Show changes")}</label>
          <Button variant="outline" size="sm" onClick={close} data-testid="history-back">{t("返回当前", "Back to now")}</Button>
          {c.backend.restoreVersion && <Button size="sm" disabled={!pick || pick === list?.[0]?.id} onClick={() => c.ui.confirm({ title: t("恢复到此版本？", "Restore this version?"), body: t("当前内容会先存成一个版本，之后仍可在历史里找回。", "What's there now is kept as a version first, so it can be found again."), action: t("恢复到此版本", "Restore this version"), run: () => void restore() })} data-testid="history-restore">{t("恢复到此版本", "Restore this version")}</Button>}
        </div>
        <div className="q-scroll min-h-0 flex-1 overflow-y-auto">
          {!view ? <div className="flex h-40 items-center justify-center"><Spinner /></div> : (
            <div className="mx-auto max-w-[760px] px-10 py-10">
              <h1 className="mb-6 text-[32px] leading-10 font-bold text-[var(--q-text)]">{view.title || t("未命名", "Untitled")}</h1>
              {view.ops.map((o, i) => (
                <p key={i} className={cn("min-h-6 rounded px-1 text-[15px] leading-[26px] whitespace-pre-wrap",
                  o.t === "add" && "bg-[color-mix(in_srgb,#34c759_16%,transparent)]", o.t === "del" && "bg-[color-mix(in_srgb,#ff3b30_12%,transparent)] text-[var(--q-text-caption)] line-through", o.t === "same" && "text-[var(--q-text)]")}>{o.text || " "}</p>
              ))}
            </div>
          )}
        </div>
      </div>
      <aside className="flex w-[280px] flex-none flex-col border-l-[0.5px] border-[var(--q-line-sheet)] bg-[var(--q-window-opaque)]">
        <div className="flex h-12 flex-none items-center justify-between pr-2 pl-4"><span className="text-[15px] font-semibold text-[var(--q-text)]">{t("版本历史", "Version history")}</span>
          <Button variant="ghost" size="icon-sm" aria-label={t("关闭", "Close")} onClick={close}><Glyph name="close" size={16} /></Button></div>
        <div className="q-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {!list ? <div className="flex h-24 items-center justify-center"><Spinner /></div>
            : list.length === 0 ? <div className="px-3 py-8 text-center text-[13px] text-[var(--q-text-caption)]">{t("还没有历史版本", "No versions yet")}<div className="mt-1 text-[12px]">{t("编辑时每 5 分钟自动保存一个版本。", "A version is kept every 5 minutes while you edit.")}</div></div>
            : days.map(([day, vs]) => (
              <div key={day}>
                <div className="px-3 pt-3 pb-1 text-[12px] font-semibold text-[var(--q-text-caption)]">{day}</div>
                {vs.map((v) => (
                  <button key={v.id} onClick={() => setPick(v.id)} data-testid="history-row"
                    className={cn("flex w-full flex-col rounded-[9px] px-3 py-2 text-left", pick === v.id ? "bg-[var(--q-sidebar-selected)]" : "hover:bg-[var(--q-sidebar-hover)]")}>
                    <span className="text-[13px] text-[var(--q-text)]">{new Date(v.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}{v === list[0] && <span className="ml-2 text-[12px] text-[var(--q-text-caption)]">{t("最新", "Latest")}</span>}</span>
                    <span className="text-[12px] text-[var(--q-text-caption)]">{v.device || t("你", "You")}</span>
                  </button>
                ))}
              </div>
            ))}
        </div>
      </aside>
    </div>
  );
}
