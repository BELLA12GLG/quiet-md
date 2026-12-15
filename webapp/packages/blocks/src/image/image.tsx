// 图片 (src/editor/image.rs): the picture at its geometry, loading and failure states, the
// selection ring, corner handles that resize it live (one setBlock on release), the toolbar above
// it (裁剪 · 重置图片 | 描述 | 左 · 中 · 右 | 25–100% | 复制 | 链接 · 下载 · 删除), the crop tool,
// the description under it and the viewer. The view never edits: everything goes through `exec`.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPE, type ReactNode } from "react";
import type { BlockProps } from "../host";
import { tr } from "../host";
import { Button, Popover, PopoverAnchor, PopoverContent, Tooltip } from "../ui/index";
import { Icon } from "../ui/icon";
import { download, touchFirst, useAsset, useNear, baseName } from "./asset";
import { FULL, MIN, clamp, cropDisplay, geometry, inPictureRow, validCrop, type ImageKind, type Rect } from "./geometry";
import { ImageViewer } from "./viewer";

const RADIUS = 5;

/** The width the block has (its column, or the page). */
function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export function Spinner({ size, className }: { size: number; className?: string }) {
  return <span className={"qb-image-spin " + (className ?? "")}><Icon name="editor/spinner" size={size} /></span>;
}

/** The failure box (image.rs `error_el`): what it says depends on the room it has. */
function Broken({ w, h, retry, editor, blocked }: { w: number; h: number; retry: (() => void) | null; editor: BlockProps["editor"]; blocked?: boolean }) {
  const link = (s: string) => <span className="qb-image-retry" data-testid={blocked ? "image-load" : undefined} onPointerDown={e => { e.stopPropagation(); e.preventDefault(); retry?.() }}>{tr(editor, s)}</span>;
  // image.rs error_el: downloads off, 未自动下载网络图片，点击加载
  const body = blocked ? (w > 220 && h > 58 ? <div className="qb-image-err-text">{tr(editor, "未自动下载网络图片，")}{link("点击加载")}</div> : w > 58 && h > 58 ? <div className="qb-image-err-text">{link("点击加载")}</div> : null)
    : !retry ? (w > 58 && h > 58 ? <div className="qb-image-err-text">{tr(editor, "加载失败")}</div> : null)
    : w > 162 && h > 58 ? <div className="qb-image-err-text">{tr(editor, "加载失败，")}{link("点击重试")}</div>
    : w > 58 && h > 58 ? <div className="qb-image-err-text">{link("点击重试")}</div> : null;
  return <div className="qb-image-err">{w > 120 && h > 162 && <Icon name="editor/image-broken" size={56} className="qb-image-err-icon" />}{body}</div>;
}

interface Resize { from: number; start: number; dir: number; mul: number; max: number; aspect: number }
interface CropDrag { hx: number; hy: number; moving: boolean; fx: number; fy: number; start: Rect /* x, y, w, h in px */; size: [number, number] }

