// @quiet/editor/read: the reading view alone (src/read.tsx), for a page that shows a document and
// edits nothing (a shared link). Imports no input layer, overlays, keymap or Editor: tests/read.mjs
// checks the module graph.
export { ReadView, readSession, snapshot, fromSnapshot, type ReadDoc, type DocSnapshot, type ReadViewProps } from "./read";
export { slots, registerBlock, registerInline, registerHighlighter, type BlockSlotProps, type InlineSlotProps, type Highlighter } from "./registry";
export { setStrings } from "./strings";
