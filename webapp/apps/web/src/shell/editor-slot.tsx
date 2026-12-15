// The editor in a page (task item 8): L2's `<Editor>` with L3's blocks installed, given the shell's
// hooks — page links open in the shell, titles and glyphs come from its entries, toasts are its own.
// The app passes `Editor={EditorSlot}` to `<Shell>`.
import { useMemo } from "react";
import { Editor, registerBlock, registerFormatTool, registerHighlighter, registerInline, registerKeyHandler, registerMarkClass, type EditorHooks } from "@quiet/editor";
import { install } from "@quiet/blocks";
import { toast } from "@quiet/ui";
import { useCtx, type EditorSlotProps } from "./ctx";
import { rootOf } from "./routes";
import { fromUrl } from "./routes";
import { duplicate } from "./actions";

let installed = false;
function once() {
  if (installed) return;
  installed = true;
  install({ registerBlock, registerInline, registerHighlighter, registerFormatTool, registerMarkClass, registerKeyHandler });
}

export function EditorSlot({ session, path, dark, look, onChange }: EditorSlotProps) {
  once();
  const c = useCtx();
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
  return <Editor session={session} backend={c.backend} docPath={path} dark={dark} look={look} hooks={hooks} onChange={onChange} />;
}
