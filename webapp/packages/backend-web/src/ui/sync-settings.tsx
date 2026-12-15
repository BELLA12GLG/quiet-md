// 设置 › 同步 in the web client, as the desktop's page draws it (src/cloud/ui/page.rs, its web branches):
// signed out, what signing in gives and the ways to, a server of one's own, and the folders only in this
// browser; signed in, a home — what needs the person, the account with its space, the folders (the
// cloud's others and the recently removed folded under them), a row per page and 退出登录 — and its
// pages: 登录方式 (with 注销账号), 登录的设备, 云端空间, 导出数据, 待确认的改动, 端到端加密.
import { useEffect, useState } from "react";
import { Avatar, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Field, FieldError, Input, Item, Label, Notice, Progress, Separator, Spinner, StatusDot } from "@quiet/ui";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CloudDownloadIcon, CloudIcon, CloudSlashIcon, EllipsisIcon, FolderIcon, FolderPlusIcon, GlobeIcon, LockIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import type { Root } from "@quiet/backend";
import type { WebBackend, WebState } from "../backend";
import { AppleMark, EmailMark, GoogleMark } from "./brand";
import { UnlockCard } from "./e2ee";
import { ago, bytes, useWebState } from "./hooks";
import { useAsk, type Ask } from "./ask";
import { SpacePage, UsageBar } from "./sync-space";
import { ConflictsPage } from "./sync-conflicts";

import { stateText } from "../words";
export { stateText };

/** The page's own pages (page.rs `Sub`). */
export type Sub = "signins" | "devices" | "space" | "export" | "conflicts" | "e2ee";
const subTitle = (s: Sub) => ({ signins: t("登录方式", "Ways to sign in"), devices: t("登录的设备", "Where you’re signed in"), space: t("云端空间", "Cloud storage"), export: t("导出数据", "Export your data"), conflicts: t("待确认的改动", "Edits to review"), e2ee: t("端到端加密", "End-to-end encryption") })[s];

/** A group of rows on one card, its caption over it (the desktop's `settings::group`). */
export function Group({ title, children, testid }: { title?: React.ReactNode; children: React.ReactNode; testid?: string }) {
  const rows = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <section className="flex flex-col gap-2" data-testid={testid}>
      {title && <h3 className="px-1 text-sm font-medium">{title}</h3>}
      <Card className="gap-0 py-0">{rows.map((r, i) => <div key={i}>{i > 0 && <Separator />}{r}</div>)}</Card>
    </section>
  );
}

