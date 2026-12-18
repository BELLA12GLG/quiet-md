// Panes and their tabs (docs/design/tabs-and-splits.md): a binary tree of panes split left / right or
// up / down at a ratio (0.15–0.85, a 1px line dragged, double-click evens it), each pane its tabs and
// the page of the current one. One tab in the whole window: no strip, the window as it always was;
// from the second, each pane has a 36 strip over its page, Chrome's: tabs 80–256, pinned 56 showing
// only the glyph, the current one the page's colour joined to the page by reverse arcs, the others
// flat with a rounded wash on hover, a thin line between, "+" after the last.
import { useRef } from "react";
import { Button, ContextMenu, ContextMenuTrigger, Tip, cn } from "@quiet/ui";
import { t, useT } from "@quiet/ui/i18n";
import { useCtx } from "./ctx";
import { routeOf, useShell, type Layout, type Pane, type Tab } from "./store";
import { Glyph } from "./glyph";
import { MenuRows, type MenuRow } from "./menus";
import { KIND_GLYPH, link } from "./actions";
import { aimAt, pressToCarry, useCarry, type Carry } from "./drag";
import { land } from "./sidebar";
import { FolderPage } from "./folder";
import { DocView } from "./docview";
import { SettingsView } from "./lazy";
import { AssetsPage, CommentsPage, TemplatesPage, TrashPage, StartPage } from "./pages";
import type { Route } from "./routes";

export function PaneTree() {
  const c = useCtx();
  const s = useShell(c.store);
  const first = s.panes()[0]?.id;
  const strips = s.tabCount() > 1;
  return <Node l={s.layout} first={first} strips={strips} />;
}

function Node({ l, first, strips }: { l: Layout; first?: string; strips: boolean }) {
  if (l.t === "pane") return <PaneView pane={l} paneFirst={l.id === first} strip={strips} />;
  return <SplitView l={l} first={first} strips={strips} />;
}

function SplitView({ l, first, strips }: { l: Extract<Layout, { t: "split" }>; first?: string; strips: boolean }) {
  const c = useCtx();
  const box = useRef<HTMLDivElement>(null);
  const row = l.dir === "row";
  const drag = (ev: React.PointerEvent) => {
    ev.preventDefault();
    const r = box.current!.getBoundingClientRect();
    const move = (e: PointerEvent) => c.store.setRatio(l.id, row ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height);
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); document.body.style.cursor = ""; };
    document.body.style.cursor = row ? "col-resize" : "row-resize";
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  return (
    <div ref={box} className={cn("flex min-h-0 min-w-0 flex-1", row ? "flex-row" : "flex-col")}>
      <div className="flex min-h-0 min-w-0" style={{ flex: `${l.ratio} 1 0` }}><Node l={l.a} first={first} strips={strips} /></div>
      <div className={cn("relative z-10 flex-none bg-[var(--q-line-sheet)]", row ? "w-px" : "h-px")} data-testid="split-divider">
        <div className={cn("absolute", row ? "inset-y-0 -left-[3px] w-[7px] cursor-col-resize" : "inset-x-0 -top-[3px] h-[7px] cursor-row-resize")} onPointerDown={drag} onDoubleClick={() => c.store.setRatio(l.id, 0.5)} />
      </div>
      <div className="flex min-h-0 min-w-0" style={{ flex: `${1 - l.ratio} 1 0` }}><Node l={l.b} first={first} strips={strips} /></div>
    </div>
  );
}

export function routeLabel(c: ReturnType<typeof useCtx>, r: Route): { title: string; glyph: string; emoji: string | null } {
  switch (r.t) {
    case "folder": case "doc": {
      const e = c.store.entry(r.path);
      const root = c.store.root(r.path);
      if (!e) return { title: root?.path === r.path ? root.name : t("未命名", "Untitled"), glyph: "folder", emoji: null };
      return { title: e.title || t("未命名", "Untitled"), glyph: e.kind === "folder" && !e.note ? "folder" : KIND_GLYPH[e.kind], emoji: e.kind === "folder" && !e.note ? null : e.icon };
    }
    case "settings": return { title: t("设置", "Settings"), glyph: "settings-gear", emoji: null };
    case "trash": return { title: t("回收站", "Trash"), glyph: "bin", emoji: null };
    case "comments": return { title: t("评论", "Comments"), glyph: "comment", emoji: null };
    case "assets": return { title: t("资源", "Assets"), glyph: "image", emoji: null };
    case "templates": return { title: t("模板", "Templates"), glyph: "template", emoji: null };
    case "start": return { title: "Quiet", glyph: "folder", emoji: null };
  }
}

