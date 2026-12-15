// Quiet on a phone (L9): the web client's shell over the phone's backend. Signed out, the sign-in
// page is all there is (the phone is sync-first); signed in, the shell with the account's folders,
// 设置 › 同步 being the phone's own panel; boards and 数据库 files on their own page (FileSlot). `window.quiet` is the backend, for the test scripts.
import "./styles.css";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { preferredLang, setLang, useT } from "@quiet/ui/i18n";
import { Shell } from "@quiet/shell";
import { EditorSlot } from "@quiet/shell/editor-slot";
import { FileSlot } from "@quiet/shell/file-view";
import { MobileBackend } from "./backend";
import { SignIn, SyncPanel, UnlockCard, useMobileState } from "./account";
import { installSafeArea, useNative } from "./native";
import { invoke } from "@tauri-apps/api/core";

installSafeArea(invoke);
await setLang(preferredLang());
const backend = new MobileBackend();
await backend.ready();
Object.assign(window, { quiet: backend });

function App() {
  useT();
  const s = useMobileState(backend);
  useNative(backend);
  useEffect(() => { document.documentElement.dataset.host = "mobile"; }, []);
  if (!s.user) return <SignIn backend={backend} />;
  return <div className="flex h-full flex-col">
    <UnlockBanner />
    <div className="min-h-0 flex-1"><Shell backend={backend as never} Editor={EditorSlot as never} FileView={FileSlot as never} syncPanel={<SyncPanel backend={backend} />} /></div>
  </div>;
}

/** Encrypted folders waiting for this phone to be let in: said above the shell until it is. */
function UnlockBanner() {
  const s = useMobileState(backend);
  if (s.keys !== "needs" || !s.locked.length) return null;
  return <div className="p-3"><UnlockCard backend={backend} /></div>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
