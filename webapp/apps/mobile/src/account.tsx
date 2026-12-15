// The account on the phone (L9), on @quiet/ui as the browser's pages (L6's sign-in, unlock and
// 设置 › 同步) look: the sign-in page (Google and Apple in the system's sign-in sheet, or an
// emailed code), letting this phone in to the account's end-to-end encrypted folders, and the
// 同步 panel the shell shows in 设置. The phone is sync-first (docs/design/mobile.md §8): signed
// in, every folder of the account is here; signed out, there is nothing but this page.
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, FieldError, Input, Label, Notice, Spinner } from "@quiet/ui";
import { LockIcon } from "@quiet/ui/icons";
import { t, useT } from "@quiet/ui/i18n";
import type { Account, CloudFolder, MobileBackend, MobileState } from "./backend";

export function useMobileState(b: MobileBackend): MobileState {
  return useSyncExternalStore((f) => b.onState(f), () => b.state);
}

const GoogleMark = () => (<svg viewBox="0 0 48 48" aria-hidden="true" width="16" height="16"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>);
const AppleMark = () => (<svg viewBox="0 0 24 24" aria-hidden="true" width="16" height="16"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>);
const EmailMark = () => (<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" width="16" height="16"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6 8.5-6"/></svg>);

/** What a failed sign-in says (`cloud.rs` `said`): the closed beta, a server out of reach, or as it is. */
export function signInErrorText(e: string | null): string | null {
  if (!e) return null;
  if (e === "cancelled") return null;
  if (e === "closed_beta") return t("Quiet 的云同步还在内测，这个账号暂时不能注册。", "Quiet’s cloud sync is in a closed beta, and this account can’t sign up yet.");
  if (e.startsWith("unreachable:google")) return t("连不上 Google 的登录服务器。检查网络或代理后再试。", "Couldn’t reach Google’s sign-in servers. Check the network or proxy and try again.");
  if (e.startsWith("unreachable:")) return t("连不上 Quiet 的服务器。检查网络后再试。", "Couldn’t reach Quiet’s servers. Check the network and try again.");
  if (/code|验证码|expired|invalid/i.test(e)) return t("验证码不对或已过期。", "That code isn’t right or has expired.");
  return t("登录没有成功，请再试一次。", "Signing in didn’t work. Please try again.");
}

