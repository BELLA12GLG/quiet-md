// The confirmations 设置 › 同步 asks before what can't be undone or changes much (the desktop's
// `space::Ask`, src/cloud/ui/space.rs): a title, what happens, and the one button (red when it deletes).
import { useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";

export interface Ask { title: string; text: string; button: string; destructive?: boolean; run: () => unknown }

/** One confirmation at a time: `ask(a)` opens it; the returned element goes once in the page. */
export function useAsk(): [(a: Ask) => void, React.ReactNode] {
  const [a, set] = useState<Ask | null>(null);
  const el = (
    <AlertDialog open={!!a} onOpenChange={(o) => { if (!o) set(null); }}>
      {a && <AlertDialogContent data-testid="sync-ask">
        <AlertDialogHeader><AlertDialogTitle>{a.title}</AlertDialogTitle><AlertDialogDescription className="whitespace-pre-line">{a.text}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("取消", "Cancel")}</AlertDialogCancel>
          <AlertDialogAction data-testid="sync-ask-ok" variant={a.destructive ? "destructive" : "primary"} onClick={() => { void a.run(); set(null); }}>{a.button}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>}
    </AlertDialog>
  );
  return [set, el];
}

/** A size exact enough to tell two apart: "812 KB", "4.3 MB", "1.24 GB" (`space::size_exact`). */
export function sizeExact(n: number): string {
  const K = 1024;
  if (n <= 0) return "0 KB";
  if (n < K * K) return `${Math.max(1, Math.round(n / K))} KB`;
  if (n < 100 * K * K) return `${(n / K / K).toFixed(1)} MB`;
  if (n < K * K * K) return `${Math.round(n / K / K)} MB`;
  return `${(n / K / K / K).toFixed(2)} GB`;
}

/** A file as people know it: no folder, no pasted picture's random prefix, no document extension (`space::display_name`). */
export function displayName(path: string): string {
  let name = path.split("/").pop() ?? path;
  const inAssets = path.startsWith(".assets/") || path.includes("/.assets/");
  const dash = name.indexOf("-");
  if (inAssets && dash >= 6 && /^[0-9a-f]+$/i.test(name.slice(0, dash)) && dash < name.length - 1) name = name.slice(dash + 1);
  if (!inAssets && /\.(xml|md|markdown|mdown|mdx|excalidraw|sqlite)$/i.test(name)) name = name.replace(/\.[^.]+$/, "");
  return name;
}
