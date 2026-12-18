// The panel's view: the web app's own shell (L5, packages/shell/src) over this computer's library through
// the host (PanelBackend), as the narrow layout (the sidebar a drawer) and with its history kept to itself
// (the page is the host's `about:srcdoc` frame, whose address can't change). Around it, what only an agent's
// panel does: show the document the agent named (open_quiet's `path`), hand the page shown to the model as
// its context, and follow the host's light or dark.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Path } from "@quiet/backend";
import type { loadEngine } from "@quiet/core/engine";
type Engine = Awaited<ReturnType<typeof loadEngine>>;
import { Shell, EditorSlot, FileSlot, routeOf, type ShellStore } from "@quiet/shell";
import { Group, Row } from "@quiet/shell/settings";
import { t } from "@quiet/ui/i18n";
import type { PanelBackend } from "./backend";
import type { McpHost } from "./host";

export function Panel({ backend, host, engine, dark }: { backend: PanelBackend; host: McpHost; engine: Engine; dark: boolean }) {
  const [store, setStore] = useState<ShellStore | null>(null);
  const onStore = useCallback((s: ShellStore) => setStore(s), []);

  // A document the agent named (a CLI path or a title, or the panel's own path): once the shell is up.
  const want = useRef<string | null>(backend.boot?.open ?? null);
  const show = useCallback(async () => {
    const w = want.current;
    if (!w || !store) return;
    const hit = await backend.op<{ root: Path; path: Path } | null>("resolve", { path: w }).catch(() => null);
    if (hit && want.current === w) { want.current = null; store.open({ t: "doc", path: hit.path }); }
  }, [backend, store]);
  useEffect(() => { void show(); }, [show]);
  useEffect(() => {
    const named = (p: unknown) => { if (typeof p === "string" && p) { want.current = p; void show(); } };
    const offs = [
      host.listen("ui/notifications/tool-input", (p) => named((p.arguments as { path?: string } | undefined)?.path)),
      host.listen("ui/notifications/tool-result", (p) => named((p.structuredContent as { path?: string } | undefined)?.path)),
    ];
    return () => offs.forEach((f) => f());
  }, [host, show]);

  // The page shown, as the model's context (replaced each time it changes).
  useEffect(() => {
    if (!store) return;
    let last = "";
    const tell = () => {
      const tab = store.tab();
      const r = tab ? routeOf(tab) : null;
      if (!r || r.t !== "doc") return;
      const title = store.entry(r.path)?.title || t("未命名", "Untitled");
      const key = `${r.path}\n${title}`;
      if (key === last) return;
      last = key;
      host.modelContext([{ title, text: `The user has the Quiet document "${title}" open in the panel (${r.path}).` }]);
    };
    tell();
    return store.subscribe(tell);
  }, [store, host]);

  return <div className="h-dvh">
    <Shell backend={backend as never} engine={engine as never} Editor={EditorSlot as never} FileView={FileSlot as never} embedded onStore={onStore} hostLook={dark ? "dark" : "light"}
      syncPanel={<Group><Row title={t("同步", "Sync")} desc={t("面板直接读写这台电脑上的文件夹，同步由 Quiet 桌面应用负责。", "The panel reads and writes this computer's folders; syncing them is the Quiet desktop app's.")} /></Group>} />
  </div>;
}
