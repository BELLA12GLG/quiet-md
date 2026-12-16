// The editor's input layer (line L12): see README.md beside this file.
export type { InputHost, InputController, InputOptions, ApplyOptions, DomPoint } from "./host";
export { attachInput, plainText } from "./pipeline";
export * as dom from "./dom";
export { findDiff, mapThrough } from "./diff";
export { watchKeyboard, keepCaretVisible, centerSelection, caretRect, visibleBand } from "./viewport";
export { KeyBar, KEY_BAR_H } from "./KeyBar";
