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
