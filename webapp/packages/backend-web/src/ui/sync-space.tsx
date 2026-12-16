// 云端空间 (docs/design/cloud-space.md), as the desktop draws it (src/cloud/ui/space.rs, its web branches):
// the account's bar split by folder; 快速释放 — only what frees space now, each with how much; then each
// folder in the cloud with what it holds by type, opening on a list of its files, what its history
// holds, or its duplicates, of a type, sorted, eight rows then 查看全部.
import { useEffect, useState } from "react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Item, Notice, Segmented, Spinner } from "@quiet/ui";
import { BoardIcon, ChevronDownIcon, ChevronRightIcon, DocIcon, DocMdIcon, DocTableIcon, FtAttachIcon, ImageIcon, SettingsGearIcon, BinIcon, CircleQuestionIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import type { ClearHistory, LibrarySpace, Space, SpaceFile, WebBackend, WebState } from "../backend";
import { ago } from "./hooks";
import { displayName, sizeExact, type Ask } from "./ask";
import { Group, More, type OpenPath } from "./sync-settings";

const PAGE = 50;
/** Shades of the foreground for the folders' parts of the bar, the largest first. */
const SHADES = [1, 0.72, 0.52, 0.38, 0.27];

/** What of a folder's own count the account stores: a file in two places is stored once (`stored_share`). */
function storedShare(sp: Space): number {
  const sum = [...sp.libraries, ...(sp.deleted ?? [])].reduce((n, l) => n + l.current.bytes, 0);
  return sum > sp.usage.current && sum > 0 ? sp.usage.current / sum : 1;
}

/** The account's space: used of all, the bar split by folder and version history, a legend, what is left. */
export function UsageBar({ s, manage, warn }: { s: WebState; manage?: React.ReactNode; warn?: boolean }) {
  const u = s.usage as (WebState["usage"] & { current: number; history: number; pending?: number }) | null;
  if (!u) return null;
  const sp = s.space;
  const q = Math.max(1, u.quota), used = u.current + u.history, share = used / q;
  const parts: { c: string; name: string; b: number }[] = [];
  if (sp) {
    const scale = storedShare(sp);
    [...sp.libraries].filter((l) => l.current.bytes > 0).sort((a, b) => b.current.bytes - a.current.bytes)
      .forEach((l, i) => parts.push({ c: `color-mix(in oklab, var(--color-primary) ${(SHADES[Math.min(i, SHADES.length - 1)] ?? 0.27) * 100}%, transparent)`, name: l.name, b: l.current.bytes * scale }));
    const gone = (sp.deleted ?? []).reduce((n, l) => n + l.current.bytes, 0);
    if (gone > 0) parts.push({ c: "color-mix(in oklab, var(--color-primary) 20%, transparent)", name: t("已从云端删除", "Removed from the cloud"), b: gone * scale });
  } else parts.push({ c: "var(--color-primary)", name: t("当前文件", "Current files"), b: u.current });
  const pending = Math.min(u.pending ?? 0, u.history);
  parts.push({ c: "color-mix(in oklab, var(--color-warning) 70%, transparent)", name: t("历史版本", "Version history"), b: u.history - pending });
  if (pending > 0) parts.push({ c: "color-mix(in oklab, var(--color-warning) 35%, transparent)", name: t("未完成的上传", "Unfinished uploads"), b: pending });
  const help = [t("云空间在 Quiet 自己的服务器上，和 Google 云端硬盘、iCloud 的空间无关。", "Cloud storage is on Quiet’s own servers, apart from Google Drive or iCloud."), t("Google、Apple 账号只用来登录。", "Your Google or Apple account is only for signing in."), t("用量算的是当前文件（含图片、附件和回收站）和历史版本，同样的内容只算一次。", "It counts your current files, images, attachments and the Trash included, and their version history; the same content counts once.")].join("\n");
  const left = Math.max(0, u.quota - used);
  const warnText = !warn ? null : share >= 1 ? t("云端空间已满，新的改动只留在这个浏览器里。清除历史版本或下面的快速释放能马上腾出空间。", "Your cloud storage is full, so new changes stay in this browser. Clearing version history or anything under Free up space makes room at once.")
    : share >= 0.8 ? t("云端空间快满了。清除历史版本或下面的快速释放能马上腾出空间。", "Your cloud storage is almost full. Clearing version history or anything under Free up space makes room at once.") : null;
  return (
    <div className="flex w-full flex-col gap-2.5" data-testid="usage">
      <div className="flex items-center gap-3 text-sm">
        <span className="flex shrink-0 items-center gap-1">{t("云空间", "Cloud storage")}<span title={help} className="text-muted-foreground"><CircleQuestionIcon className="size-3.5" /></span></span>
        <span data-testid="usage-used" className={"min-w-0 flex-1 text-right " + (share >= 0.8 ? "text-warning-foreground" : "text-muted-foreground")}>{t("已用 {} / {}（{}%）", "{} of {} used ({}%)", [sizeExact(used), sizeExact(u.quota), String(Math.min(999, Math.round(share * 100)))])}</span>
        {manage && <span className="-my-1 shrink-0">{manage}</span>}
      </div>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-ring">{parts.filter((p) => p.b > 0).map((p) => <div key={p.name} className="h-full" style={{ width: `${Math.min(100, (p.b / q) * 100)}%`, background: p.c }} />)}</div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.filter((p) => p.b > 0 || !sp).map((p) => <span key={p.name} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: p.c }} />{p.name} {sizeExact(p.b)}</span>)}
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-muted-foreground" />{t("可用 {}", "Free {}", [sizeExact(left)])}</span>
      </div>
      {pending > 0 && <p className="text-xs text-muted-foreground">{t("「未完成的上传」已经传到云端，但还没进入任何版本，比如正在加密的文件夹先传上来的加密副本：加密完成后它算作当前文件，原来未加密的那份随即删除。一周内没用上的会自动清理。", "Unfinished uploads are in the cloud but not in any version yet, such as the encrypted copy of a folder being encrypted: once that finishes it counts as current files and the unencrypted copy is deleted. Anything not used within a week is cleared automatically.")}</p>}
      {warnText && <Notice>{warnText}</Notice>}
    </div>
  );
}

const days = (d: number): ClearHistory => ({ before: Date.now() - d * 86_400_000 });

/** The confirmation for a clearing (space.rs `Ask::Clear`/`ClearFile`), with what it frees. */
function clearAsk(backend: WebBackend, l: LibrarySpace, what: ClearHistory, bytes: number, files = 0, d = 0): Ask {
  const run = () => backend.clearHistory(l.id, what);
  if (what.before) return { title: t("清除「{}」{} 天前的历史版本？", "Clear the history of “{}” older than {} days?", [l.name, String(d)]), text: t("{} 天前的旧版本和那时已删除的文件（约 {}）会立即删除，无法找回。最近 {} 天的历史和各设备上的文件不受影响。", "Older versions and files deleted before {} days ago (about {}) are removed at once and can’t be restored. The last {} days of history and the files on your devices stay.", [String(d), sizeExact(bytes), String(d)]), button: t("清除", "Clear"), destructive: true, run };
  if (what.internal) return { title: t("清除「{}」索引和设置的历史版本？", "Clear the history of the index and settings of “{}”?", [l.name]), text: t("置顶、评论、格式等记录的旧版本（{}）会立即删除；它们现在的内容不受影响。", "Older versions of pins, comments, formats and similar records ({}) are removed at once; what they hold now stays.", [sizeExact(bytes)]), button: t("清除", "Clear"), destructive: true, run };
  if (what.deleted) return { title: t("清除「{}」已删除文件的历史版本？", "Clear the history of files deleted from “{}”?", [l.name]), text: t("已删除的 {n} 个文件在云端的旧版本（{size}）会立即删除，无法找回；现有的文件和它们的历史不受影响。", "The versions of {n|one:# deleted file|other:# deleted files} kept in the cloud ({size}) are removed at once and can’t be restored. The files still there and their history stay.", { n: files, size: sizeExact(bytes) }), button: t("清除", "Clear"), destructive: true, run };
  return { title: t("清除「{}」的历史版本？", "Clear the version history of “{}”?", [l.name]), text: t("云端会只保留这个文件夹现在的文件，旧版本和删掉的文件（{}）会立即删除，无法找回；各设备上的文件不受影响。", "The cloud keeps only the folder’s files as they are now; older versions and deleted files ({}) are removed at once and can’t be restored. Files on your devices are not affected.", [sizeExact(bytes)]), button: t("清除历史版本", "Clear History"), destructive: true, run };
}

/** The cloud folder `id` open here, if it is: its root and the trash to empty. */
function here(s: WebState, id: string) { return s.opened.find((o) => o.id === id && s.listed.includes(o.id)); }

export function SpacePage({ backend, s, ask, onOpen }: { backend: WebBackend; s: WebState; ask: (a: Ask) => void; onOpen?: OpenPath }) {
  const sp = s.space;
  const [open, setOpen] = useState<string | null>(null);
  if (!sp) return <Group title={t("云端空间", "Cloud storage")}><div className="flex items-center gap-2 px-4 py-3.5 text-sm text-muted-foreground"><Spinner className="size-3.5" />{t("正在统计…", "Counting…")}</div></Group>;
  return (
    <>
      <Group testid="sync-storage"><div className="px-4 py-3.5"><UsageBar s={s} warn /></div></Group>
      <Quick backend={backend} s={s} sp={sp} ask={ask} />
      {sp.libraries.length > 0 && <Group title={t("各文件夹在云端", "Folders in the cloud")} testid="sync-space">
        {sp.libraries.map((l) => <Folder key={l.id} backend={backend} s={s} sp={sp} l={l} ask={ask} open={open === l.id} toggle={() => setOpen(open === l.id ? null : l.id)} onOpen={onOpen} />)}
      </Group>}
    </>
  );
}

/** 清空「X」的回收站？ in GPUI's words (trash.rs Confirm::EmptyTrashOf): how many go, and that the pictures and
 *  attachments nothing uses any more are offered afterwards. */
function emptyTrashAsk(backend: WebBackend, name: string, root: string, n: number): Ask {
  return { title: t("清空「{}」的回收站？", "Empty the Trash of “{}”?", [name]),
    text: t("回收站中的 {n} 项将被彻底删除，无法恢复。之后会检查哪些图片和附件不再被使用，由你决定是否移除。", "The {n|one:# item|other:# items} in its Trash will be deleted permanently. This cannot be undone. Afterwards, the pictures and attachments nothing uses any more are listed for you to remove.", { n }),
    button: t("清空", "Empty"), destructive: true, run: () => emptyTrash(backend, root) };
}

/** 快速释放: what frees space now, the most first, each with how much and one button. */
function Quick({ backend, s, sp, ask }: { backend: WebBackend; s: WebState; sp: Space; ask: (a: Ask) => void }) {
  const items: [number, React.ReactNode][] = [];
  for (const l of sp.libraries) {
    const busy = s.spaceBusy === l.id;
    const trash = l.types?.trash;
    const o = here(s, l.id);
    if (o && trash && trash.bytes > 0) items.push([trash.bytes, <Item key={`t${l.id}`} data-testid="quick-trash" title={t("回收站", "Trash")} description={`${l.name} · ${t("{n} 个文件 · 可省 {size}", "{n|one:# file|other:# files} · frees {size}", { n: trash.files, size: sizeExact(trash.bytes) })}`}
      actions={<Button variant="outline" size="sm" onClick={() => ask(emptyTrashAsk(backend, l.name, o.path, trash.files))}>{t("清空…", "Empty…")}</Button>} />]);
    const hd = l.history_deleted;
    if (hd && hd.bytes > 0) items.push([hd.bytes, <Item key={`d${l.id}`} data-testid="quick-deleted" title={t("已删除文件的历史版本", "History of deleted files")} description={`${l.name} · ${t("{n} 个文件 · 可省 {size}", "{n|one:# file|other:# files} · frees {size}", { n: hd.files, size: sizeExact(hd.bytes) })}`}
      actions={<Button variant="outline" size="sm" disabled={busy} onClick={() => ask(clearAsk(backend, l, { deleted: true }, hd.bytes, hd.files))}>{t("清除…", "Clear…")}</Button>} />]);
    const age = l.history_age ?? {};
    const [d, b] = (age.d30 ?? 0) > 0 ? [30, age.d30!] : [7, age.d7 ?? 0];
    if (b > 0 && b < l.history.bytes) items.push([b, <Item key={`a${l.id}`} data-testid="quick-age" title={t("{} 天前的历史版本", "History older than {} days", [String(d)])} description={`${l.name} · ${t("约可省 {} · 最近的历史保留", "frees about {} · recent history stays", [sizeExact(b)])}`}
      actions={<Button variant="outline" size="sm" disabled={busy} onClick={() => ask(clearAsk(backend, l, days(d), b, 0, d))}>{t("清除…", "Clear…")}</Button>} />]);
  }
  items.sort((a, b) => b[0] - a[0]);
  const rows = items.slice(0, 6).map((x) => x[1]);
  return <Group title={t("快速释放", "Free up space")} testid="sync-space-quick">{rows.length ? rows : <div className="px-4 py-3.5 text-sm text-muted-foreground">{t("没有可以马上清理的内容。回收站已空，也没有可清除的旧版本。", "Nothing to clean up right now: the Trash is empty and there are no old versions to clear.")}</div>}</Group>;
}

/** 清空回收站 of the folder at `root`: each trashed page purged (the library's own trash, `.quiet/trash/`). */
async function emptyTrash(b: WebBackend, root: string) { for (const x of await b.listTrash(root)) await b.purge(x.path); await b.loadSpace(); }

type List = "files" | "history" | "duplicates";
type Kind = "all" | "pictures" | "files" | "documents" | "tables";
type Sort = "size" | "name" | "time" | "versions";

function kindOf(path: string): "doc" | "md" | "board" | "picture" | "table" | "file" {
  const lower = path.toLowerCase(), ext = lower.split(".").pop() ?? "", assets = path.startsWith(".assets/") || path.includes("/.assets/");
  if (ext === "sqlite") return "table";
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "heic", "avif", "tif", "tiff"].includes(ext)) return "picture";
  if (ext === "xml" && !assets) return "doc";
  if (["md", "markdown", "mdown", "mdx"].includes(ext) && !assets) return "md";
  if (ext === "excalidraw" && !assets) return "board";
  return "file";
}
const KIND_ICON = { doc: DocIcon, md: DocMdIcon, board: BoardIcon, picture: ImageIcon, table: DocTableIcon, file: FtAttachIcon };
const kindWord = (k: ReturnType<typeof kindOf>) => ({ doc: t("文档", "Document"), md: t("文档", "Document"), board: t("画板", "Board"), picture: t("图片", "Picture"), table: t("数据表", "Data table"), file: t("附件", "Attachment") })[k];
function placeOf(path: string): string | null {
  const i = path.lastIndexOf("/");
  if (i < 0) return null;
  const dir = path.slice(0, i);
  return dir === ".assets" || dir.startsWith(".assets/") || dir.endsWith("/.assets") || dir.includes("/.assets/") ? null : dir;
}

