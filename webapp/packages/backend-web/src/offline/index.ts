// Registers the offline app shell's Service Worker (the Vite plugin `quietOffline` writes it):
// the app opens without the network the second time on. `onUpdate`: a new build is ready, applied
// when this tab reloads (or at once with `apply()`).
export function registerOffline(o: { url?: string; onUpdate?: (apply: () => void) => void } = {}): void {
  if (!("serviceWorker" in navigator) || import.meta.env?.DEV) return;
  const go = async () => {
    try {
      const reg = await navigator.serviceWorker.register(o.url ?? "/sw.js", { scope: "/" });
      const ready = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) o.onUpdate?.(() => { w.postMessage("skipWaiting"); location.reload(); }); };
      if (reg.waiting) ready(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w?.addEventListener("statechange", () => { if (w.state === "installed") ready(w); });
      });
    } catch (e) { console.warn("offline shell", e); }
  };
  // After the page's load (not to compete with it for the network); a module that awaited past it registers at once.
  if (document.readyState === "complete") go(); else addEventListener("load", go, { once: true });
}
