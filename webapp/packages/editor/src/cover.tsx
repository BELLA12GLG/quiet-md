// 文档封面 (src/editor/cover.rs): the page-wide image above the header, scaled to cover its box and
// shifted along the one overflowing axis by the saved ratio; on hover 编辑封面 (选择图片 / 调整图片位置 /
// 移除封面); 调整图片位置 drags the image, 取消 / 确认 at the corner; 选择图片 is a panel of 官方图库
// (our own set, repository assets/covers, a copy stored with the page when picked) and 本地上传, with
// 随机 and 移除. The engine keeps it (`setCover`: one undo step each).
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { TITLE } from "@quiet/core";
import { AnchoredPopover, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Separator } from "@quiet/ui";
import type { EditorApi } from "./api";
import { Icon, lookOf } from "./ui";

export interface CoverAt { src: string; x: number; y: number }

/** 官方图库: (title, file prefix, count): `covers/<prefix>-<n>.jpg`, 236×128 thumbnails under `covers/thumb/`. */
const SERIES: [string, string, number][] = [["渐变", "gradient", 8], ["极光", "aurora", 6], ["山峦", "landscape", 6], ["几何", "geometry", 6]];
// the files' URLs (vite copies and hashes them; one is fetched when picked, the thumbnails when the panel shows)
const FILES = import.meta.glob("../../../../assets/covers/*.jpg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const THUMBS = import.meta.glob("../../../../assets/covers/thumb/*.jpg", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const file = (name: string) => FILES[`../../../../assets/covers/${name}.jpg`];
const thumb = (name: string) => THUMBS[`../../../../assets/covers/thumb/${name}.jpg`];
const PANEL_W = 540;

/** The page's cover, read again whenever the engine says the page's meta changed (Change.title). */
export function useCover(api: EditorApi): CoverAt | null {
  const key = useSyncExternalStore(l => api.subscribe(TITLE, l), () => JSON.stringify(api.session.coverAt?.() ?? coverOf(api)));
  return JSON.parse(key) as CoverAt | null;
}
const coverOf = (api: EditorApi): CoverAt | null => { const s = api.session.cover(); return s ? { src: s, x: 0, y: 0 } : null };
/** The cover changed, the keys back in the text (the desktop's buttons never take them): ⌘Z undoes it. */
export const setCover = (api: EditorApi, c: CoverAt | null) => { api.exec({ op: "setCover", cover: c }); api.focus() };

/** The image placed in a `cw`×`ch` box: scaled to cover it, shifted along the overflowing axis by the
 *  ratio (0 = centred), never past an edge (cover.rs geometry). */
function geometry(iw: number, ih: number, cw: number, ch: number, rx: number, ry: number) {
  const clamp = (m: number, img: number, cont: number) => Math.min(0, Math.max(-Math.max(0, img - cont), m));
  if (iw / ih > cw / ch) { const w = iw * ch / ih; return { w, h: ch, ml: clamp(-(w - cw) / 2 + rx * w, w, cw), mt: 0, horizontal: true } }
  const h = ih * cw / iw;
  return { w: cw, h, ml: 0, mt: clamp(-(h - ch) / 2 + ry * h, h, ch), horizontal: false };
}
/** `(m + (img - cont) / 2) / img`, to 6 places. */
const ratio = (m: number, img: number, cont: number) => Math.round((m + (img - cont) / 2) / img * 1e6) / 1e6;

/** 官方图库's picture stored with the page (as an image pasted in), its src for the cover. */
async function storePreset(api: EditorApi, name: string): Promise<string | null> {
  const url = file(name);
  if (!url) return null;
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  return api.backend && api.docPath ? api.backend.putAsset(api.docPath, `${name}.jpg`, bytes) : url;
}
async function applyPreset(api: EditorApi, name: string) {
  try { const src = await storePreset(api, name); if (src) setCover(api, { src, x: 0, y: 0 }) } catch { api.toast?.(api.t("图片上传失败"), "error") }
}
/** 随机: a random series, then a random cover in it. */
function randomCover(api: EditorApi) {
  const [, prefix, n] = SERIES[Math.floor(Math.random() * SERIES.length)]!;
  void applyPreset(api, `${prefix}-${1 + Math.floor(Math.random() * n)}`);
}
/** 本地上传: one image from the system's file dialog. */
const chooseImage = () => new Promise<File | null>(done => {
  const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" });
  input.onchange = () => done(input.files?.[0] ?? null);
  input.click();
});
async function uploadCover(api: EditorApi) {
  const f = await chooseImage();
  if (!f) return;
  try {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const src = api.backend && api.docPath ? await api.backend.putAsset(api.docPath, f.name || "cover.jpg", bytes) : URL.createObjectURL(f);
    setCover(api, { src, x: 0, y: 0 });
  } catch { api.toast?.(api.t("图片上传失败"), "error") }
}

export function DocCover({ api }: { api: EditorApi }) {
  const c = useCover(api);
  const t = api.t;
  const box = useRef<HTMLDivElement>(null);
  const editBtn = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<[number, number] | null>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [panel, setPanel] = useState(false);
  // 调整图片位置: the ratios being dragged, the saved ones, the grab
  const [drag, setDrag] = useState<{ orig: [number, number]; x: number; y: number; moved: boolean } | null>(null);
  const grab = useRef<{ at: number; m0: number } | null>(null);
  const src = c?.src ?? null;
  useEffect(() => {
    setUrl(null); setDims(null);
    if (!src) return;
    if (/^(https?:|blob:|data:)/.test(src)) { setUrl(src); return }
    let live = true;
    if (api.backend && api.docPath) void api.backend.assetUrl(api.docPath, src).then(u => { if (live) setUrl(u) }, () => {});
    return () => { live = false };
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!url) return;
    const im = new Image(); im.onload = () => setDims([im.naturalWidth, im.naturalHeight]); im.src = url;
  }, [url]);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight])); ro.observe(el);
    return () => ro.disconnect();
  }, [!!c]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return null;
  const [rx, ry] = drag ? [drag.x, drag.y] : [c.x, c.y];
  const g = dims && size[0] ? geometry(dims[0], dims[1], size[0], size[1], rx, ry) : null;
  const finish = (keep: boolean) => {
    if (keep && drag && (drag.x !== drag.orig[0] || drag.y !== drag.orig[1])) setCover(api, { ...c, x: drag.x, y: drag.y });
    setDrag(null); grab.current = null;
  };
  const down = (e: React.PointerEvent) => {
    if (!drag || !g) return;
    e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    grab.current = { at: g.horizontal ? e.clientX : e.clientY, m0: g.horizontal ? g.ml : g.mt };
  };
  const moveTo = (e: React.PointerEvent) => {
    const gr = grab.current; if (!drag || !gr || !dims) return;
    const cur = geometry(dims[0], dims[1], size[0], size[1], drag.x, drag.y);
    const clamp = (m: number, img: number, cont: number) => Math.min(0, Math.max(-Math.max(0, img - cont), m));
    if (cur.horizontal) setDrag({ ...drag, moved: true, x: ratio(clamp(gr.m0 + e.clientX - gr.at, cur.w, size[0]), cur.w, size[0]) });
    else setDrag({ ...drag, moved: true, y: ratio(clamp(gr.m0 + e.clientY - gr.at, cur.h, size[1]), cur.h, size[1]) });
  };
  const ro = !!api.readOnly;
  return (
    <div ref={box} className="q-cover" contentEditable={false} data-drag={drag ? (grab.current ? "grab" : "") : undefined}
      onPointerDown={down} onPointerMove={moveTo} onPointerUp={() => { grab.current = null }}>
      {url && g && <img className="q-cover-img" src={url} alt="" draggable={false} style={{ left: g.ml, top: g.mt, width: g.w, height: g.h }} />}
      {drag && !drag.moved && <div className="q-cover-tip"><span>{t("拖拽以调整图片的位置")}</span></div>}
      {!ro && <div className="q-cover-bar" data-on={drag || panel ? "" : undefined} onPointerDown={e => e.stopPropagation()}>
        {drag ? <>
          <Button variant="outline" size="tool" className="q-cover-btn" onClick={() => { finish(false); api.focus() }}>{t("取消")}</Button>
          <Button size="tool" className="q-cover-btn" onClick={() => finish(true)}>{t("确认")}</Button>
        </> : <DropdownMenu modal={false}>
          <DropdownMenuTrigger render={<Button ref={editBtn} variant="outline" size="tool" className="q-cover-btn">{t("编辑封面")}</Button>} />
          <DropdownMenuContent align="end" width="sm">
            <DropdownMenuItem onClick={() => setPanel(true)}><Icon name="image" size={16} />{t("选择图片")}</DropdownMenuItem>
            {g && <DropdownMenuItem onClick={() => setDrag({ orig: [c.x, c.y], x: c.x, y: c.y, moved: false })}><Icon name="move" size={16} />{t("调整图片位置")}</DropdownMenuItem>}
            <DropdownMenuItem onClick={() => setCover(api, null)}><Icon name="trash-2" size={16} />{t("移除封面")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>}
      {panel && editBtn.current && <CoverPanel api={api} anchor={editBtn.current} align="end" onClose={() => setPanel(false)} />}
    </div>
  );
}

/** 选择图片: 官方图库 / 本地上传, with 随机 and 移除 on the right; below its trigger (添加封面 or 编辑封面). */
export function CoverPanel({ api, anchor, align = "start", onClose }: { api: EditorApi; anchor: Element; align?: "start" | "end"; onClose(): void }) {
  const t = api.t;
  const [upload, setUpload] = useState(false);
  const rect = anchor.getBoundingClientRect();
  const h = Math.min(520, Math.max(120, innerHeight - rect.bottom - 17));
  const lk = lookOf(api.dark, api.look);
  const done = (f: () => void) => () => { f(); onClose() };
  return (
    <AnchoredPopover open rect={rect} within={anchor} side="bottom" align={align} sideOffset={4} padded={false} keepKeys={false}
      onOpenChange={o => { if (!o) onClose() }} {...lk} className={`${lk.className} q-cover-panel`} style={{ width: PANEL_W, height: h }}>
      <div className="q-cover-head">
        <div className="q-cover-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={!upload} onClick={() => setUpload(false)}>{t("官方图库")}</button>
          <button type="button" role="tab" aria-selected={upload} onClick={() => setUpload(true)}>{t("本地上传")}</button>
        </div>
        <div className="q-cover-actions">
          {!upload && <><Button variant="ghost" className="q-cover-action" onClick={done(() => randomCover(api))}><Icon name="shuffle" size={16} />{t("随机")}</Button>
            <Separator orientation="vertical" className="q-cover-sep" /></>}
          <Button variant="ghost" className="q-cover-action" disabled={!api.session.cover()} onClick={done(() => setCover(api, null))}>{t("移除")}</Button>
        </div>
      </div>
      {upload
        ? <div className="q-cover-upload">
            <Button size="sm" className="q-cover-upload-btn" onClick={done(() => void uploadCover(api))}>{t("上传图片")}</Button>
            <p>{t("推荐使用尺寸为 2,000 × 400 的图片，显示效果最佳")}</p>
          </div>
        : <div className="q-cover-gallery">
            {SERIES.map(([title, prefix, n]) => <div key={prefix}>
              <div className="q-cover-series">{t(title)}</div>
              <div className="q-cover-thumbs">
                {Array.from({ length: n }, (_, i) => `${prefix}-${i + 1}`).map(name =>
                  <button key={name} type="button" className="q-cover-thumb" aria-label={name} onClick={done(() => void applyPreset(api, name))}>
                    <img src={thumb(name)} alt="" loading="lazy" draggable={false} />
                  </button>)}
              </div>
            </div>)}
          </div>}
    </AnchoredPopover>
  );
}
