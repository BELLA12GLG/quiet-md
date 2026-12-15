import { useEffect, useState } from "react";
import { getLang } from "@quiet/ui/i18n";
import type { SyncState } from "@quiet/backend";
import type { WebBackend, WebState } from "../backend";

/** What the backend says of the account, the folders and E2EE, kept current. */
export function useWebState(b: WebBackend): WebState {
  const [s, set] = useState(b.state);
  useEffect(() => b.onState(set), [b]);
  return s;
}
export function useSyncState(b: WebBackend): SyncState {
  const [s, set] = useState(() => b.sync());
  useEffect(() => b.onSync(set), [b]);
  return s;
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}
export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, (now - ms) / 1000);
  const rtf = new Intl.RelativeTimeFormat(getLang() === "zh" ? "zh-CN" : getLang(), { numeric: "auto" });
  if (s < 60) return rtf.format(0, "minute");
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  return rtf.format(-Math.round(s / 86400), "day");
}
