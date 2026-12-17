// The app: the shell (src/shell) over the browser backend, its Settings › 同步 page from the
// backend's own panel; /sign-in is the backend's sign-in page, outside the shell.
import { useCallback, useEffect, useRef, useState } from "react";
import type { WebBackend } from "@quiet/backend-web";
import { toast } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import { later, tableNow } from "./shell/lazy";
import { EditorSlot, FileSlot, Shell } from "./shell";
import type { ShellStore } from "./shell/store";
import { EnvBanner, useTestEnvironment } from "./env-banner";

const SIGN_IN = "/sign-in";
/** The sign-in page and Settings › 同步 (with its QR code), the first time either shows: the browser
 *  backend's own (a widget beside the shell, which takes 同步 as `syncPanel`; tools/layers.mjs). */
const SignIn = later(() => import("@quiet/backend-web/ui").then((m) => m.SignIn));
const SyncSettings = later(() => import("@quiet/backend-web/ui").then((m) => m.SyncSettings));
/** Opened as `/?signed-out=elsewhere`: the service ended the session (read once, as the page loads). */
const ELSEWHERE = new URLSearchParams(location.search).get("signed-out") === "elsewhere";

export function App({ backend }: { backend: WebBackend }) {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  // a 数据库 file changed elsewhere (sync, another tab): the tables showing it read it again
  useEffect(() => backend.onChange((paths) => tableNow?.filesChanged(paths)), [backend]);
  // the service ended this browser's session (web.rs `SIGNED_OUT_ELSEWHERE`): said once, then the address is just / again
  useEffect(() => {
    if (!ELSEWHERE) return;
    if (location.search) history.replaceState(null, "", "/");
    setTimeout(() => toast(t("这个浏览器已在别处退出登录", "This browser was signed out elsewhere"), { description: t("这里的副本已清除，云端的文件夹都还在。重新登录就能接着用。", "Its copies here are cleared; your folders are still in the cloud. Sign in again to pick up where you left off.") }, "info"), 600);
  }, []);
  const go = (to: string) => { history.pushState(null, "", to); setPath(location.pathname); };
  // 待确认的改动's 打开 and 云端空间's: the page in the shell
  const store = useRef<ShellStore | null>(null);
  const onStore = useCallback((s: ShellStore) => { store.current = s; }, []);
  const open = useCallback((p: string) => store.current?.open({ t: "doc", path: p }), []);
  const test = useTestEnvironment();
  const page = path === SIGN_IN
    ? <SignIn backend={backend} onSkip={() => go("/")} onServer={() => go("/settings/sync")} />
    : <Shell backend={backend} Editor={EditorSlot} FileView={FileSlot} syncPanel={<SyncSettings backend={backend} onSignIn={() => go(`${SIGN_IN}?with=email`)} onOpen={open} />} onStore={onStore} />;
  // a test site: its strip on top, the page (the shell's h-dvh made the rest) under it. The same elements
  // either way (contents where there is no strip), so the strip coming in doesn't mount the shell again
  return <div className={test ? "flex h-dvh flex-col" : "contents"}>{test && <EnvBanner />}
    <div className={test ? "relative min-h-0 flex-1 overflow-auto [&_.q-shell]:h-full" : "contents"}>{page}</div></div>;
}
