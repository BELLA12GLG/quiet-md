// The board open for editing: Excalidraw fetched on first use (its ~2 MB and CSS out of the first
// bundle), the static picture standing in until it is up. Used full-window by a block (BoardOverlay)
// and full-page by a `.excalidraw` file (BoardFilePage).
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import type { AssetHost } from "./convert";
import type { ExcalidrawViewProps } from "./excalidraw-view";
import { BoardPicture, usePicture } from "./preview";

const View = lazy(() => import("./excalidraw-view"));

/** Start fetching Excalidraw (a block under the pointer, a board file in the list): opening is then instant. */
export function preloadBoard() { void import("./excalidraw-view") }

/** Phones (Excalidraw's mobile layout: the tools at the foot, panels as sheets). */
export function usePhone(): boolean {
  const q = "(max-width: 600px), (pointer: coarse) and (max-height: 500px)";
  const [m, setM] = useState(() => typeof matchMedia !== "undefined" && matchMedia(q).matches);
  useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const mq = matchMedia(q);
    const f = () => setM(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return m;
}

function Standin({ scene, dark, host }: { scene: string | null; dark: boolean; host: AssetHost }) {
  const pic = usePicture(scene, dark, host);
  return <div className="qb-standin" style={{ background: pic?.background }}>{pic && <BoardPicture pic={pic} pad={80} />}</div>;
}

/** Excalidraw over `scene`, the picture of `standin` (the compact scene) while it loads. */
export function BoardEditor(p: ExcalidrawViewProps & { standin?: string | null; children?: ReactNode }) {
  const phone = usePhone();
  return (
    <div className="qb-editor">
      <Suspense fallback={<Standin scene={p.standin ?? (p.isFile ? null : p.scene)} dark={p.dark} host={p.host} />}>
        <View {...p} phone={p.phone ?? phone} />
      </Suspense>
      {p.children}
    </div>
  );
}
