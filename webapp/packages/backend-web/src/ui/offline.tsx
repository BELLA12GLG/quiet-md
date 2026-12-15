// The shell's word on sync: a small status for the sidebar's footer (`SyncBadge`) and the notice
// along the top when offline or locked (`OfflineNotice`). Offline, edits stay in this browser
// (OPFS) and go up when the network is back; nothing to do.
import { Notice, Spinner } from "@quiet/ui";
import { CloudIcon, CloudSlashIcon, CloudDownloadIcon, LockIcon } from "@quiet/ui/icons";
import { t } from "@quiet/ui/i18n";
import type { SyncState } from "@quiet/backend";
import type { WebBackend } from "../backend";
import { useSyncState } from "./hooks";

export function syncText(s: SyncState): string {
  switch (s.status) {
    case "offline": return t("离线：改动保存在这个浏览器里", "Offline: edits are kept in this browser");
    case "syncing": return s.message ? t("正在同步 {}", "Syncing {}", [s.message]) : t("正在同步…", "Syncing…");
    case "locked": return t("等待另一台设备允许", "Waiting for another device to allow");
    case "error": return t("同步需要处理", "Sync needs attention");
    default: return s.signedIn ? t("已同步", "Up to date") : t("只在这个浏览器里", "Only in this browser");
  }
}

export function SyncBadge({ backend }: { backend: WebBackend }) {
  const s = useSyncState(backend);
  const Icon = s.status === "offline" ? CloudSlashIcon : s.status === "locked" ? LockIcon : s.status === "syncing" ? CloudDownloadIcon : CloudIcon;
  return (
    <span data-testid="sync-badge" data-status={s.status} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      {s.status === "syncing" ? <Spinner size={14} /> : <Icon className="size-3.5" />}{syncText(s)}
    </span>
  );
}

export function OfflineNotice({ backend }: { backend: WebBackend }) {
  const s = useSyncState(backend);
  if (s.status !== "offline") return null;
  return (
    <Notice data-testid="offline-notice" title={<span className="flex items-center gap-2"><CloudSlashIcon className="size-4" />{t("已离线", "You’re offline")}</span>}>
      {t("可以照常编辑，改动先保存在这个浏览器里，联网后自动同步。", "Keep editing: changes are kept in this browser and sync on their own when you’re back online.")}
    </Notice>
  );
}
