// L3: the editor's rich blocks and inline objects (docs/design/web-stack.md). `install` registers
// them in the editor's slots (L2's registry: registerBlock / registerInline / registerHighlighter);
// import "@quiet/blocks/styles.css" once beside the editor's styles.
import type { Registry } from "./host";
import * as table from "./table/index";
import * as image from "./image/index";
import * as file from "./file/index";
import * as math from "./math/index";
import * as code from "./code/index";
import * as inline from "./inline/index";
import * as comments from "./comments/index";
import * as misc from "./misc/index";
import { setHighlighter } from "./code/highlight";

export type * from "./host";
// the picture viewer for any list of pictures (a folder's 瀑布流's, masonry/viewer.rs)
export { PictureViewer, type ViewerPicture } from "./image/viewer";
export { CommentsPanel } from "./comments/panel";
export { CommentsAside } from "./comments/aside";
export { CommentButton, CommentTool, commentShortcut, isCommentShortcut, commentMarkClass, commentsChanged, setActiveComment } from "./comments/index";

/** Register the blocks. `engine`: the loaded engine (its `highlight` colours code blocks). */
export function install(r: Registry, opts: { engine?: { highlight(code: string, lang: string): { from: number; to: number; cls: string }[] } } = {}) {
  if (opts.engine) setHighlighter(opts.engine.highlight);
  for (const m of [table, image, file, math, code, inline, comments, misc]) m.register(r);
}
