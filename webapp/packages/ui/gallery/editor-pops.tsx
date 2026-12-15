// The 组件库's 编辑器弹层 page: the pieces the editor hangs off its text, live in a small editable
// paragraph — the format bar on a selection (AnchoredPopover + Toolbar), the slash menu at the
// caret (AnchoredPopover + Command, the keys staying in the text and passed on), a link card with a
// field that takes the keys, and the phone's block menu (Drawer).
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AnchoredPopover, Toolbar, ToolbarButton, ToolbarSeparator, ToggleGroup, ToggleGroupItem, Button, Command, CommandList, CommandGroup, CommandItem, CommandEmpty, CommandShortcut,
  Input, Drawer, DrawerTrigger, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription,
} from "../src";
import { BoldIcon, ItalicIcon, UnderlineIcon, StrikethroughIcon, CodeIcon, LinkIcon, DocIcon, ListIcon, TypeIcon, CopyIcon, BinIcon, PlusIcon } from "../src/icons";
import { row, MenuText } from "../src/components/menu-parts";
import { cn } from "../src";

const Sub = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex flex-col gap-3"><div className="text-xs text-muted-foreground">{title}</div>{children}</div>
);

const BLOCKS = [
  { v: "text", label: "正文", icon: <TypeIcon />, keys: "zw text" },
  { v: "h1", label: "标题 1", icon: <TypeIcon />, keys: "bt1 heading" },
  { v: "list", label: "无序列表", icon: <ListIcon />, keys: "lb list" },
  { v: "todo", label: "待办", icon: <ListIcon />, keys: "db todo" },
  { v: "page", label: "子文档", icon: <DocIcon />, keys: "zwd page" },
];

/** The selection's rectangle while it is a range inside `el`, else null. */
function useSelectionRect(el: React.RefObject<HTMLElement | null>) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    const on = () => {
      const s = getSelection();
      if (!s || s.rangeCount === 0 || s.isCollapsed || !el.current?.contains(s.anchorNode)) return setRect(null);
      setRect(s.getRangeAt(0).getBoundingClientRect());
    };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, [el]);
  return rect;
}

function FormatBar() {
  const text = useRef<HTMLDivElement>(null);
  const rect = useSelectionRect(text);
  const [link, setLink] = useState<DOMRect | null>(null);
  return (
    <>
      <div ref={text} contentEditable suppressContentEditableWarning data-testid="pops-text"
        className="max-w-xl rounded-md border border-dashed px-4 py-3 text-[15px] leading-[22px] outline-none">
        选中这段文字的一部分，格式工具条出现在选区上方 5px，放不下就到下方；它不拿走焦点，选区留着。点「链接」打开链接卡片，卡片里的输入框能拿到焦点。
      </div>
      <AnchoredPopover open={!!rect && !link} rect={rect} within={text.current} side="top" sideOffset={5} padded={false} className="w-auto p-0 shadow-none bg-transparent">
        <Toolbar aria-label="文字格式" data-testid="format-bar">
          <ToggleGroup multiple>
            <ToolbarButton render={<ToggleGroupItem value="b" aria-label="粗体" />}><BoldIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="i" aria-label="斜体" />}><ItalicIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="u" aria-label="下划线" />}><UnderlineIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="s" aria-label="删除线" />}><StrikethroughIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="c" aria-label="代码" />}><CodeIcon /></ToolbarButton>
          </ToggleGroup>
          <ToolbarSeparator />
          <ToolbarButton render={<Button variant="ghost" size="icon-sm" aria-label="链接" />} onClick={() => setLink(rect)}><LinkIcon /></ToolbarButton>
        </Toolbar>
      </AnchoredPopover>
      <AnchoredPopover open={!!link} onOpenChange={(o) => !o && setLink(null)} rect={link} within={text.current} keepKeys={false} side="bottom" data-testid="link-card">
        <Input size="sm" autoFocus placeholder="粘贴或输入链接" onKeyDown={(e) => e.key === "Enter" && setLink(null)} />
      </AnchoredPopover>
    </>
  );
}

/** The slash menu: "/" in the text opens it at the caret; what follows filters it; ↑ ↓ Enter Esc are
 *  the text's keys passed on (cmdk's controlled `value`, no filtering of its own), so the caret stays. */