function Folder({ backend, s, sp, l, ask, open, toggle, onOpen }: { backend: WebBackend; s: WebState; sp: Space; l: LibrarySpace; ask: (a: Ask) => void; open: boolean; toggle: () => void; onOpen?: OpenPath }) {
  const ty = l.types ?? {};
  const detail = ty.known !== false && !!l.types;
  const [unsupported, setUnsupported] = useState(false);
  const busy = s.spaceBusy === l.id;
  const o = here(s, l.id);
  const parts: string[] = [];
  for (const [a, w] of [[ty.documents, t("文档", "Documents")], [ty.pictures, t("图片", "Pictures")], [ty.files, t("附件", "Attachments")], [ty.tables, t("数据表", "Data tables")], [ty.trash, t("回收站", "Trash")]] as const) if (a && a.bytes > 0) parts.push(`${w} ${sizeExact(a.bytes)}`);
  if (!parts.length && l.current.bytes > 0) parts.push(t("当前文件 {}", "Current files {}", [sizeExact(l.current.bytes)]));
  if (l.history.bytes > 0) parts.push(t("历史版本 {}", "Version history {}", [sizeExact(l.history.bytes)]));
  const stored = l.current.bytes * storedShare(sp);
  if (stored + 1024 < l.current.bytes) parts.push(t("相同内容只存一份，实占 {}", "the same contents stored once: {} in all", [sizeExact(stored)]));
  const items: { label: string; run: () => unknown }[] = [];
  if (o && ty.trash && ty.trash.files > 0) items.push({ label: t("清空回收站…", "Empty Trash…"), run: () => ask(emptyTrashAsk(backend, l.name, o.path, ty.trash!.files)) });
  const age = l.history_age ?? {};
  for (const [d, b] of [[90, age.d90 ?? 0], [30, age.d30 ?? 0], [7, age.d7 ?? 0]] as const) if (b > 0) items.push({ label: t("清除 {} 天前的历史版本…", "Clear History Older Than {} Days…", [String(d)]), run: () => ask(clearAsk(backend, l, days(d), b, 0, d)) });
  if (l.history_deleted && l.history_deleted.bytes > 0) { const hd = l.history_deleted; items.push({ label: t("清除已删除文件的历史版本…", "Clear History of Deleted Files…"), run: () => ask(clearAsk(backend, l, { deleted: true }, hd.bytes, hd.files)) }); }
  const danger = l.history.bytes > 0;
  if (danger) items.push({ label: t("清除全部历史版本…", "Clear All Version History…"), run: () => ask(clearAsk(backend, l, {}, l.history.bytes, l.history.files)) });
  const total = stored + l.history.bytes, quota = Math.max(1, sp.usage.quota);
  const can = detail && !unsupported;
  return (
    <div data-testid="space-folder" data-name={l.name}>
      <div className={"flex w-full items-center gap-2.5 px-4 py-3.5" + (can ? " cursor-pointer" : "")} onClick={can ? toggle : undefined}>
        <span className="size-4 shrink-0 text-muted-foreground">{can && (open ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />)}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 flex-1 truncate font-medium">{l.name}</span><span data-testid="space-folder-total">{sizeExact(total)}</span></div>
          <p className="text-xs text-muted-foreground">{parts.join(" · ")}</p>
          {!detail && <p className="text-xs text-muted-foreground">{t("文件明细、重复文件和按时间清除在服务器更新后可用", "File details, duplicates and clearing by date come with a server update")}</p>}
          <div className="flex h-1 w-full overflow-hidden rounded-full bg-muted pt-0"><div className="h-full bg-primary" style={{ width: `${Math.min(100, (stored / quota) * 100)}%` }} /><div className="h-full" style={{ width: `${Math.min(100, (l.history.bytes / quota) * 100)}%`, background: "color-mix(in oklab, var(--color-warning) 70%, transparent)" }} /></div>
        </div>
        {busy && <Spinner className="size-3.5" />}
        <span onClick={(e) => e.stopPropagation()}><More danger={danger} items={items} testid="space-folder-more" /></span>
      </div>
      {open && can && <FileList backend={backend} l={l} root={o?.path ?? null} ask={ask} onOpen={onOpen} unsupported={() => setUnsupported(true)} />}
    </div>
  );
}

