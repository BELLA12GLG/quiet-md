// The desktop's colour arithmetic (src/theme.rs: `adapt`/`to_dark`, `lift`, `lift_on`, `under_white`,
// OKLab with Ottosson's matrices digit for digit) for the few colours the token file can't hold: a
// button's palette and a countdown's tiles are computed from a light-look colour per look, and a
// reminder's status colour is lifted to read on the dark page. Everything else is a CSS variable.
import { useSyncExternalStore } from "react";

type RGB = [number, number, number];

export const hexRgb = (h: string): RGB | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return null;
  const v = parseInt(m[1]!, 16);
  return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255];
};
export const css = ([r, g, b]: RGB) => "#" + [r, g, b].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");

function oklab(r: number, g: number, b: number): RGB {
  const lin = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  [r, g, b] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
function srgb(l: number, a: number, b: number): RGB {
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, s_ = (l - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const enc = (v: number) => { v = Math.min(1, Math.max(0, v)); return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055 };
  return [enc(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_), enc(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_), enc(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.7076147010 * s_)];
}
const lum = ([r, g, b]: RGB) => { const ch = (v: number) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b) };
const contrast = (x: RGB, y: RGB) => { const [a, b] = [lum(x), lum(y)]; return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };

/** `theme::to_dark`: lightness mirrored in OKLab, vivid colours keep theirs within 0.62–0.86. */
function toDark(c: RGB): RGB {
  const [ll, oa, ob] = oklab(...c);
  const chroma = Math.hypot(oa, ob);
  const mirror = Math.min(1, Math.max(0, 1.137 - 0.907 * ll));
  let t = Math.min(1, Math.max(0, (chroma - 0.04) / 0.10));
  t = t * t * (3 - 2 * t);
  return srgb(mirror + (Math.min(0.86, Math.max(0.62, ll)) - mirror) * t, oa, ob);
}
/** `theme::adapt`: the colour the dark look draws for light-look colour `c`. */
export const adapt = (c: RGB, dark: boolean): RGB => dark ? toDark(c) : c;

/** Raise OKLab lightness until `ok`, with the desktop's antialiasing margin applied by the caller. */
function raise(c: RGB, ok: (x: RGB) => boolean): RGB {
  const [l, a, b] = oklab(...c);
  for (let up = l; up < 0.98;) { up = Math.min(0.98, up + 0.01); const x = srgb(up, a, b); if (ok(x)) return x }
  return srgb(0.98, a, b);
}
/** `theme::lift`: text in colour on the dark page, raised until it reads `min`:1 (light look: as is). */
export function lift(c: RGB, min: number, dark: boolean): RGB {
  if (!dark) return c;
  const page = toDark([1, 1, 1]);
  if (contrast(c, page) >= min) return c;
  return raise(c, x => contrast(x, page) >= min * 1.15);
}
/** `theme::lift_on`: `fg` raised until it reads `min`:1 on `bg`. */
export const liftOn = (fg: RGB, bg: RGB, min: number): RGB => contrast(fg, bg) >= min ? fg : raise(fg, x => contrast(x, bg) >= min * 1.15);
/** `theme::under_white`: a fill lowered until white on it reads `min`:1. */
export function underWhite(fill: RGB, min: number): RGB {
  const w: RGB = [1, 1, 1];
  if (contrast(fill, w) >= min) return fill;
  const [l, a, b] = oklab(...fill);
  for (let down = l; down > 0.2;) { down -= 0.01; const x = srgb(down, a, b); if (contrast(x, w) >= min * 1.1) return x }
  return srgb(0.2, a, b);
}

/** The document's look: `[data-theme=dark]` on <html>, else the system's when no theme is set (the tokens' rule). */
function isDark() {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}
function subscribe(l: () => void) {
  const mo = new MutationObserver(l);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const mq = matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", l);
  return () => { mo.disconnect(); mq.removeEventListener("change", l) };
}
/** True in the dark look; redraws when it changes. */
export const useDark = () => useSyncExternalStore(subscribe, isDark, () => false);

/** A token's light-look value (a probe under `[data-theme=light]`, which the token file defines). */
const lightCache = new Map<string, RGB | null>();
export function lightToken(name: string): RGB | null {
  if (lightCache.has(name)) return lightCache.get(name)!;
  const probe = document.createElement("span");
  probe.dataset.theme = "light";
  probe.style.display = "none";
  document.body.appendChild(probe);
  const v = hexRgb(getComputedStyle(probe).getPropertyValue(name));
  probe.remove();
  lightCache.set(name, v);
  return v;
}