export function SignIn({ backend }: { backend: MobileBackend }) {
  useT();
  const s = useMobileState(backend);
  const [mode, setMode] = useState<"pick" | "email" | "code">("pick");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const shown = err ?? signInErrorText(s.sign_in_error);

  const send = async () => {
    setBusy(true); setErr(null);
    try { await backend.emailStart(email.trim()); setMode("code"); }
    catch (e) { setErr(signInErrorText(String(e)) ?? String(e)); }
    finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true); setErr(null);
    try { await backend.emailVerify(email.trim(), code); }
    catch (e) { setErr(signInErrorText(String(e)) ?? String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex h-full overflow-y-auto items-center justify-center bg-background px-5 py-10 text-foreground q-safe-bottom">
      <div className="flex w-full max-w-[380px] flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <img src="/icon.png" alt="" className="size-16 rounded-[22%]" />
          <h1 className="text-xl font-semibold tracking-tight">{t("登录 Quiet", "Sign in to Quiet")}</h1>
          <p className="text-sm text-muted-foreground">{t("登录后，云端的文件夹会下载到这台设备上，和电脑、网页上的保持同步。", "Sign in to bring your cloud folders to this device, in step with your computers and the web.")}</p>
        </div>
        {shown && <Notice className="text-destructive" plain>{shown}</Notice>}
        <Card>
          <CardContent className="flex flex-col gap-3">
            {mode === "pick" && <>
              <Button variant="outline" size="lg" className="w-full" disabled={s.signing_in} onClick={() => { setErr(null); void backend.signIn("google").catch((e) => setErr(String(e))); }}><GoogleMark />{t("用 Google 登录", "Continue with Google")}</Button>
              <Button variant="outline" size="lg" className="w-full" disabled={s.signing_in} onClick={() => { setErr(null); void backend.signIn("apple").catch((e) => setErr(String(e))); }}><AppleMark />{t("用 Apple 登录", "Continue with Apple")}</Button>
              <Button variant="outline" size="lg" className="w-full" disabled={s.signing_in} onClick={() => { setMode("email"); setErr(null); }}><EmailMark />{t("用邮箱验证码登录", "Continue with Email")}</Button>
              {s.signing_in && <div className="flex items-center justify-center gap-2 pt-1 text-sm text-muted-foreground"><Spinner />{t("正在登录…", "Signing in…")}
                <Button variant="link" size="sm" onClick={() => void backend.cancelSignIn()}>{t("取消", "Cancel")}</Button></div>}
            </>}
            {mode === "email" && <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <Field><Label htmlFor="qe">{t("邮箱", "Email")}</Label>
                <Input id="qe" type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></Field>
              <Button type="submit" size="lg" disabled={busy || !email.includes("@")}>{busy && <Spinner />}{t("发送验证码", "Send Code")}</Button>
              <Button type="button" variant="ghost" onClick={() => setMode("pick")}>{t("换一种方式", "Other Ways to Sign In")}</Button>
            </form>}
            {mode === "code" && <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
              <p className="text-sm text-muted-foreground">{t("验证码已发到 {}，10 分钟内有效。", "We sent a code to {}. It works for 10 minutes.", [email.trim()])}</p>
              <Field><Label htmlFor="qc">{t("验证码", "Code")}</Label>
                <Input id="qc" inputMode="numeric" autoComplete="one-time-code" autoFocus required value={code} onChange={(e) => setCode(e.target.value)} className="tracking-[0.3em]" /></Field>
              {err && <FieldError>{err}</FieldError>}
              <Button type="submit" size="lg" disabled={busy || code.trim().length < 4}>{busy && <Spinner />}{t("登录", "Sign In")}</Button>
              <Button type="button" variant="ghost" onClick={() => void send()}>{t("重新发送", "Send Again")}</Button>
            </form>}
          </CardContent>
        </Card>
        <p className="text-center text-xs text-muted-foreground">
          {t("登录即表示你同意", "By signing in you agree to the ")}<a className="underline underline-offset-2" href="https://quiet.md/terms" target="_blank">{t("服务条款", "terms")}</a>{t("和", " and the ")}<a className="underline underline-offset-2" href="https://quiet.md/privacy" target="_blank">{t("隐私政策", "privacy policy")}</a>{t("。", ".")}
        </p>
      </div>
    </div>
  );
}

/** Shown while this phone isn't let in to the account's encrypted folders yet; null otherwise. */
export function UnlockCard({ backend }: { backend: MobileBackend }) {
  useT();
  const s = useMobileState(backend);
  const [code, setCode] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!s.user || s.keys !== "needs" || !s.locked.length) return null;
  const j = s.join;
  const digits = j?.state === "digits" ? j.digits : null;
  const recover = async () => {
    setBusy(true); setErr(null);
    try { await backend.recover(text.trim()); setCode(false); }
    catch { setErr(t("恢复码不对，请检查后再试。", "That recovery code isn’t right. Check it and try again.")); }
    finally { setBusy(false); }
  };
  return (
    <Card data-testid="e2ee">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><LockIcon />{digits ? t("核对数字", "Check the Digits") : t("加密的文件夹还打不开", "Encrypted Folders Are Locked")}</CardTitle>
        <CardDescription>{digits
          ? t("另一台设备上也显示这四位数时，点「一致」，再在那台设备上点「允许」。", "When the other device shows the same four digits, tap Match, then Allow there.")
          : j?.state === "asking"
            ? t("在一台已经登录的电脑或手机上打开 设置 › 同步，点「允许」。", "On a computer or phone that’s signed in, open Settings › Sync and choose Allow.")
            : t("有 {n} 个端到端加密的文件夹。让一台已经能打开它们的设备允许这台设备，或者输入恢复码。", "{n|one:# folder is|other:# folders are} end-to-end encrypted. Let a device that can open them allow this one, or enter your recovery code.", { n: s.locked.length })}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {digits && <>
          <div data-testid="e2ee-digits" className="text-center text-4xl font-semibold tracking-[0.35em] tabular-nums">{digits}</div>
          <div className="flex gap-2"><Button className="flex-1" onClick={() => void backend.confirmDigits(true)}>{t("一致", "Match")}</Button><Button className="flex-1" variant="outline" onClick={() => void backend.confirmDigits(false)}>{t("不一致", "Don’t Match")}</Button></div>
        </>}
        {j?.state === "failed" && <FieldError>{t("没有成功：{}", "That didn’t work: {}", [j.error])}</FieldError>}
        {!digits && (code
          ? <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); void recover(); }}>
              <Field><Label htmlFor="qr-code">{t("恢复码", "Recovery Code")}</Label>
                <Input id="qr-code" autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder="XXXX-XXXX-…" /></Field>
              {err && <FieldError>{err}</FieldError>}
              <div className="flex gap-2"><Button type="submit" disabled={busy || text.trim().length < 8}>{busy && <Spinner />}{t("找回", "Recover")}</Button><Button type="button" variant="ghost" onClick={() => setCode(false)}>{t("取消", "Cancel")}</Button></div>
            </form>
          : <div className="flex flex-wrap gap-2">
              {j?.state === "asking"
                ? <Button variant="outline" onClick={() => void backend.cancelJoin()}><Spinner />{t("取消请求", "Cancel Request")}</Button>
                : <Button onClick={() => void backend.join()}>{t("请求允许", "Ask to Be Allowed")}</Button>}
              <Button variant="ghost" onClick={() => setCode(true)}>{t("输入恢复码…", "Enter Recovery Code…")}</Button>
            </div>)}
      </CardContent>
    </Card>
  );
}

