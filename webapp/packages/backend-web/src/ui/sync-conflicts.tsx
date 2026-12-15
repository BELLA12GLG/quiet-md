// 待确认的改动 (cloud-sync.md §0.1, §6.5; the desktop's page.rs `conflicts`): where two devices changed the
// same part, the page kept this browser's and the other side's waits here, per folder: 打开 to see both where
// they differ, or a pick — 保留这台设备的 / 用 <设备> 的 / 都保留 (the other way round, 知道了 / 恢复我的 /
// 都保留; the file gone, 用 <设备> 的恢复 / 不用了). A pick changes the file and the record goes; sync takes it up.
import { Button, Item, StatusDot } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import type { ConflictPending, WebBackend, WebState } from "../backend";
import { ago } from "./hooks";
import { displayName } from "./ask";
import { Group, type OpenPath } from "./sync-settings";

/** Who changed it, as the interface names them (conflict.rs `outside_name`). */
export function outsideName(who: string) { return who === "另一个程序" || who === "其他程序" ? t("另一个程序", "another app") : who || t("另一台设备", "another device"); }

export function ConflictsPage({ backend, s, onOpen }: { backend: WebBackend; s: WebState; onOpen?: OpenPath }) {
  const any = s.conflicts.some((f) => f.pending.length);
  return (
    <div className="flex flex-col gap-6" data-testid="sync-conflicts">
      <p className="text-sm text-muted-foreground">{t("两台设备改了同一段时，Quiet 先留这台设备的，另一台的版本记在这里，等你决定。打开文档能在冲突的地方看到两边，再选。", "When two devices change the same part, Quiet keeps this device’s and keeps the other one’s here for you to decide. Open the document to see both side by side where they differ, then choose.")}</p>
      {s.conflicts.filter((f) => f.pending.length).map((f) => (
        <Group key={f.key} title={f.name} testid="sync-conflicts-folder">{f.pending.map((p) => <Row key={p.record} backend={backend} p={p} root={f.root} onOpen={onOpen} />)}</Group>
      ))}
      {!any && <Group testid="sync-conflicts-none"><Item title={t("没有待确认的改动", "Nothing to review")} /></Group>}
    </div>
  );
}

function Row({ backend, p, root, onOpen }: { backend: WebBackend; p: ConflictPending; root: string; onOpen?: OpenPath }) {
  const rel = p.path.startsWith(root + "/") ? p.path.slice(root.length + 1) : p.path;
  const title = displayName(rel);
  const dir = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")).replaceAll("/", " / ") : null;
  const device = outsideName(p.device);
  const who = p.outside ? t("{} 改的", "Changed by {}", [device]) : t("在 {} 上改的", "Changed on {}", [device]);
  const desc = [dir, who, p.places > 1 ? t("{n} 处", "{n|one:# place|other:# places}", { n: p.places }) : null, ago(p.time)].filter(Boolean).join(" · ");
  const b = (n: string, label: string, run: () => unknown, outline = false) => <Button key={n} variant={outline ? "outline" : "ghost"} size="sm" data-testid={`conflict-${n}`} onClick={() => void run()}>{label}</Button>;
  const settle = (k: "mine" | "theirs" | "both") => () => backend.settle(p.record, k);
  const open = onOpen && b("open", t("打开", "Open"), () => onOpen(p.path), true);
  const buttons = p.gone ? [b("theirs", t("用 {} 的恢复", "Restore {}’s", [device]), settle("theirs"), true), b("mine", t("不用了", "Let it go"), settle("mine"))]
    : p.reverse ? [open, b("mine", t("知道了", "Got it"), settle("mine")), b("theirs", t("恢复我的", "Restore mine"), settle("theirs")), b("both", t("都保留", "Keep both"), settle("both"))]
    : [open, b("mine", p.outside ? t("保留我的", "Keep mine") : t("保留这台设备的", "Keep this device’s"), settle("mine")), b("theirs", t("用 {} 的", "Use {}’s", [device]), settle("theirs")), b("both", t("都保留", "Keep both"), settle("both"))];
  return (
    <div className="flex flex-col gap-2 px-4 py-3.5" data-testid="conflict-row" data-path={p.path}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-sm">{title}</span>
        <span className="truncate text-xs text-muted-foreground">{desc}</span>
        {p.gone && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><StatusDot />{t("这个文件已经删除或移走了", "This file was deleted or moved away")}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">{buttons}</div>
    </div>
  );
}
