// A board between our formats and Excalidraw's, always through fdl_core's `whiteboard` (the wasm
// engine), so what the page writes is what the desktop writes (docs/design/whiteboard-excalidraw.md
// 存储): a document's block holds the compact scene (`{"elements":[…],"files":{…}}`, images as
// `.assets` paths), a `.excalidraw` file the official JSON. Excalidraw gets the official JSON with
// every picture as a data URL (its `BinaryFileData`); what it hands back goes through
// `serializeAsJSON`, new pictures into `.assets` by `Backend.putAsset`, and `boardScene` writes it
// the desktop's way (deleted elements left out, elements one per line in fractional-index order,
// upstream's key order, unknown keys kept).
import type { Backend } from "@quiet/backend";
import { engineWasm } from "./engine";

/** Excalidraw's `BinaryFileData` (kept loose so this module needs no Excalidraw types). */
export interface FileData { id: string; mimeType: string; dataURL: string; created: number; lastRetrieved?: number; [k: string]: unknown }
/** A scene as Excalidraw takes it (`initialData`). */
export interface ExScene { elements: any[]; appState: Record<string, unknown>; files: Record<string, FileData> }

/** Where a board's pictures live: the document (for `assetUrl` / `putAsset`), or nowhere (pictures stay inline). */
export interface AssetHost { backend: Backend | null; docPath: string | null }

/** What the scene had on disk for each picture (its record, `path` and all): kept as it was. */
export type FileRecords = Map<string, Record<string, unknown>>;

/** The official JSON of a block's scene (`boardFile`). */
export async function sceneToFile(scene: string): Promise<string> { return (await engineWasm()).boardFile(scene) }
/** A `.excalidraw` file as a block's scene (`boardScene`). */
export async function fileToScene(file: string): Promise<string> { return (await engineWasm()).boardScene(file) }

const urls = new Map<string, Promise<string | null>>();
/** A library picture as a data URL (Excalidraw draws and exports from those). Cached by document and path. */
async function pictureData(host: AssetHost, path: string, mime: string): Promise<string | null> {
  if (!host.backend || !host.docPath) return null;
  const key = `${host.docPath}\0${path}`;
  let p = urls.get(key);
  if (!p) {
    p = (async () => {
      try {
        const url = await host.backend!.assetUrl(host.docPath!, path);
        if (url.startsWith("data:")) return url;
        // (typed as the scene says: a blob: URL often carries no type, and the data URL's is what Excalidraw reads)
        const blob = new Blob([await (await fetch(url)).arrayBuffer()], { type: mime });
        return await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(blob) });
      } catch { urls.delete(key); return null }
    })();
    urls.set(key, p);
  }
  return p;
}

/** A library picture as a URL the page shows (the static preview's `<image href>`). */
export async function pictureUrl(host: AssetHost, path: string): Promise<string | null> {
  if (!host.backend || !host.docPath) return null;
  try { return await host.backend.assetUrl(host.docPath, path) } catch { return null }
}

/** A scene (compact, or a file's official JSON) as Excalidraw's `initialData`, plus the pictures'
 *  records to write back unchanged. */
export async function toExcalidraw(scene: string, host: AssetHost, isFile = false): Promise<{ data: ExScene; records: FileRecords }> {
  const w = await engineWasm();
  const file = JSON.parse(isFile ? w.boardFile(w.boardScene(scene)) : w.boardFile(scene));
  const records: FileRecords = new Map();
  const files: Record<string, FileData> = {};
  await Promise.all(Object.entries<Record<string, unknown>>(file.files ?? {}).map(async ([id, f]) => {
    records.set(id, f);
    const dataURL = typeof f.dataURL === "string" ? f.dataURL : typeof f.path === "string" ? await pictureData(host, f.path, (f.mimeType as string) ?? "application/octet-stream") : null;
    if (!dataURL) return;
    files[id] = { ...f, id: (f.id as string) ?? id, mimeType: (f.mimeType as string) ?? "application/octet-stream", dataURL, created: (f.created as number) ?? 0 };
  }));
  return { data: { elements: file.elements ?? [], appState: file.appState ?? {}, files }, records };
}

/** Element keys upstream 0.18.1 still keeps on the element while drawing that the desktop's model
 *  (crates/core/src/board/types.rs, ported at 3a317b5) holds in the editor instead: not written. */
const TRANSIENT = ["lastCommittedPoint"];

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp", "image/svg+xml": "svg" };

export function dataBytes(url: string): Uint8Array | null {
  const m = /^data:[^;,]*(;base64)?,(.*)$/s.exec(url);
  if (!m) return null;
  if (!m[1]) return new TextEncoder().encode(decodeURIComponent(m[2]!));
  const bin = atob(m[2]!);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** What Excalidraw's `serializeAsJSON(elements, appState, {}, "local")` gave (the official JSON,
 *  without pictures), with `files` (its BinaryFiles) beside it, as the compact scene the desktop
 *  writes. Pictures already on disk keep their records; new ones (pasted, dropped, inserted) go
 *  into `.assets` with `putAsset` and are named by their path, as the desktop's
 *  `store_inline_files`; with no backend they stay inline. `records` gains the new ones. */
export async function fromExcalidraw(json: string, files: Record<string, FileData>, records: FileRecords, host: AssetHost): Promise<string> {
  const w = await engineWasm();
  const file = JSON.parse(json);
  const used = new Set<string>();
  for (const e of file.elements ?? []) {
    if (e.type === "image" && e.fileId && !e.isDeleted) used.add(e.fileId);
    for (const k of TRANSIENT) delete e[k];
  }
  const out: Record<string, Record<string, unknown>> = {};
  const stores = !!(host.backend && host.docPath);
  for (const [id, r] of records) if (!(stores && typeof r.dataURL === "string" && r.path == null)) out[id] = r;
  for (const id of used) {
    if (out[id]) continue;
    const old = records.get(id);
    const f = files[id] ?? (typeof old?.dataURL === "string" ? { ...old, id, mimeType: old.mimeType as string, dataURL: old.dataURL, created: old.created as number } as FileData : undefined);
    if (!f?.dataURL) continue;
    const ext = EXT[f.mimeType] ?? null;
    const bytes = ext ? dataBytes(f.dataURL) : null;
    let rec: Record<string, unknown>;
    if (bytes && stores) {
      const path = await host.backend!.putAsset(host.docPath!, `${id}.${ext}`, bytes);
      rec = { mimeType: f.mimeType, id, path, created: f.created ?? Date.now() };
    } else rec = { mimeType: f.mimeType, id, dataURL: f.dataURL, created: f.created ?? Date.now() };
    if (f.lastRetrieved != null) rec.lastRetrieved = f.lastRetrieved;
    records.set(id, rec);
    out[id] = rec;
  }
  file.files = out;
  return w.boardScene(JSON.stringify(file));
}

/** The `.excalidraw` file the desktop writes for a scene (`Board::file_json`). */
export async function fileJson(scene: string): Promise<string> { return (await engineWasm()).boardFile(scene) }

/** Board JSON from the clipboard (ours, excalidraw.com's, or a whole `.excalidraw`) as a scene; null for anything else. */
export async function sceneFromClipboard(text: string): Promise<string | null> { return (await engineWasm()).boardFromClipboard(text) ?? null }

/** An empty board's scene, as `Board::default().scene_json()` writes it. */
export const EMPTY_SCENE = '{"elements":[],"files":{}}';
