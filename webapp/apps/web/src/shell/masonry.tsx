// 瀑布流, a folder page's fourth view beside 宫格, 列表 and 表格 (src/masonry/mod.rs): the folder's pictures,
// each at its column's width and its own shape (masonry-layout.ts), less those a document shows (its own,
// not the folder's: the library's `pictures`). Its subfolders and pages sit apart above, in one row of
// tiles scrolled sideways; 显示子文件夹里的图片 lays the pictures under the subfolders out too. Only the cards
// in and near the scrolled view are built, so a folder of thousands scrolls like a short one; a picture
// comes in by fading from its card's colour, and under the pointer leans in (grows 4% inside its card).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Slider, Switch, cn } from "@quiet/ui";
import { PictureViewer, type ViewerPicture } from "@quiet/blocks";
import { t, useT } from "@quiet/ui/i18n";
import type { Path, Picture } from "@quiet/backend";
import { useCtx } from "./ctx";
import { useShell } from "./store";
import { rootOf } from "./routes";
import { Glyph } from "./glyph";
import type { ShellEntry } from "./backend";
import { layout, lookColumn, lookGap, lookSize, lookSpacing, type MasonryLook } from "./masonry-layout";

/** The page's sides and top, as the 宫格's (SIDE, TOP). */
const SIDE = 24, TOP = 16;
/** A subfolder above a 瀑布流: the 宫格's folder card at this size (its 5:6), with room above it for its
 *  papers to rise into and below it for its shadow (TILE, TILE_ROOM, TILE_SHADOW). */
const TILE: [number, number] = [164, 196], TILE_ROOM = 14, TILE_SHADOW = 30;
/** Built beyond the view above and below, by viewport heights (AHEAD). */
const AHEAD = 0.75;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const isSub = (e: ShellEntry) => e.kind === "folder" && !e.note;

/** A folder's pictures from the library (`Library.pictures`), read again as the library changes. */
function usePictures(path: Path, deep: boolean): Picture[] | null {
  const c = useCtx();
  const s = useShell(c.store);
  const rev = s.snapshot();
  const [pics, setPics] = useState<Picture[] | null>(null);
  useEffect(() => {
    let live = true;
    const read = c.backend.pictures;
    if (!read) { setPics([]); return; }
    read.call(c.backend, path, deep).then((p) => { if (live) setPics(p); }, () => { if (live) setPics([]); });
    return () => { live = false; };
  }, [c.backend, path, deep, rev]);
  return pics;
}

/** The pictures in the page's order (masonry_cards): 手动排序 and 标题 by name, the times by theirs. */
function ordered(pics: Picture[], sort: string, desc: boolean): Picture[] {
  const list = [...pics];
  if (sort === "manual") return list.sort((a, b) => collator.compare(a.name, b.name));
  const dir = desc ? -1 : 1;
  if (sort === "title" || sort === "kind") return list.sort((a, b) => dir * collator.compare(a.name, b.name));
  const time = (p: Picture) => sort === "created" ? p.created : p.modified;
  return list.sort((a, b) => dir * (time(a) - time(b)) || collator.compare(a.name, b.name));
}

