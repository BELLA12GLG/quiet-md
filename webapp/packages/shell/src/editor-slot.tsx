// The editor in a page (task item 8): L2's `<Editor>` with L3's blocks installed, given the shell's
// hooks — page links open in the shell, titles and glyphs come from its entries, toasts are its own.
// The app passes `Editor={EditorSlot}` to `<Shell>`.
import { useMemo, useRef } from "react";
import { Editor, type DocPrefs, type InfoRow, registerAside, registerBlock, registerCommand, registerCommenter, registerPageEnd, registerFormatTool, registerHighlighter, registerInline, registerKeyHandler, registerMarkClass, type EditorHooks } from "@quiet/editor";
import { install } from "@quiet/blocks";
import { installLater } from "./lazy";
import { rememberColor, type Engine } from "@quiet/core";
import { getLang } from "@quiet/ui/i18n";
import { toast } from "@quiet/ui";
import { useCtx, type EditorSlotProps } from "./ctx";
import { rootOf } from "./routes";
import { fromUrl } from "./routes";
import { askRefs, duplicate } from "./actions";

let installed = false;
function once(engine: Engine | null) {
  if (installed) return;
  installed = true;
  // every slot L2 offers (`slots` in @quiet/editor): 评论 rides on the aside and the commenter
  const slots = { registerBlock, registerInline, registerHighlighter, registerFormatTool, registerMarkClass, registerKeyHandler, registerAside, registerCommenter, registerCommand, registerPageEnd };
  // L3's blocks (code highlighting from the engine when it has it), L8's 画板, L7's 数据库
  install(slots, { engine: engine && "highlight" in engine ? engine as never : undefined });
  installLater(slots);
}

