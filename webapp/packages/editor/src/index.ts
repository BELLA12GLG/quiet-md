// @quiet/editor: the document editor view (L2). See docs/design/web-stack.md.
export { Editor, type EditorProps } from "./Editor";
export { registerBlock, registerInline, registerHighlighter, type BlockSlotProps, type InlineSlotProps, type Highlighter } from "./registry";
export type { EditorApi, InputController, InputHost } from "./api";
export { basicInput } from "./basicInput";
export { setStrings } from "./strings";
export { domToPos, posToDom, readText } from "./positions";
export { DOCXML_MIME } from "./clipboard";
