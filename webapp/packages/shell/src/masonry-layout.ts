// Where each card of a 瀑布流 goes (src/masonry/layout.rs): every card at its column's width and its
// own shape, put under the column that ends highest so far, in order; so the columns end about level
// and the order still reads left to right, top to bottom.

/** A card no flatter than 3:1 nor taller than 1:3: a panorama or a long screenshot keeps a card a
 *  glance can take in, cropped to it (the viewer shows it whole). */
export const MIN_RATIO = 1 / 3, MAX_RATIO = 3;

export interface Layout {
  colW: number;
  /** How wide the columns run, gaps between: at most the width given. */
  width: number;
  /** Each card's x, y, width and height from the area's top left. */
  rects: [number, number, number, number][];
  height: number;
}

/** As many columns as fit at least `target` wide in `width`, `gap` between columns and between cards:
 *  as the 宫格 counts them, so a column only widens from `target` until one more fits, never shrinks below it. */
export function columns(width: number, target: number, gap: number): [number, number] {
  const cols = Math.max(1, Math.floor((width + gap) / (target + gap)));
  return [cols, Math.max(1, (width - gap * (cols - 1)) / cols)];
}

/** A card's height at `w` wide for a picture of width / height `ratio`, whole points. */
export function cardH(w: number, ratio: number): number {
  const r = Number.isFinite(ratio) && ratio > 0 ? Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio)) : 1;
  return Math.max(1, Math.round(w / r));
}

/** `ratios`: each card's width / height. */
export function layout(ratios: number[], width: number, target: number, gap: number): Layout {
  const [cols, w] = columns(width, target, gap);
  const colW = Math.floor(w);
  const ends = new Array<number>(cols).fill(0);
  const rects = ratios.map((r): [number, number, number, number] => {
    let c = 0;
    for (let i = 1; i < cols; i++) if (ends[i]! < ends[c]!) c = i;
    const y = ends[c]!, h = cardH(colW, r);
    ends[c] = y + h + gap;
    return [c * (colW + gap), y, colW, h];
  });
  return { colW, width: cols * colW + (cols - 1) * gap, rects, height: Math.max(0, Math.max(0, ...ends) - gap) };
}

// ---- a folder's 瀑布流 settings (masonry/mod.rs Look): the sliders' places, 0–1, and 显示子文件夹里的图片

/** The 大小 slider: a column this wide at its left end and at its right. */
export const SIZE: [number, number] = [120, 420];
export const SIZE_DEFAULT = 0.4;
/** The 间距 slider: no gap at its left end, this much at its right. */
export const GAP_MAX = 24;
export const GAP_DEFAULT = 1 / 3;
export interface MasonryLook { size?: number; gap?: number; deep?: boolean }
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const lookSize = (l: MasonryLook | undefined) => clamp01(l?.size ?? SIZE_DEFAULT);
export const lookGap = (l: MasonryLook | undefined) => clamp01(l?.gap ?? GAP_DEFAULT);
/** The column the 大小 slider asks for, in points. */
export const lookColumn = (l: MasonryLook | undefined) => SIZE[0] + (SIZE[1] - SIZE[0]) * lookSize(l);
/** The gap the 间距 slider asks for, whole points. */
export const lookSpacing = (l: MasonryLook | undefined) => Math.round(GAP_MAX * lookGap(l));

/** A folder never given a view opens as 瀑布流 when it holds at least 4 pictures and they are at least
 *  half of what it lists besides its folders (masonry/mod.rs AUTO). */
export const autoMasonry = (pictures: number, others: number) => pictures >= 4 && pictures / Math.max(1, pictures + others) >= 0.5;
