// Folders an old version end-to-end encrypted (cloud-e2ee-removal.md): Quiet no longer encrypts, and a
// device with the keys makes each such folder plaintext the first time a new Quiet opens it. A browser never
// held the keys, so until then the folder stays closed here (`status: "locked"`): updating Quiet on another
// device opens it, or the recovery code entered here does (used once, in memory; the folder is made
// plaintext then), as the desktop's 需要处理 row and its 输入恢复码 (cloud/ui/e2ee.rs).
import { useState } from "react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, FieldError, Input, Label, Spinner } from "@quiet/ui";
import { LockIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import type { WebBackend, WebState } from "../backend";

/** The recovery code's errors (crates/web-sync `recover`). */
export function recoverErrorText(e: string): string {
  if (e === "sign in") return t("先登录。", "Sign in first.");
  return t("恢复码不对，请检查后再试。", "That recovery code isn’t right. Check it and try again.");
}

/** Shown while folders an old version encrypted wait to open here; null when there are none. */
export function UnlockCard({ backend, state, compact }: { backend: WebBackend; state: WebState; compact?: boolean }) {
  const [code, setCode] = useState(false);
  const [text, setText] = useState("");
  if (!state.user) return null;
  const waiting = state.libraries.filter((l) => l.enc === "x1" && !state.opened.some((o) => o.id === l.id));
  if (!waiting.length) return null;
  return (
    <Card data-testid="e2ee-old">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><LockIcon />{t("旧版本加密的文件夹", "Folders an Older Version Encrypted")}</CardTitle>
        <CardDescription>{t("这个文件夹是旧版本加密的。把其他设备上的 Quiet 更新到最新版，或输入恢复码，就能继续同步。", "This folder was encrypted by an older version. Update Quiet on your other devices, or enter the recovery code, to keep syncing.")}
          {waiting.length > 1 && !compact && <> {t("有 {n} 个这样的文件夹。", "{n|one:# such folder|other:# such folders}.", { n: waiting.length })}</>}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {code
          ? <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); backend.recover(text); }}>
              <Field><Label htmlFor="qr-code">{t("恢复码", "Recovery Code")}</Label>
                <Input id="qr-code" autoFocus autoComplete="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder="XXXX-XXXX-…" /></Field>
              {state.recoverError && <FieldError>{recoverErrorText(state.recoverError)}</FieldError>}
              <div className="flex gap-2">
                <Button type="submit" disabled={state.recovering || text.trim().length < 8}>{state.recovering && <Spinner />}{t("输入恢复码", "Enter Recovery Code")}</Button>
                <Button type="button" variant="ghost" onClick={() => setCode(false)}>{t("取消", "Cancel")}</Button>
              </div>
            </form>
          : <Button variant="outline" onClick={() => setCode(true)}>{t("输入恢复码…", "Enter Recovery Code…")}</Button>}
      </CardContent>
    </Card>
  );
}
