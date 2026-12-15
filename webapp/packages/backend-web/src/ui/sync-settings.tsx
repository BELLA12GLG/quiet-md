// 设置 › 同步 in the web client: the account (who, the ways to sign in, signing out), its space, the
// folders in this browser (cloud ones as they sync, those only here, those on this computer), the
// account's other folders, end-to-end encryption, the devices signed in, recently deleted folders
// and the export. Signed out: signing in, or a server of one's own. The desktop's page in the same
// order (src/cloud/ui/page.rs), drawn with @quiet/ui.
import { useEffect, useState } from "react";
import { Avatar, Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, FieldError, Input, Item, Label, Progress, Separator, Spinner } from "@quiet/ui";
import { CloudIcon, FolderIcon, FolderPlusIcon, GlobeIcon, LockIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import type { Root } from "@quiet/backend";
import type { WebBackend, WebState } from "../backend";
import type { EngineState } from "../protocol";
import { AppleMark, EmailMark, GoogleMark } from "./brand";
import { UnlockCard } from "./e2ee";
import { ago, bytes, useWebState } from "./hooks";

export function stateText(s: EngineState | undefined, fetching: boolean): string {
  if (fetching) return t("正在下载…", "Downloading…");
  if (!s) return t("正在检查…", "Checking…");
  switch (s.state) {
    case "synced": return typeof s.at === "number" && s.at ? t("已同步 · {}", "Up to date · {}", [ago(s.at)]) : t("已同步", "Up to date");
    case "syncing": { const x = s as Extract<EngineState, { state: "syncing" }>; return x.total ? t("正在同步 {} / {}", "Syncing {} of {}", [String(x.done), String(x.total)]) : t("正在同步…", "Syncing…"); }
    case "offline": return t("离线，联网后同步", "Offline; syncs when you’re back online");
    case "paused": return t("已暂停", "Paused");
    case "attention": return t("需要处理", "Needs attention");
    default: return t("未同步", "Not syncing");
  }
}

function Section({ title, description, children, action }: { title: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-col gap-1 px-1 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
        <div className="flex min-w-0 shrink-0 flex-col gap-0.5"><h3 className="text-sm font-medium">{title}</h3>{description && <p className="text-xs text-muted-foreground">{description}</p>}</div>
        {action && <div className="-mx-2 flex flex-wrap items-center gap-1 sm:mx-0 sm:justify-end">{action}</div>}
      </div>
      {children}
    </section>
  );
}

const providerName = (p: string) => (p === "google" ? "Google" : p === "apple" ? "Apple" : t("邮箱", "Email"));
const ProviderMark = ({ p }: { p: string }) => (p === "google" ? <GoogleMark /> : p === "apple" ? <AppleMark /> : <EmailMark />);

export function SyncSettings({ backend, onSignIn }: { backend: WebBackend; onSignIn?: () => void }) {
  const s = useWebState(backend);
  const [roots, setRoots] = useState<Root[]>([]);
  useEffect(() => {
    const load = () => void backend.roots().then(setRoots).catch(() => {});
    load();
    return backend.onChange(() => load());
  }, [backend, s.opened, s.listed, s.waiting.length, s.started]);
  useEffect(() => { void backend.refreshAccount(); }, [backend, !!s.user]);

  return (
    <div data-testid="sync-settings" className="flex w-full max-w-[640px] flex-col gap-6">
      {s.user ? <Account backend={backend} s={s} /> : <SignedOut backend={backend} s={s} onSignIn={onSignIn} />}
      {s.user && <UnlockCard backend={backend} state={s} />}
      <Folders backend={backend} s={s} roots={roots} />
      {s.user && <Others backend={backend} s={s} />}
      {s.user && <E2ee s={s} />}
      {s.user && <Devices backend={backend} s={s} />}
      {s.user && !s.server && <SignIns backend={backend} s={s} />}
      {s.user && <Deleted backend={backend} s={s} />}
      {s.user && <ExportCard backend={backend} s={s} />}
    </div>
  );
}

function Account({ backend, s }: { backend: WebBackend; s: WebState }) {
  const u = s.user!;
  const used = s.usage ? s.usage.current + s.usage.history : 0;
  const quota = s.usage?.quota ?? 0;
  const [leaving, setLeaving] = useState(false);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Avatar name={u.name || u.email} src={u.picture ?? undefined} size={40} />
          <div className="flex min-w-0 flex-1 flex-col">
            <span data-testid="account-name" className="truncate text-sm font-medium">{s.server ? t("自己的服务器", "Your own server") : u.name || u.email}</span>
            <span className="truncate text-xs text-muted-foreground">{s.server ? new URL(s.server.base).host : u.email}</span>
          </div>
          <Button variant="outline" size="sm" disabled={leaving} onClick={() => { setLeaving(true); void backend.signOut(false); }}>{leaving && <Spinner />}{s.server ? t("断开连接", "Disconnect") : t("退出登录", "Sign Out")}</Button>
        </div>
        {quota > 0 && <div className="flex flex-col gap-1.5" data-testid="usage">
          <div className="flex justify-between text-xs text-muted-foreground"><span>{t("云端空间", "Cloud space")}</span><span>{t("已用 {} / {}", "{} of {} used", [bytes(used), bytes(quota)])}</span></div>
          <Progress value={Math.min(1, used / quota)} />
        </div>}
        <p className="text-xs text-muted-foreground">{t("退出登录会清除这个浏览器里的副本，云端的文件夹不受影响。", "Signing out clears the copies in this browser; your folders in the cloud stay as they are.")}</p>
      </CardContent>
    </Card>
  );
}