export function folderStateText(f: CloudFolder): string {
  const s = f.state;
  switch (s.state) {
    case "synced": return t("已同步", "Up to date");
    case "syncing": return s.phase === "first_download" ? (s.total ? t("首次下载 {}/{}", "Downloading {}/{}", [s.done, s.total]) : t("首次下载…", "Downloading…")) : t("正在同步…", "Syncing…");
    case "offline": return t("离线，联网后同步", "Offline — syncs when back online");
    case "paused": return t("已暂停", "Paused");
    case "attention": return t("需要处理", "Needs attention");
    default: return t("未同步", "Not syncing");
  }
}

/** 设置 › 同步 on the phone: the account, the folders and their state, devices, signing out. */
export function SyncPanel({ backend }: { backend: MobileBackend }) {
  useT();
  const s = useMobileState(backend);
  const [acct, setAcct] = useState<Account | null>(null);
  const [out, setOut] = useState(false);
  useEffect(() => { if (s.user) void backend.account().then(setAcct, () => {}); }, [backend, s.user]);
  if (!s.user) return null;
  // as the web's 设置 › 同步 says it (backend-web ui/hooks.ts `bytes`): what the current files and the older versions take
  const bytes = (n: number) => { if (n < 1024) return `${n} B`; const u = ["KB", "MB", "GB", "TB"]; let v = n / 1024, i = 0; while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; } return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u[i]}`; };
  const usage = acct?.space?.usage;
  return (
    <div className="flex flex-col gap-4">
      <UnlockCard backend={backend} />
      <Card>
        <CardHeader><CardTitle>{s.user.name || s.user.email}</CardTitle><CardDescription>{s.user.email}</CardDescription></CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          {usage && usage.quota > 0 && <div className="text-muted-foreground">{t("已用 {} / {}", "{} of {} used", [bytes(usage.current + usage.history), bytes(usage.quota)])}</div>}
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => void backend.syncNow()} disabled={s.status === "syncing"}>{s.status === "syncing" && <Spinner />}{t("立即同步", "Sync Now")}</Button>
            {s.status === "offline" && <span className="text-muted-foreground">{t("离线", "Offline")}</span>}
          </div>
          {s.status === "error" && s.message && <p className="min-w-0 break-words text-destructive">{s.message}</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>{t("文件夹", "Folders")}</CardTitle><CardDescription>{t("账户里的文件夹都保存在这台设备上，并保持同步。", "Every folder of your account is kept on this device, in sync.")}</CardDescription></CardHeader>
        <CardContent className="flex flex-col divide-y divide-border text-sm">
          {s.folders.map((f) => <div key={f.library} className="flex items-center justify-between gap-3 py-2"><span className="truncate">{f.name}{f.encrypted && <LockIcon className="ml-1 inline size-3.5 text-muted-foreground" />}</span><span className="shrink-0 text-muted-foreground">{folderStateText(f)}</span></div>)}
          {s.locked.map(([id, name]) => <div key={id} className="flex items-center justify-between gap-3 py-2 text-muted-foreground"><span className="truncate"><LockIcon className="mr-1 inline size-3.5" />{name || t("加密的文件夹", "Encrypted folder")}</span><span>{t("待允许", "Locked")}</span></div>)}
          {!s.folders.length && !s.locked.length && <div className="py-2 text-muted-foreground">{t("账户里还没有文件夹。", "No folders in your account yet.")}</div>}
        </CardContent>
      </Card>
      {acct && acct.sessions.length > 0 && <Card>
        <CardHeader><CardTitle>{t("设备", "Devices")}</CardTitle></CardHeader>
        <CardContent className="flex flex-col divide-y divide-border text-sm">
          {acct.sessions.map((d) => <div key={d.id} className="flex items-center justify-between gap-3 py-2"><span className="truncate">{d.device_name || d.platform}{d.current && <span className="ml-2 text-muted-foreground">{t("（这台设备）", "(this device)")}</span>}</span>
            {!d.current && d.device_id && <Button variant="ghost" size="sm" onClick={() => void backend.revokeDevice(d.device_id!).then(() => backend.account().then(setAcct))}>{t("移除", "Remove")}</Button>}</div>)}
        </CardContent>
      </Card>}
      <div>{out
        ? <div className="flex items-center gap-2"><Button variant="destructive" onClick={() => void backend.signOut()}>{t("退出登录", "Sign Out")}</Button><Button variant="ghost" onClick={() => setOut(false)}>{t("取消", "Cancel")}</Button></div>
        : <Button variant="outline" onClick={() => setOut(true)}>{t("退出登录…", "Sign Out…")}</Button>}
        {out && <p className="mt-2 text-xs text-muted-foreground">{t("退出后，这台设备上的文件夹副本会移除；云端和其他设备上的都保留。", "Signing out removes this device’s copies of your folders; the cloud and your other devices keep theirs.")}</p>}
      </div>
    </div>
  );
}
