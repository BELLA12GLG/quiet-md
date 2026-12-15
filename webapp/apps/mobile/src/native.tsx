// What comes from the system to the page (L9): `quietmd://` links, the home screen's shortcuts and
// what was shared to Quiet (platform.rs `arrived`, kept until the page listens), the status bar
// following the page's light or dark, and Android's Back.
import { useEffect } from "react";
import type { Inbox, MobileBackend } from "./backend";

export function useNative(backend: MobileBackend) {
  useEffect(() => backend.onInbox((m: Inbox) => {
    window.dispatchEvent(new CustomEvent("quiet:inbox", { detail: m }));
  }), [backend]);
}

type Insets = { top: number; right: number; bottom: number; left: number };
/** Android's WebView has no env(safe-area-inset-*) edge to edge: the activity gives the bars'
 *  insets (MainActivity.safeArea), at start and whenever they change; they override the CSS vars
 *  styles.css takes from env() (which iOS fills itself). */
export function installSafeArea(invoke: (cmd: string) => Promise<unknown>) {
  const put = (i: Partial<Insets> | null) => {
    if (!i) return;
    const s = document.documentElement.style;
    for (const k of ["top", "right", "bottom", "left"] as const) if (typeof i[k] === "number") s.setProperty(`--safe-${k}`, `${i[k]}px`);
  };
  (window as unknown as { __quietSafeArea: typeof put }).__quietSafeArea = put;
  // the first layout's insets may come after the page starts: asked again a little later and on resize
  const ask = () => void invoke("safe_area").then((i) => put(i as Insets | null), () => {});
  ask(); for (const ms of [300, 1000, 3000]) setTimeout(ask, ms);
  addEventListener("resize", ask);
}