function SignedOut({ backend, s, onSignIn }: { backend: WebBackend; s: WebState; onSignIn?: () => void }) {
  const [link, setLink] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><CloudIcon />{t("登录以同步", "Sign In to Sync")}</CardTitle>
          <CardDescription>{t("现在的文件夹只在这个浏览器里。登录后可以打开云端的文件夹，和电脑、手机上的保持同步。", "The folders here are only in this browser. Sign in to open your cloud folders and keep them in step with your computers and phones.")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {onSignIn ? <Button onClick={onSignIn}>{t("登录…", "Sign In…")}</Button> : <>
            <Button variant="outline" onClick={() => backend.signIn("google")}><GoogleMark />Google</Button>
            <Button variant="outline" onClick={() => backend.signIn("apple")}><AppleMark />Apple</Button>
          </>}
        </CardContent>
      </Card>
      <Section title={t("自己的服务器", "Your Own Server")} description={t("把这个浏览器连到你自己部署的 Quiet 服务器。粘贴服务器给出的连接链接。", "Connect this browser to a Quiet server you run yourself. Paste the connection link your server gave you.")}>
        <Card><CardContent>
          <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(null); try { await backend.connect(link.trim()); } catch (x) { setErr((x as Error).message); setBusy(false); } }}>
            <Field className="flex-1"><Label htmlFor="own">{t("连接链接", "Connection link")}</Label><Input id="own" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" spellCheck={false} /></Field>
            <Button type="submit" variant="outline" disabled={busy || !link.trim()}>{busy && <Spinner />}<GlobeIcon />{t("连接", "Connect")}</Button>
          </form>
          {err && <FieldError className="mt-2">{t("连不上这个服务器：", "Couldn’t connect: ")}{err}</FieldError>}
        </CardContent></Card>
      </Section>
      {s.stale && <StaleCard backend={backend} s={s} />}
    </>
  );
}

function StaleCard({ backend, s }: { backend: WebBackend; s: WebState }) {
  return (
    <Card data-testid="stale">
      <CardHeader><CardTitle>{t("有 {n} 个文件还没上传", "{n|one:# file hasn’t|other:# files haven’t} uploaded", { n: s.stale!.length })}</CardTitle>
        <CardDescription>{t("这个浏览器的登录已失效。重新登录就能接着同步；也可以先下载这些文件，或者清除。", "This browser was signed out. Sign in again to go on syncing, or download those files first, or clear them.")}</CardDescription></CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button onClick={() => backend.signIn("google")}>{t("重新登录", "Sign In Again")}</Button>
        <Button variant="outline" onClick={() => backend.exportUnsynced()}>{t("下载这些文件", "Download Them")}</Button>
        <Button variant="destructive" onClick={() => backend.clearStale()}>{t("清除", "Clear")}</Button>
      </CardContent>
    </Card>
  );
}