/** `empty`: what the page shows with neither pictures nor pages (the folder's own empty state). */
export function Masonry({ path, items, Tile, empty }: { path: Path; items: ShellEntry[]; Tile: (p: { e: ShellEntry; w: number; h: number }) => React.ReactNode; empty: React.ReactNode }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const look: MasonryLook | undefined = s.folderPrefs(path).masonry;
  const raw = usePictures(path, !!look?.deep);
  const order = s.orderOf(path);
  const pics = useMemo(() => raw ? ordered(raw, order.sort, order.desc) : null, [raw, order.sort, order.desc]);
  const subs = useMemo(() => [...items.filter(isSub), ...items.filter((e) => !isSub(e))], [items]);
  const scroller = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [view, setViewport] = useState<[number, number]>([0, 0]);
  const [open, setOpen] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current; if (!el) return;
    const measure = () => { setW(el.clientWidth - 2 * SIDE); setViewport([el.scrollTop - (area.current?.offsetTop ?? 0), el.clientHeight]); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener("scroll", measure); };
  }, [pics === null]);
  const gap = lookSpacing(look);
  const lay = useMemo(() => pics && w > 0 ? layout(pics.map((p) => p.w > 0 && p.h > 0 ? p.w / p.h : 1), w, lookColumn(look), gap) : null, [pics, w, look?.size, gap]);
  if (!pics) return <div className="flex-1" data-testid="masonry" data-loading="1" />;
  if (!pics.length && !subs.length) return <>{empty}</>;
  const root = rootOf(path);
  const [top, vh] = view;
  const lo = top - vh * AHEAD, hi = top + vh * (1 + AHEAD);
  return (
    <div ref={scroller} className="q-scroll relative min-h-0 flex-1 overflow-y-auto" data-testid="masonry" data-cols={lay ? Math.round((lay.width + gap) / (lay.colW + gap)) : 0}>
      <div className="flex flex-col pb-12" style={{ paddingLeft: SIDE, paddingRight: SIDE, paddingTop: TOP }}>
        {subs.length > 0 && <Strip subs={subs} gap={gap} Tile={Tile} />}
        <div ref={area} className="relative flex-none" style={{ width: lay?.width ?? 0, height: lay?.height ?? 0 }} data-testid="masonry-area">
          {lay && pics.map((p, i) => {
            const [x, y, cw, ch] = lay.rects[i]!;
            if (y + ch < lo || y > hi) return null;
            return <Card key={p.path} root={root} pic={p} rect={[x, y, cw, ch]} onOpen={() => setOpen(i)} />;
          })}
        </div>
        {/* no pictures here: the row above holds all there is */}
        {!pics.length && <div className="flex flex-col items-center text-center" style={{ paddingTop: subs.length ? 56 : 120 }} data-testid="masonry-empty">
          <Glyph name="image" size={48} className="text-[var(--q-icon-muted)]" />
          <div className="mt-4 text-[13px] leading-5 text-[var(--q-text-caption)]">{t("这个文件夹里没有图片", "No pictures in this folder")}</div>
          <div className="text-xs leading-[18px] text-muted-foreground">{t("图片瀑布流只排列图片", "Masonry shows pictures only")}</div>
        </div>}
      </div>
      {open !== null && <Viewer root={root} pics={pics} start={open} onClose={() => setOpen(null)} area={area} />}
    </div>
  );
}

/** The subfolders, then the pages, above a 瀑布流 (subfolder_strip): one row however many there are,
 *  scrolled sideways, fading out at an edge with more beyond it. */
function Strip({ subs, gap, Tile }: { subs: ShellEntry[]; gap: number; Tile: (p: { e: ShellEntry; w: number; h: number }) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState<[boolean, boolean]>([false, false]);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const f = () => setEdge([el.scrollLeft > 1, el.scrollWidth - el.clientWidth - el.scrollLeft > 1]);
    f(); el.addEventListener("scroll", f, { passive: true });
    const ro = new ResizeObserver(f); ro.observe(el);
    return () => { el.removeEventListener("scroll", f); ro.disconnect(); };
  }, [subs.length]);
  const fade = "pointer-events-none absolute top-0 bottom-0 z-[1] from-[var(--q-bg-body)] from-30% to-transparent";
  return (
    <div className="relative flex-none" style={{ marginLeft: -SIDE, marginRight: -SIDE, marginTop: -Math.min(TILE_ROOM, TOP), paddingBottom: Math.max(gap, 12) + 4, marginBottom: 6 - TILE_SHADOW }}>
      <div ref={ref} className="overflow-x-auto overflow-y-hidden [scrollbar-width:none]" data-testid="masonry-subs">
        <div className="flex w-max gap-4" style={{ paddingLeft: SIDE, paddingRight: SIDE, paddingTop: TILE_ROOM, paddingBottom: TILE_SHADOW }}>
          {subs.map((e) => <div key={e.path} className="flex-none" style={{ width: TILE[0], height: TILE[1] }}><Tile e={e} w={TILE[0]} h={TILE[1]} /></div>)}
        </div>
      </div>
      {edge[0] && <div className={cn(fade, "left-0 bg-gradient-to-r")} style={{ width: SIDE + 24 }} />}
      {edge[1] && <div className={cn(fade, "right-0 bg-gradient-to-l")} style={{ width: SIDE + 24 }} />}
    </div>
  );
}

/** A picture's address, asked of the backend once it is near the view. */
function usePictureUrl(root: Path, pic: Picture): string | null {
  const c = useCtx();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    c.backend.assetUrl(root, `${root}/${pic.path}`).then((u) => { if (live) setUrl(u); }, () => {});
    return () => { live = false; };
  }, [c.backend, root, pic.path, pic.modified]);
  return url;
}

function Card({ root, pic, rect, onOpen }: { root: Path; pic: Picture; rect: [number, number, number, number]; onOpen(): void }) {
  const url = usePictureUrl(root, pic);
  const [shown, setShown] = useState(false);
  const [x, y, w, h] = rect;
  return (
    <button type="button" className="group absolute cursor-zoom-in overflow-hidden rounded-sm bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ left: x, top: y, width: w, height: h, transition: "left .28s cubic-bezier(.2,.8,.2,1), top .28s cubic-bezier(.2,.8,.2,1), width .28s cubic-bezier(.2,.8,.2,1), height .28s cubic-bezier(.2,.8,.2,1)" }}
      onClick={onOpen} aria-label={pic.name} data-testid="masonry-card" data-name={pic.name} data-path={pic.path}>
      {url && <img src={url} alt="" draggable={false} decoding="async" onLoad={() => setShown(true)}
        className={cn("size-full object-cover transition-[opacity,transform] duration-300 ease-out group-hover:scale-[1.04] group-hover:duration-300", shown ? "opacity-100" : "opacity-0")} />}
    </button>
  );
}

