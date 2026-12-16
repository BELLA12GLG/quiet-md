// Text and highlight colours applied (the format bar's 颜色, ⌘⌥H, ⌃⌥1–8): view.rs apply_color. The last
// pair applied is ⌘⌥H's, in every note (settings::remember_last_colors, a yellow highlight before any);
// the shell keeps it with the other preferences when it hands `lastColors` in, this browser's storage
// otherwise. `undefined` leaves that half as it is; `null` takes it off.
import type { EditorApi } from "./api";

export type ColorPair = { text: string | null; bg: string | null };
const KEY = "quiet.lastColors";
let mem: ColorPair | null = null;

export function lastColors(api: EditorApi): ColorPair {
  if (api.lastColors) return api.lastColors.get() ?? { text: null, bg: "light-yellow" };
  if (!mem) { try { mem = JSON.parse(localStorage.getItem(KEY) ?? "null") } catch { mem = null } }
  return mem ?? { text: null, bg: "light-yellow" };
}

export function applyColor(api: EditorApi, text: string | null | undefined, bg: string | null | undefined) {
  // a Markdown file keeps no colours (view.rs apply_color)
  if (api.markdown) return;
  const was = lastColors(api);
  const now = { text: text === undefined ? was.text : text, bg: bg === undefined ? was.bg : bg };
  if (api.lastColors) api.lastColors.set(now);
  else { mem = now; try { localStorage.setItem(KEY, JSON.stringify(now)) } catch { /* private mode: this session only */ } }
  api.exec({ op: "setColor", color: text as string | null, bg: bg as string | null });
}

// --- 自定义 and 我的配色 (overlays.rs custom_colors / my_colors) --------------------------------------------
// Both the desktop's preferences (settings.rs custom_colors, color_presets): per device, not the library.
// The shell keeps them (recentColors, colorPresets / setColorPresets); without it this browser does.

const RECENT_KEY = "quiet.recentColors", PRESETS_KEY = "quiet.colorPresets";
const stored = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "null") ?? d } catch { return d } };
const store = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* private mode */ } };

/** How many 最近使用 and 我的配色 hold (settings::CUSTOM_COLORS, COLOR_PRESETS). */
export const limits = (api: EditorApi) => { let p; try { p = api.engine?.()?.colorPalette?.() } catch { p = undefined } return { recent: p?.recentMax ?? 8, presets: p?.presetMax ?? 8 } };

export function recentColors(api: EditorApi): readonly string[] {
  return api.recentColors ? api.recentColors.get() : stored<string[]>(RECENT_KEY, []);
}
/** A colour of one's own picked: first in 最近使用, once (settings::remember_color). */
export function rememberColor(api: EditorApi, hex: string) {
  if (api.recentColors) return api.recentColors.remember(hex);
  store(RECENT_KEY, [hex, ...recentColors(api).filter(c => c !== hex)].slice(0, limits(api).recent));
}

export function colorPresets(api: EditorApi): ColorPair[] {
  return api.colorPresets ? api.colorPresets() : stored<ColorPair[]>(PRESETS_KEY, []);
}
export function setColorPresets(api: EditorApi, list: ColorPair[]) {
  if (api.setColorPresets) api.setColorPresets(list); else store(PRESETS_KEY, list);
}
/** 我的配色 shows once a colour has been applied or a pair kept (never before the first colour). */
export function anyColorYet(api: EditorApi): boolean {
  if (colorPresets(api).length) return true;
  if (api.lastColors) return api.lastColors.get() != null;
  try { return localStorage.getItem(KEY) != null } catch { return false }
}

/** A colour typed in the hex field (`#3370FF`, `3370ff`, `#37f`) as written, or null (palette::custom_from_input). */
export function customColor(api: EditorApi, input: string): string | null {
  const e = api.engine?.();
  if (e?.customColor) try { return e.customColor(input) } catch { /* a build without it */ }
  const m = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(m)) return `#${m}`;
  if (/^[0-9a-f]{3}$/.test(m)) return `#${[...m].map(c => c + c).join("")}`;
  return null;
}

/** The picker's grid (overlays.rs custom_grid): twelve hues at five lightnesses, then twelve greys. */
export const CUSTOM_GRID: string[][] = (() => {
  const hex = (h: number, s: number, l: number) => {
    const a = s * Math.min(l, 1 - l), f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)) };
    return "#" + [f(0), f(8), f(4)].map(x => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("");
  };
  const rows = [0.85, 0.7, 0.55, 0.42, 0.3].map(l => Array.from({ length: 12 }, (_, i) => hex(i * 30, l > 0.8 ? 0.9 : 0.75, l)));
  rows.push(Array.from({ length: 12 }, (_, i) => hex(0, 0, i / 11)));
  return rows;
})();
