// The picture viewer (image.rs `lightbox_el`): the document's pictures on a dark room, one at a
// time at its first zoom (`fit_scale`), a glass pill below (上一张 n/N 下一张 | 缩小 % 放大 适应页面 /
// 原始尺寸 | 旋转 下载) and a round close button. Wheel zooms about the pointer, a drag pans a picture
// bigger than the window, a click without a drag closes. Touch: pinch zooms, a double tap toggles,
// a swipe sideways turns the page, a pull down closes; the pill keeps to pointers, as on the phone.
import { useEffect, useRef, useState, type PointerEvent as RPE } from "react";
import type { BlockId } from "@quiet/core";
import type { BlockHost } from "../host";
import { tr } from "../host";
import { Dialog, DialogContent, Tooltip } from "../ui/index";
import { Icon } from "../ui/icon";
import { assetUrl, baseName, download, touchFirst } from "./asset";
import { FULL, allImages, clamp, fitScale, validCrop, type ImageKind, type Rect } from "./geometry";
import { Spinner } from "./image";

interface Pic { url: string; nw: number; nh: number }

export function ImageViewer({ editor, start, onClose }: { editor: BlockHost; start: BlockId; onClose(): void }) {
  const ids = allImages(editor);
  const [ix, setIx] = useState(Math.max(0, ids.indexOf(start)));
  const [pic, setPic] = useState<Pic | null>(null);
  const [failed, setFailed] = useState(false);
  const [vp, setVp] = useState<[number, number]>([innerWidth, innerHeight]);
  const [z, setZ] = useState({ scale: 1, tx: 0, ty: 0, rot: 0, orig: false, fit: 1 });
  const [chrome, setChrome] = useState(true);
  const [pull, setPull] = useState<[number, number]>([0, 0]);
  const touch = touchFirst();
  const id = ids[ix] ?? start;
  const k = editor.session.block(id).kind as unknown as ImageKind;
  const crop: Rect = validCrop(k.crop) ?? FULL;

  useEffect(() => { const r = () => setVp([innerWidth, innerHeight]); addEventListener("resize", r); return () => removeEventListener("resize", r) }, []);
  // Load this one (and know its size before it shows, so it opens at its zoom).
  useEffect(() => {
    let live = true;
    setPic(null); setFailed(false);
    assetUrl(editor, k.src, k.srcKind).then(url => {
      const im = new Image();
      im.onload = () => live && setPic({ url, nw: im.naturalWidth, nh: im.naturalHeight });
      im.onerror = () => live && setFailed(true);
      im.src = url;
    }, () => live && setFailed(true));
    return () => { live = false };
  }, [editor, k.src, k.srcKind]);

  const size = (rot = z.rot): [number, number] | null => {
    if (!pic) return null;
    const w = pic.nw * (crop[2] - crop[0]), h = pic.nh * (crop[3] - crop[1]);
    return rot % 2 ? [h, w] : [w, h];
  };
  const fitted = (rot = z.rot) => {
    const s = size(rot);
    if (!s) return { scale: 1, tx: 0, ty: 0 };
    const [w, h] = s, [vw, vh] = vp, scale = fitScale(w, h, vw, vh);
    return { scale, tx: 0, ty: h / w > 2.4 && h >= vh && w > 400 ? (h * scale - vh) / 2 : 0 };
  };
  useEffect(() => { if (pic) { const f = fitted(0); setZ({ ...f, rot: 0, orig: false, fit: f.scale }) } }, [pic]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keeps the picture's edges outside the window; an axis that fits is centred.
  const clampZ = (n: typeof z) => {
    const s = size(n.rot);
    if (!s) return n;
    const fix = (t: number, len: number, v: number) => (len <= v ? 0 : clamp(t, -(len - v) / 2, (len - v) / 2));
    return { ...n, tx: fix(n.tx, s[0] * n.scale, vp[0]), ty: fix(n.ty, s[1] * n.scale, vp[1]) };
  };
  const zoom = (f: number, at?: [number, number]) => setZ(o => {
    const scale = clamp(o.scale * f, 0.1, 5), kk = scale / o.scale;
    let { tx, ty } = o;
    if (at) { const px = at[0] - vp[0] / 2, py = at[1] - vp[1] / 2; tx = px - (px - tx) * kk; ty = py - (py - ty) * kk } else { tx *= kk; ty *= kk }
    return clampZ({ ...o, scale, tx, ty, orig: false });
  });
  const toggle = () => setZ(o => (o.orig && Math.abs(o.scale - 1) < 0.01 ? { ...o, ...fitted(), orig: false } : clampZ({ ...o, scale: 1, tx: 0, ty: 0, orig: true })));
  const rotate = () => setZ(o => { const rot = (o.rot + 1) % 4; return clampZ({ ...o, rot, tx: 0, ty: 0 }) });
  const go = (d: number) => { const n = ix + d; if (n >= 0 && n < ids.length) setIx(n) };

  // The controls fade out after 5 s without the mouse moving.
  const idle = useRef(0);
  const wake = () => { setChrome(true); clearTimeout(idle.current); idle.current = window.setTimeout(() => setChrome(false), 5000) };
  useEffect(() => { wake(); return () => clearTimeout(idle.current) }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const m = e.metaKey || e.ctrlKey;
      if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "+" || e.key === "=") zoom(1.15);
      else if (e.key === "-") zoom(1 / 1.15);
      else if (e.key === "0" && m) { const f = fitted(); setZ(o => ({ ...o, ...f, orig: false })) }
      else if (e.key === "r" && !m) rotate();
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  // Pointers: one drags (or, touch and fitting, swipes / pulls), two pinch.
  const pts = useRef(new Map<number, [number, number]>());
  const drag = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean; pinch?: { d: number; scale: number } } | null>(null);
  const lastTap = useRef(0);
  const zoomed = () => { const s = size(); return !!s && (s[0] * z.scale > vp[0] + 0.5 || s[1] * z.scale > vp[1] + 0.5) };
  const down = (e: RPE) => {
    if ((e.target as Element).closest(".qb-viewer-chrome")) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()] as [[number, number], [number, number]];
      drag.current = { x: 0, y: 0, tx: z.tx, ty: z.ty, moved: true, pinch: { d: Math.hypot(a[0] - b[0], a[1] - b[1]), scale: z.scale } };
    } else drag.current = { x: e.clientX, y: e.clientY, tx: z.tx, ty: z.ty, moved: false };
  };
  const move = (e: RPE) => {
    wake();
    const d = drag.current;
    if (!d || !pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (d.pinch && pts.current.size === 2) {
      const [a, b] = [...pts.current.values()] as [[number, number], [number, number]];
      const scale = clamp(d.pinch.scale * Math.hypot(a[0] - b[0], a[1] - b[1]) / d.pinch.d, 0.1, 5);
      setZ(o => clampZ({ ...o, scale, orig: false }));
      return;
    }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 5) d.moved = true;
    if (zoomed()) setZ(o => clampZ({ ...o, tx: d.tx + dx, ty: d.ty + dy }));
    else if (e.pointerType === "touch") setPull(Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy]);
  };
  const up = (e: RPE) => {
    const d = drag.current;
    pts.current.delete(e.pointerId);
    if (!d || pts.current.size) return;
    drag.current = null;
    const [px, py] = pull;
    setPull([0, 0]);
    if (d.pinch) { if (z.scale < z.fit) setZ(o => ({ ...o, scale: o.fit, tx: 0, ty: 0 })); return }
    if (e.pointerType === "touch") {
      if (py > 90) return onClose();
      if (Math.abs(px) > 70) return go(px < 0 ? 1 : -1);
      // a double tap zooms in and back; a single one leaves the picture be
      if (!d.moved) { const now = Date.now(); if (now - lastTap.current < 300) toggle(); lastTap.current = now }
      return;
    }
    if (!d.moved) onClose();
  };
  const wheel = (e: React.WheelEvent) => {
    // A mouse wheel zooms about the pointer; ⌘/Ctrl with a trackpad pinches; two fingers move a zoomed picture.
    if (e.ctrlKey || e.metaKey) zoom(e.deltaY < 0 ? 1 + Math.min(Math.abs(e.deltaY), 50) / 100 : 1 / (1 + Math.min(Math.abs(e.deltaY), 50) / 100), [e.clientX, e.clientY]);
    else if (e.deltaMode === 1 || (Math.abs(e.deltaY) >= 50 && e.deltaX === 0 && !zoomed())) zoom(Math.pow(1.15, clamp(-Math.sign(e.deltaY) * Math.max(1, Math.abs(e.deltaY) / 100), -4, 4)), [e.clientX, e.clientY]);
    else setZ(o => clampZ({ ...o, tx: o.tx - e.deltaX, ty: o.ty - e.deltaY }));
  };

  const s = size();
  const t = (x: string) => tr(editor, x);
  const fitOn = z.orig && Math.abs(z.scale - 1) < 0.01;
  let picEl = null;
  if (s && pic) {
    const sw = s[0] * z.scale, sh = s[1] * z.scale;
    const left = vp[0] / 2 + z.tx - sw / 2 + pull[0], top = vp[1] / 2 + z.ty - sh / 2 + pull[1];
    // unrotated box size, turned about its centre
    const [bw, bh] = z.rot % 2 ? [sh, sw] : [sw, sh];
    const frw = crop[2] - crop[0], frh = crop[3] - crop[1];
    picEl = <div className="qb-viewer-pic" style={{ left: left + (sw - bw) / 2, top: top + (sh - bh) / 2, width: bw, height: bh, transform: `rotate(${-90 * z.rot}deg)`, cursor: zoomed() ? "grab" : undefined }}>
      <img src={pic.url} alt="" draggable={false} style={{ left: -crop[0] * bw / frw, top: -crop[1] * bh / frh, width: bw / frw, height: bh / frh }} />
    </div>;
  }
  const n = ids.length;
  const tool = (key: string, icon: string, tip: string, enabled: boolean, f: () => void) =>
    <Tooltip key={key} label={tip}><button type="button" className="qb-viewer-tool" disabled={!enabled} aria-label={tip} onClick={e => { e.stopPropagation(); f() }}><Icon name={icon} size={18} /></button></Tooltip>;
  const dim = touch ? 1 - Math.min(Math.abs(pull[1]) / 300, 0.7) : 0.8;
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent title={t("查看图片")} className="qb-viewer" data-qb-image-keep="" onPointerDown={e => e.stopPropagation()}>
        <div className="qb-viewer-room" style={{ background: `rgb(0 0 0 / ${dim})`, cursor: chrome ? undefined : "none" }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}>
          {picEl}
          {!pic && !failed && <div className="qb-viewer-center"><Spinner size={40} className="qb-viewer-spin" /></div>}
          {failed && <div className="qb-viewer-center qb-viewer-failed"><Icon name="editor/image-broken" size={56} />{t("加载失败")}</div>}
          <button type="button" className="qb-viewer-close qb-viewer-chrome" style={{ opacity: touch || chrome ? 1 : 0 }} aria-label={t("关闭")} onClick={onClose}><Icon name="x" size={20} /></button>
          {!touch && <div className="qb-viewer-pillrow" style={{ opacity: chrome ? 1 : 0 }}>
            <div className="qb-viewer-pill qb-viewer-chrome" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
              {tool("prev", "editor/chevron-left", t("上一张"), ix > 0, () => go(-1))}
              <span className="qb-viewer-label">{ix + 1}/{n}</span>
              {tool("next", "editor/chevron-right", t("下一张"), ix + 1 < n, () => go(1))}
              <span className="qb-viewer-sep" />
              {tool("out", "editor/zoom-out", t("缩小"), z.scale > 0.1 + 1e-4, () => zoom(1 / 1.15))}
              <span className="qb-viewer-label" style={{ minWidth: 40 }}>{Math.round(z.scale * 100)}%</span>
              {tool("in", "editor/zoom-in", t("放大"), z.scale < 5 - 1e-4, () => zoom(1.15))}
              {fitOn ? tool("size", "editor/fit-page", t("适应页面"), true, toggle) : tool("size", "editor/one-to-one", t("原始尺寸"), true, toggle)}
              <span className="qb-viewer-sep" />
              {tool("rot", "editor/rotate-ccw-square", t("旋转"), true, rotate)}
              {tool("dl", "editor/download", t("下载"), !!pic, () => pic && download(pic.url, baseName(k.src)))}
            </div>
          </div>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
