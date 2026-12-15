// How big a picture shows: src/editor/image.rs `geometry` over fdl_core::picture's rule, so a
// picture set to 50% on the desktop shows at 50% here. A crop is [left, top, right, bottom] as
// fractions of the whole image (DocxXML `crop`); `width`/`height` are the visible part's shown size.
import type { BlockHost } from "../host";
import type { BlockId } from "@quiet/core";

export type Rect = [number, number, number, number];
export interface ImageKind { t: "image"; src: string; srcKind?: string; width: number | null; height: number | null; caption: string | null; crop: Rect | null; share: number | null }

export const MIN = 32;
export const FULL: Rect = [0, 0, 1, 1];
/** A picture whose size isn't known yet. */
const FALLBACK: [number, number] = [480, 270];

export const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** A crop that is in range, ordered and not the whole image. */
export function validCrop(c: Rect | null | undefined): Rect | null {
  if (!c || c.length !== 4 || !c.every(v => v >= 0 && v <= 1) || !(c[0] < c[2] && c[1] < c[3])) return null;
  return c.every((v, i) => v === FULL[i]) ? null : c;
}

/** fdl_core::picture::shown_width. */
export function shownWidth(width: number | null, share: number | null, natural: number | null, column: number, inRow: boolean): number | null {
  const wanted = inRow ? column : share != null && share > 0 && share <= 1 ? Math.round(column * share) : width != null && width > 0 ? width : null;
  const w = wanted ?? (natural != null && natural > 0 ? natural : null);
  return w == null ? null : clamp(w, MIN, Math.max(column, MIN));
}

export interface Geo { w: number; h: number; fw: number; fh: number; crop: Rect }

export function geometry(k: ImageKind, inRow: boolean, natural: [number, number] | null, container: number): Geo {
  const c = validCrop(k.crop) ?? FULL;
  const frw = c[2] - c[0], frh = c[3] - c[1];
  const { width, height } = k;
  let w: number, h: number;
  if (width && height && width > 0 && height > 0) [w, h] = [width, height];
  else if (width && width > 0 && natural && natural[0] > 0) [w, h] = [width, width * (natural[1] * frh) / (natural[0] * frw)];
  else if (natural && natural[0] > 0 && natural[1] > 0) [w, h] = [natural[0] * frw, natural[1] * frh];
  // (not loaded yet: its set width at the fallback's shape, so the page doesn't jump sideways)
  else if (width && width > 0) [w, h] = [width, width * FALLBACK[1] / FALLBACK[0]];
  else [w, h] = FALLBACK;
  const dw = shownWidth(w, k.share, null, container, inRow) ?? w;
  const dh = h * dw / w;
  return { w: dw, h: dh, fw: dw / frw, fh: dh / frh, crop: c };
}

/** The whole image while cropping: the same zoom, kept to the column. */
export function cropDisplay(g: Geo, container: number): [number, number] {
  const s = Math.min(Math.max(container, MIN) / g.fw, 1);
  return [g.fw * s, g.fh * s];
}

/** The viewer's first zoom (image.rs `fit_scale`): a tall strip at a column's width from its top,
 *  anything else whole, small ones enlarged up to a cap. */
export function fitScale(w: number, h: number, vw: number, vh: number): number {
  if (h / w > 2.4 && h >= vh && w > 400) return Math.min(520, 0.95 * vw) / w;
  const cap = w < 400 || h < 400 ? 2.55 : w < 800 || h < 800 ? 2 : 1;
  return Math.min(cap, 0.95 * vw / w, 0.9 * vh / h);
}

// ---- where a block sits (the contract's RenderBlock has no parent): one walk per generation

const trees = new WeakMap<object, { gen: number; parent: Map<BlockId, BlockId>; order: BlockId[] }>();
function tree(editor: BlockHost) {
  const s = editor.session;
  const gen = s.generation();
  let t = trees.get(s);
  if (t && t.gen === gen) return t;
  t = { gen, parent: new Map(), order: [] };
  const walk = (ids: BlockId[], up: BlockId | null) => {
    for (const id of ids) {
      const b = s.block(id);
      if (up != null) t!.parent.set(id, up);
      if (b.kind.t === "image") t!.order.push(id);
      walk(b.children, id);
    }
  };
  walk(s.roots(), null);
  trees.set(s, t);
  return t;
}

/** In a row of pictures (fdl_core::picture::picture_row): each fills its column. */
export function inPictureRow(editor: BlockHost, id: BlockId): boolean {
  const t = tree(editor);
  const col = t.parent.get(id), grid = col != null ? t.parent.get(col) : undefined;
  if (grid == null) return false;
  const s = editor.session, g = s.block(grid);
  return g.kind.t === "grid" && g.children.length >= 2 && g.children.every(c => {
    const cb = s.block(c);
    return cb.kind.t === "column" && cb.children.length > 0 && cb.children.every(i => s.block(i).kind.t === "image");
  });
}

/** Every picture of the document in order: the viewer pages through them. */
export const allImages = (editor: BlockHost): BlockId[] => tree(editor).order;
