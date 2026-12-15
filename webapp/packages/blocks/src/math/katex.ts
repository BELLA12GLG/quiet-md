// KaTeX (260 KB, and its fonts' CSS) only once a page shows math: fetched on first use; what asked
// for it draws again when it is in (`useKatex`). A page without math never loads it.
import { useSyncExternalStore } from "react";

type Katex = typeof import("katex").default;
let k: Katex | null = null, loading: Promise<void> | null = null;
const waiting = new Set<() => void>();

export function loadKatex(): Promise<void> {
  return loading ??= Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([m]) => { k = m.default; for (const f of waiting) f(); });
}
/** KaTeX, or null until it has loaded; `want` (math to draw) starts the load. */
export function useKatex(want = true): Katex | null {
  if (want && !k) void loadKatex();
  return useSyncExternalStore((f) => { waiting.add(f); return () => void waiting.delete(f); }, () => k, () => k);
}