function PaneView({ pane, paneFirst, strip }: { pane: Pane; paneFirst: boolean; strip: boolean }) {
  useT();
  const c = useCtx();
  const s = c.store;
  const tab = s.tab(pane);
  const r = tab ? routeOf(tab) : null;
  const carry = useCarry();
  const zone = carry?.drop?.t === "pane" && carry.drop.pane === pane.id ? carry.drop.zone : null;
  const many = s.panes().length > 1;
  return (
    <div className={cn("relative flex min-h-0 min-w-[320px] flex-1 flex-col", many && s.activePane !== pane.id && "q-pane-idle")} data-pane={pane.id} data-testid="pane"
      onPointerDownCapture={() => s.focusPane(pane.id)}>
      {strip && <TabStrip pane={pane} />}
      <div className="relative min-h-0 flex-1" key={tab?.id}>
        {r && <RouteView r={r} paneFirst={paneFirst && !strip} paneId={pane.id} />}
      </div>
      {zone && <div className={cn("pointer-events-none absolute z-30 rounded-[10px] bg-[color-mix(in_srgb,var(--q-sidebar-selected)_70%,transparent)] transition-all",
        { left: "inset-y-2 left-2 w-[calc(50%-12px)]", right: "inset-y-2 right-2 w-[calc(50%-12px)]", up: "inset-x-2 top-2 h-[calc(50%-12px)]", down: "inset-x-2 bottom-2 h-[calc(50%-12px)]", center: "inset-2" }[zone])} data-testid="drop-zone" />}
    </div>
  );
}

function RouteView({ r, paneFirst, paneId }: { r: Route; paneFirst: boolean; paneId: string }) {
  switch (r.t) {
    case "folder": return <FolderPage path={r.path} paneFirst={paneFirst} />;
    case "doc": return <DocView path={r.path} block={r.block} hit={r.hit} paneFirst={paneFirst} paneId={paneId} />;
    case "settings": return <SettingsView page={r.page} paneFirst={paneFirst} />;
    case "trash": return <TrashPage root={r.root} paneFirst={paneFirst} />;
    case "comments": return <CommentsPage root={r.root} paneFirst={paneFirst} />;
    case "assets": return <AssetsPage root={r.root} paneFirst={paneFirst} />;
    case "templates": return <TemplatesPage paneFirst={paneFirst} />;
    case "start": return <StartPage paneFirst={paneFirst} />;
  }
}

// ---- the strip

function TabStrip({ pane }: { pane: Pane }) {
  const c = useCtx();
  const s = useShell(c.store);
  const carry = useCarry();
  const at = carry?.drop?.t === "tab" && carry.drop.pane === pane.id ? carry.drop.index : -1;
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <div className="flex h-9 flex-none items-end bg-[var(--q-window-opaque)] pr-2 pl-1" data-testid="tab-strip">
      <div ref={scroller} className="q-tabs flex min-w-0 items-end overflow-x-auto overflow-y-hidden" data-tab-strip={pane.id}
        onWheel={(e) => { if (scroller.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) scroller.current.scrollLeft += e.deltaY; }}>
        {pane.tabs.map((tb, i) => <TabView key={tb.id} pane={pane} tab={tb} active={tb.id === pane.active} next={pane.tabs[i + 1]?.id === pane.active} drop={at === i} />)}
        {at === pane.tabs.length && <span className="mb-2.5 h-4 w-0.5 flex-none rounded bg-[var(--q-text)]" />}
      </div>
      <Tip label={t("新标签页", "New Tab")} shortcut="⌥ T"><Button variant="ghost" size="icon-tool" className="mb-1 ml-1.5 flex-none" aria-label={t("新标签页", "New Tab")} data-testid="new-tab" onClick={() => s.newTab(pane.id)}><Glyph name="plus" size={16} /></Button></Tip>
    </div>
  );
}