export function ImageBlock({ block, editor, selected }: BlockProps) {
  const k = block.kind as unknown as ImageKind;
  const id = block.id;
  const wrap = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const container = useWidth(wrap) || 720;
  const near = useNear(wrap);
  const asset = useAsset(editor, k.src, k.srcKind, near);
  const [natural, setNatural] = useState<[number, number] | null>(null);
  // (by address: a data: picture can load before an effect could reset a flag)
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const [active, setActive] = useState(false);
  const [hover, setHover] = useState(false);
  const [live, setLive] = useState<number | null>(null);
  const resize = useRef<Resize | null>(null);
  const [crop, setCrop] = useState<Rect | null>(null);
  const [cropDrag, setCropDrag] = useState<CropDrag | null>(null);
  const [captioning, setCaptioning] = useState(false);
  const [viewer, setViewer] = useState(false);
  const ro = !!editor.readOnly;
  const row = inPictureRow(editor, id);
  const on = (selected || active) && !viewer;
  const cropping = crop != null;

  const loaded = !!asset.url && loadedUrl === asset.url, broken = !!asset.url && brokenUrl === asset.url;

  const g0 = geometry(k, row, natural, container);
  const g = live != null ? { ...g0, w: live, h: live * g0.h / g0.w } : g0;
  const [bw, bh] = cropping ? cropDisplay(g0, container) : [g.w, g.h];
  const failed = asset.failed || broken;
  const ok = !!asset.url && loaded && !failed;
  const radius = cropping || validCrop(k.crop) ? 0 : RADIUS;

  // ---- selection: a click selects (the caret on the picture, as the desktop's `active_image`)
  const select = () => {
    setActive(true);
    try { editor.exec({ op: "select", selection: { anchor: { block: id, offset: 0 }, head: { block: id, offset: 0 } } }) } catch { /* the gallery's blocks aren't all units */ }
  };
  useEffect(() => {
    if (!active && !cropping) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (wrap.current?.contains(t) || t?.closest?.("[data-qb-image-keep]")) return;
      if (crop) saveCrop();
      setActive(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  });

  const setKind = (patch: Partial<ImageKind>) => editor.exec({ op: "setBlock", block: id, kind: { ...k, ...patch } as never });

  // ---- press: mouse — the first click selects, a click on the selected picture opens the viewer
  // (and so the second click of a double click); touch — a tap opens it (as in Photos), a long
  // press selects it for its toolbar.
  const press = useRef<{ type: string; timer: number; long: boolean; x: number; y: number } | null>(null);
  const onDown = (e: RPE) => {
    if (cropping || e.button !== 0) return;
    const p = { type: e.pointerType, timer: 0, long: false, x: e.clientX, y: e.clientY };
    if (e.pointerType === "touch") p.timer = window.setTimeout(() => { p.long = true; select() }, 450);
    press.current = p;
  };
  const onUp = (e: RPE) => {
    const p = press.current;
    press.current = null;
    if (!p || cropping) return;
    window.clearTimeout(p.timer);
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) return;
    if (p.type === "touch") { if (!p.long && ok) setViewer(true); return }
    if (on && ok) setViewer(true); else select();
  };

  // ---- resize: `width = start + dx·dir·(2 if centred)`, 32 … column; release writes it
  const startResize = (e: RPE, left: boolean) => {
    e.stopPropagation(); e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (!active) select();
    resize.current = { from: e.clientX, start: g.w, dir: left ? -1 : 1, mul: block.align === "center" ? 2 : 1, max: Math.max(container, MIN), aspect: g.h / g.w };
    setLive(g.w);
  };
  const moveResize = (e: RPE) => {
    const r = resize.current;
    if (!r) return;
    setLive(clamp(r.start + Math.round(e.clientX - r.from) * r.dir * r.mul, MIN, r.max));
  };
  const endResize = () => {
    const r = resize.current;
    resize.current = null;
    if (!r || live == null) return setLive(null);
    // Dragged to a width: that width, no longer a share of the page.
    if (Math.abs(live - r.start) >= 0.01) setKind({ width: live, height: live * r.aspect, share: null });
    setLive(null);
  };

  // #639: 25 / 50 / 75 / 100% of the room it has, kept as the share (it follows the window).
  const setFraction = (frac: number) => {
    if (k.share != null && Math.abs(k.share - frac) < 1e-4) return;
    const w = clamp(Math.round(container * frac), MIN, Math.max(container, MIN));
    setKind({ width: w, height: w * g0.h / g0.w, share: frac });
  };
  const setAlign = (align: "left" | "center" | "right") => {
    select();
    editor.exec({ op: "setAlign", align });
  };

  // ---- crop (crop-spec): the whole image dimmed outside a dashed box with brackets
  const startCrop = () => { if (g0.w >= MIN && g0.h >= MIN) { select(); setCrop(g0.crop) } };
  function saveCrop() {
    if (!crop) return;
    const rect = crop.map(v => clamp(Math.round(v * 10000) / 10000, 0, 1)) as Rect;
    const nw = validCrop(rect);
    const old = g0.crop;
    if ((nw ?? FULL).some((v, i) => v !== old[i])) {
      const [fw, fh] = cropDisplay(g0, container);
      const r = nw ?? FULL;
      setKind({ crop: nw, width: fw * (r[2] - r[0]), height: fh * (r[3] - r[1]) });
    }
    setCrop(null);
  }
  const resetCrop = () => {
    setCrop(null);
    const c = validCrop(k.crop);
    if (!c) return;
    setKind({ crop: null, width: k.width != null ? k.width / (c[2] - c[0]) : null, height: k.height != null ? k.height / (c[3] - c[1]) : null });
  };
  useEffect(() => {
    if (!cropping) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); saveCrop() } else if (e.key === "Escape") { e.preventDefault(); setCrop(null) } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const startCropDrag = (e: RPE, hx: number, hy: number, moving: boolean) => {
    e.stopPropagation(); e.preventDefault();
    if (!crop) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const [l, t, r, b] = crop;
    setCropDrag({ hx, hy, moving, fx: e.clientX, fy: e.clientY, start: [l * bw, t * bh, (r - l) * bw, (b - t) * bh], size: [bw, bh] });
  };
  // Moves or resizes the box from where the drag started (min 32, inside the image); Shift keeps its shape.
  const moveCropDrag = (e: RPE) => {
    const d = cropDrag;
    if (!d) return;
    const dx = e.clientX - d.fx, dy = e.clientY - d.fy;
    const [fw, fh] = d.size;
    const [x, y, w, h] = d.start;
    let next: Rect | null;
    if (d.moving) next = [clamp(x + dx, 0, fw - w), clamp(y + dy, 0, fh - h), w, h];
    else {
      const axis = (edge: number, x: number, w: number, dx: number, max: number): [number, number] =>
        edge === -1 ? (() => { const nx = clamp(x + dx, 0, x + w - MIN); return [nx, x + w - nx] as [number, number] })()
        : edge === 1 ? [x, clamp(w + dx, MIN, max - x)] : [x, w];
      const [nx, nw] = axis(d.hx, x, w, dx, fw);
      const [ny, nh] = axis(d.hy, y, h, dy, fh);
      if (!e.shiftKey) next = [nx, ny, nw, nh];
      else {
        const a = w / h;
        const r: Rect = d.hy === 0 ? [nx, y + (h - nw / a) / 2, nw, nw / a]
          : d.hx === 0 ? [x + (w - nh * a) / 2, ny, nh * a, nh]
          : w <= h ? [nx, d.hy < 0 ? y + h - nw / a : y, nw, nw / a]
          : [d.hx < 0 ? x + w - nh * a : x, ny, nh * a, nh];
        const fits = r[2] >= MIN - 0.01 && r[3] >= MIN - 0.01 && r[0] >= -0.01 && r[1] >= -0.01 && r[0] + r[2] <= fw + 0.01 && r[1] + r[3] <= fh + 0.01;
        next = fits ? r : null;
      }
    }
    if (!next) return;
    const [nx, ny, nw, nh] = next;
    setCrop([nx / fw, ny / fh, (nx + nw) / fw, (ny + nh) / fh].map(v => clamp(v, 0, 1)) as Rect);
  };

  // ---- the picture
  const pic = (() => {
    if (asset.blocked) return <Broken w={bw} h={bh} retry={asset.retry} editor={editor} blocked />;
    if (failed) return <Broken w={bw} h={bh} retry={asset.failed ? null : () => { setBrokenUrl(null); asset.retry() }} editor={editor} />;
    if (!asset.url) return <div className="qb-image-loading"><Spinner size={Math.min(50, bw / 2, bh / 2)} /></div>;
    const c = g.crop;
    const showCrop = c !== FULL && !cropping;
    const st: CSSProperties = showCrop ? { left: -c[0] * g.fw, top: -c[1] * g.fh, width: g.fw, height: g.fh } : { left: 0, top: 0, width: bw, height: bh };
    return <>
      <img className="qb-image-img" src={asset.url} alt={k.caption ?? ""} draggable={false} decoding="async" style={{ ...st, borderRadius: radius, opacity: loaded ? 1 : 0 }}
        onLoad={e => { const im = e.currentTarget; setNatural([im.naturalWidth, im.naturalHeight]); setLoadedUrl(im.getAttribute("src")) }}
        onError={e => setBrokenUrl(e.currentTarget.getAttribute("src"))} />
      {!loaded && <div className="qb-image-loading"><Spinner size={Math.min(50, bw / 2, bh / 2)} /></div>}
    </>;
  })();

  const handles = ok && !cropping && !ro && !row && (on || hover)
    ? ([[true, true], [false, true], [true, false], [false, false]] as const).map(([left, top]) =>
      <div key={`${left}${top}`} className={"qb-image-handle" + (on ? " on" : "")} data-left={left || undefined} data-top={top || undefined}
        style={{ cursor: left === top ? "nwse-resize" : "nesw-resize" }}
        onPointerDown={e => startResize(e, left)} onPointerMove={moveResize} onPointerUp={endResize} onPointerCancel={endResize}><i /></div>)
    : null;

  const overlay = crop && <CropOverlay rect={crop} fw={bw} fh={bh} start={startCropDrag} move={moveCropDrag} end={() => setCropDrag(null)} save={saveCrop} />;

  const showCaption = !!k.caption || captioning;
  const tight = typeof window !== "undefined" && window.innerWidth < 480 && !row && !cropping;
  const barOpen = (on || cropping) && !ro && live == null && !cropDrag && !viewer;

  return (
    <div ref={wrap} className="qb-image" data-align={block.align} style={{ paddingBottom: showCaption ? 4 : 0 }}>
      <div className="qb-image-col" style={{ width: bw }}>
        <Popover open={barOpen}>
          <PopoverAnchor asChild>
            <div ref={boxRef} className={"qb-image-box" + (on ? " on" : "") + (cropping ? " cropping" : "")} style={{ width: bw, height: bh, borderRadius: radius }}
              data-ok={ok || undefined}
              onPointerEnter={e => e.pointerType === "mouse" && setHover(true)} onPointerLeave={() => setHover(false)}
              onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { if (press.current) window.clearTimeout(press.current.timer); press.current = null }}
              onContextMenu={e => press.current?.type === "touch" && e.preventDefault()}>
              <div className="qb-image-clip" style={{ borderRadius: radius }}>{pic}</div>
              {ok && !cropping && (on || hover) && <div className={"qb-image-ring" + (on ? " on" : "")} style={{ borderRadius: radius }} />}
              {handles}
              {overlay}
            </div>
          </PopoverAnchor>
          <PopoverContent side="top" align="center" sideOffset={8} className="qb-image-bar" data-qb-image-keep=""
            onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()} onInteractOutside={e => e.preventDefault()}
            onEscapeKeyDown={() => { if (cropping) setCrop(null); else setActive(false) }}>
            <Toolbar k={k} align={block.align} editor={editor} row={row} tight={tight} cropping={cropping} ok={ok} url={asset.url}
              small={!cropping && (Math.round(g0.w) < MIN || Math.round(g0.h) < MIN)} pct={g0.w / Math.max(container, 1)}
              crop={crop}
              onCrop={() => (cropping ? saveCrop() : startCrop())} onReset={resetCrop}
              onCaption={() => { if (cropping) saveCrop(); setCaptioning(true) }}
              onAlign={setAlign} onFraction={setFraction}
              onDelete={() => { setActive(false); editor.exec({ op: "deleteBlock", block: id }) }} />
          </PopoverContent>
        </Popover>
        {showCaption && <Caption k={k} editor={editor} width={bw} focus={captioning} onDone={() => setCaptioning(false)} onFocus={() => setCaptioning(true)}
          commit={v => { if (v !== (k.caption ?? "")) setKind({ caption: v || null }) }} />}
      </div>
      {/* commented as a whole: comments.rs `block_bars`, a 3pt bar in the margin 10pt right of the page */}
      {block.comments.length > 0 && !editor.readOnly && <div className="qb-image-cbar" title={tr(editor, "评论")} onClick={() => editor.focusComment?.(block.comments[0] ?? null)} />}
      {viewer && <ImageViewer editor={editor} start={id} onClose={() => setViewer(false)} />}
    </div>
  );
}