function Folders({ backend, s, roots }: { backend: WebBackend; s: WebState; roots: Root[] }) {
  const [name, setName] = useState<string | null>(null);
  const shown = roots.filter((r) => !r.locked || r.kind === "device");
  return (
    <Section title={t("这个浏览器里的文件夹", "Folders in This Browser")}
      action={<div className="flex gap-1">
        {s.user && <Button variant="ghost" size="sm" onClick={() => setName("")}><FolderPlusIcon />{t("新建云端文件夹", "New Cloud Folder")}</Button>}
        {s.canAddFolder && <Button variant="ghost" size="sm" data-testid="add-device-folder" onClick={() => void backend.addDeviceFolder()}><FolderIcon />{t("添加本机文件夹…", "Add Folder on This Computer…")}</Button>}
      </div>}>
      <Card className="gap-0 py-0">
        {name !== null && <form className="flex gap-2 px-4 py-3" onSubmit={async (e) => { e.preventDefault(); if (name.trim()) await backend.newCloudFolder(name.trim()); setName(null); }}>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t("文件夹名", "Folder name")} />
          <Button type="submit" disabled={!name.trim()}>{t("新建", "Create")}</Button><Button type="button" variant="ghost" onClick={() => setName(null)}>{t("取消", "Cancel")}</Button>
        </form>}
        {shown.length === 0 && <Item title={<span className="text-muted-foreground">{t("还没有文件夹", "No folders yet")}</span>} />}
        {shown.map((r, i) => {
          const o = s.opened.find((x) => x.path === r.path);
          const desc = r.kind === "cloud" && o ? stateText(s.states[o.id], s.fetching.includes(o.id))
            : r.kind === "local" ? t("只在这个浏览器里，不同步", "Only in this browser; not synced")
            : r.locked ? t("需要重新允许访问", "Needs permission again") : t("这台电脑上的文件夹", "A folder on this computer");
          return (
            <div key={r.path}>
              {i > 0 && <Separator />}
              <Item data-testid="folder-row" title={<span className="flex items-center gap-2">{r.kind === "cloud" ? <CloudIcon className="size-4 text-muted-foreground" /> : <FolderIcon className="size-4 text-muted-foreground" />}{r.name}
                {r.kind === "local" && <Badge variant="secondary">{t("本浏览器", "This browser")}</Badge>}{r.kind === "device" && <Badge variant="secondary">{t("本机", "This computer")}</Badge>}</span>}
                description={desc}
                actions={r.kind === "cloud" && o ? <Button variant="ghost" size="sm" onClick={() => backend.closeCloudFolder(o.id)}>{t("关闭", "Close")}</Button>
                  : r.kind === "device" && r.locked ? <Button variant="outline" size="sm" onClick={() => void backend.grant(r.name)}>{t("允许访问", "Allow Access")}</Button>
                  : r.kind === "device" ? <Button variant="ghost" size="sm" onClick={() => void backend.removeDeviceFolder(r.path)}>{t("移除", "Remove")}</Button> : undefined} />
            </div>
          );
        })}
      </Card>
    </Section>
  );
}

function Others({ backend, s }: { backend: WebBackend; s: WebState }) {
  const others = s.libraries.filter((l) => !s.opened.some((o) => o.id === l.id) && !(l.enc === "x1" && !l.name));
  if (!others.length) return null;
  return (
    <Section title={t("云端的其他文件夹", "Other Folders in the Cloud")}>
      <Card className="gap-0 py-0">{others.map((l, i) => <div key={l.id}>{i > 0 && <Separator />}
        <Item title={<span className="flex items-center gap-2"><CloudIcon className="size-4 text-muted-foreground" />{l.name}{l.enc === "x1" && <LockIcon className="size-3.5 text-muted-foreground" />}</span>}
          description={t("{} · {} 个文件", "{} · {} files", [bytes(l.bytes), String(l.files)])}
          actions={<Button variant="outline" size="sm" onClick={() => backend.openCloudFolder(l.id)}>{t("打开", "Open")}</Button>} /></div>)}</Card>
    </Section>
  );
}

function E2ee({ s }: { s: WebState }) {
  if (s.unlock?.state !== "ready") return null;
  return (
    <Section title={t("端到端加密", "End-to-End Encryption")}>
      <Card><CardContent className="flex items-start gap-3 text-sm">
        <LockIcon className="mt-0.5 size-4 shrink-0 text-success" />
        <p data-testid="e2ee-ready" className="text-muted-foreground">{t("这个浏览器已经允许，可以打开加密的文件夹。文件在你的设备上加密后才上传。", "This browser is allowed and opens your encrypted folders. Files are encrypted on your devices before they upload.")}</p>
      </CardContent></Card>
    </Section>
  );
}

