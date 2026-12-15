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

export type * from "./host";
export { CommentsPanel } from "./comments/panel";
export { CommentButton, CommentTool, commentShortcut, isCommentShortcut, commentMarkClass, commentsChanged, setActiveComment } from "./comments/index";

export function install(r: Registry) {
  for (const m of [table, image, file, math, code, inline, comments, misc]) m.register(r);
}
