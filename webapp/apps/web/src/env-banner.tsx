// 测试环境's strip across the top: staging.app.quiet.md and the next-staging preview are another
// account system than app.quiet.md (their own folders, keys and recovery codes), easy to take for the
// real site. The site says which it is (`GET /auth/environment`, cloud/web: its ENVIRONMENT); only
// `staging` and `dev` show it, so app.quiet.md (prod), a dev server without the route, or an error never do.
import { useEffect, useState } from "react";
import { t } from "@quiet/ui/i18n";

const PROD = "https://app.quiet.md";

export function useTestEnvironment(): boolean {
  const [test, setTest] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/auth/environment", { cache: "no-store" })
      .then((r) => (r.ok && r.headers.get("Content-Type")?.includes("json") ? r.json() : null))
      .then((j: { environment?: string } | null) => { if (live && (j?.environment === "staging" || j?.environment === "dev")) setTest(true); }, () => {});
    return () => { live = false; };
  }, []);
  return test;
}

export function EnvBanner() {
  return (
    <div role="status" data-testid="env-banner" className="flex h-8 shrink-0 items-center justify-center gap-2 bg-warning-soft px-3 text-sm text-foreground select-none">
      <span className="truncate font-medium">{t("测试环境 · 数据与 app.quiet.md 分开", "Test environment · its data is separate from app.quiet.md")}</span>
      <a href={PROD} className="shrink-0 underline underline-offset-4 hover:no-underline">{t("去 app.quiet.md", "Go to app.quiet.md")}</a>
    </div>
  );
}
