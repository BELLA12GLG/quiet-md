// @quiet/board (L8): boards on the web. The official @excalidraw/excalidraw, read and written
// through fdl_core's `whiteboard` (wasm) so a board drawn here is byte for byte what the desktop
// writes. See docs/design/web-stack.md, docs/design/whiteboard-excalidraw.md, README.md here.
import "./styles.css";
import type { ComponentType } from "react";
import { BoardBlock, type BoardSlotProps } from "./block";

export { BoardBlock, BoardOverlay, type BoardHost, type BoardSlotProps } from "./block";
export { BoardFile, BoardFileView, type BoardFileProps } from "./page";
export { BoardEditor, preloadBoard } from "./editor";
export { BoardPicture, boardPicture, usePicture, isEmptyScene, type Picture } from "./preview";
export { toExcalidraw, fromExcalidraw, sceneToFile, fileToScene, fileJson, sceneFromClipboard, EMPTY_SCENE, type AssetHost } from "./convert";
export { convertMermaid } from "./mermaid";
export { setAssetPath, assetPath, installFonts } from "./assets";
export { useEngine } from "./engine";

/** Register the board block with the editor (L2's `slots` / `registerBlock`). */
export function install(r: { registerBlock(t: string, C: ComponentType<any>): void }) {
  r.registerBlock("board", BoardBlock as ComponentType<BoardSlotProps>);
}
