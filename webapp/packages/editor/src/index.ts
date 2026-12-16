// @quiet/editor: the document editor view (L2). See docs/design/web-stack.md.
export { EDITOR_SHORTCUTS, type EditorShortcut } from "./shortcuts";
export { Editor, type EditorProps } from "./Editor";
export { registerBlock, registerInline, registerHighlighter, registerFormatTool, registerMarkClass, registerKeyHandler, registerAside, registerCommenter, registerCommand, registerPageEnd, slots, type BlockSlotProps, type InlineSlotProps, type CodeSlotProps, type FormatToolProps, type AsideProps, type Highlighter } from "./registry";
export type { Backlink, DocPrefs, EditorApi, EditorCommands, EditorHooks, InfoRow, MentionDoc } from "./api";
export * as input from "./input";
export { setStrings } from "./strings";
export { ReadView, readSession, snapshot, fromSnapshot, type ReadDoc, type DocSnapshot, type ReadViewProps } from "./read";
export { domToPos, posToDom, readText } from "./positions";
export { DOCXML_MIME } from "./clipboard";
export { docZoom } from "./prefs";
