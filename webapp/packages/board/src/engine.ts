// The wasm engine (L1, @quiet/core) for what boards need from fdl_core: `boardFile`, `boardScene`,
// `boardSvg`, `boardFiles`, `boardFromClipboard`. Loaded once, shared with the editor (loadEngine
// keeps one instance); a host that loads it with options of its own does so first.
import { loadEngine, type EngineExt } from "@quiet/core/engine";

let engine: Promise<EngineExt> | null = null;
export function engineWasm(): Promise<EngineExt["wasm"]> {
  const e = engine ??= loadEngine();
  return e.then(x => x.wasm);
}
/** Hand over an engine the host already has (tests, Node). */
export function useEngine(e: EngineExt | Promise<EngineExt>) { engine = Promise.resolve(e) }