function SlashMenu() {
  const text = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<DOMRect | null>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState("text");
  const [last, setLast] = useState("");
  const shown = BLOCKS.filter((b) => !q || b.label.includes(q) || b.keys.includes(q.toLowerCase()));
  const close = () => { setAt(null); setQ(""); };
  const choose = (v: string) => { setLast(BLOCKS.find((b) => b.v === v)?.label ?? ""); close(); };
  const caret = () => { const s = getSelection(); return s && s.rangeCount ? s.getRangeAt(0).getBoundingClientRect() : null; };
  const onKey = (e: React.KeyboardEvent) => {
    if (!at) { if (e.key === "/") requestAnimationFrame(() => { setAt(caret()); setQ(""); setPick(BLOCKS[0]!.v); }); return; }
    const i = shown.findIndex((b) => b.v === pick);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const n = shown.length; if (n) setPick(shown[(i + (e.key === "ArrowDown" ? 1 : n - 1) + n) % n]!.v); }
    else if (e.key === "Enter") { e.preventDefault(); if (shown[i]) choose(shown[i]!.v); }
    else if (e.key === "Escape") close();
  };
  const onInput = () => {
    if (!at) return;
    const s = getSelection(), t = s?.anchorNode?.textContent ?? "", o = s?.anchorOffset ?? 0, k = t.lastIndexOf("/", o - 1);
    if (k < 0) return close();
    const nq = t.slice(k + 1, o);
    setQ(nq);
    const first = BLOCKS.filter((b) => !nq || b.label.includes(nq) || b.keys.includes(nq.toLowerCase()))[0];
    if (first) setPick(first.v);
  };
  return (
    <>
      <div ref={text} contentEditable suppressContentEditableWarning data-testid="slash-text" onKeyDown={onKey} onInput={onInput} onBlur={close}
        className="max-w-xl rounded-md border border-dashed px-4 py-3 text-[15px] leading-[22px] outline-none">在这里输入 / 打开斜杠菜单，接着打字筛选（拼音首字母也行），↑ ↓ 选，Enter 插入，Esc 关闭。</div>
      <div className="text-xs text-muted-foreground" data-testid="slash-last">{last && `插入了：${last}`}</div>
      <AnchoredPopover open={!!at} onOpenChange={(o) => !o && close()} rect={at} within={text.current} padded={false} className="w-menu-md p-0" data-testid="slash-menu">
        <Command shouldFilter={false} value={pick} onValueChange={setPick} className="bg-transparent">
          <CommandList className="max-h-(--q-avail-h)">
            <CommandEmpty>没有匹配的块</CommandEmpty>
            <CommandGroup heading="基础">
              {shown.map((b) => <CommandItem key={b.v} value={b.v} onSelect={choose} onMouseDown={(e) => e.preventDefault()}>{b.icon}{b.label}{b.v === "h1" && <CommandShortcut>⌘⌥1</CommandShortcut>}</CommandItem>)}
            </CommandGroup>
          </CommandList>
        </Command>
      </AnchoredPopover>
    </>
  );
}

/** A phone's block menu: a sheet from the bottom with the rows a desktop menu would have. */
function BlockDrawer() {
  return (
    <Drawer showSwipeHandle>
      <DrawerTrigger render={<Button variant="outline" data-testid="drawer-open" />}><ListIcon />块菜单（手机）</DrawerTrigger>
      <DrawerContent data-testid="block-drawer">
        <DrawerHeader><DrawerTitle>正文</DrawerTitle><DrawerDescription>向下轻扫或点外面关闭</DrawerDescription></DrawerHeader>
        <div className="flex flex-col p-2 pb-6">
          {[["在下方添加", <PlusIcon key="i" />], ["复制", <CopyIcon key="i" />], ["转换为…", <TypeIcon key="i" />]].map(([l, i]) => (
            <button key={l as string} className={cn(row, "min-h-11 hover:bg-accent")}>{i}<MenuText label={l} /></button>
          ))}
          <button className={cn(row, "min-h-11 text-destructive hover:bg-destructive-soft")}><BinIcon /><MenuText label="删除" /></button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

export function EditorPops() {
  return (
    <>
      <Sub title="可操作：选区上的格式工具条（AnchoredPopover + Toolbar），方向键在工具条里移动；链接卡片里的输入框拿焦点"><FormatBar /></Sub>
      <Sub title="可操作：斜杠菜单（AnchoredPopover + Command），焦点一直在正文里，按键由正文转给菜单"><SlashMenu /></Sub>
      <Sub title="可操作：手机上的块菜单（Drawer），从底部升起，可向下轻扫关闭"><div><BlockDrawer /></div></Sub>
    </>
  );
}

