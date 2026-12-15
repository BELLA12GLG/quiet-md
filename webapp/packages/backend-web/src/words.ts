// The words the backend and its UI both say of time and sync: how long ago, a folder's sync as one line.
import { getLang, t } from "@quiet/ui/i18n";
import type { EngineState } from "./protocol";

export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, (now - ms) / 1000);
  const rtf = new Intl.RelativeTimeFormat(getLang() === "zh" ? "zh-CN" : getLang(), { numeric: "auto" });
  if (s < 60) return rtf.format(0, "minute");
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  return rtf.format(-Math.round(s / 86400), "day");
}

export function stateText(s: EngineState | undefined, fetching: boolean): string {
  if (fetching) return t("正在下载…", "Downloading…");
  if (!s) return t("正在检查…", "Checking…");
  switch (s.state) {
    case "synced": return typeof s.at === "number" && s.at ? t("已同步 · {}", "Up to date · {}", [ago(s.at)]) : t("已同步", "Up to date");
    case "syncing": { const x = s as Extract<EngineState, { state: "syncing" }>; return x.total ? t("正在同步 {} / {}", "Syncing {} of {}", [String(x.done), String(x.total)]) : t("正在同步…", "Syncing…"); }
    case "offline": return t("离线，联网后同步", "Offline; syncs when you’re back online");
    case "paused": return t("已暂停", "Paused");
    case "attention": return t("需要处理", "Needs attention");
    default: return t("未同步", "Not syncing");
  }
}