export function EditorSlot({ session, path, dark, look, onChange, rev, remote, outlineOpen, onOutlineOpen, onOutlineAvailable, onCommands }: EditorSlotProps) {
  const c = useCtx();
  once(c.engine ?? c.docs.engineNow);
  const s = c.store;
  const root = rootOf(path);
  // the latest context by ref: it is made afresh on every store change, and new hooks would redraw the
  // editor under the caret (a title typed changes the store on each key)
  const cur = useRef(c); cur.current = c;
  const pinned = s.prefs.outlinePinned.includes(path);
  const md = s.entry(path)?.kind === "md";
  const refsHidden = !!s.entry(path)?.refsHidden;
  const reading = s.reading(path);
  // the 文档信息 row and the colour panel read these when drawn: a change gives the editor new hooks
  const infoKey = JSON.stringify([s.entry(path)?.infoRow, s.entry(path)?.modified, s.prefs.colorPresets, s.prefs.customColors, s.prefs.lastColors]);
  // setPrefs changes prefs in place: the typing helpers compared by value
  const typingKey = JSON.stringify(s.prefs.typing);
  // 设置 › 外观 › 文档 and 编辑, the editor's DocPrefs (compared by value too)
  const p = s.prefs;
  const doc: DocPrefs = { size: p.docSize, line: p.lineHeight, gap: p.paraGap, width: s.view.width ?? p.pageWidth, font: p.docFont, codeFont: p.codeFont, fallbackFont: p.fallbackFont, title: p.titleSize,
    info: p.docInfo, props: p.docProps, codeWrap: p.codeWrap, pastePlain: p.pastePlain, smoothCaret: p.smoothCaret, typewriter: p.typewriter, paraFocus: p.paraFocus,
    vim: p.vim, imageWidth: p.imageWidth, imageAlign: p.imageAlign, commentPane: p.commentPane };
  const docKey = JSON.stringify(doc);
  const hooks: EditorHooks = useMemo(() => ({
    openDoc: (id) => s.open({ t: "doc", path: id.includes("#") ? id : `${root}#${id}` }),
    // 反向引用's line: the page, scrolled to that block (app.rs open_at; the route's ?block=, DocView)
    // 显示引用列表 (the page's meta): the list's × asks to hide it
    refsHidden,
    hideRefs: () => askRefs(c, path, false),
    // 阅读模式 (modes.rs, the page's meta.reading): in the page the editor takes ⌃⌥V / ⌃⌥E and E, with its toast
    reading,
    setReading: (on) => s.setReading(path, on),
    // 文档信息's row under the title (reading.rs info_parts): created from the front matter (the open page's own,
    // with what isn't saved yet) else the library's, modified the file's; what it shows, the page's meta (Entry.infoRow)
    docInfo: () => {
      const e = s.entry(path);
      if (!e) return null;
      const fm = session.stats?.().created ?? null;
      return { created: fm ?? Math.floor(e.created / 1000), modified: Math.floor(e.modified / 1000), row: e.infoRow ?? { hidden: false, created: false, modified: true } };
    },
    ...(c.backend.setInfoRow ? { setInfoRow: (row: InfoRow) => void c.backend.setInfoRow!(path, row).then(() => s.refresh(), () => {}) } : {}),
    // the colour panel's, this device's preferences (overlays.rs; preferences.json on the desktop)
    colorPresets: () => s.prefs.colorPresets,
    setColorPresets: (list) => s.setPrefs((p) => { p.colorPresets = list.slice(0, 8); }),
    lastColors: { get: () => s.prefs.lastColors, set: (v) => s.setPrefs((p) => { p.lastColors = v; }) },
    recentColors: { get: () => s.prefs.customColors, remember: (hex) => s.setPrefs((p) => { p.customColors = rememberColor(p.customColors, hex); }) },
    // Vim's window keys (vim.rs view_cmd): ⌃O / ⌃I, Space b, Space e, Space ?
    vimView: (v) => {
      const k = cur.current;
      if (v.t === "jumpHistory") { if (v.forward) s.forward(); else s.back(); }
      else if (v.t === "openBufferSwitcher") k.ui.search(true);
      else if (v.t === "toggleSidebar") { if (k.ui.narrow) k.ui.drawer(true); else s.setPrefs((p) => { p.sidebarOpen = !p.sidebarOpen; }); }
      else if (v.t === "toggleShortcuts") { if (!k.ui.narrow) k.ui.shortcuts(true); }
    },
    // 斜杠 › 数据库: a blank table in the library's assets (view.rs new_table_file); without it the menu leaves 数据库 out
    ...(c.backend.newTableAsset ? { newDataTable: () => c.backend.newTableAsset!(path) } : {}),
    openDocAt: (id, block) => s.open({ t: "doc", path: id.includes("#") ? id : `${root}#${id}`, block: String(block) }),
    docTitle: (id) => s.entry(id.includes("#") ? id : `${root}#${id}`)?.title ?? null,
    docIcon: (id) => s.entry(id.includes("#") ? id : `${root}#${id}`)?.icon ?? null,
    duplicatePage: () => void duplicate(cur.current, path),
    openLink: (href) => {
      const u = new URL(href, location.href);
      const inside = u.origin === location.origin ? fromUrl(u.pathname + u.search, s.roots) : null;
      if (inside) s.open(inside); else window.open(href, "_blank", "noopener");
    },
    subPages: () => s.children(path).map((e) => ({ id: e.path, title: e.title, icon: e.icon })),
    // 反向引用: the library's link index (Backend.backlinks, every top-level folder searched), its lines'
    // parts as the list's runs; a page is its path (openDoc and docTitle take one). Opening at the block
    // (openDocAt) waits for the shell to scroll a page to one.
    backlinks: async () => {
      const b = cur.current.backend as { backlinks?(p: string): Promise<{ path: string; title: string; lines: { block: number; parts: { text: string; link: string | null }[] }[] }[]> };
      const list = await b.backlinks?.(path).catch(() => []) ?? [];
      return list.map((d) => ({ id: d.path, title: d.title, lines: d.lines.map((l) => ({ block: l.block, line: l.parts.map((x) => [x.text, x.link] as [string, string | null]) })) }));
    },
    // 「@」's documents (links.rs DocRef): this top-level folder's pages and folders, this page left out;
    // a link keeps the id after 「#」 (the library's own, as the desktop's) and opens through openDoc
    mentionDocs: () => {
      const line = (e: { parent: string | null }) => {
        const names: string[] = [];
        for (let p = s.entry(e.parent); p && names.length < 8; p = s.entry(p.parent)) names.unshift(p.title);
        return names.join(" › ");
      };
      return (s.entries.get(root) ?? []).filter((e) => e.path !== path && e.kind !== "file" && !s.isNote(e)).map((e) => ({
        id: e.path.includes("#") ? e.path.slice(e.path.indexOf("#") + 1) : e.path,
        title: e.title, icon: e.icon, folder: e.kind === "folder", modified: e.modified,
        opened: s.prefs.visited[e.path], path: line(e),
      }));
    },
    user: s.prefs.name || undefined,
    toast: (m, kind = "info", action, description) => toast(m, { ...(action ? { action: { label: action.label, onClick: action.run } } : {}), ...(description ? { description } : {}) }, kind),
    // 外观 › 文档大纲: its side, or none; folded to its button unless pinned
    outline: s.prefs.outline,
    outlinePinned: pinned,
    onOutlinePinned: (p) => s.setPrefs((x) => { x.outlinePinned = [...x.outlinePinned.filter((q) => q !== path), ...(p ? [path] : [])]; }),
    outlineOpen, onOutlineOpen, onOutlineAvailable, onCommands,
    // a Markdown file offers only what Markdown keeps (menus.rs markdown_ok); 复制为 Markdown through the engine's export
    markdown: md,
    // 设置 › 编辑's typing helpers, done by the engine (ST-011)
    typing: { ...s.prefs.typing },
    doc: { ...doc, set: (ch) => s.setPrefs((x) => { Object.assign(x, ch); }) },
    // 文档属性's edits through the engine's props:: (editor/props.rs)
    engine: () => (cur.current.engine ?? cur.current.docs.engineNow) as never,
    toMarkdown: (xml, title) => {
      const w = (cur.current.engine ?? cur.current.docs.engineNow) as (Engine & { wasm?: { toMarkdown(bytes: Uint8Array, kind: string, name: string): string } }) | null;
      return w?.wasm ? w.wasm.toMarkdown(new TextEncoder().encode(xml), "xml", title) : null;
    },
  }), [s, path, root, s.prefs.name, typingKey, docKey, s.prefs.outline, pinned, md, refsHidden, reading, infoKey, outlineOpen, onOutlineOpen, onOutlineAvailable, onCommands]);
  const lang = getLang() === "zh" ? "zh-CN" : getLang();
  // The same element while nothing it shows changed: the shell renders afresh on every store change
  // (a title typed changes the store on each key), and a render of the editor from above writes its
  // text nodes again, the caret going back to the line's start.
  return useMemo(() => <Editor session={session} backend={c.backend} docPath={path} dark={dark} look={look} lang={lang} hooks={hooks} onChange={onChange} remote={remote} />,
    // rev: another pane changed this page, drawn afresh here
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session, c.backend, path, dark, look, lang, hooks, onChange, remote, rev]);
}
