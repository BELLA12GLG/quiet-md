// 右键菜单 for 正文 (src/editor/ctxmenu.rs): what a right-click in the page offers for a selection,
// the caret, the title, or a page being read. Table cells, pictures and other objects have menus of
// their own (their triggers sit inside this one and take the right-click first).
//
// Every row runs what the keyboard runs (handleKey, the clipboard handlers, the commenter): a click and
// a shortcut cannot drift apart. Three groups at most, destructive last in red, no shortcut hints
// (Apple HIG: a context menu *is* the shortcut).
import { useState, type ReactElement } from "react";
import { flushSync } from "react-dom";
import { TITLE } from "@quiet/core";
import {
  ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger,
} from "@quiet/ui";
import type { EditorApi } from "../api";
import { blockSelection, copyMarkdown, handleKey, isMac, moveBy } from "../keymap";
import { copyToClipboard, pasteFromClipboard } from "../clipboard";
import { registry } from "../registry";
import { t } from "../strings";
import { Icon } from "../ui";
import { ALIGNS, insertReminder, insertTable, mdOk, SLASH_BASIC, TURN_INTO } from "./actions";

type Kind = { t: "selection" } | { t: "caret" } | { t: "title" } | { t: "read"; sel: boolean };

/** 转换为: 正文 through 标题 3, lists, 引用, 代码块; 标题 4–5 and 高亮块 stay in the handle menu. */
const TURN = TURN_INTO.filter(a => !["h4", "h5", "callout"].includes(a.id));

function kindOf(api: EditorApi): Kind {
  const s = api.session.selection();
  const sel = !!blockSelection(api) || s.anchor.block !== s.head.block || s.anchor.offset !== s.head.offset;
  if (api.readOnly) return { t: "read", sel };
  if (sel) return { t: "selection" };
  return s.head.block === TITLE ? { t: "title" } : { t: "caret" };
}

const ic = (name: string) => <Icon name={name} size={16} />;

export function TextMenu({ api, openLink, sync, children }: { api: EditorApi; openLink(): void; sync(): void; children: ReactElement }) {
  const [kind, setKind] = useState<Kind | null>(null);
  // a right-click in a field (a code block's name, a caption) keeps the browser's own menu
  const [off, setOff] = useState(false);
  const md = !!api.markdown;
  // the keyboard's own path for a shortcut, so the menu row and the key do the same
  const press = (key: string, code: string, mods: { shift?: boolean; alt?: boolean } = {}) =>
    handleKey(new KeyboardEvent("keydown", { key, code, metaKey: isMac, ctrlKey: !isMac, shiftKey: !!mods.shift, altKey: !!mods.alt }),
      { api, openLink, openSlash: () => {}, plainPaste: () => {} });
  const comment = () => {
    const b = blockSelection(api);
    registry.commenter()?.(api, b ? { blocks: b } : {});
  };
  const item = (icon: string, label: string, run: () => void, destructive = false) =>
    <ContextMenuItem key={label} icon={ic(icon)} label={t(label)} variant={destructive ? "destructive" : "default"} onClick={() => run()} />;
  const sub = (icon: string, label: string, rows: ReactElement[]) => (
    <ContextMenuSub key={label}>
      <ContextMenuSubTrigger icon={ic(icon)} label={t(label)} />
      <ContextMenuSubContent>{rows}</ContextMenuSubContent>
    </ContextMenuSub>
  );
  // closed: the page takes the keys again, its selection shown where the row left it
  const back = () => {
    api.root()?.focus({ preventScroll: true });
    if (!blockSelection(api)) api.exec({ op: "select", selection: api.session.selection(), extra: null });
  };
  const divider = SLASH_BASIC.find(a => a.id === "divider");
  const paste = [item("import", "粘贴", () => void pasteFromClipboard(api, false)), item("baseline", "粘贴为纯文本", () => void pasteFromClipboard(api, true))];
  const all = item("batch", "全选", () => press("a", "KeyA"));
  const insert = sub("plus", "插入", [
    item("link", "链接", openLink),
    item("table", "表格", () => insertTable(api)),
    ...(divider ? [item("divider", "分隔线", () => divider.run(api))] : []),
    // a Markdown file can't keep a reminder
    ...(md ? [] : [item("alarm-clock", "提醒", () => insertReminder(api))]),
  ]);

  let rows: ReactElement[] = [];
  const rule = (k: string) => <ContextMenuSeparator key={k} />;
  if (kind?.t === "selection") rows = [
    item("scissors", "剪切", () => void copyToClipboard(api, true)),
    item("copy", "复制", () => void copyToClipboard(api, false)),
    ...paste,
    rule("r1"),
    ...(api.toMarkdown ? [item("export", "复制为 Markdown", () => copyMarkdown(api))] : []),
    all,
    rule("r2"),
    item("link", "插入链接", openLink),
    item("code", "行内代码", () => api.exec({ op: "toggleMark", mark: "code" })),
    ...(registry.commenter() ? [item("comment", "评论", comment)] : []),
    item("trash-2", "删除", () => api.exec({ op: "backspace" }), true),
  ];
  else if (kind?.t === "read") rows = [
    ...(kind.sel ? [item("copy", "复制", () => void copyToClipboard(api, false)), ...(api.toMarkdown ? [item("export", "复制为 Markdown", () => copyMarkdown(api))] : []), ...(registry.commenter() ? [item("comment", "评论", comment)] : [])] : []),
    all,
  ];
  else if (kind) {
    rows = [...paste, all, rule("r1"), insert];
    if (kind.t === "caret") rows.push(
      rule("r2"),
      sub("type", "转换为", TURN.filter(a => mdOk(api, a)).map(a => item(a.icon, a.label, () => a.run(api)))),
      ...(md ? [] : [sub("align-left", "对齐", ALIGNS.filter(a => a.id !== "justify").map(a => item(a.icon, a.label, () => api.exec({ op: "setAlign", align: a.id }))))]),
      item("caret-up", "上移块", () => moveBy(api, -1)),
      item("caret-down", "下移块", () => moveBy(api, 1)),
    );
  }

  return (
    // Base UI (@quiet/ui): `disabled` on the root, `render` for asChild, finalFocus for onCloseAutoFocus, rows onClick
    <ContextMenu disabled={off} onOpenChange={o => { if (!o) setKind(null) }}>
      <ContextMenuTrigger render={children as ReactElement}
        onPointerDownCapture={e => {
          if (e.button !== 2) return;
          const field = !!(e.target as Element).closest?.("input, textarea");
          if (field !== off) flushSync(() => setOff(field));
        }}
        // the selection as the right-click left it (a click inside it keeps it), then the menu for it
        onContextMenu={() => { sync(); setKind(kindOf(api)) }} />
      {kind && <ContextMenuContent className="q-text-menu" finalFocus={() => { back() }}>{rows}</ContextMenuContent>}
    </ContextMenu>
  );
}