/** Room kept around a fitted picture: the sides, and above and below for the name and controls (viewer.rs). */
const MARGIN = { x: 48, top: 64, bottom: 92 };
/** The viewer's words (image.rs lightbox_el), in the interface's language. */
const VIEWER_EN: Record<string, string> = { "查看图片": "View picture", "加载失败": "Failed to load", "关闭": "Close", "上一张": "Previous", "下一张": "Next",
  "缩小": "Zoom out", "放大": "Zoom in", "适应页面": "Fit to page", "原始尺寸": "Actual size", "旋转": "Rotate", "下载": "Download" };

/** The picture viewer (masonry/viewer.rs): the document lightbox's, the pictures in the page's order,
 *  growing out of the card and shrinking back into the one it is on then (fading when that is out of view). */
function Viewer({ root, pics, start, onClose, area }: { root: Path; pics: Picture[]; start: number; onClose(): void; area: React.RefObject<HTMLDivElement | null> }) {
  const c = useCtx();
  const pictures = useMemo(() => pics.map((p): ViewerPicture => ({ key: p.path, name: p.name, file: p.name, url: () => c.backend.assetUrl(root, `${root}/${p.path}`) })), [pics, root, c.backend]);
  const from = (i: number) => {
    const el = area.current?.querySelector<HTMLElement>(`[data-testid=masonry-card][data-path="${CSS.escape(pics[i]?.path ?? "")}"]`);
    const r = el?.getBoundingClientRect();
    return r && r.bottom > 0 && r.top < innerHeight ? r : null;
  };
  return <PictureViewer pictures={pictures} start={start} onClose={onClose} from={from} dim={0.88} margin={MARGIN} t={(zh) => t(zh, VIEWER_EN[zh] ?? zh)} />;
}

/** 显示's 瀑布流 rows (masonry_menu_rows): 大小 and 间距 on sliders with their points beside them (a
 *  double click puts one back), 显示子文件夹里的图片, and 恢复默认 while anything is set. */
export function MasonryOptions({ folder }: { folder: Path }) {
  useT();
  const c = useCtx();
  const s = useShell(c.store);
  const look = s.folderPrefs(folder).masonry;
  const set = (f: (l: MasonryLook) => void) => s.setPrefs((x) => { const l = { ...x.folders[folder]?.masonry }; f(l); x.folders[folder] = { ...x.folders[folder], masonry: l }; });
  const custom = look?.size !== undefined || look?.gap !== undefined || !!look?.deep;
  const slider = (label: string, testid: string, v: number, shown: number, put: (l: MasonryLook, v: number | undefined) => void) => (
    <div className="flex h-8 items-center gap-3 pr-2 pl-3" data-testid={testid}>
      <span className="w-[72px] flex-none text-sm text-foreground">{label}</span>
      <Slider className="flex-1" min={0} max={1} step={0.01} value={[v]} aria-label={label}
        onValueChange={(x) => set((l) => put(l, Array.isArray(x) ? x[0] : x))} onDoubleClick={() => set((l) => put(l, undefined))} />
      <span className="w-[26px] flex-none text-right text-sm text-muted-foreground tabular-nums" data-testid={`${testid}-value`}>{Math.round(shown)}</span>
    </div>
  );
  const row = "relative flex min-h-8 w-full cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm leading-5 outline-hidden select-none hover:bg-accent focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-50";
  return (
    <div className="flex flex-col" data-testid="masonry-options">
      {slider(t("大小", "Size"), "masonry-size", lookSize(look), lookColumn(look), (l, v) => { l.size = v; })}
      {slider(t("间距", "Spacing"), "masonry-gap", lookGap(look), lookSpacing(look), (l, v) => { l.gap = v; })}
      <button type="button" role="menuitemcheckbox" aria-checked={!!look?.deep} className={row} onClick={() => set((l) => { l.deep = !l.deep; })} data-testid="masonry-deep">
        <span className="flex-1">{t("显示子文件夹里的图片", "Pictures in subfolders")}</span>
        <Switch checked={!!look?.deep} tabIndex={-1} className="pointer-events-none" />
      </button>
      <button type="button" role="menuitem" className={row} disabled={!custom} onClick={() => set((l) => { delete l.size; delete l.gap; l.deep = false; })} data-testid="masonry-reset">
        {t("恢复默认", "Reset to default")}
      </button>
    </div>
  );
}
