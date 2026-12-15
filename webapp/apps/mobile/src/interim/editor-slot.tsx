// The interim shell's editor: L2's `<Editor>` with L3's blocks, as L5's EditorSlot gives it.
import { Editor, registerBlock, registerFormatTool, registerHighlighter, registerInline, registerKeyHandler, registerMarkClass } from "@quiet/editor";
import { install } from "@quiet/blocks";
import type { Backend } from "@quiet/backend";
import type { Change, DocSession } from "@quiet/core";

let installed = false;
export interface EditorSlotProps { session: DocSession; path: string; dark: boolean; look: "feishu" | "craft"; onChange(c: Change): void; rev: number; backend?: Backend }
export function EditorSlot({ session, path, dark, look, onChange, backend }: EditorSlotProps) {
  if (!installed) { installed = true; install({ registerBlock, registerInline, registerHighlighter, registerFormatTool, registerMarkClass, registerKeyHandler }); }
  return <Editor session={session} backend={backend ?? null} docPath={path} dark={dark} look={look} onChange={onChange} />;
}
