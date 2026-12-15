// Where the board's own files are served: Excalidraw's fonts (and its lazily loaded locales and
// workers) from our origin, not a CDN, so boards work offline and in the app's CSP. The host
// serves `@excalidraw/excalidraw/dist/prod/` under one path (`quietBoardAssets()` in ../vite.ts
// does it for Vite) and Excalidraw reads `window.EXCALIDRAW_ASSET_PATH`; the static preview's
// @font-face rules (the same files, FONT_FACES) are put in the page once.
import { FONT_FACES } from "./fonts.gen";

declare global { interface Window { EXCALIDRAW_ASSET_PATH?: string | string[] } }

let base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
base = `${base.replace(/\/?$/, "/")}excalidraw/`;

/** Serve the assets from `url` (ending in /) instead of `<BASE_URL>excalidraw/`. Call before any board shows. */
export function setAssetPath(url: string) { base = url.replace(/\/?$/, "/"); if (typeof window !== "undefined") window.EXCALIDRAW_ASSET_PATH = base }
export function assetPath() { return base }

let fontsIn = false;
/** The board fonts as @font-face rules in the page (Excalifont, Xiaolai by unicode range, Virgil,
 *  Nunito, Lilita One, Comic Shanns, Cascadia, Liberation Sans): what the preview's SVG text names. */
export function installFonts() {
  if (typeof window === "undefined") return;
  window.EXCALIDRAW_ASSET_PATH ??= base;
  if (fontsIn) return;
  fontsIn = true;
  const css = FONT_FACES.map(f => `@font-face{font-family:"${f.family}";src:url("${base}${f.file}") format("woff2");font-display:swap;${f.range ? `unicode-range:${f.range};` : ""}${f.weight ? `font-weight:${f.weight};` : ""}}`).join("\n");
  const s = document.createElement("style");
  s.dataset.quietBoardFonts = "";
  s.textContent = css;
  document.head.appendChild(s);
}