/** An open folder's list: 文件 / 历史版本 / 重复, the type and the order, the rows, 查看全部. */
function FileList({ backend, l, root, ask, onOpen, unsupported }: { backend: WebBackend; l: LibrarySpace; root: string | null; ask: (a: Ask) => void; onOpen?: OpenPath; unsupported: () => void }) {
  const [list, setList] = useState<List>("files");
  const [kind, setKind] = useState<Kind>("all");
  const [sort, setSort] = useState<Sort>("size");
  const [all, setAll] = useState(false);
  const [rows, setRows] = useState<SpaceFile[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const load = async (offset: number, limit: number) => {
    setLoading(true);
    try {
      const r = await backend.spaceFiles(l.id, list, list === "duplicates" ? "all" : kind, sort, offset, limit);
      setRows((x) => (offset ? [...x, ...r.items] : r.items)); setTotal(r.total);
    } catch (e) { if (String((e as Error).message).startsWith("no route")) unsupported(); }
    setLoading(false);
  };
  useEffect(() => { setAll(false); void load(0, 8); }, [l.id, list, kind, sort, l.history.bytes]);
  const kinds: [Kind, string][] = [["all", t("全部", "All")], ["pictures", t("图片", "Pictures")], ["files", t("附件", "Attachments")], ["documents", t("文档", "Documents")], ["tables", t("数据表", "Data tables")]];
  const sorts: [Sort, string][] = [["size", t("按大小", "By size")], ["name", t("按名称", "By name")], ["time", t("按修改时间", "By date changed")], ...(list === "history" ? [["versions", t("按版本数", "By versions")] as [Sort, string]] : [])];
  const pick = (label: string, opts: [string, string][], set: (v: string) => void, testid: string) => (
    <DropdownMenu><DropdownMenuTrigger render={<Button variant="ghost" size="sm" data-testid={testid} />}>{label}<ChevronDownIcon /></DropdownMenuTrigger>
      <DropdownMenuContent align="end">{opts.map(([v, w]) => <DropdownMenuItem key={v} onClick={() => set(v)}>{w}</DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>);
  const out: React.ReactNode[] = [];
  let group: string | null | undefined;
  for (const it of rows) {
    if (list === "duplicates" && it.group !== group) { group = it.group; out.push(<p key={`g${it.group}`} className="pt-1.5 text-xs text-muted-foreground">{t("{n} 份相同内容 · 各 {size} · 云端只存一份", "{n|one:# copy|other:# copies} of the same contents · {size} each · stored once in the cloud", { n: it.copies, size: sizeExact(it.size) })}</p>); }
    out.push(<FileRow key={`${list}${it.path}`} backend={backend} l={l} it={it} list={list} root={root} ask={ask} onOpen={onOpen} />);
  }
  if (!rows.length && !loading) out.push(<p key="none" className="py-2 text-sm text-muted-foreground">{list === "files" ? t("没有这类文件。", "No files of this kind.") : list === "history" ? t("没有占空间的旧版本。", "No older versions taking up space.") : t("没有内容相同的文件。", "No files with the same contents.")}</p>);
  if (kind === "all" && list !== "duplicates") {
    const amt = l.types?.internal, hist = l.history_internal;
    const right = list === "files" ? amt?.bytes ?? 0 : hist?.bytes ?? 0;
    if (right > 0) out.push(<Plain key="internal" glyph={<SettingsGearIcon className="size-4" />} name={t("索引和设置", "Index and settings")} line={t("Quiet 记下的置顶、评论、格式等信息", "Pins, comments, formats and similar records Quiet keeps")} right={sizeExact(right)}
      act={hist && hist.bytes > 0 ? <More danger items={[{ label: t("清除它们的历史版本…", "Clear Their History…"), run: () => ask(clearAsk(backend, l, { internal: true }, hist.bytes, hist.files)) }]} /> : null} />);
    const tr = l.types?.trash;
    if (list === "files" && tr && tr.bytes > 0) out.push(<Plain key="trash" glyph={<BinIcon className="size-4" />} name={t("回收站", "Trash")} line={t("{n} 个文件", "{n|one:# file|other:# files}", { n: tr.files })} right={sizeExact(tr.bytes)} act={root ? <More danger items={[{ label: t("清空回收站…", "Empty Trash…"), run: () => ask(emptyTrashAsk(backend, l.name, root, tr.files)) }]} /> : null} />);
  }
  const shown = rows.length;
  return (
    <div className="flex flex-col gap-1 pb-3.5 pl-[42px] pr-4" data-testid="space-list">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<List> value={list} onValueChange={(v) => { setList(v); if (v !== "history" && sort === "versions") setSort("size"); }} options={[{ value: "files", label: t("文件", "Files") }, { value: "history", label: t("历史版本", "History") }, { value: "duplicates", label: (l.duplicates?.groups ?? 0) > 0 ? t("重复 {}", "Duplicates {}", [String(l.duplicates!.groups)]) : t("重复", "Duplicates") }]} />
        <div className="flex-1" />
        {list !== "duplicates" && pick(kinds.find((k) => k[0] === kind)![1], kinds, (v) => setKind(v as Kind), "space-kind")}
        {list !== "duplicates" && pick(sorts.find((x) => x[0] === sort)?.[1] ?? t("按大小", "By size"), sorts, (v) => setSort(v as Sort), "space-sort")}
      </div>
      <div className="flex flex-col">{out}</div>
      {loading ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner className="size-3.5" />{t("正在载入…", "Loading…")}</div>
        : shown < total && <div><Button variant="ghost" size="sm" data-testid="space-all" onClick={() => { const more = all; setAll(true); void load(more ? shown : 0, more ? PAGE : Math.max(PAGE, shown)); }}>{all ? t("再显示 {} 个", "Show {} more", [String(Math.min(PAGE, total - shown))]) : t("查看全部（{}）", "View all ({})", [String(total)])}</Button></div>}
    </div>
  );
}

function Plain({ glyph, name, line, right, act }: { glyph: React.ReactNode; name: string; line: string; right: string; act?: React.ReactNode }) {
  return (
    <div className="flex w-full items-center gap-2.5 py-1.5">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">{glyph}</div>
      <div className="flex min-w-0 flex-1 flex-col"><span className="truncate text-sm">{name}</span><span className="truncate text-xs text-muted-foreground">{line}</span></div>
      <span className="shrink-0 text-sm">{right}</span><span className="w-8 shrink-0">{act}</span>
    </div>
  );
}

function FileRow({ backend, l, it, list, root, ask, onOpen }: { backend: WebBackend; l: LibrarySpace; it: SpaceFile; list: List; root: string | null; ask: (a: Ask) => void; onOpen?: OpenPath }) {
  const k = kindOf(it.path);
  const Glyph = KIND_ICON[k];
  const line: string[] = [];
  if (list === "history") line.push(it.deleted ? t("已删除 · 最后一版 {}", "Deleted · last version {}", [sizeExact(it.size)]) : t("现在 {}", "Now {}", [sizeExact(it.size)]));
  else line.push(kindWord(k));
  const p = placeOf(it.path); if (p) line.push(p);
  if (it.versions > 0 && list !== "duplicates") line.push(t("{n} 个旧版本", "{n|one:# older version|other:# older versions}", { n: it.versions }));
  if (list === "files" && it.history_bytes > 0) line.push(t("旧版本 {}", "versions {}", [sizeExact(it.history_bytes)]));
  if (it.time > 0) line.push(ago(it.time));
  const items: { label: string; run: () => unknown }[] = [];
  if (root && onOpen && ["doc", "md", "board", "table"].includes(k) && !it.deleted) items.push({ label: t("打开", "Open"), run: () => onOpen(`${root}/${it.path}`) });
  const danger = it.history_bytes > 0;
  if (danger) items.push(it.deleted
    ? { label: t("永久删除…", "Delete Permanently…"), run: () => ask({ title: t("永久删除「{}」？", "Delete “{}” permanently?", [displayName(it.path)]), text: t("这个已删除的文件在云端的所有版本（{}）会立即删除，无法找回。", "Every version of this deleted file kept in the cloud ({}) is removed at once and can’t be restored.", [sizeExact(it.history_bytes)]), button: t("永久删除", "Delete Permanently"), destructive: true, run: () => backend.clearHistory(l.id, { paths: [it.path] }) }) }
    : { label: t("清除旧版本…", "Clear Older Versions…"), run: () => ask({ title: t("清除「{}」的旧版本？", "Clear the older versions of “{}”?", [displayName(it.path)]), text: t("云端只保留它现在的样子，{n} 个旧版本（{size}）会立即删除，无法找回。", "The cloud keeps it as it is now; its {n|one:# older version|other:# older versions} ({size}) are removed at once and can’t be restored.", { n: it.versions, size: sizeExact(it.history_bytes) }), button: t("清除旧版本", "Clear Versions"), destructive: true, run: () => backend.clearHistory(l.id, { paths: [it.path] }) }) });
  return <div data-testid="space-file" data-path={it.path}><Plain glyph={<Glyph className="size-4" />} name={displayName(it.path)} line={line.join(" · ")} right={sizeExact(list === "history" ? it.history_bytes : it.size)} act={<More danger={danger} items={items} />} /></div>;
}