/** The description (caption.rs, CaptionKind::Image): one line, 13pt light, the caption grey, centred. */
function Caption({ k, editor, width, focus, onDone, onFocus, commit }: { k: ImageKind; editor: BlockProps["editor"]; width: number; focus: boolean; onDone(): void; onFocus(): void; commit(v: string): void }) {
  const [v, setV] = useState(k.caption ?? "");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (document.activeElement !== ref.current) setV(k.caption ?? "") }, [k.caption]);
  useEffect(() => { if (focus && document.activeElement !== ref.current) ref.current?.focus() }, [focus]);
  if (editor.readOnly) return k.caption ? <div className="qb-image-caption" style={{ width }}>{k.caption}</div> : null;
  return <input ref={ref} className="qb-image-caption" style={{ width }} value={v} placeholder={tr(editor, "输入图片描述")} data-qb-image-keep=""
    onChange={e => setV(e.target.value)} onFocus={onFocus}
    onBlur={() => { commit(v.trim()); onDone() }}
    onKeyDown={e => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); ref.current?.blur() }
      else if (e.key === "Escape") { e.preventDefault(); setV(k.caption ?? ""); requestAnimationFrame(() => ref.current?.blur()) }
    }} />;
}

/** `.image-cropper`: the dimmed outside, the dashed box, its brackets and the grab zones. */
function CropOverlay({ rect, fw, fh, start, move, end, save }: { rect: Rect; fw: number; fh: number; start(e: RPE, hx: number, hy: number, moving: boolean): void; move(e: RPE): void; end(): void; save(): void }) {
  const [l, t, r, b] = rect;
  const x = l * fw, y = t * fh, w = (r - l) * fw, h = (b - t) * fh;
  const mask = (key: string, x: number, y: number, w: number, h: number) =>
    <div key={key} className="qb-crop-mask" style={{ left: x, top: y, width: Math.max(w, 0), height: Math.max(h, 0) }} onPointerDown={e => { e.stopPropagation(); e.preventDefault() }} />;
  // Brackets: 6px bars, dark inside a 1px white edge, 1px outside the box.
  const kk = (d: number) => Math.min((d - 4) / 2, 24), vv = (d: number) => Math.min(d - 52, 24);
  const kw = kk(w), kh = kk(h);
  const bars: [number, number, number, number][] = [
    [-1, -1, kw, 6], [-1, -1, 6, kh], [w + 1 - kw, -1, kw, 6], [w + 1 - 6, -1, 6, kh],
    [-1, h + 1 - 6, kw, 6], [-1, h + 1 - kh, 6, kh], [w + 1 - kw, h + 1 - 6, kw, 6], [w + 1 - 6, h + 1 - kh, 6, kh],
  ];
  if (w > 52) { const v = vv(w); bars.push([(w - v) / 2, -1, v, 6], [(w - v) / 2, h + 1 - 6, v, 6]) }
  if (h > 52) { const v = vv(h); bars.push([-1, (h - v) / 2, 6, v], [w + 1 - 6, (h - v) / 2, 6, v]) }
  const grab = (key: string, hx: number, hy: number, moving: boolean, cursor: string, st: CSSProperties) =>
    <div key={key} className="qb-crop-grab" style={{ ...st, cursor }} onPointerDown={e => start(e, hx, hy, moving)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onDoubleClick={moving ? e => { e.stopPropagation(); save() } : undefined} />;
  const corner = (hx: number, hy: number) => (hx === hy ? "nwse-resize" : "nesw-resize");
  const S = 24;
  return <div className="qb-crop">
    {mask("t", 0, 0, fw, y)}{mask("b", 0, y + h, fw, fh - y - h)}{mask("l", 0, y, x, h)}{mask("r", x + w, y, fw - x - w, h)}
    <div className="qb-crop-area" style={{ left: x, top: y, width: w, height: h }}>
      <div className="qb-crop-dash" />
      {grab("m0", 0, 0, true, "grab", { inset: 0 })}
      {bars.map(([bx, by, bw, bh], i) => <div key={"w" + i} className="qb-crop-bar-edge" style={{ left: bx, top: by, width: Math.max(bw, 0), height: Math.max(bh, 0) }} />)}
      {bars.map(([bx, by, bw, bh], i) => <div key={"d" + i} className="qb-crop-bar" style={{ left: bx + 1, top: by + 1, width: Math.max(bw - 2, 0), height: Math.max(bh - 2, 0) }} />)}
      {grab("c1", -1, -1, false, corner(-1, -1), { left: 0, top: 0, width: S, height: S })}
      {grab("c2", 1, -1, false, corner(1, -1), { right: 0, top: 0, width: S, height: S })}
      {grab("c3", -1, 1, false, corner(-1, 1), { left: 0, bottom: 0, width: S, height: S })}
      {grab("c4", 1, 1, false, corner(1, 1), { right: 0, bottom: 0, width: S, height: S })}
      {grab("e1", -1, 0, false, "ew-resize", { left: 0, top: h / 2 - 12, width: S, height: S })}
      {grab("e2", 1, 0, false, "ew-resize", { right: 0, top: h / 2 - 12, width: S, height: S })}
      {grab("e3", 0, -1, false, "ns-resize", { top: 0, left: w / 2 - 12, width: S, height: S })}
      {grab("e4", 0, 1, false, "ns-resize", { bottom: 0, left: w / 2 - 12, width: S, height: S })}
    </div>
  </div>;
}

type Align = "left" | "center" | "right" | "justify";
interface ToolbarProps {
  k: ImageKind; align: Align; editor: BlockProps["editor"]; row: boolean; tight: boolean; cropping: boolean; ok: boolean; url: string | null; small: boolean; pct: number; crop: Rect | null;
  onCrop(): void; onReset(): void; onCaption(): void; onAlign(a: "left" | "center" | "right"): void; onFraction(f: number): void; onDelete(): void;
}

/** A toolbar button: ghost sm, its tip above. Pressed on `mousedown` so the selection stays. */
function Tool({ tip, icon, label, pressed, disabled, onPress, cls }: { tip: string; icon?: string; label?: string; pressed?: boolean; disabled?: boolean; onPress(): void; cls?: string }) {
  return <Tooltip label={tip}><span className="qb-image-tool-wrap">
    <Button size="sm" className={"qb-image-tool" + (icon && !label ? " icon" : "") + (cls ? " " + cls : "")} selected={pressed} aria-pressed={pressed} disabled={disabled} aria-label={tip}
      onPointerDown={e => e.preventDefault()} onClick={e => { e.stopPropagation(); onPress() }}>
      {icon && <Icon name={icon} size={16} />}{label}
    </Button></span></Tooltip>;
}
const Sep = () => <span className="qb-image-sep" />;

function Toolbar(p: ToolbarProps) {
  const { k, editor, row, tight, cropping, ok } = p;
  const t = (s: string) => tr(editor, s);
  const reset = cropping ? !!p.crop && p.crop.some((v, i) => v !== FULL[i]) : !!validCrop(k.crop);
  const sides = [["left", "editor/align-left", "左对齐"], ["center", "editor/align-center", "居中对齐"], ["right", "editor/align-right", "右对齐"]] as const;
  const out: ReactNode[] = [];
  if (ok) {
    out.push(p.small
      ? <Tool key="crop" tip={t("图片过小，请放大后重试")} icon="editor/crop" disabled onPress={() => {}} />
      : <Tool key="crop" tip={cropping ? t("保存裁剪") : t("裁剪")} icon="editor/crop" pressed={cropping} onPress={p.onCrop} />);
    if (reset) out.push(<Tool key="reset" tip={t("重置图片")} icon="editor/image-reset" onPress={p.onReset} cls="sq" />);
    out.push(<Sep key="s1" />);
  }
  out.push(<Tool key="cap" tip={k.caption ? t("编辑描述") : t("添加描述")} icon="editor/caption" onPress={p.onCaption} cls="sq" />);
  // In a row of pictures each fills its column: neither its side nor its share has a say.
  if (!row) {
    out.push(<Sep key="s2" />);
    const at = Math.max(0, sides.findIndex(s => s[0] === p.align));
    // A phone held upright: one button showing the side, each press the next (左 → 中 → 右).
    if (tight) { const [, ic, tip] = sides[at]!; out.push(<Tool key="side" tip={t(tip)} icon={ic} onPress={() => p.onAlign(sides[(at + 1) % 3]![0])} />) }
    else for (const [a, ic, tip] of sides) out.push(<Tool key={a} tip={t(tip)} icon={ic} pressed={p.align === a || (a === "left" && p.align === "justify")} onPress={() => p.onAlign(a)} />);
  }
  if (!cropping && ok && !row) {
    out.push(<Sep key="s3" />);
    for (const pct of [25, 50, 75, 100].filter(x => !tight || x !== 25))
      out.push(<Tool key={"w" + pct} tip={t(`页宽的 ${pct}%`)} label={`${pct}%`} pressed={Math.abs(p.pct * 100 - pct) < 0.5} onPress={() => p.onFraction(pct / 100)} />);
  }
  if (!cropping && ok) {
    out.push(<Sep key="s4" />);
    out.push(<Tool key="copy" tip={t("复制")} icon="editor/copy" cls="sq" onPress={() => { if (p.url) void copyImage(p.url).then(img => editor.toast?.(tr(editor, img ? "已复制图片" : "已复制链接"), "success")) }} />);
    // A web picture: 复制链接. The browser has no Finder: 下载 stands in for 复制图片路径 / 在访达中显示.
    if (/^https?:/i.test(k.src)) out.push(<Tool key="link" tip={t("复制链接")} icon="editor/link" cls="sq" onPress={() => void navigator.clipboard?.writeText(k.src).then(() => editor.toast?.(tr(editor, "已复制链接"), "success"))} />);
    else if (!tight) out.push(<Tool key="dl" tip={t("下载")} icon="editor/download" cls="sq" onPress={() => p.url && download(p.url, baseName(k.src))} />);
  }
  // (upright on a phone there is no room: the block handle's menu deletes it there)
  if (!cropping && !tight) out.push(<Tool key="del" tip={t("删除")} icon="editor/trash-2" cls="sq" onPress={p.onDelete} />);
  return <div className="qb-image-bar-row" onPointerDown={e => e.stopPropagation()}>{out}</div>;
}

/** 复制: the picture on the clipboard as PNG (the one image type every browser takes), else its address. */
async function copyImage(url: string): Promise<boolean> {
  try {
    const blob = await fetch(url).then(r => r.blob());
    const png = blob.type === "image/png" ? blob : await new Promise<Blob>((res, rej) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => { const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext("2d")!.drawImage(im, 0, 0); c.toBlob(b => (b ? res(b) : rej(new Error("png"))), "image/png") };
      im.onerror = rej;
      im.src = URL.createObjectURL(blob);
    });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return true;
  } catch { await navigator.clipboard?.writeText(url).catch(() => {}); return false }
}

export const isTouch = touchFirst;
