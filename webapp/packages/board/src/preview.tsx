// A board's static picture: what a block shows in the page and while Excalidraw loads, drawn by
// fdl_core (`boardSvg`: the desktop's `export_svg`, rough.js port and all) so it is the desktop's
// thumbnail, not a second renderer. Fitted as `board::render::paint_fit` fits it: the content
// centred, `PAD` around it, never enlarged. The SVG is inlined so its text uses the page's board
// fonts (installFonts); its ids are made unique per picture.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { engineWasm } from "./engine";
import { installFonts } from "./assets";
import { pictureUrl, type AssetHost } from "./convert";

/** `board::consts::font_family` → the CSS family string Excalidraw draws with (`getFontFamilyString`). */
const FAMILY: Record<number, string> = {
  1: `"Virgil", "Xiaolai", sans-serif, "Segoe UI Emoji"`, 2: `Helvetica, sans-serif, "Segoe UI Emoji"`, 3: `"Cascadia", monospace, "Segoe UI Emoji"`,
  5: `"Excalifont", "Xiaolai", sans-serif, "Segoe UI Emoji"`, 6: `"Nunito", sans-serif, "Segoe UI Emoji"`, 7: `"Lilita One", sans-serif, "Segoe UI Emoji"`,
  8: `"Comic Shanns", monospace, "Segoe UI Emoji"`, 9: `"Liberation Sans", Arial, sans-serif, "Segoe UI Emoji"`,
};
export function fontString(size: number, family: number) { return `${size}px ${FAMILY[family] ?? FAMILY[5]}` }

let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
/** Text widths as the browser lays them out with the board fonts (what Excalidraw measures with). */
export function measure(text: string, size: number, family: number): number {
  ctx ??= typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1).getContext("2d") : document.createElement("canvas").getContext("2d");
  if (!ctx) return text.length * size * 0.55;
  ctx.font = fontString(size, family);
  return ctx.measureText(text).width;
}

/** Wait for the faces a scene's text uses (only the subsets its characters need). */
export async function fontsFor(elements: any[]) {
  if (typeof document === "undefined" || !document.fonts) return;
  installFonts();
  const by = new Map<number, string>();
  for (const e of elements) if (e?.type === "text" && !e.isDeleted) by.set(e.fontFamily ?? 5, (by.get(e.fontFamily ?? 5) ?? "") + (e.text ?? ""));
  await Promise.all([...by].map(([f, t]) => document.fonts.load(fontString(20, f), t || "a").catch(() => [])));
}

let seq = 0;
/** Ids inside one inlined SVG made its own, so several on a page don't share masks and clips. */
function uniqueIds(svg: string): string {
  const p = `qb${++seq}-`;
  return svg.replace(/\bid="([^"]+)"/g, `id="${p}$1"`).replace(/url\(#([^)]+)\)/g, `url(#${p}$1)`).replace(/href="#([^"]+)"/g, `href="#${p}$1"`);
}

export interface Picture { svg: string; width: number; height: number; background: string }

/** A scene's picture (`boardSvg`), images from the library through the backend. */
export async function boardPicture(scene: string, dark: boolean, host: AssetHost): Promise<Picture | null> {
  const w = await engineWasm();
  let elements: any[] = [];
  try { elements = JSON.parse(scene).elements ?? [] } catch { return null }
  const paths: Record<string, { path: string }> = JSON.parse(w.boardFiles(scene));
  const hrefs: Record<string, string> = {};
  await Promise.all([fontsFor(elements), ...Object.entries(paths).map(async ([id, f]) => { const u = await pictureUrl(host, f.path); if (u) hrefs[id] = u })]);
  const svg = w.boardSvg(scene, dark, JSON.stringify(hrefs), measure);
  if (!svg) return null;
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  const bg = /<rect x="0" y="0" width="[\d.]+" height="[\d.]+" fill="([^"]+)"/.exec(svg)?.[1] ?? (dark ? "#121212" : "#ffffff");
  return { svg: uniqueIds(svg), width: m ? +m[1]! : 0, height: m ? +m[2]! : 0, background: bg };
}

/** Room around the drawing in a block (`editor::board::PAD`). */
export const PAD = 16;
/** Upstream's DEFAULT_EXPORT_PADDING, around the content inside the SVG. */
const EXPORT_PADDING = 10;

/** The picture fitted into its box: `paint_fit` (zoom ≤ 1, content centred, `pad` around). */
export function BoardPicture({ pic, pad = PAD, style, className }: { pic: Picture; pad?: number; style?: CSSProperties; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    setSize([el.clientWidth, el.clientHeight]);
    return () => ro.disconnect();
  }, []);
  const html = useMemo(() => ({ __html: pic.svg }), [pic.svg]);
  let scale = 1;
  if (size) {
    const cw = Math.max(1, pic.width - EXPORT_PADDING * 2), ch = Math.max(1, pic.height - EXPORT_PADDING * 2);
    scale = Math.max(0.01, Math.min((size[0] - pad * 2) / cw, (size[1] - pad * 2) / ch, 1));
  }
  return (
    <div ref={box} className={className} style={{ position: "absolute", inset: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", ...style }}>
      <div className="qb-picture" style={{ width: pic.width * scale, height: pic.height * scale, flex: "none", visibility: size ? "visible" : "hidden" }} dangerouslySetInnerHTML={html} />
    </div>
  );
}

/** The picture of `scene`, redrawn when it or the look changes; null until drawn (or for no scene). */
export function usePicture(scene: string | null, dark: boolean, host: AssetHost): Picture | null | undefined {
  const [pic, setPic] = useState<Picture | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    if (scene == null) { setPic(null); return }
    boardPicture(scene, dark, host).then(p => { if (live) setPic(p) }, () => { if (live) setPic(null) });
    return () => { live = false };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, dark, host.backend, host.docPath]);
  return pic;
}

/** Whether a scene has nothing on it (the block then says 空画板). */
export function isEmptyScene(scene: string): boolean {
  try { return !(JSON.parse(scene).elements ?? []).some((e: any) => !e.isDeleted) } catch { return true }
}

/** Texts whose saved box is narrower than their lines as the browser draws them (a board saved
 * with other metrics) widened in place, the alignment kept: Excalidraw draws a text clipped to its
 * box, the desktop doesn't. The lines aren't wrapped again, as the desktop keeps them. */
export function widenTexts<T extends { type: string; isDeleted?: boolean }>(elements: readonly T[]): T[] {
  return elements.map(e => {
    const t = e as any;
    if (t.type !== "text" || t.isDeleted || !t.text) return e;
    const w = Math.max(...String(t.text).split("\n").map((l: string) => measure(l, t.fontSize ?? 20, t.fontFamily ?? 5)));
    if (!(w > t.width + 0.5)) return e;
    const dx = t.textAlign === "center" ? (w - t.width) / 2 : t.textAlign === "right" ? w - t.width : 0;
    return { ...t, width: w, x: t.x - dx };
  });
}