function TabView({ pane, tab, active, next, drop }: { pane: Pane; tab: Tab; active: boolean; next: boolean; drop: boolean }) {
  const c = useCtx();
  const s = c.store;
  const r = routeOf(tab);
  const { title, glyph, emoji } = routeLabel(c, r);
  // tabs.rs render_tab_menu: 关闭, 关闭其他 / 关闭右侧 (greyed with nothing to close), 固定, 向右 / 向下分屏
  // (no 在新窗口中打开 on the web); then the web's own 复制链接, as the doc menu's
  const i = pane.tabs.findIndex((x) => x.id === tab.id);
  const others = pane.tabs.some((x, j) => j !== i && !x.pinned), right = pane.tabs.some((x, j) => j > i && !x.pinned);
  const menu: MenuRow[] = [
    { label: t("关闭", "Close"), shortcut: "⌥W", run: () => s.closeTab(tab.id, pane.id) },
    { label: t("关闭其他标签页", "Close Other Tabs"), disabled: !others, run: () => s.closeOthers(tab.id, pane.id) },
    { label: t("关闭右侧标签页", "Close Tabs to the Right"), disabled: !right, run: () => s.closeRight(tab.id, pane.id) },
    "sep",
    { label: tab.pinned ? t("取消固定", "Unpin") : t("固定", "Pin"), icon: tab.pinned ? "pin-off" : "pin", run: () => s.pinTab(tab.id, !tab.pinned, pane.id) },
    "sep",
    { label: t("向右分屏", "Split Right"), run: () => s.split("right", undefined, pane.id, tab.id) },
    { label: t("向下分屏", "Split Down"), run: () => s.split("down", undefined, pane.id, tab.id) },
    "sep",
    { label: t("复制链接", "Copy Link"), icon: "link", run: () => void navigator.clipboard.writeText(link(c, r)) },
  ];
  const press = (ev: React.PointerEvent) => {
    if ((ev.target as HTMLElement).closest("[data-tab-close]")) return;
    pressToCarry(ev, () => ({ paths: r.t === "doc" || r.t === "folder" ? [r.path] : [], label: title, icon: glyph, tab: tab.id }), (x, y) => aimAt(x, y, []), (cr) => void landTab(c, cr, pane.id));
  };
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div data-tab-id={tab.id} data-testid="tab" data-active={active || undefined} role="tab" aria-selected={active} title={title}
          onPointerDown={press} onClick={() => s.activate(pane.id, tab.id)} onAuxClick={(e) => e.button === 1 && !tab.pinned && s.closeTab(tab.id, pane.id)}
          className={cn("group relative flex h-9 flex-none cursor-default items-center px-[7px]", tab.pinned ? "w-[56px]" : "w-[256px] min-w-[80px] shrink")} />}>
          {drop && <span className="absolute top-2.5 -left-px h-4 w-0.5 rounded bg-[var(--q-text)]" />}
          <div className={cn("q-tab relative flex h-full min-w-0 flex-1 items-center gap-2 px-3 pt-0.5", active ? "q-tab-on" : "q-tab-off", (active || next) && "q-tab-noline")}>
            <span className="flex size-4 flex-none items-center justify-center">{emoji ? <span className="text-[14px] leading-none">{emoji}</span> : <Glyph name={glyph} size={16} className="text-[var(--q-icon)]" />}</span>
            {!tab.pinned && <span className={cn("min-w-0 flex-1 truncate text-[12px]", active ? "text-[var(--q-text)]" : "text-[var(--q-text-caption)]")}>{title}</span>}
            {!tab.pinned && <button data-tab-close aria-label={t("关闭", "Close")} onClick={(e) => { e.stopPropagation(); s.closeTab(tab.id, pane.id); }}
              className={cn("flex size-5 flex-none items-center justify-center rounded-full hover:bg-[var(--q-sidebar-hover)]", !active && "opacity-0 group-hover:opacity-100")}><Glyph name="x" size={12} /></button>}
          </div>
        </ContextMenuTrigger>
      <MenuRows kind="context" rows={menu} />
    </ContextMenu>
  );
}

/** A tab let go: on a strip it moves there, on a pane's edge that side splits, in a pane's middle it moves in; on a sidebar folder nothing. */
async function landTab(c: ReturnType<typeof useCtx>, cr: Carry, from: string) {
  const d = cr.drop, s = c.store;
  if (!d || !cr.tab) return;
  if (d.t === "tab") { s.moveTab(cr.tab, d.pane, d.index); return; }
  if (d.t === "pane") {
    if (d.zone === "center") { if (d.pane !== from) s.moveTab(cr.tab, d.pane, s.pane(d.pane).tabs.length); return; }
    s.split(d.zone, undefined, d.pane, cr.tab);
    return;
  }
  if (d.t === "row" && cr.paths.length) await land(c, cr);
}

