// The app: the shell (src/shell) over the browser backend, its Settings › 同步 page from the
// backend's own panel; /sign-in is the backend's sign-in page, outside the shell.
import { useCallback, useEffect, useRef, useState } from "react";
import type { WebBackend } from "@quiet/backend-web";
import { SignIn, SyncSettings, tableNow } from "./shell/lazy";
import { EditorSlot, FileSlot, Shell } from "./shell";
import type { ShellStore } from "./shell/store";

const SIGN_IN = "/sign-in";

export function App({ backend }: { backend: WebBackend }) {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  // a 数据库 file changed elsewhere (sync, another tab): the tables showing it read it again
  useEffect(() => backend.onChange((paths) => tableNow?.filesChanged(paths)), [backend]);
  const go = (to: string) => { history.pushState(null, "", to); setPath(to); };
  // 待确认的改动's 打开 and 云端空间's: the page in the shell
  const store = useRef<ShellStore | null>(null);
  const onStore = useCallback((s: ShellStore) => { store.current = s; }, []);
  const open = useCallback((p: string) => store.current?.open({ t: "doc", path: p }), []);
  if (path === SIGN_IN) return <SignIn backend={backend} onSkip={() => go("/")} onServer={() => go("/settings/sync")} />;
  return <Shell backend={backend} Editor={EditorSlot} FileView={FileSlot} syncPanel={<SyncSettings backend={backend} onSignIn={() => go(SIGN_IN)} onOpen={open} />} onStore={onStore} />;
}
