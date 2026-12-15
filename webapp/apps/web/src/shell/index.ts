// L5: the app around the editor. The app mounts `<Shell backend={…} Editor={…} syncPanel={…} />`.
export { Shell, type ShellProps } from "./Shell";
export type { EditorSlotProps, FileViewProps, ShellCtx } from "./ctx";
export type { ShellBackend, ShellEntry, Trashed } from "./backend";
export { type ShellStore, routeOf } from "./store";
export { MemoryBackend, type MemoryFolder } from "./mock/memory-backend";
export { toUrl, fromUrl, type Route } from "./routes";
export { EditorSlot } from "./editor-slot";
export { savedLang } from "./prefs";
export { FileSlot } from "./file-view";
