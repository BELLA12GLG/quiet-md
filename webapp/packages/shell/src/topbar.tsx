// A page's one-row header (app.rs `top_bar`, folder_header.rs): 48 high, the path from the
// top-level folder (its middle folded into "…" when long; on a phone only the title, after the
// drawer's button), then the actions as 32px ghost icons 2 apart: 新建, 显示 (folder pages), 搜索, "…".
import { Button, DropdownMenu, DropdownMenuTrigger, Tip, cn } from "@quiet/ui";
import { t } from "@quiet/ui/i18n";
import { Glyph } from "./glyph";
import { useCtx } from "./ctx";
import type { MenuRow } from "./menus";
import { MenuRows } from "./menus";
import { routeFor } from "./actions";
import { rootOf, type Route } from "./routes";

export interface Crumb { label: string; icon?: string | null; route?: Route }

export function crumbsFor(c: ReturnType<typeof useCtx>, path: string, self = true): Crumb[] {
  const s = c.store;
  const root = s.root(path);
  const out: Crumb[] = [{ label: root?.name ?? "", route: root ? { t: "folder", path: root.path } : undefined }];
  for (const a of s.ancestors(path)) out.push({ label: a.title || t("未命名", "Untitled"), icon: a.kind === "folder" && !a.note ? null : a.icon, route: routeFor(a) });
  const e = s.entry(path);
  if (self && e && path !== rootOf(path)) out.push({ label: e.title || t("未命名", "Untitled"), icon: e.icon });
  return out;
}

/** `heading`: a page of its own (回收站, 评论…), its name as the page's title (trash.rs `page_header`). */
/** `back`: a phone's page pushed from a list (设置's, settings.rs): 返回 where the drawer's button would be. */
export function TopBar({ crumbs, actions, paneFirst, heading, back }: { crumbs: Crumb[]; actions: React.ReactNode; paneFirst: boolean; heading?: boolean; back?: () => void }) {
  const c = useCtx();
  const sidebarHidden = !c.store.prefs.sidebarOpen || c.ui.narrow;
  const lead = paneFirst && sidebarHidden;
  const shown = c.ui.narrow ? crumbs.slice(-1) : crumbs.length > 4 ? [crumbs[0]!, { label: "…", fold: crumbs.slice(1, -2) } as Crumb & { fold?: Crumb[] }, ...crumbs.slice(-2)] : crumbs;
  return (
    <header className="flex h-12 flex-none items-center pr-2" style={{ paddingLeft: lead ? 12 : 18 }} data-testid="top-bar">
      {lead && back && c.ui.narrow && <>
        <Button variant="ghost" size="icon-sm" aria-label={t("返回", "Back")} data-testid="settings-back" onClick={back}><Glyph name="arrow-left" size={18} /></Button>
        <span className="w-1.5 flex-none" />
      </>}
      {lead && !(back && c.ui.narrow) && <>
        <Tip label={t("展开侧栏", "Show sidebar")} shortcut="⌘ ⌥ B"><Button variant="ghost" size="icon-sm" aria-label={t("展开侧栏", "Show sidebar")} data-testid="open-sidebar"
          onClick={() => c.ui.narrow ? c.ui.drawer(true) : c.store.setPrefs((p) => { p.sidebarOpen = true; })}><Glyph name={c.ui.narrow ? "menu" : "sidebar"} size={18} /></Button></Tip>
        <span className="w-1.5 flex-none" />
      </>}
      <nav className={cn("flex min-w-0 flex-1 items-center", heading ? "text-[18px] leading-6 font-semibold" : "text-[14px] leading-5")} aria-label={t("路径", "Path")}>
        {shown.map((cr, i) => {
          const last = i === shown.length - 1;
          const fold = (cr as Crumb & { fold?: Crumb[] }).fold;
          const body = <span className={cn("flex min-w-0 items-center rounded", !last && "px-1", last ? "text-[var(--q-text)]" : "text-[var(--q-text-caption)]", cr.route && !last && "cursor-pointer hover:text-[var(--q-text)]", i > 0 && !last && "max-w-[200px]")}>
            {cr.icon && <span className="mr-1 flex size-5 flex-none items-center justify-center text-[16px]">{cr.icon}</span>}
            <span className="truncate">{cr.label}</span>
          </span>;
          return <span key={i} className={cn("flex min-w-0 items-center", last ? "shrink" : "flex-none")}>
            {fold ? <DropdownMenu><DropdownMenuTrigger render={<button className="rounded px-1 text-[var(--q-text-caption)] hover:text-[var(--q-text)]" />}>…</DropdownMenuTrigger>
              <MenuRows kind="dropdown" rows={fold.map((f): MenuRow => ({ label: f.label, run: () => f.route && c.store.open(f.route) }))} /></DropdownMenu>
              : cr.route && !last ? <button className="min-w-0" onClick={(e) => c.store.open(cr.route!, { newTab: e.metaKey || e.ctrlKey })}>{body}</button> : body}
            {!last && <Glyph name="chevron-right" size={12} className="mx-[3px] flex-none text-[var(--q-text-caption)]" />}
          </span>;
        })}
      </nav>
      <div className="flex flex-none items-center gap-0.5">{actions}</div>
    </header>
  );
}

export function Act({ icon, label, shortcut, onClick, testid, selected }: { icon: string; label: string; shortcut?: string; onClick?: () => void; testid?: string; selected?: boolean }) {
  return <Tip label={label} shortcut={shortcut}><Button variant="ghost" size="icon-sm" aria-label={label} data-testid={testid} onClick={onClick} selected={selected}><Glyph name={icon} size={18} /></Button></Tip>;
}

export function ActMenu({ icon, label, rows, testid, width = "sm" }: { icon: string; label: string; rows: MenuRow[]; testid?: string; width?: "sm" | "md" | "lg" }) {
  return (
    <DropdownMenu>
      <Tip label={label}><DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} data-testid={testid} className="data-popup-open:bg-ghost-on" />}><Glyph name={icon} size={18} /></DropdownMenuTrigger></Tip>
      <MenuRows kind="dropdown" rows={rows} align="end" width={width} />
    </DropdownMenu>
  );
}
