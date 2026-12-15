# @quiet/board

Boards on the web (line L8): the board block in documents and the `.excalidraw` page, read and
written through fdl_core's `whiteboard` so a board edited here opens on the desktop as saved.

- **Excalidraw**: the official `@excalidraw/excalidraw@0.18.0-3a317b5`, the upstream commit the
  desktop's port (src/board) pins; it loads only when a board opens (`editor.tsx` imports it
  lazily). Its fonts and assets are served by the `quietBoardAssets()` Vite plugin (`./vite`).
- **Format**: `convert.ts` turns the compact scene (`boardScene` / `boardFileJson` in @quiet/core)
  into Excalidraw's data and back; pictures go to `.assets` through `Backend.putAsset`. Texts
  whose saved box is too narrow for the browser's metrics are widened, not re-wrapped (`widenTexts`),
  as the desktop draws them.
- **Before it loads**: the block shows fdl_core's `export_svg` picture (`boardSvg`), fitted as the
  desktop's thumbnail.
- **Chrome**: `excalidraw.css` restyles Excalidraw's to the desktop board's (src/board/chrome):
  design tokens from @quiet/ui, Nucleo icons (`scripts/icons.mjs`), − 100% + footer, no hint line or minimap.
- **Mermaid**: the more-tools menu's 「Mermaid 至 Excalidraw」 opens our dialog on
  `fdl_core::board::mermaid` (crates/web-parts with `--features mermaid`, `npm run build:parts`).
- **Phones**: Excalidraw's mobile layout (tools in the bottom bar), touch drawing and pinch zoom; a board opens fitted.

```sh
npm run build:parts          # the Mermaid wasm (once)
npm run playground           # http://localhost:5297/ — ?doc=boards&open=0, ?file=trip, ?dark=1, ?lang=zh, ?test=roundtrip
npm test                     # with the playground running: round trips (21) and edit/save, phone touch and pinch
node test/shot.mjs <url> out.png [w h]   # CLICK="sel;sel" MOBILE=1 WAIT=ms
```

Hosting it: `install(slots)` registers the `board` block with the editor; `BoardFileView` is the
`.excalidraw` page; add `quietBoardAssets()` to the app's Vite config.