function Devices({ backend, s }: { backend: WebBackend; s: WebState }) {
  if (!s.devices.length) return null;
  const kind = (d: WebState["devices"][number]) => (d.kind === "web" ? t("浏览器", "Browser") : d.kind === "cli" ? t("命令行", "Command line") : d.platform || t("应用", "App"));
  return (
    <Section title={t("设备", "Devices")} description={t("登录了这个账号的设备和浏览器。", "Where this account is signed in.")}>
      <Card className="gap-0 py-0">{s.devices.map((d, i) => <div key={d.id}>{i > 0 && <Separator />}
        <Item data-testid="device-row" title={<span className="flex items-center gap-2">{d.device_name || t("未命名设备", "Unnamed device")}{d.current && <Badge variant="secondary">{t("这个浏览器", "This browser")}</Badge>}</span>}
          description={`${kind(d)} · ${t("最近活动 {}", "Last active {}", [ago(d.last_seen)])}`}
          actions={!d.current && <Button variant="ghost" size="sm" onClick={() => void backend.revokeDevice(d.id)}>{t("移除", "Remove")}</Button>} /></div>)}</Card>
    </Section>
  );
}

function SignIns({ backend, s }: { backend: WebBackend; s: WebState }) {
  if (!s.signIns.length) return null;
  const has = (p: string) => s.signIns.some((x) => x.provider === p);
  return (
    <Section title={t("登录方式", "Ways to Sign In")}>
      <Card className="gap-0 py-0">
        {s.signIns.map((x, i) => <div key={x.provider}>{i > 0 && <Separator />}
          <Item title={<span className="flex items-center gap-2"><ProviderMark p={x.provider} />{providerName(x.provider)}</span>} description={x.email}
            actions={s.signIns.length > 1 && <Button variant="ghost" size="sm" onClick={() => void backend.removeSignIn(x.provider)}>{t("移除", "Remove")}</Button>} /></div>)}
        {(!has("google") || !has("apple")) && <><Separator /><div className="flex flex-wrap gap-2 px-4 py-3">
          {!has("google") && <Button variant="outline" size="sm" onClick={() => backend.addSignIn("google")}><GoogleMark />{t("添加 Google", "Add Google")}</Button>}
          {!has("apple") && <Button variant="outline" size="sm" onClick={() => backend.addSignIn("apple")}><AppleMark />{t("添加 Apple", "Add Apple")}</Button>}
        </div></>}
      </Card>
    </Section>
  );
}

function Deleted({ backend, s }: { backend: WebBackend; s: WebState }) {
  if (!s.deleted.length) return null;
  return (
    <Section title={t("最近删除", "Recently Deleted")} description={t("删除的文件夹在云端保留 30 天。", "Deleted folders stay in the cloud for 30 days.")}>
      <Card className="gap-0 py-0">{s.deleted.map((l, i) => <div key={l.id}>{i > 0 && <Separator />}
        <Item title={l.name || t("加密的文件夹", "Encrypted folder")} description={t("{} 删除", "Deleted {}", [ago(l.deleted)])}
          actions={<Button variant="outline" size="sm" onClick={() => void backend.undelete(l.id)}>{t("恢复", "Restore")}</Button>} /></div>)}</Card>
    </Section>
  );
}

function ExportCard({ backend, s }: { backend: WebBackend; s: WebState }) {
  const x = s.export;
  return (
    <Section title={t("导出", "Export")} description={t("把云端的全部文件打包成一个 zip 下载。", "Download everything in the cloud as one zip.")}>
      <Card><CardContent className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{!x ? t("还没有导出过", "No export yet") : x.status === "running" ? t("正在打包…", "Packing…") : x.status === "ready" ? t("{} · {} 个文件", "{} · {} files", [bytes(x.bytes), String(x.files)]) : t("上次导出已过期", "The last export has expired")}</span>
        {x?.status === "ready" && x.url ? <Button variant="outline" size="sm" nativeButton={false} render={<a href={x.url} />}>{t("下载", "Download")}</Button>
          : <Button variant="outline" size="sm" disabled={x?.status === "running"} onClick={() => void backend.startExport(false)}>{x?.status === "running" && <Spinner />}{t("导出", "Export")}</Button>}
      </CardContent></Card>
    </Section>
  );
}