/** A row's ⋯: its menu hangs off the button; the last item red when `danger`. */
export function More({ items, danger, testid }: { items: { label: string; run: () => unknown }[]; danger?: boolean; testid?: string }) {
  if (!items.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={t("更多", "More")} data-testid={testid}><EllipsisIcon /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((x, i) => <DropdownMenuItem key={x.label} variant={danger && i === items.length - 1 ? "destructive" : undefined} onSelect={() => void x.run()}>{x.label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Opens a page of a folder (待确认的改动's 打开): the shell's, when it gives one. */
export type OpenPath = (path: string) => void;

export function SyncSettings({ backend, onSignIn, onOpen, start }: { backend: WebBackend; onSignIn?: () => void; onOpen?: OpenPath; start?: Sub }) {
  const s = useWebState(backend);
  const [roots, setRoots] = useState<Root[]>([]);
  const [sub, setSub] = useState<Sub | null>(start ?? null);
  const [ask, asking] = useAsk();
  useEffect(() => {
    const load = () => void backend.roots().then(setRoots).catch(() => {});
    load();
    return backend.onChange(() => load());
  }, [backend, s.opened, s.listed, s.waiting.length, s.started]);
  useEffect(() => { void backend.refreshAccount(); void backend.refreshConflicts(); }, [backend, !!s.user]);
  useEffect(() => { if (s.user && (sub === "space" || !s.space)) void backend.loadSpace(); }, [backend, sub, !!s.user]);
  // signed out, a page of the account has nothing to show
  const at = s.user ? sub : null;

  return (
    <div data-testid="sync-settings" data-sub={at ?? "home"} className="flex w-full max-w-[640px] flex-col gap-6">
      {at && <div className="-mt-2 flex items-center gap-1">
        <Button variant="ghost" size="sm" data-testid="sync-back" onClick={() => setSub(null)}><ChevronLeftIcon />{t("同步", "Sync")}</Button>
        <span className="text-sm text-muted-foreground">/</span><h2 className="px-2 text-sm font-medium">{subTitle(at)}</h2>
      </div>}
      {!s.user ? <SignedOutHome backend={backend} s={s} roots={roots} onSignIn={onSignIn} ask={ask} />
        : at === "signins" ? <SignInsPage backend={backend} s={s} ask={ask} />
        : at === "devices" ? <DevicesPage backend={backend} s={s} ask={ask} />
        : at === "space" ? <SpacePage backend={backend} s={s} ask={ask} onOpen={onOpen} />
        : at === "export" ? <ExportPage backend={backend} s={s} />
        : at === "conflicts" ? <ConflictsPage backend={backend} s={s} onOpen={onOpen} />
        : at === "e2ee" ? <E2eePage s={s} />
        : <Home backend={backend} s={s} roots={roots} go={setSub} ask={ask} />}
      {asking}
    </div>
  );
}

// ---- signed out

function SignedOutHome({ backend, s, roots, onSignIn, ask }: { backend: WebBackend; s: WebState; roots: Root[]; onSignIn?: () => void; ask: (a: Ask) => void }) {
  const [link, setLink] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [own, setOwn] = useState(false);
  const email = () => (onSignIn ? onSignIn() : void (location.href = "/auth/email"));
  return (
    <>
      <Card data-testid="sync-signed-out">
        <CardHeader className="items-center text-center">
          <CloudIcon className="mx-auto size-6" />
          <CardTitle>{t("在你的所有设备上使用这些文件夹", "Use these folders on all your devices")}</CardTitle>
          <CardDescription>{t("登录后，云端的文件夹就在这个浏览器里打开，和电脑、手机上的保持同步，换一台设备登录就能接着写。", "Sign in to open your cloud folders right here, in step with your computers and phones; sign in on another device and pick up where you left off.")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-2">
          <div className="flex w-full max-w-[300px] flex-col gap-2">
            <Button data-testid="sync-sign-in" onClick={() => backend.signIn("google")}><GoogleMark />{t("用 Google 登录", "Sign in with Google")}</Button>
            <Button variant="outline" onClick={() => backend.signIn("apple")}><AppleMark />{t("通过 Apple 登录", "Sign in with Apple")}</Button>
            <Button variant="outline" data-testid="sync-sign-in-email" onClick={email}><EmailMark />{t("用邮箱登录", "Sign in with Email")}</Button>
          </div>
          <div className="flex flex-col items-center gap-0.5 pt-1">
            <span className="text-xs text-muted-foreground">{t("不想注册账号？", "Rather not make an account?")}</span>
            <Button variant="link" size="sm" data-testid="sync-own-entry" onClick={() => setOwn(true)}>{t("用你自己的 Cloudflare 账号免费同步", "Sync free through your own Cloudflare account")}</Button>
          </div>
        </CardContent>
      </Card>
      {own && <Group title={t("自己的服务器", "Your Own Server")} testid="sync-own">
        <div className="flex flex-col gap-2 px-4 py-3.5">
          <p className="text-sm text-muted-foreground">{t("把这个浏览器连到你自己部署的 Quiet 服务器。粘贴服务器给出的连接链接。", "Connect this browser to a Quiet server you run yourself. Paste the connection link your server gave you.")}</p>
          <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={async (e) => {
            e.preventDefault(); setErr(null);
            const v = link.trim();
            if (!/^https?:\/\/[^\s/]+/i.test(v) && !v.startsWith("quietmd:")) { setErr(t("这不是连接链接。连接链接以 https:// 开头，由你的服务器在部署完成时给出。", "That isn’t a connection link. It starts with https:// and your server gives it to you once it’s deployed.")); return; }
            setBusy(true);
            try { await backend.connect(v); } catch (x) { setErr(t("连不上这个服务器：", "Couldn’t connect: ") + (x as Error).message); setBusy(false); }
          }}>
            <Field className="flex-1"><Label htmlFor="own">{t("连接链接", "Connection link")}</Label><Input id="own" data-testid="sync-own-link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" spellCheck={false} /></Field>
            <Button type="submit" variant="outline" data-testid="sync-own-connect" disabled={busy || !link.trim()}>{busy && <Spinner />}<GlobeIcon />{t("连接", "Connect")}</Button>
          </form>
          {err && <FieldError data-testid="sync-own-error">{err}</FieldError>}
        </div>
      </Group>}
      {s.stale && <StaleCard backend={backend} s={s} />}
      <Folders backend={backend} s={s} roots={roots} ask={ask} />
    </>
  );
}

function staleNames(files: string[]) {
  const names = files.slice(0, 3).map((f) => f.split("/").pop()!.replace(/\.(xml|md)$/i, "")).join(t("、", ", "));
  return files.length > 3 ? t("{} 等 {} 个文件", "{} and others, {} files in all", [names, String(files.length)]) : names;
}

function StaleCard({ backend, s }: { backend: WebBackend; s: WebState }) {
  return (
    <Card data-testid="stale">
      {/* trash.rs Confirm::ClearBrowser */}
      <CardHeader><CardTitle>{t("登录已失效", "You’ve been signed out")}</CardTitle>
        <CardDescription>{t("这个浏览器里有改动还没上传到云端：{}。重新登录会接着上传；也可以先下载这些文件，再清除这个浏览器里的副本。", "Some changes in this browser haven’t reached the cloud: {}. Sign in again to upload them, or download these files and then clear this browser’s copies.", [staleNames(s.stale!)])}</CardDescription></CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button onClick={() => backend.signIn("google")}>{t("重新登录", "Sign In Again")}</Button>
        <Button variant="outline" onClick={() => backend.exportUnsynced()}>{t("下载这些文件", "Download Them")}</Button>
        <Button variant="destructive" onClick={() => backend.clearStale()}>{t("清除", "Clear")}</Button>
      </CardContent>
    </Card>
  );
}

// ---- the home, signed in

/** How many folders sync here and how they are, as one word (page.rs `summary`). */
function summary(s: WebState): string {
  const on = s.opened.filter((o) => s.listed.includes(o.id) || s.fetching.includes(o.id));
  if (!on.length) {
    const n = s.libraries.length;
    if (!n) return t("还没有同步的文件夹", "No folders syncing yet");
    return `${t("这个浏览器还没有打开文件夹", "None open in this browser yet")} · ${t("云端有 {n} 个", "{n} in the cloud", { n })}`;
  }
  const st = on.map((o) => s.states[o.id]?.state);
  const word = st.includes("attention") ? t("需要处理", "Needs attention") : (s.fetching.length || st.includes("syncing")) ? t("正在同步", "Syncing")
    : (!s.online || st.includes("offline")) ? t("离线", "Offline") : st.includes("paused") ? t("已暂停", "Paused") : t("已同步", "Synced");
  return `${t("{n} 个文件夹", "{n|one:# folder|other:# folders}", { n: on.length })} · ${word}`;
}

/** On top of the home, only what needs the person (page.rs `alerts`): offline, the space full or nearly. */
function Alerts({ s, go }: { s: WebState; go: (x: Sub) => void }) {
  const out: React.ReactNode[] = [];
  if (!s.online || s.opened.some((o) => s.states[o.id]?.state === "offline"))
    out.push(<Notice key="off" data-testid="sync-alert-offline" title={t("暂时连不上云端", "Can’t reach the cloud right now")}>{t("连不上 Quiet 的服务器（api.quiet.md）。请检查网络；如果用了代理，请打开代理软件的 TUN 模式，再试一次。", "Couldn’t reach Quiet’s server (api.quiet.md). Check your connection; if you use a proxy, turn on its TUN mode, then try again.")}</Notice>);
  const u = s.usage;
  if (u && u.quota > 0) {
    const share = (u.current + u.history) / u.quota;
    const manage = <Button variant="outline" size="sm" onClick={() => go("space")}>{t("管理空间", "Manage Storage")}</Button>;
    if (share >= 1) out.push(<Notice key="full" data-testid="sync-alert-full" title={t("云端空间已满", "Cloud storage is full")} actions={manage}>{t("新的改动只留在这个浏览器里，腾出空间后自动补传。", "New changes stay in this browser and upload once there’s room.")}</Notice>);
    else if (share >= 0.8) out.push(<Notice key="near" data-testid="sync-alert-near" title={t("云端空间快满了", "Cloud storage is almost full")} actions={manage}>{t("清除旧的历史版本或清空回收站能腾出空间。", "Clearing old version history or emptying the Trash makes room.")}</Notice>);
  }
  return <>{out}</>;
}

function Home({ backend, s, roots, go, ask }: { backend: WebBackend; s: WebState; roots: Root[]; go: (x: Sub) => void; ask: (a: Ask) => void }) {
  const u = s.user!;
  const [leaving, setLeaving] = useState(false);
  const ways = [["google", "Google"], ["apple", "Apple"], ["email", t("邮箱", "Email")]].filter(([p]) => s.signIns.some((m) => m.provider === p)).map(([, n]) => n);
  const x = s.export;
  const exportNote = x?.status === "running" ? t("正在打包…", "Packing…") : x?.status === "ready" && (x.expires ?? 0) > Date.now() ? t("可以下载", "Ready to download") : "";
  const conflicts = s.conflicts.reduce((n, f) => n + f.pending.length, 0);
  const e2ee = s.unlock && s.unlock.state !== "off";
  const links: [Sub, string, React.ReactNode?][] = [
    ...(s.server ? [] : [["signins", ways.join(t("、", ", "))] as [Sub, string]]),
    ["devices", s.devices.length ? t("{n} 台", "{n}", { n: s.devices.length }) : ""],
    ...(conflicts ? [["conflicts", t("{n} 处", "{n}", { n: conflicts }), <StatusDot key="d" />] as [Sub, string, React.ReactNode]] : []),
    ...(e2ee ? [["e2ee", s.unlock?.state === "ready" ? t("已开启", "On") : t("等待允许", "Waiting to be allowed"), <LockIcon key="l" className="size-3.5 text-muted-foreground" />] as [Sub, string, React.ReactNode]] : []),
    ["export", exportNote],
  ];
  return (
    <>
      <Alerts s={s} go={go} />
      <UnlockCard backend={backend} state={s} />
      <Card data-testid="sync-account" className="gap-0 py-0">
        <div className="flex items-center gap-3 px-4 py-3.5">
          <Avatar name={u.name || u.email} src={u.picture ?? undefined} size={40} />
          <div className="flex min-w-0 flex-1 flex-col text-sm">
            {!s.server && u.name && <span data-testid="account-name" className="truncate font-medium">{u.name}</span>}
            {s.server && <span data-testid="account-name" className="truncate font-medium">{t("自己的服务器", "Your own server")}</span>}
            <span className="truncate text-muted-foreground">{s.server ? new URL(s.server.base).host : u.email}</span>
            <span data-testid="sync-summary" className="truncate text-muted-foreground">{summary(s)}</span>
          </div>
        </div>
        {s.usage && s.usage.quota > 0 && <><Separator />
          <div className="cursor-pointer px-4 py-3.5" data-testid="sync-account-space" onClick={() => go("space")}>
            <UsageBar s={s} manage={<Button variant="ghost" size="sm" data-testid="sync-account-manage" onClick={(e) => { e.stopPropagation(); go("space"); }}>{t("管理", "Manage")}<ChevronRightIcon /></Button>} />
          </div></>}
      </Card>
      <Folders backend={backend} s={s} roots={roots} ask={ask} go={go} />
      <Card className="gap-0 py-0" data-testid="sync-links">
        {links.map(([sub, note, lead], i) => <div key={sub}>{i > 0 && <Separator />}
          <button type="button" data-testid={`sync-go-${sub}`} onClick={() => go(sub)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm hover:bg-accent">
            <span className="min-w-0 flex-1 truncate">{subTitle(sub)}</span>{lead}
            <span className="shrink-0 text-muted-foreground">{note}</span><ChevronRightIcon className="size-4 text-muted-foreground" />
          </button></div>)}
      </Card>
      <Card className="gap-0 py-0"><div className="flex items-center gap-3.5 px-4 py-3.5" data-testid="sync-footer">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">{s.server ? t("断开后，这个浏览器里的副本会被清除，你服务器上的文件夹不受影响。", "Disconnecting clears the copies in this browser; the folders on your server stay as they are.") : t("这个浏览器里的副本会被清除，云端的文件夹不受影响。", "The copies in this browser are cleared; your folders in the cloud stay as they are.")}</p>
        {/* web.rs sign_out: this browser's copies go and the session ends, no question (what hadn't gone up
            is asked about only when the session ends elsewhere: the stale card) */}
        <Button variant="outline" size="sm" data-testid="sync-sign-out" disabled={leaving} onClick={() => { setLeaving(true); void backend.signOut(false); }}>{leaving && <Spinner />}{s.server ? t("断开连接", "Disconnect") : t("退出登录", "Sign out")}</Button>
      </div></Card>
    </>
  );
}

// ---- the folders: this browser's (cloud ones as they sync, those only here, those on this computer), then the cloud's others and the recently removed, folded

function Folders({ backend, s, roots, ask, go }: { backend: WebBackend; s: WebState; roots: Root[]; ask: (a: Ask) => void; go?: (x: Sub) => void }) {
  const [name, setName] = useState<string | null>(null);
  const [fold, setFold] = useState<{ elsewhere: boolean; deleted: boolean }>({ elsewhere: false, deleted: false });
  const shown = roots.filter((r) => !r.locked || r.kind === "device");
  const others = s.user ? s.libraries.filter((l) => !s.opened.some((o) => o.id === l.id)) : [];
  const rows: React.ReactNode[] = [];
  if (name !== null) rows.push(<form className="flex gap-2 px-4 py-3" onSubmit={async (e) => { e.preventDefault(); if (name.trim()) await backend.newCloudFolder(name.trim()); setName(null); }}>
    <Input autoFocus data-testid="sync-new-folder-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("文件夹名", "Folder name")} />
    <Button type="submit" disabled={!name.trim()}>{t("新建", "Create")}</Button><Button type="button" variant="ghost" onClick={() => setName(null)}>{t("取消", "Cancel")}</Button>
  </form>);
  if (!shown.length && name === null) rows.push(<div className="px-4 py-3.5 text-sm text-muted-foreground">{t("这个浏览器里还没有打开文件夹。", "No folders are open in this browser yet.")}</div>);
  for (const r of shown) {
    const o = s.opened.find((x) => x.path === r.path);
    const pend = o ? s.conflicts.find((c) => c.key === o.id)?.pending.length ?? 0 : 0;
    const st = o ? s.states[o.id] : undefined;
    const fetching = !!o && s.fetching.includes(o.id);
    const lock = !!o && s.libraries.some((l) => l.id === o.id && l.enc === "x1");
    let lead: React.ReactNode = null, line = "";
    if (r.kind === "cloud" && o) {
      line = stateText(st, fetching);
      if (fetching || st?.state === "syncing") lead = <Spinner className="size-3" />;
      else if (st?.state === "offline") lead = <CloudSlashIcon className="size-3 text-muted-foreground" />;
      else if (st?.state === "attention") lead = <StatusDot className="bg-destructive" />;
      else if (pend) { lead = <StatusDot />; line = `${t("有冲突", "Conflicts")} · ${t("{n} 处改动待确认", "{n|one:# edit|other:# edits} to review", { n: pend })}`; }
      else lead = <StatusDot className="bg-success" />;
    } else line = r.kind === "local" ? t("只在这个浏览器里，不同步", "Only in this browser; not synced") : r.locked ? t("需要重新允许访问", "Needs permission again") : t("这台电脑上的文件夹", "A folder on this computer");
    const review = pend && go ? () => go("conflicts") : undefined;
    rows.push(
      <Item data-testid="folder-row" data-name={r.name} title={<span className="flex items-center gap-2">{r.kind === "cloud" ? <CloudIcon className="size-4 text-muted-foreground" /> : <FolderIcon className="size-4 text-muted-foreground" />}{r.name}
        {lock && <LockIcon className="size-3 text-muted-foreground" />}
        {r.kind === "local" && <Badge variant="secondary">{t("本浏览器", "This browser")}</Badge>}{r.kind === "device" && <Badge variant="secondary">{t("本机", "This computer")}</Badge>}</span>}
        description={<span data-testid="folder-state" className={"flex items-center gap-1.5" + (review ? " cursor-pointer hover:text-foreground" : "")} onClick={review}>{lead}<span className="truncate">{line}</span>{review ? <ChevronRightIcon className="size-3" /> : null}</span>}
        actions={<>
          {review && <More items={[{ label: t("查看冲突", "Review Conflicts"), run: review }]} />}
          {r.kind === "cloud" && o ? <Button variant="ghost" size="sm" data-testid="folder-unsync" onClick={() => ask({ title: t("取消同步「{}」？", "Stop syncing “{}”?", [r.name]), text: t("这个浏览器里的副本会移除；云端的文件夹不受影响，以后可以再打开。", "The copy in this browser is removed; the folder in the cloud stays as it is, and you can open it again later."), button: t("取消同步", "Stop Syncing"), run: () => backend.closeCloudFolder(o.id) })}>{t("取消同步", "Stop Syncing")}</Button>
            : r.kind === "device" && r.locked ? <Button variant="outline" size="sm" onClick={() => void backend.grant(r.name)}>{t("允许访问", "Allow Access")}</Button>
            : r.kind === "device" ? <Button variant="ghost" size="sm" onClick={() => void backend.removeDeviceFolder(r.path)}>{t("移除", "Remove")}</Button> : null}
        </>} />);
    if (r.kind === "cloud" && o && st?.state === "syncing" && (st as { total?: number }).total) {
      const x = st as { done: number; total: number };
      rows.push(<div className="px-4 pb-3"><Progress value={x.done / x.total} /></div>);
    }
  }
  const foldRow = (which: "elsewhere" | "deleted", label: string) => (
    <button type="button" data-testid={`sync-fold-${which}`} onClick={() => setFold((f) => ({ ...f, [which]: !f[which] }))} className="flex w-full items-center gap-2 px-4 py-3.5 text-left text-sm text-muted-foreground hover:bg-accent">
      {fold[which] ? <ChevronDownIcon className="size-4" /> : <ChevronRightIcon className="size-4" />}<span className="flex-1 truncate">{label}</span>
    </button>);
  if (others.length) {
    rows.push(foldRow("elsewhere", t("云端还有 {n} 个文件夹", "{n|one:# more folder|other:# more folders} in the cloud", { n: others.length })));
    if (fold.elsewhere) for (const l of others) {
      const locked = l.enc === "x1" && !l.name;
      const nm = locked ? t("加密的文件夹", "Encrypted folder") : l.name;
      rows.push(<Item className="pl-10" data-testid="elsewhere-row" data-name={nm} title={<span className="flex items-center gap-2">{nm}{l.enc === "x1" && <LockIcon className="size-3 text-muted-foreground" />}</span>}
        description={locked ? t("端到端加密 · 这个浏览器加入后才能打开", "End-to-end encrypted · opens once this browser has joined") : `${bytes(l.bytes)} · ${t("{n} 个文件", "{n|one:# file|other:# files}", { n: l.files })} · ${t("更新于 {}", "Changed {}", [ago(l.updated)])}`}
        actions={<>
          <Button variant="outline" size="sm" data-testid="elsewhere-open" disabled={locked} onClick={() => backend.openCloudFolder(l.id)}><CloudDownloadIcon />{t("在这个浏览器中打开", "Open in this browser")}</Button>
          <More danger testid="elsewhere-more" items={[{ label: t("从云端删除…", "Remove from Cloud…"), run: () => ask({ title: t("从云端删除「{}」？", "Remove “{}” from the cloud?", [nm]), text: t("这个文件夹会从云端移除，30 天内可以在「最近删除」里找回；各设备上已有的文件不受影响。", "The folder leaves the cloud; you can restore it from Recently removed for 30 days. Files already on your devices are not affected."), button: t("从云端删除", "Remove from Cloud"), destructive: true, run: () => backend.removeLibrary(l.id) }) }]} />
        </>} />);
    }
  }
  if (s.user && s.deleted.length) {
    rows.push(foldRow("deleted", t("最近删除（{}）", "Recently removed ({})", [String(s.deleted.length)])));
    if (fold.deleted) for (const d of s.deleted) {
      const left = Math.min(30, Math.max(1, Math.ceil((d.purge_at - Date.now()) / 86_400_000)));
      const nm = d.name || t("加密的文件夹", "Encrypted folder");
      rows.push(<Item className="pl-10" data-testid="deleted-row" data-name={nm} title={nm}
        description={`${bytes(d.bytes)} · ${t("删除于 {}", "Removed {}", [ago(d.deleted)])} · ${t("{n} 天后彻底删除", "deleted for good in {n|one:# day|other:# days}", { n: left })}`}
        actions={<>
          <Button variant="outline" size="sm" data-testid="deleted-restore" onClick={() => void backend.undelete(d.id)}>{t("找回", "Restore")}</Button>
          <More danger testid="deleted-more" items={[{ label: t("永久删除…", "Delete Permanently…"), run: () => ask({ title: t("永久删除「{}」？", "Delete “{}” permanently?", [nm]), text: t("云端的这个文件夹和它的历史版本会立即删除，无法找回；各设备上已有的文件不受影响。", "This folder and its version history are deleted from the cloud at once and can’t be restored. Files already on your devices are not affected."), button: t("永久删除", "Delete Permanently"), destructive: true, run: () => backend.purgeLibrary(d.id) }) }]} />
        </>} />);
    }
  }
  return (
    <section className="flex flex-col gap-2" data-testid="sync-folders">
      <div className="flex items-end justify-between gap-3 px-1">
        <h3 className="text-sm font-medium">{t("文件夹", "Folders")}</h3>
        <div className="-mx-2 flex flex-wrap gap-1">
          {s.user && <Button variant="ghost" size="sm" data-testid="sync-new-folder" onClick={() => setName("")}><FolderPlusIcon />{t("新建云端文件夹", "New Cloud Folder")}</Button>}
          {s.canAddFolder && <Button variant="ghost" size="sm" data-testid="add-device-folder" onClick={() => void backend.addDeviceFolder()}><FolderIcon />{t("添加本机文件夹…", "Add Folder on This Computer…")}</Button>}
        </div>
      </div>
      <Card className="gap-0 py-0">{rows.map((r, i) => <div key={i}>{i > 0 && <Separator />}{r}</div>)}</Card>
    </section>
  );
}

// ---- the pages

function SignInsPage({ backend, s, ask }: { backend: WebBackend; s: WebState; ask: (a: Ask) => void }) {
  const only = s.signIns.length < 2;
  const rows = ([["google", "Google", <GoogleMark key="g" />], ["apple", "Apple", <AppleMark key="a" />], ["email", t("邮箱", "Email"), <EmailMark key="e" />]] as const).map(([p, name, mark]) => {
    const m = s.signIns.find((x) => x.provider === p);
    return <Item data-testid={`sign-in-method-${p}`} title={<span className="flex items-center gap-2">{mark}{name}</span>}
      description={m ? (only ? t("{} · 唯一的登录方式，不能移除", "{} · your only way to sign in, so it stays", [m.email ?? ""]) : m.email) : t("添加后，用它也能登录这个账号。", "Add it to sign in to this account with it too.")}
      actions={m ? <Button variant="outline" size="sm" disabled={only} onClick={() => void backend.removeSignIn(p)}>{t("移除", "Remove")}</Button>
        : <Button variant="outline" size="sm" data-testid={`sign-in-add-${p}`} onClick={() => backend.addSignIn(p)}>{t("添加", "Add")}</Button>} />;
  });
  return (
    <>
      <Group testid="sync-sign-ins">{rows}</Group>
      <Group testid="sync-delete">
        <Item title={t("注销账号", "Delete account")} description={t("删除账号和云端的所有文件夹，无法找回；这个浏览器里的副本也会清除，其他电脑上的文件保留。", "Deletes the account and every folder in the cloud for good, and clears this browser’s copies; the files on your computers stay.")}
          actions={<Button variant="destructive" size="sm" data-testid="sync-delete-account" onClick={() => ask({ title: t("注销账号？", "Delete your account?"), text: t("账号、云端的所有文件夹和它们的历史版本会在 24 小时内删除，无法找回。所有设备都会退出登录；各台电脑上的文件保留。", "Your account, every folder in the cloud and their history are deleted within 24 hours and can’t be restored. Every device is signed out; the files on your computers stay."), button: t("注销账号", "Delete Account"), destructive: true, run: () => backend.deleteAccount() })}>{t("注销账号…", "Delete Account…")}</Button>} />
      </Group>
    </>
  );
}

function DevicesPage({ backend, s, ask }: { backend: WebBackend; s: WebState; ask: (a: Ask) => void }) {
  const own = !!s.server;
  const kind = (k: string) => (k === "app" ? t("Quiet 应用", "Quiet app") : k === "cli" ? t("命令行", "Command line") : k === "web" ? t("网页", "Web") : k);
  const rows = s.devices.map((d) => {
    const used = d.current ? t("这个浏览器", "This browser") : t("上次使用 {}", "Last used {}", [ago(d.last_seen)]);
    const desc = [kind(d.kind), d.app_version, used].filter(Boolean).join(" · ");
    return <Item data-testid="device-row" data-current={d.current ? "1" : undefined} title={d.device_name || kind(d.kind)} description={desc}
      actions={<Button variant="outline" size="sm" data-testid="device-sign-out" onClick={() => void backend.revokeDevice(d.id)}>{own && !d.current ? t("移除", "Remove") : own ? t("断开", "Disconnect") : t("退出", "Sign out")}</Button>} />;
  });
  if (!own) rows.push(<Item title={t("退出所有设备", "Sign out everywhere")} description={t("包括这个浏览器（这里的副本会被清除）。其他设备上的文件夹都会保留，重新登录后接着同步。", "This browser too (its copies are cleared). Folders stay on every other device and sync again once you sign in there.")}
    actions={<Button variant="destructive" size="sm" data-testid="sync-sign-out-everywhere" onClick={() => ask({ title: t("退出所有设备？", "Sign out everywhere?"), text: t("这个账号在所有设备和浏览器上都会退出登录，这个浏览器里的副本会被清除。", "This account is signed out on every device and browser, and the copies in this browser are cleared."), button: t("全部退出", "Sign Out All"), destructive: true, run: () => backend.signOut(true) })}>{t("全部退出", "Sign out all")}</Button>} />);
  return <Group testid="sync-devices">{rows}</Group>;
}

function ExportPage({ backend, s }: { backend: WebBackend; s: WebState }) {
  const x = s.export;
  const start = (history: boolean, label: string) => <Button variant="outline" size="sm" data-testid={`sync-export-${history}`} onClick={() => void backend.startExport(history)}>{label}</Button>;
  let desc: string, lead: React.ReactNode = null, controls: React.ReactNode = <>{start(false, t("导出", "Export"))}{start(true, t("连同历史版本导出", "Export with history"))}</>;
  if (x?.status === "running") { desc = t("正在打包，完成后在这里下载。可以先做别的。", "Packing it up; download it here when it’s done. Feel free to carry on meanwhile."); lead = <Spinner className="size-3.5" />; controls = null; }
  else if (x?.status === "ready" && (x.expires ?? 0) > Date.now()) {
    desc = `${bytes(x.bytes)} · ${t("{n} 个文件", "{n|one:# file|other:# files}", { n: x.files })} · ${t("{}前可以下载", "download by {}", [new Date(x.expires!).toLocaleString()])}`;
    controls = <><Button size="sm" data-testid="sync-export-download" onClick={() => void backend.downloadExport(x.id)}><CloudDownloadIcon />{t("下载", "Download")}</Button>{start(x.history, t("重新导出", "Export again"))}</>;
  } else if (x?.status === "failed") desc = t("上次导出没有完成，请再试一次。", "The last export didn’t finish; try again.");
  else desc = t("把云端所有文件夹打包成一个 zip，里面是原样的文件。", "Pack every folder in the cloud into one zip of plain files.");
  return (
    <Group testid="sync-data">
      <div className="flex flex-col gap-2.5 px-4 py-3.5 text-sm">
        <div className="flex items-start gap-1.5 text-muted-foreground">{lead && <span className="flex h-5 items-center">{lead}</span>}<p data-testid="sync-export-state">{desc}</p></div>
        {controls && <div className="flex flex-wrap gap-2">{controls}</div>}
      </div>
    </Group>
  );
}

/** 端到端加密 in the browser: what it is, and which folders are (the browser holds no keys first, so the
 *  devices, the recovery code and the password are the apps' to manage: e2ee.rs `page`, its web status). */
function E2eePage({ s }: { s: WebState }) {
  const enc = s.libraries.filter((l) => l.enc === "x1");
  return (
    <>
      <Group testid="sync-e2ee-about">
        <div className="flex items-start gap-3 px-4 py-3.5 text-sm">
          <LockIcon className="mt-0.5 size-4 shrink-0" />
          <p className="text-muted-foreground">{t("文件在你的设备上加密后才上传。Quiet 的服务器只存加密后的内容，只有你允许过的设备能打开。", "Files are encrypted on your devices before they upload. Quiet’s servers keep only the encrypted copy; only devices you’ve allowed can open it.")}</p>
        </div>
        <Item data-testid="e2ee-state" title={t("这个浏览器", "This browser")} description={s.unlock?.state === "ready" ? t("已经允许，可以打开加密的文件夹。", "Allowed; it opens your encrypted folders.") : t("还没加入，加入后才能打开加密的文件夹。", "Hasn’t joined yet. Once it has, it can open your encrypted folders.")} />
      </Group>
      {enc.length > 0 && <Group title={t("加密的文件夹", "Encrypted folders")}>{enc.map((l) => <Item key={l.id} title={<span className="flex items-center gap-2"><LockIcon className="size-3.5 text-muted-foreground" />{l.name || t("加密的文件夹", "Encrypted folder")}</span>} description={`${bytes(l.bytes)} · ${t("{n} 个文件", "{n|one:# file|other:# files}", { n: l.files })}`} />)}</Group>}
      <p className="px-1 text-xs text-muted-foreground">{t("能打开文件的设备、恢复码和恢复密码在 Quiet 应用的 设置 › 同步 › 端到端加密 里管理。", "The devices that can open your files, the recovery code and the recovery password are managed in the Quiet app, under Settings › Sync › End-to-end encryption.")}</p>
    </>
  );
}
