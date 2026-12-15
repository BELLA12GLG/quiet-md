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
