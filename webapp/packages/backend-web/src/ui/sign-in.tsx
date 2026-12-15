// The sign-in page of the web client: Google, Apple, an emailed code (the site's own routes, which
// set the session cookie: cloud/web `/auth/*`), or going on without signing in (the folders only in
// this browser). A server of one's own connects from here too (cloud-self-host.md §1.3).
import { useState } from "react";
import { Button, Card, CardContent, Field, FieldError, Input, Label, Notice, Spinner } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import type { WebBackend } from "../backend";
import { AppleMark, EmailMark, GoogleMark } from "./brand";

/** What the site's `?error=` means (cloud/web `signInError`, ERRORS). */
export function signInErrorText(code: string | null): string | null {
  switch (code) {
    case null: case "": return null;
    case "cancelled": return t("登录已取消。", "Sign-in was cancelled.");
    case "closed_beta": return t("Quiet 的云同步还在内测，这个账号暂时不能注册。", "Quiet’s cloud sync is in a closed beta, and this account can’t sign up yet.");
    case "rate_limited": return t("尝试次数太多了，请稍后再试。", "Too many tries. Please wait a moment and try again.");
    case "deleted": return t("这个账号已经删除。", "This account has been deleted.");
    case "not_configured": return t("这里还不能用这种方式登录。", "This way to sign in isn’t available here yet.");
    default: return t("登录没有成功，请再试一次。", "Signing in didn’t work. Please try again.");
  }
}

/** Why the email code didn't go or wasn't taken (src/cloud/ui/email.rs `error_text`; codes from cloud.ts). */
export function emailErrorText(code: string): string {
  switch (code) {
    case "bad_email": return t("这不像是一个邮箱地址，请检查一下。", "That doesn’t look like an email address. Please check it.");
    case "wrong": return t("验证码不对，请对照邮件再输一次。", "That code isn’t right. Check the email and try again.");
    case "expired": return t("验证码已过期或已经用过，请重新发送。", "That code has expired or was already used. Send a new one.");
    case "rate_limited": return t("发送得太频繁了，请稍后再试。", "Too many codes asked for just now. Please try again later.");
    case "unavailable": return t("现在发不了邮件，请稍后再试。", "The email can’t be sent right now. Please try again later.");
    default: return t("没能登录，请再试一次。", "Couldn’t sign in. Please try again.");
  }
}

export function SignIn({ backend, onSkip, onServer, error = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("error") }: { backend: WebBackend; onSkip?: () => void; onServer?: () => void; error?: string | null }) {
  const [mode, setMode] = useState<"pick" | "email" | "code">(() => typeof location !== "undefined" && new URLSearchParams(location.search).get("with") === "email" ? "email" : "pick");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(signInErrorText(error));

  const send = async () => {
    // as email.rs: no '@' or too short is said under the field, the button stays live
    const e = email.trim();
    if (!e.includes("@") || e.length < 3) { setErr(t("这不像是一个邮箱地址，请检查一下。", "That doesn’t look like an email address. Please check it.")); return; }
    setBusy(true); setErr(null);
    const r = await backend.emailStart(email.trim());
    setBusy(false);
    if (r.ok) setMode("code"); else setErr(emailErrorText(r.error));
  };
  const verify = async () => {
    setBusy(true); setErr(null);
    const r = await backend.emailVerify(email.trim(), code);
    setBusy(false);
    if (!r.ok) setErr(emailErrorText(r.error));
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="flex w-full max-w-[380px] flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <img src="/icon.png" alt="" className="size-14 rounded-[22%]" onError={(e) => (e.currentTarget.style.display = "none")} />
          <h1 className="text-xl font-semibold tracking-tight">{t("登录 Quiet", "Sign in to Quiet")}</h1>
          <p className="text-sm text-muted-foreground">{t("登录后，云端的文件夹就在这个浏览器里打开，和电脑、手机上的保持同步。", "Sign in to open your cloud folders right here, in step with your computers and phones.")}</p>
        </div>
        {err && mode === "pick" && <Notice className="text-destructive" plain>{err}</Notice>}
        <Card>
          <CardContent className="flex flex-col gap-3">
            {mode === "pick" && <>
              <Button variant="outline" size="lg" className="w-full" onClick={() => backend.signIn("google")}><GoogleMark />{t("用 Google 登录", "Continue with Google")}</Button>
              <Button variant="outline" size="lg" className="w-full" onClick={() => backend.signIn("apple")}><AppleMark />{t("用 Apple 登录", "Continue with Apple")}</Button>
              <Button variant="outline" size="lg" className="w-full" onClick={() => { setMode("email"); setErr(null); }}><EmailMark />{t("用邮箱验证码登录", "Continue with Email")}</Button>
            </>}
            {mode === "email" && <form noValidate className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
              <Field><Label htmlFor="qe">{t("邮箱", "Email")}</Label>
                <Input id="qe" type="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" data-testid="email-address" aria-invalid={!!err || undefined} /></Field>
              {err && <FieldError data-testid="email-error">{err}</FieldError>}
              <Button type="submit" size="lg" data-testid="email-send" disabled={busy || !email.trim()}>{busy && <Spinner />}{t("发送验证码", "Send Code")}</Button>
              <Button type="button" variant="ghost" onClick={() => setMode("pick")}>{t("换一种方式", "Other Ways to Sign In")}</Button>
            </form>}
            {mode === "code" && <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
              <p className="text-sm text-muted-foreground">{t("验证码已发到 {}，10 分钟内有效。", "We sent a code to {}. It works for 10 minutes.", [email.trim()])}</p>
              <Field><Label htmlFor="qc">{t("验证码", "Code")}</Label>
                <Input id="qc" inputMode="numeric" autoComplete="one-time-code" autoFocus required value={code} onChange={(e) => setCode(e.target.value)} className="tracking-[0.3em]" data-testid="email-code" /></Field>
              {err && <FieldError data-testid="email-code-error">{err}</FieldError>}
              <Button type="submit" size="lg" data-testid="email-verify" disabled={busy || code.trim().length < 4}>{busy && <Spinner />}{t("登录", "Sign In")}</Button>
              <Button type="button" variant="ghost" onClick={() => void send()}>{t("重新发送", "Send Again")}</Button>
            </form>}
          </CardContent>
        </Card>
        <p className="text-center text-xs text-muted-foreground">
          {t("登录即表示你同意", "By signing in you agree to the ")}<a className="underline underline-offset-2" href="/terms">{t("服务条款", "terms")}</a>{t("和", " and the ")}<a className="underline underline-offset-2" href="/privacy">{t("隐私政策", "privacy policy")}</a>{t("。", ".")}
        </p>
        <div className="flex flex-col items-center gap-1">
          {onSkip && <Button variant="link" onClick={onSkip}>{t("先不登录，只在这个浏览器里用", "Continue Without Signing In")}</Button>}
          {onServer && <Button variant="link" className="text-muted-foreground" onClick={onServer}>{t("连接自己的服务器…", "Connect Your Own Server…")}</Button>}
        </div>
      </div>
    </div>
  );
}
