// The editor in a page (task item 8): L2's `<Editor>` with L3's blocks installed, given the shell's
// hooks — page links open in the shell, titles and glyphs come from its entries, toasts are its own.
// The app passes `Editor={EditorSlot}` to `<Shell>`.
import { useMemo } from "react";
import { Editor, registerBlock, registerFormatTool, registerHighlighter, registerInline, registerKeyHandler, registerMarkClass, type EditorHooks } from "@quiet/editor";
import { install } from "@quiet/blocks";
import { install as installBoard } from "@quiet/board";
import { install as installTable } from "@quiet/table";
import type { Engine } from "@quiet/core";
import { getLang } from "@quiet/ui/i18n";
import { toast } from "@quiet/ui";
import { useCtx, type EditorSlotProps } from "./ctx";
import { rootOf } from "./routes";
import { fromUrl } from "./routes";
import { duplicate } from "./actions";

let installed = false;
function once(engine: Engine | null) {
  if (installed) return;
  installed = true;
  const slots = { registerBlock, registerInline, registerHighlighter, registerFormatTool, registerMarkClass, registerKeyHandler };
  // L3's blocks (code highlighting from the engine when it has it), L8's 画板, L7's 数据库
  install(slots, { engine: engine && "highlight" in engine ? engine as never : undefined });
  installBoard(slots);
  installTable(slots);
}

export function EditorSlot({ session, path, dark, look, onChange }: EditorSlotProps) {
  const c = useCtx();
  once(c.engine ?? c.docs.engineNow);
  const s = c.store;
  const root = rootOf(path);
  const hooks: EditorHooks = useMemo(() => ({
    openDoc: (id) => s.open({ t: "doc", path: id.includes("#") ? id : `${root}#${id}` }),
    docTitle: (id) => s.entry(id.includes("#") ? id : `${root}#${id}`)?.title ?? null,
    docIcon: (id) => s.entry(id.includes("#") ? id : `${root}#${id}`)?.icon ?? null,
    duplicatePage: () => void duplicate(c, path),
    openLink: (href) => {
      const u = new URL(href, location.href);
      const inside = u.origin === location.origin ? fromUrl(u.pathname + u.search, s.roots) : null;
      if (inside) s.open(inside); else window.open(href, "_blank", "noopener");
    },
    subPages: () => s.children(path).map((e) => ({ id: e.path, title: e.title, icon: e.icon })),
    user: s.prefs.name || undefined,
    toast: (m, kind = "info", action) => toast(m, action ? { action: { label: action.label, onClick: action.run } } : {}, kind),
  }), [c, path, root, s.prefs.name]);
  return <Editor session={session} backend={c.backend} docPath={path} dark={dark} look={look} lang={getLang() === "zh" ? "zh-CN" : getLang()} hooks={hooks} onChange={onChange} />;
}
