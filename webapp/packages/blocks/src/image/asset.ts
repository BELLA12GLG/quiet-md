// An attachment's or picture's address: a web one as it is, a library one through the backend
// (`assetUrl`), asked for only once the block comes near the view (a long page of pictures loads
// what is seen first, as the desktop's decoder queue does).
import { useEffect, useState, type RefObject } from "react";
import type { BlockHost } from "../host";

const direct = (src: string, srcKind?: string) => srcKind === "href" || /^(https?|data|blob):/i.test(src);

/** Resolves `src` for the document open in `editor`. */
export async function assetUrl(editor: BlockHost, src: string, srcKind?: string): Promise<string> {
  if (direct(src, srcKind)) return src;
  if (!editor.backend) throw new Error("no backend");
  return editor.backend.assetUrl(editor.path, src);
}

/** Becomes true once `ref` is within a screen of the view, and stays so. */
export function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setNear(true); io.disconnect() } }, { rootMargin: "100% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, near]);
  return near;
}

/** 设置 › 网络与隐私 › 自动下载网络图片 off (the shell marks the page so): a web picture is fetched only once clicked (image.rs `Src::Blocked`). */
const held = (src: string, srcKind?: string) => (srcKind === "href" || /^https?:/i.test(src)) && !/^(data|blob):/i.test(src) && typeof document !== "undefined" && document.documentElement.dataset.remoteImages === "off";

export interface Asset { url: string | null; failed: boolean; blocked?: boolean; retry(): void }

/** The address of `src`, fetched once `near`; `retry` asks again (点击重试). */
export function useAsset(editor: BlockHost, src: string, srcKind: string | undefined, near: boolean): Asset {
  const [state, setState] = useState<{ url: string | null; failed: boolean; blocked?: boolean }>({ url: null, failed: false });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!near) return;
    if (!tries && held(src, srcKind)) { setState({ url: null, failed: false, blocked: true }); return; }
    let live = true;
    setState({ url: null, failed: false });
    assetUrl(editor, src, srcKind).then(
      u => live && setState({ url: tries && direct(src, srcKind) && !u.startsWith("data:") ? u + (u.includes("?") ? "&" : "?") + "retry=" + tries : u, failed: false }),
      () => live && setState({ url: null, failed: true }));
    return () => { live = false };
  }, [editor, src, srcKind, near, tries]);
  return { ...state, retry: () => setTries(t => t + 1) };
}

/** Saves `url` as `name` (下载). */
export function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url; a.download = name; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
}

/** A file's name from its source. */
export const baseName = (src: string) => decodeURIComponent(src.split(/[/?#]/).filter(Boolean).pop() ?? src);

/** True on a touch screen without a mouse (a phone, a tablet): taps stand in for hover. */
export const touchFirst = () => typeof matchMedia !== "undefined" && matchMedia("(hover: none)").matches;
