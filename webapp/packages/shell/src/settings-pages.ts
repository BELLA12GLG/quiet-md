// 设置's pages, as the sidebar lists them in its place: apart from settings.tsx, which loads when
// 设置 first opens (pane.tsx), not with the app.
import { t } from "@quiet/ui/i18n";
import type { ShellCtx } from "./ctx";
import type { SettingsPage } from "./routes";

export function SETTINGS_PAGES(c: ShellCtx): { id: SettingsPage | "trash"; icon: string; title(): string }[] {
  return [
    { id: "general", icon: "view-settings", title: () => t("通用", "General") },
    { id: "appearance", icon: "palette", title: () => t("外观", "Appearance") },
    { id: "editing", icon: "pen-line", title: () => t("编辑", "Editing") },
    // settings.rs NAV: Agent after 编辑 (hidden only in the phone app, not on the web)
    { id: "agents", icon: "code", title: () => t("Agent", "Agent") },
    { id: "shortcuts", icon: "keyboard", title: () => t("快捷键", "Shortcuts") },
    { id: "sync", icon: "cloud", title: () => t("同步", "Sync") },
    // settings.rs NAV: 网络与隐私 after 同步 (the web client: only what goes over the network on its own)
    { id: "privacy", icon: "lock", title: () => t("网络与隐私", "Network & Privacy") },
    ...(c.backend.listTrash ? [{ id: "trash" as const, icon: "bin", title: () => t("回收站", "Trash") }] : []),
    { id: "changelog", icon: "list-ordered", title: () => t("更新日志", "Changelog") },
    { id: "about", icon: "info", title: () => t("关于", "About") },
  ];
}
