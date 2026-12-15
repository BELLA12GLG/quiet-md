// 端到端加密 in the browser (cloud-e2ee.md §6.3): a browser never holds the account's keys first;
// it asks a device that has them (允许 there, after comparing four digits; or a phone scans this
// page's code, `quietmd://allow?p=<pairing>`), or is let in with the recovery code. Until then the
// encrypted folders stay closed here (`UnlockCard`), and the shell says so (`status: "locked"`).
import { useState } from "react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, FieldError, Input, Label, Spinner } from "@quiet/ui";
import { LockIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import type { WebBackend, WebState } from "../backend";
import { QrCode } from "./qr";

/** The recovery code's errors (crates/web-sync `recover`: `recovery: …` / `password: …`). */
export function recoverErrorText(e: string): string {
  if (e === "sign in") return t("先登录。", "Sign in first.");
  if (e.startsWith("password")) return t("恢复密码不对。", "That recovery password isn’t right.");
  return t("恢复码不对，请检查后再试。", "That recovery code isn’t right. Check it and try again.");
}

/** Shown while this browser waits to be let in to the account's encrypted folders; null when there is nothing to say. */
export function UnlockCard({ backend, state, compact }: { backend: WebBackend; state: WebState; compact?: boolean }) {
  const [code, setCode] = useState(false);
  const [text, setText] = useState("");
  const u = state.unlock;
  if (!state.user || !u || u.state === "ready" || u.state === "off") return null;
  const waiting = state.libraries.filter((l) => l.enc === "x1" && !state.opened.some((o) => o.id === l.id)).length;
  if (u.state === "needs_app") return (
    <Card data-testid="e2ee-needs-app">
      <CardHeader><CardTitle className="flex items-center gap-2"><LockIcon />{t("先在电脑或手机上打开 Quiet", "Open Quiet on a Computer or Phone First")}</CardTitle>
        <CardDescription>{t("你的文件夹是端到端加密的，密钥要先在一台装了 Quiet 的电脑或手机上生成，然后再允许这个浏览器。", "Your folders are end-to-end encrypted. The keys are made on a computer or phone with Quiet first; then allow this browser from there.")}</CardDescription></CardHeader>
    </Card>
  );
  if (u.state === "error") return (
    <Card data-testid="e2ee-error">
      <CardHeader><CardTitle className="flex items-center gap-2"><LockIcon />{t("加密的文件夹暂时打不开", "Encrypted Folders Can’t Open Yet")}</CardTitle>
        <CardDescription>{t("暂时连不上，稍后会自动重试。", "Couldn’t reach the service; trying again shortly.")}</CardDescription></CardHeader>
      <CardContent><Button variant="outline" onClick={() => backend.askAgain()}>{t("重试", "Try Again")}</Button></CardContent>
    </Card>
  );
  const pairing = u.state === "asking" ? u.pairing : null;
  const digits = u.state === "asking" ? u.digits : null;
  return (
    <Card data-testid="e2ee-asking">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><LockIcon />{digits ? t("核对数字", "Check the Digits") : t("正在等待另一台设备允许", "Waiting for Another Device to Allow")}</CardTitle>
        <CardDescription>{digits
          ? t("在另一台设备上核对这四位数，一样就点「允许」。", "Check these four digits on the other device, then tap Allow there.")
          : t("打开同步的文件夹之前，要在一台已经登录的设备上允许这个浏览器：在那台设备上打开 设置 › 同步，点「允许」。", "Before it can open your synced folders, allow this browser on a device that’s already signed in: open Settings › Sync there and choose Allow.")}
          {waiting > 0 && !compact && <> {t("有 {n} 个加密的文件夹在等。", "{n|one:# encrypted folder is|other:# encrypted folders are} waiting.", { n: waiting })}</>}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        {digits
          ? <div data-testid="e2ee-digits" className="font-numeral text-4xl font-semibold tracking-[0.35em] tabular-nums">{digits}</div>
          : pairing && <div className="flex flex-col items-center gap-2">
              <QrCode text={`quietmd://allow?p=${pairing}`} size={compact ? 132 : 156} />
              <span className="text-xs text-muted-foreground">{t("扫码加入", "Scan to Join")}</span>
            </div>}
        <div className="flex w-full flex-1 flex-col gap-2">
          {!digits && <p className="text-sm text-muted-foreground">{t("也可以用已登录 Quiet 的手机扫这个码。", "Or scan this code with a phone that’s signed in to Quiet.")}</p>}
          {code
            ? <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); backend.recover(text); }}>
                <Field><Label htmlFor="qr-code">{t("恢复码", "Recovery Code")}</Label>
                  <Input id="qr-code" autoFocus autoComplete="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder="XXXX-XXXX-…" /></Field>
                {state.recoverError && <FieldError>{recoverErrorText(state.recoverError)}</FieldError>}
                <div className="flex gap-2">
                  <Button type="submit" disabled={state.recovering || text.trim().length < 8}>{state.recovering && <Spinner />}{t("找回", "Recover")}</Button>
                  <Button type="button" variant="ghost" onClick={() => setCode(false)}>{t("取消", "Cancel")}</Button>
                </div>
              </form>
            : <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => backend.askAgain()}>{t("重新请求", "Request Again")}</Button>
                <Button variant="ghost" onClick={() => setCode(true)}>{t("输入恢复码…", "Enter Recovery Code…")}</Button>
              </div>}
        </div>
      </CardContent>
    </Card>
  );
}
