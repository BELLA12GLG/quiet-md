// The app: the shell (src/shell) over the browser backend, its Settings › 同步 page from the
// backend's own panel; /sign-in is the backend's sign-in page, outside the shell.
import { useEffect, useState } from "react";
import type { WebBackend } from "@quiet/backend-web";
import { SignIn, SyncSettings } from "@quiet/backend-web/ui";
import { filesChanged } from "@quiet/table";
import { EditorSlot, FileSlot, Shell } from "./shell";

const SIGN_IN = "/sign-in";

export function App({ backend }: { backend: WebBackend }) {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener("popstate", f); return () => removeEventListener("popstate", f); }, []);
  // a 数据库 file changed elsewhere (sync, another tab): the tables showing it read it again
  useEffect(() => backend.onChange(filesChanged), [backend]);
  const go = (to: string) => { history.pushState(null, "", to); setPath(to); };
  if (path === SIGN_IN) return <SignIn backend={backend} onSkip={() => go("/")} onServer={() => go("/settings/sync")} />;
  return <Shell backend={backend} Editor={EditorSlot} FileView={FileSlot} syncPanel={<SyncSettings backend={backend} onSignIn={() => go(SIGN_IN)} />} />;
}
