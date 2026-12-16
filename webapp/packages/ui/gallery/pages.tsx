// The gallery's pages: each one's live pieces (可操作), then still states to compare (状态对照), in
// the desktop's order (src/gallery/mod.rs PAGES) and a few of the web's own (图标、文案、Token).
import { useState, type ReactNode, type ComponentType } from "react";
import {
  Button, Badge, Kbd, KbdGroup, Card, CardHeader, CardTitle, CardDescription, CardContent, Item, Separator, Checkbox, RadioGroup, RadioGroupItem, Switch, Slider, Swatch,
  Toggle, ToggleGroup, ToggleGroupItem, Segmented, Tabs, TabsList, TabsTrigger, TabsContent, Input, Textarea, Label, Field, FieldDescription, FieldError, FieldGroup,
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub,
  DropdownMenuSubTrigger, DropdownMenuSubContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem,
  ContextMenuSeparator, ContextMenuSub, ContextMenuSubTrigger, ContextMenuSubContent, ContextMenuCheckboxItem, Popover, PopoverTrigger, PopoverContent,
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectLabel, SelectSeparator, Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter, DialogClose, AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription,
  AlertDialogFooter, AlertDialogCancel, AlertDialogAction, ActionSheet, ActionSheetContent, ActionSheetGroup, ActionSheetHeader, ActionSheetItem, ActionSheetCancel, Tip, ScrollArea, Toolbar, ToolbarButton, ToolbarSeparator, ButtonGroup, ButtonGroupSeparator, Calendar, Command, CommandInput,
  CommandList, CommandEmpty, CommandGroup, CommandItem, CommandSeparator, CommandShortcut, CommandDialog, Progress, Avatar, Spinner, StatusDot, Notice, toast, cn, tokens,
} from "../src";
import { menuSurface, row, label as menuLabel, separator, MenuShortcut, MenuText, Check, ChevronRight } from "../src/components/menu-parts";
import { buttonVariants } from "../src/components/button";
import {
  PlusIcon, PenLineIcon, BinIcon, CopyIcon, ShareIcon, StarIcon, FolderIcon, DocIcon, SearchIcon, EllipsisIcon, ChevronDownIcon, BoldIcon, ItalicIcon, UnderlineIcon,
  StrikethroughIcon, CodeIcon, LinkIcon, TypeIcon, PinIcon, ExportIcon, SettingsGearIcon, UndoIcon, RedoIcon, AlignLeftIcon, AlignCenterIcon, AlignRightIcon, ListIcon,
  ViewGridIcon, ViewListIcon, CloudIcon, CalendarIcon, XIcon, CheckIcon, CircleCheckIcon, OctagonXIcon, InfoIcon,
} from "../src/icons";
import { ICONS } from "../src/icons/names";
import { t, LANGS, LANG_NAMES, setLang, useT, type Lang } from "../src/i18n";
import { EditorPops } from "./editor-pops";

const Sub = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex flex-col gap-3"><div className="text-xs text-muted-foreground">{title}</div>{children}</div>
);
const RowOf = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("flex flex-wrap items-center gap-3", className)}>{children}</div>;

// ---- 按钮

function Buttons() {
  const [on, setOn] = useState(true);
  const variants = ["primary", "outline", "secondary", "ghost", "destructive", "link"] as const;
  return (
    <>
      <Sub title="可操作：六种变体">
        <RowOf>
          <Button onClick={() => toast("已保存")}>确定</Button>
          <Button variant="outline">取消</Button>
          <Button variant="secondary">次要</Button>
          <Button variant="ghost" size="default">幽灵</Button>
          <Button variant="destructive"><BinIcon />删除</Button>
          <Button variant="link">了解更多</Button>
        </RowOf>
      </Sub>
      <Sub title="尺寸：Lg 40 · 默认 36 · Sm 32 · 工具 28 · Xs 24">
        {variants.slice(0, 2).map((v) => (
          <RowOf key={v}>
            {(["lg", "default", "sm", "tool", "xs"] as const).map((s) => <Button key={s} variant={v} size={s}><PlusIcon />新建</Button>)}
          </RowOf>
        ))}
      </Sub>
      <Sub title="图标按钮（方形）与工具按钮；selected = 在用 / 菜单展开">
        <RowOf>
          {(["icon-lg", "icon", "icon-sm", "icon-tool", "icon-xs"] as const).map((s) => <Button key={s} variant="outline" size={s} aria-label="更多"><EllipsisIcon /></Button>)}
          <Separator orientation="vertical" className="h-6" />
          <Tip label="撤销" shortcut="⌘Z"><Button variant="ghost" aria-label="撤销"><UndoIcon /></Button></Tip>
          <Tip label="重做" shortcut="⇧⌘Z"><Button variant="ghost" aria-label="重做"><RedoIcon /></Button></Tip>
          <Button variant="ghost" selected={on} onClick={() => setOn(!on)}><ViewGridIcon />视图</Button>
          <Button variant="ghost" size="icon-xs" aria-label="关闭"><XIcon /></Button>
        </RowOf>
      </Sub>
      <Sub title="状态对照：不可用（50%）、带结尾图标、按下">
        <RowOf>
          {variants.map((v) => <Button key={v} variant={v} disabled>{v}</Button>)}
          <Button variant="outline">排序<ChevronDownIcon /></Button>
          <Button variant="outline" selected>已选</Button>
        </RowOf>
      </Sub>
    </>
  );
}

// ---- 输入

function Fields() {
  const [kind, setKind] = useState("text");
  return (
    <>
      <Sub title="可操作：Field、Select、Textarea、Label">
        <FieldGroup className="max-w-sm">
          <Field><Label htmlFor="g-title">标题</Label><Input id="g-title" placeholder="请输入标题" defaultValue="周报 · 第 47 周" /></Field>
          <Field>
            <Label>字段类型</Label>
            <Select value={kind} onValueChange={(v) => v && setKind(v)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>基础</SelectLabel>
                  <SelectItem value="text">文本</SelectItem>
                  <SelectItem value="number">数字</SelectItem>
                  <SelectItem value="date">日期</SelectItem>
                </SelectGroup>
                <SelectSeparator />
                <SelectGroup>
                  <SelectLabel>选项</SelectLabel>
                  <SelectItem value="select">单选</SelectItem>
                  <SelectItem value="multi">多选</SelectItem>
                  <SelectItem value="check" disabled>复选框</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldDescription>字段的类型决定单元格里能填什么。</FieldDescription>
          </Field>
          <Field><Label htmlFor="g-formula">公式</Label><Textarea id="g-formula" defaultValue={'IF([Pages] > 300, "long", "short")'} /></Field>
        </FieldGroup>
      </Sub>
      <Sub title="状态对照：默认 36 / 小号 32、输入中、出错、不可用">
        <div className="grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
          <Input placeholder="查找或创建选项" />
          <Input size="sm" placeholder="搜索记录" />
          <Input className="border-ring ring-[3px] ring-focus-ring" defaultValue="输入中" />
          <div className="flex flex-col gap-1.5"><Input aria-invalid defaultValue="336页" /><FieldError>请输入数字</FieldError></div>
          <Input disabled defaultValue="不可用" />
          <Select><SelectTrigger size="sm" className="w-full"><SelectValue placeholder="选择…" /></SelectTrigger><SelectContent><SelectItem value="a">甲</SelectItem></SelectContent></Select>
        </div>
      </Sub>
    </>
  );
}

// ---- 选择控件

function Toggles() {
  const [c, setC] = useState(true), [s, setS] = useState(true), [seg, setSeg] = useState("list"), [sw, setSw] = useState(3), [v, setV] = useState([40]), [r, setR] = useState("b");
  return (
    <>
      <Sub title="可操作：Checkbox、Radio、Switch">
        <RowOf className="gap-6">
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={c} onCheckedChange={(x) => setC(x === true)} />显示已完成</label>
          <RadioGroup value={r} onValueChange={setR} className="flex gap-4">
            {[["a", "按标题"], ["b", "按修改时间"]].map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm"><RadioGroupItem value={k!} />{l}</label>)}
          </RadioGroup>
          <label className="flex items-center gap-2 text-sm"><Switch checked={s} onCheckedChange={setS} />同步</label>
        </RowOf>
      </Sub>
      <Sub title="Segmented（分段控件）、Toggle、ToggleGroup">
        <RowOf className="gap-6">
          <Segmented value={seg} onValueChange={setSeg} options={[{ value: "list", label: "列表" }, { value: "grid", label: "卡片" }, { value: "board", label: "看板" }]} />
          <Segmented value={seg} onValueChange={setSeg} options={[{ value: "list", icon: <ViewListIcon />, title: "列表" }, { value: "grid", icon: <ViewGridIcon />, title: "卡片" }]} />
          <ToggleGroup multiple defaultValue={["b"]}>
            <ToggleGroupItem value="b" aria-label="粗体"><BoldIcon /></ToggleGroupItem>
            <ToggleGroupItem value="i" aria-label="斜体"><ItalicIcon /></ToggleGroupItem>
            <ToggleGroupItem value="u" aria-label="下划线"><UnderlineIcon /></ToggleGroupItem>
          </ToggleGroup>
          <Toggle variant="outline" defaultPressed><PinIcon />置顶</Toggle>
        </RowOf>
      </Sub>
      <Sub title="Swatch（选项颜色）、Slider">
        <RowOf>
          {Array.from({ length: 10 }, (_, i) => (
            <Swatch key={i} fill={`var(--p-chip-${i})`} picked={sw === i} onClick={() => setSw(i)} aria-label={`颜色 ${i}`}>
              {sw === i && <CheckIcon className="size-3" style={{ color: `var(--p-chip-${i}-text)` }} />}
            </Swatch>
          ))}
        </RowOf>
        <div className="w-52"><Slider value={v} onValueChange={(x) => setV(x as number[])} max={100} step={10} /></div>
      </Sub>
      <Sub title="状态对照：勾上 / 部分 / 不可用">
        <RowOf className="gap-5">
          <Checkbox checked /><Checkbox checked="indeterminate" /><Checkbox /><Checkbox disabled /><Checkbox checked disabled />
          <Switch checked /><Switch /><Switch disabled /><Switch checked disabled />
          <RadioGroup defaultValue="x" className="flex gap-3"><RadioGroupItem value="x" /><RadioGroupItem value="y" /><RadioGroupItem value="z" disabled /></RadioGroup>
        </RowOf>
      </Sub>
    </>
  );
}

// ---- 标签

const OPTIONS: [string, number][] = [["Next", 9], ["Reading", 0], ["Finished", 1], ["Set aside", 3], ["Abandoned", 4]];
function Badges() {
  const [tags, setTags] = useState(["设计", "Web", "待审"]);
  return (
    <>
      <Sub title="Badge：shadcn 的四种、选项颜色、可移除">
        <RowOf>
          <Badge>灰</Badge><Badge variant="primary">主要</Badge><Badge variant="outline">描边</Badge><Badge variant="destructive">出错</Badge>
          {OPTIONS.map(([n, s]) => <Badge key={n} chip={s}>{n}</Badge>)}
          {tags.map((x) => <Badge key={x} variant="outline" onRemove={() => setTags(tags.filter((y) => y !== x))}>{x}</Badge>)}
        </RowOf>
      </Sub>
      <Sub title="二十种选项颜色（文件里存的序号 0–19）">
        <RowOf className="gap-2">{Array.from({ length: tokens.CHIP_SLOTS }, (_, i) => <Badge key={i} chip={i}>选项 {i}</Badge>)}</RowOf>
      </Sub>
      <Sub title="Kbd、KbdGroup">
        <RowOf><Kbd>⌘</Kbd><Kbd>K</Kbd><KbdGroup strokes={[["⌘", "K"], ["⌘", "S"]]} /><KbdGroup strokes={[["⇧", "⌘", "P"]]} /></RowOf>
      </Sub>
    </>
  );
}

// ---- 菜单

/** A menu drawn where it is put (状态对照): the same classes as a live one, one row lit. */
function StillMenu({ children, width = "w-56" }: { children: ReactNode; width?: string }) {
  return <div data-raised="" className={cn(menuSurface, width, "relative z-0")}>{children}</div>;
}
const StillRow = ({ icon, label, description, shortcut, lit, destructive, disabled, checked, sub }: { icon?: ReactNode; label: string; description?: string; shortcut?: string; lit?: boolean; destructive?: boolean; disabled?: boolean; checked?: boolean; sub?: boolean }) => (
  <div className={row} data-highlighted={lit || undefined} data-variant={destructive ? "destructive" : undefined} data-disabled={disabled || undefined} data-state={sub && lit ? "open" : undefined}>
    {icon}<MenuText label={label} description={description} />{shortcut && <MenuShortcut>{shortcut}</MenuShortcut>}
    {checked !== undefined && <span className="ml-auto flex size-4 items-center justify-center">{checked && <Check />}</span>}{sub && <ChevronRight />}
  </div>
);

function Menus() {
  const [sort, setSort] = useState("title"), [show, setShow] = useState(true);
  return (
    <>
      <Sub title="可操作：下拉菜单挂在按钮上（side bottom、sideOffset 4、放不下翻面），子菜单一层">
        <RowOf>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" />}><EllipsisIcon />更多</DropdownMenuTrigger>
            <DropdownMenuContent width="md">
              <DropdownMenuLabel>文档</DropdownMenuLabel>
              <DropdownMenuItem icon={<PenLineIcon />} label="重命名" shortcut="⌘R" />
              <DropdownMenuItem icon={<CopyIcon />} label="创建副本" shortcut="⌘D" />
              <DropdownMenuItem icon={<PinIcon />} label="置顶" description="在侧栏和文件夹页的最上面显示" />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger icon={<ExportIcon />} label="导出为" />
                <DropdownMenuSubContent>
                  <DropdownMenuItem label="Markdown" />
                  <DropdownMenuItem label="HTML" />
                  <DropdownMenuItem label="PDF" disabled />
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuCheckboxItem checked={show} onCheckedChange={setShow} icon={<ListIcon />} label="显示大纲" />
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" icon={<BinIcon />} label="删除" shortcut="⌘⌫" />
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>排序<ChevronDownIcon /></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={sort} onValueChange={setSort}>
                <DropdownMenuRadioItem value="title" label="标题" />
                <DropdownMenuRadioItem value="modified" label="修改时间" />
                <DropdownMenuRadioItem value="created" label="创建时间" />
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Popover>
            <PopoverTrigger render={<Button variant="outline" />}><SettingsGearIcon />筛选</PopoverTrigger>
            <PopoverContent>
              <Field><Label>名称包含</Label><Input size="sm" placeholder="关键词" /></Field>
              <label className="flex items-center gap-2 text-sm"><Checkbox defaultChecked />只看我的</label>
              <div className="flex justify-end gap-2"><Button variant="outline" size="sm">清除</Button><Button size="sm">应用</Button></div>
            </PopoverContent>
          </Popover>
        </RowOf>
        <ContextMenu>
          <ContextMenuTrigger className="flex h-24 max-w-md items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">在这里右键（菜单跟着鼠标）</ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem icon={<DocIcon />} label="新建文档" shortcut="⌘N" />
            <ContextMenuItem icon={<FolderIcon />} label="新建文件夹" />
            <ContextMenuSub>
              <ContextMenuSubTrigger icon={<ShareIcon />} label="分享" />
              <ContextMenuSubContent><ContextMenuItem label="复制链接" /><ContextMenuItem label="发送给…" /></ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuCheckboxItem checked label="显示隐藏文件" />
            <ContextMenuSeparator />
            <ContextMenuItem variant="destructive" icon={<BinIcon />} label="移到回收站" />
          </ContextMenuContent>
        </ContextMenu>
      </Sub>
      <Sub title="状态对照：亮着的行、带说明、快捷键、勾选、子菜单、危险、不可用">
        <div className="flex flex-wrap items-start gap-6">
          <StillMenu>
            <div className={menuLabel}>文档</div>
            <StillRow icon={<PenLineIcon />} label="重命名" shortcut="⌘R" lit />
            <StillRow icon={<CopyIcon />} label="创建副本" shortcut="⌘D" />
            <StillRow icon={<ExportIcon />} label="导出为" sub lit={false} />
            <StillRow icon={<StarIcon />} label="收藏" disabled />
            <div className={separator} />
            <StillRow icon={<BinIcon />} label="删除" destructive lit />
          </StillMenu>
          <StillMenu width="w-64">
            <StillRow icon={<PinIcon />} label="置顶" description="在侧栏和文件夹页的最上面显示" lit />
            <StillRow icon={<CloudIcon />} label="同步这个文件夹" description="在其他设备上也能看到" />
            <div className={separator} />
            <StillRow label="标题" checked />
            <StillRow label="修改时间" checked={false} />
          </StillMenu>
          <div className="flex flex-wrap items-start gap-0.5">
            <StillMenu><StillRow icon={<ExportIcon />} label="导出为" sub lit /><StillRow icon={<ShareIcon />} label="分享" /></StillMenu>
            <StillMenu width="w-40"><StillRow label="Markdown" lit /><StillRow label="HTML" /><StillRow label="PDF" disabled /></StillMenu>
          </div>
        </div>
      </Sub>
    </>
  );
}

// ---- 对话框

const StillDialog = ({ alert }: { alert?: boolean }) => (
  <div data-raised="" className={cn("relative grid w-full max-w-md gap-6 rounded-xl bg-popover p-6 text-popover-foreground shadow-dialog", alert && "max-w-lg")}>
    <div className={cn("flex flex-col text-left", alert ? "gap-1.5" : "gap-2")}>
      <div className={alert ? "text-lg leading-none" : "text-sm leading-none"}>{alert ? "删除「周报」？" : "新增字段"}</div>
      <div className="text-sm text-muted-foreground">{alert ? "文档会移到回收站，30 天内可以恢复。" : "字段会加到这张表的每一条记录上。"}</div>
    </div>
    {!alert && <Field><Label>字段名称</Label><Input defaultValue="作者" /></Field>}
    <div className="flex justify-end gap-2"><Button variant="outline">取消</Button>{alert ? <Button variant="destructive">删除</Button> : <Button>添加</Button>}</div>
    {!alert && <span className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "absolute top-4 right-4")}><XIcon /></span>}
  </div>
);
/** A phone's destructive confirm (trash.rs action_sheet), opened from a button. */
function SheetDemo() {
  const [open, setOpen] = useState(false);
  return (
    <ActionSheet open={open} onOpenChange={setOpen}>
      <Button variant="destructive" data-testid="sheet-open" onClick={() => setOpen(true)}>删除…（手机）</Button>
      <ActionSheetContent data-testid="action-sheet">
        <ActionSheetGroup>
          <ActionSheetHeader title="是否删除：周报？" description="删除的内容将进入回收站，30 天后自动彻底删除" />
          <ActionSheetItem destructive onClick={() => { setOpen(false); toast.success("已删除"); }}>删除</ActionSheetItem>
        </ActionSheetGroup>
        <ActionSheetCancel>取消</ActionSheetCancel>
      </ActionSheetContent>
    </ActionSheet>
  );
}

function Dialogs() {
  return (
    <>
      <Sub title="可操作：Dialog（带 ✕）、AlertDialog（取消在前，无 ✕）；Esc 取消，焦点留在里面">
        <RowOf>
          <Dialog>
            <DialogTrigger render={<Button variant="outline" />}>新增字段…</DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>新增字段</DialogTitle><DialogDescription>字段会加到这张表的每一条记录上。</DialogDescription></DialogHeader>
              <Field><Label htmlFor="d-name">字段名称</Label><Input id="d-name" defaultValue="作者" /></Field>
              <DialogFooter><DialogClose render={<Button variant="outline" />}>取消</DialogClose><DialogClose render={<Button />}>添加</DialogClose></DialogFooter>
            </DialogContent>
          </Dialog>
          <AlertDialog>
            <AlertDialogTrigger render={<Button variant="destructive" />}>删除…</AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader><AlertDialogTitle>删除「周报」？</AlertDialogTitle><AlertDialogDescription>文档会移到回收站，30 天内可以恢复。</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel>取消</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => toast.success("已删除", { action: { label: "撤销", onClick: () => {} } })}>删除</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </RowOf>
      </Sub>
      <Sub title="可操作：ActionSheet（手机上的破坏性确认）：从底部升起，问题和红色动作一张卡，取消单独一张；点旁边、向下轻扫或 Esc 取消">
        <RowOf><SheetDemo /></RowOf>
      </Sub>
      <Sub title="状态对照：对话框（压暗的窗口上）">
        <div className="flex flex-col gap-4 rounded-xl bg-overlay p-6 lg:flex-row lg:items-start"><StillDialog /><StillDialog alert /></div>
      </Sub>
    </>
  );
}

// ---- 卡片

function Cards() {
  return (
    <>
      <Sub title="Card、Item、Separator（设置页的一组）">
        <Card className="max-w-lg gap-0 py-0">
          <Item title="开机时启动" description="登录后在后台打开 Quiet" actions={<Switch defaultChecked />} />
          <Separator />
          <Item title="界面语言" actions={<Button variant="outline" size="sm">简体中文<ChevronDownIcon /></Button>} />
          <Separator />
          <Item title="文档库位置" description="~/Documents/Quiet Notes" actions={<Button variant="outline" size="sm">更改…</Button>} />
        </Card>
        <Card className="max-w-lg">
          <CardHeader><CardTitle>云同步</CardTitle><CardDescription>在你的所有设备上保持一致。</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-3"><Progress value={0.42} then={0.1} /><div className="text-sm text-muted-foreground">已用 4.2 GB，共 10 GB</div></CardContent>
        </Card>
      </Sub>
      <Sub title="ScrollArea（指针在上面时显示细滚动条）">
        <ScrollArea className="h-48 w-64 rounded-xl bg-card shadow-frame">
          <div className="p-1">{Array.from({ length: 30 }, (_, i) => <div key={i} className={row}>{`第 ${i + 1} 条记录`}</div>)}</div>
        </ScrollArea>
        <ScrollArea className="h-48 w-64 rounded-xl bg-card shadow-frame" data-testid="long-scroll">
          <div className="p-1">{Array.from({ length: 300 }, (_, i) => <div key={i} className={row}>{`第 ${i + 1} 条记录（长列表：滑块最短 24）`}</div>)}</div>
        </ScrollArea>
      </Sub>
    </>
  );
}

// ---- 提示

const StillToast = ({ tone, title, description, action, close }: { tone: "success" | "error" | "info"; title: string; description?: string; action?: string; close?: boolean }) => (
  <div data-raised="" className="relative flex w-[356px] max-w-full items-center gap-1.5 rounded-2xl bg-popover p-4 text-[13px] text-popover-foreground shadow-toast">
    <span className="flex size-4 shrink-0 items-center">{tone === "success" ? <CircleCheckIcon className="size-4" /> : tone === "error" ? <OctagonXIcon className="size-4" /> : <InfoIcon className="size-4" />}</span>
    <div className="flex min-w-0 flex-1 flex-col gap-0.5"><div className="leading-[1.5]">{title}</div>{description && <div className="leading-[1.4] text-muted-foreground">{description}</div>}</div>
    {action && <Button size="xs" className="ml-2 shrink-0 self-center">{action}</Button>}
    {close && <span className="absolute -top-[7px] -left-[7px] flex size-5 items-center justify-center rounded-full bg-popover text-foreground shadow-toast"><XIcon className="size-3" /></span>}
  </div>
);
function Toasts() {
  return (
    <>
      <Sub title="可操作：成功、出错、提示、带操作（6 秒）、一直显示">
        <RowOf>
          <Button variant="outline" onClick={() => toast.success("已移到「读书」")}>成功</Button>
          <Button variant="outline" onClick={() => toast.error("同步失败", { description: "网络连接中断，恢复后会自动重试。" })}>出错</Button>
          <Button variant="outline" onClick={() => toast.info("已复制链接")}>提示</Button>
          <Button variant="outline" onClick={() => toast.success("已删除 3 篇文档", { action: { label: "撤销", onClick: () => toast("已恢复") } })}>带操作</Button>
          <Button variant="outline" onClick={() => toast.info("新版本已下载", { lasting: true, closeButton: true, action: { label: "重新启动", onClick: () => {} } })}>一直显示</Button>
        </RowOf>
      </Sub>
      <Sub title="Tooltip：挂在触发元素上，立即出现，带箭头">
        <RowOf>
          <Tip label="新建文档" shortcut="⌘N"><Button variant="outline" size="icon" aria-label="新建"><PlusIcon /></Button></Tip>
          <Tip label={"同步中\n还剩 3 个文件"} side="right"><Button variant="ghost" aria-label="同步"><CloudIcon /></Button></Tip>
          <div className="relative ml-4 rounded-md bg-foreground px-3 py-1.5 text-xs text-background">静态气泡<span className="absolute -bottom-1 left-1/2 size-2.5 -translate-x-1/2 rotate-45 rounded-[2px] bg-foreground" /></div>
        </RowOf>
      </Sub>
      <Sub title="状态对照：Toast">
        <div className="flex flex-col gap-4">
          <StillToast tone="success" title="已删除「周报 · 第 47 周」" action="撤销" />
          <StillToast tone="error" title="同步失败" description="网络连接中断，恢复后会自动重试。很长的说明会换行，照 Sonner 不截断。" close />
          <StillToast tone="info" title="已复制链接" />
        </div>
      </Sub>
    </>
  );
}

// ---- 工具栏

function Toolbars() {
  return (
    <>
      <Sub title="可操作：选中文字的工具条（Toolbar：Toggle、下拉、分隔、分体按钮），方向键在里面移动">
        <Toolbar aria-label="文字格式">
          <DropdownMenu>
            <ToolbarButton render={<DropdownMenuTrigger render={<Button variant="ghost" size="sm" />} />}><TypeIcon /><ChevronDownIcon /></ToolbarButton>
            <DropdownMenuContent><DropdownMenuItem label="正文" /><DropdownMenuItem label="标题 1" /><DropdownMenuItem label="标题 2" /></DropdownMenuContent>
          </DropdownMenu>
          <ToolbarSeparator />
          <ToggleGroup multiple defaultValue={["b"]}>
            <ToolbarButton render={<ToggleGroupItem value="b" aria-label="粗体" />}><BoldIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="i" aria-label="斜体" />}><ItalicIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="u" aria-label="下划线" />}><UnderlineIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="s" aria-label="删除线" />}><StrikethroughIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="c" aria-label="代码" />}><CodeIcon /></ToolbarButton>
          </ToggleGroup>
          <ToolbarSeparator />
          <ToggleGroup defaultValue={["l"]}>
            <ToolbarButton render={<ToggleGroupItem value="l" aria-label="左对齐" />}><AlignLeftIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="c" aria-label="居中" />}><AlignCenterIcon /></ToolbarButton>
            <ToolbarButton render={<ToggleGroupItem value="r" aria-label="右对齐" />}><AlignRightIcon /></ToolbarButton>
          </ToggleGroup>
          <ToolbarSeparator />
          <ToolbarButton render={<Button variant="ghost" size="icon-sm" aria-label="链接" />}><LinkIcon /></ToolbarButton>
        </Toolbar>
      </Sub>
      <Sub title="视图工具栏（平铺在页面上）、ButtonGroup">
        <RowOf>
          <Toolbar floating={false}>
            <Button variant="ghost"><ViewGridIcon />卡片</Button>
            <Button variant="ghost" selected><SettingsGearIcon />筛选 1</Button>
            <Button variant="ghost"><SearchIcon /></Button>
          </Toolbar>
          <ButtonGroup>
            <Button variant="outline" size="sm"><PlusIcon />新建</Button>
            <Button variant="outline" size="icon-sm" aria-label="更多"><ChevronDownIcon /></Button>
          </ButtonGroup>
          <ButtonGroup>
            <Button variant="secondary" size="sm">上一条</Button>
            <ButtonGroupSeparator />
            <Button variant="secondary" size="sm">下一条</Button>
          </ButtonGroup>
        </RowOf>
      </Sub>
    </>
  );
}

// ---- 日历、命令面板

function Pickers() {
  const [day, setDay] = useState<Date | undefined>(new Date(2026, 11, 15));
  const [open, setOpen] = useState(false);
  return (
    <>
      <Sub title="Calendar（六周固定高度，今天 accent，选中 primary）；放进 Popover">
        <RowOf className="items-start gap-6">
          <Card className="w-fit"><Calendar mode="single" selected={day} onSelect={setDay} defaultMonth={new Date(2026, 11, 1)} /></Card>
          <Popover>
            <PopoverTrigger render={<Button variant="outline" />}><CalendarIcon />{day ? day.toLocaleDateString("zh-CN") : "选择日期"}</PopoverTrigger>
            <PopoverContent padded={false} className="w-auto"><Calendar mode="single" selected={day} onSelect={setDay} weekStartsOn={1} /></PopoverContent>
          </Popover>
        </RowOf>
      </Sub>
      <Sub title="Command：搜索 + 菜单行；⌘K 面板">
        <RowOf className="items-start gap-6">
          <Card className="w-80">
            <Command>
              <CommandInput placeholder="搜索命令或文档…" />
              <CommandList>
                <CommandEmpty>没有找到</CommandEmpty>
                <CommandGroup heading="建议">
                  <CommandItem><DocIcon />新建文档<CommandShortcut>⌘N</CommandShortcut></CommandItem>
                  <CommandItem><SearchIcon />全文搜索<CommandShortcut>⇧⌘F</CommandShortcut></CommandItem>
                </CommandGroup>
                <CommandSeparator />
                <CommandGroup heading="设置">
                  <CommandItem><SettingsGearIcon />外观</CommandItem>
                  <CommandItem><CloudIcon />同步</CommandItem>
                </CommandGroup>
              </CommandList>
            </Command>
          </Card>
          <Button variant="outline" onClick={() => setOpen(true)}><SearchIcon />打开命令面板</Button>
          <CommandDialog open={open} onOpenChange={setOpen}>
            <CommandInput placeholder="输入命令…" />
            <CommandList><CommandEmpty>没有找到</CommandEmpty><CommandGroup heading="文档"><CommandItem>周报 · 第 47 周</CommandItem><CommandItem>读书笔记</CommandItem></CommandGroup></CommandList>
          </CommandDialog>
        </RowOf>
      </Sub>
    </>
  );
}

// ---- 同步（状态）

function Status() {
  return (
    <>
      <Sub title="Progress、Avatar、Spinner、StatusDot">
        <div className="flex max-w-md flex-col gap-3"><Progress value={0.15} then={0.02} /><Progress value={0.72} /></div>
        <RowOf>
          <Avatar name="Han Meimei" /><Avatar name="李雷" tint /><Avatar name="Codex" tint size={40} /><Avatar name="?" size={24} />
          <Spinner /><Spinner size={12} /><StatusDot /><StatusDot color="var(--success)" /><StatusDot color="var(--destructive)" />
        </RowOf>
      </Sub>
      <Sub title="Notice">
        <Notice title="云端空间已满" actions={<><Button size="sm">升级</Button><Button size="sm" variant="outline">管理空间</Button></>} className="max-w-md">新的改动暂时只保存在这台设备上。</Notice>
        <Notice plain className="max-w-md">这个文件夹在另一台设备上有改动，等待合并。</Notice>
      </Sub>
    </>
  );
}

// ---- 图标

const iconModules = import.meta.glob<{ default: ComponentType<{ className?: string }> }>("../src/icons/{shell,editor}/*.tsx", { eager: true });
function Icons() {
  const [q, setQ] = useState("");
  const names = Object.keys(ICONS).filter((n) => n.includes(q));
  return (
    <>
      <Sub title={`${Object.keys(ICONS).length} 个图标（assets/icons 的 Nucleo、assets/editor-icons），按名字取；每个图标一个模块，用哪个打包哪个`}>
        <Input size="sm" className="max-w-60" placeholder="按名字过滤" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-1">
          {names.map((n) => {
            const C = iconModules[`../src/icons/${ICONS[n as keyof typeof ICONS]}/${n}.tsx`]!.default;
            return <div key={n} className="flex h-16 flex-col items-center justify-center gap-1.5 rounded-md text-icon hover:bg-muted" title={n}><C className="size-4" /><span className="max-w-full truncate px-1 text-[10px] text-muted-foreground">{n}</span></div>;
          })}
        </div>
      </Sub>
    </>
  );
}

// ---- 文案

function Words() {
  const { lang } = useT();
  const [n, setN] = useState(1);
  return (
    <>
      <Sub title="t(中文原文, English, 值)：键是中文，和桌面 tr / localized_format! 一样；其他语言从桌面的 src/l10n 导出">
        <RowOf>
          <Select value={lang} onValueChange={(l) => setLang(l as Lang)}>
            <SelectTrigger size="sm"><SelectValue /></SelectTrigger>
            <SelectContent>{LANGS.map((l) => <SelectItem key={l} value={l}>{LANG_NAMES[l]}</SelectItem>)}</SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => setN(n === 1 ? 3 : n === 3 ? 11 : 1)}>n = {n}</Button>
        </RowOf>
        <Card className="max-w-lg">
          <Item title={t("重命名", "Rename")} description="t(&quot;重命名&quot;, &quot;Rename&quot;)" />
          <Separator />
          <Item title={t("设置…", "Settings…")} description="t(&quot;设置…&quot;) — English from en.json" />
          <Separator />
          <Item title={t("已选 {n} 项", "{n|one:# item selected|other:# items selected}", { n })} description="plural: {n|one:…|other:…}" />
          <Separator />
          <Item title={t("删除「{}」？", "Delete “{}”?", ["周报"])} description="positional {}" />
        </Card>
      </Sub>
    </>
  );
}

// ---- Token

const SEMANTIC = ["background", "foreground", "card", "popover", "primary", "primary-foreground", "secondary", "muted", "muted-foreground", "accent", "accent-hover", "border", "input", "ring", "destructive", "warning", "success", "overlay"];
const SHADOWS = ["xs", "sm", "rest", "frame", "picked", "sheet", "toast", "popover", "dialog"];
function Tokens() {
  return (
    <>
      <Sub title="颜色（shadcn Nova / Neutral；从 src/design/mod.rs 生成）">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
          {SEMANTIC.map((n) => (
            <div key={n} className="flex items-center gap-2 text-xs">
              <span className="size-8 shrink-0 rounded-md shadow-[0_0_0_0.5px_var(--border)]" style={{ background: `var(--${n})` }} />
              <span className="flex flex-col"><span>{n}</span><span className="text-muted-foreground">{(tokens.color as Record<string, { light: string; dark: string }>)[n]?.light}</span></span>
            </div>
          ))}
        </div>
      </Sub>
      <Sub title="阴影层级（design::shadow）：贴面 → 短暂浮起 → 浮层 → 对话框">
        <div className="flex flex-wrap gap-6 rounded-xl bg-window p-6">
          {SHADOWS.map((s) => <div key={s} className="flex h-20 w-28 items-end rounded-xl bg-popover p-2 text-xs text-muted-foreground" style={{ boxShadow: `var(--shadow-${s})` }}>{s}</div>)}
        </div>
      </Sub>
      <Sub title="圆角：R = 12，sm R−4 · md R−2 · lg R · xl R+4 · 2xl R+8">
        <RowOf>{["sm", "md", "lg", "xl", "2xl"].map((r) => <div key={r} className="flex size-16 items-end bg-muted p-1.5 text-xs" style={{ borderRadius: `var(--radius-${r})` }}>{r}</div>)}</RowOf>
      </Sub>
      <Sub title="文档的命名颜色（DocxXML：文字、高亮、块底色）">
        <div className="flex flex-col gap-2 text-sm">
          {["gray", "red", "orange", "yellow", "green", "blue", "purple"].map((h) => (
            <div key={h} className="flex flex-wrap items-center gap-2">
              <span className="w-14 text-xs text-muted-foreground">{h}</span>
              <span style={{ color: `var(--p-text-${h})` }}>文字</span>
              <span className="px-1" style={{ background: `var(--p-highlight-light-${h})` }}>浅高亮</span>
              <span className="px-1" style={{ background: `var(--p-highlight-${h})` }}>高亮</span>
              <span className="rounded-sm px-2 py-0.5" style={{ background: `var(--p-block-light-${h})` }}>块底色</span>
              <span className="rounded-sm border px-2 py-0.5" style={{ background: `var(--p-callout-${h})`, borderColor: `var(--p-callout-border-${h})` }}>高亮块</span>
            </div>
          ))}
        </div>
      </Sub>
      <Sub title="正文字号（编辑器：BODY_SIZE、标题 BlockMetrics）">
        <div className="flex flex-col" style={{ color: "var(--doc-page-color)" }}>
          <div style={{ fontSize: "var(--doc-title-size)", lineHeight: "var(--doc-title-line)", fontWeight: "var(--doc-title-weight)" as never }}>标题 Title</div>
          {[1, 2, 3].map((l) => <div key={l} style={{ fontSize: `var(--doc-h${l}-size)`, lineHeight: `var(--doc-h${l}-line)`, fontWeight: `var(--doc-h${l}-weight)` as never }}>{`标题 ${l} Heading ${l}`}</div>)}
          <p style={{ fontSize: "var(--doc-page-size)", lineHeight: "var(--doc-page-line)", marginTop: "var(--doc-p-gap)" }}>正文 15 / 22，段间距 13。Quiet 的文字和桌面端一样大。</p>
        </div>
      </Sub>
    </>
  );
}

export const PAGES: { name: string; note: string; Page: ComponentType }[] = [
  { name: "按钮", note: "Button：六种变体、五种尺寸、图标按钮、工具按钮", Page: Buttons },
  { name: "输入", note: "Input、Select、Textarea、Label、Field", Page: Fields },
  { name: "选择控件", note: "Checkbox、Radio、Switch、Segmented、Toggle、Swatch、Slider", Page: Toggles },
  { name: "标签", note: "Badge、选项颜色、Kbd、KbdGroup", Page: Badges },
  { name: "菜单", note: "DropdownMenu、ContextMenu、子菜单、Popover", Page: Menus },
  { name: "对话框", note: "Dialog、AlertDialog、ActionSheet", Page: Dialogs },
  { name: "卡片", note: "Card、Item、Separator、ScrollArea", Page: Cards },
  { name: "提示", note: "Toast、Tooltip", Page: Toasts },
  { name: "工具栏", note: "Toolbar、Toggle、ButtonGroup", Page: Toolbars },
  { name: "编辑器弹层", note: "AnchoredPopover、Toolbar、Command、Drawer：挂在选区和光标上，焦点留在正文里", Page: EditorPops },
  { name: "日历与命令", note: "Calendar、Command", Page: Pickers },
  { name: "状态", note: "Progress、Avatar、Spinner、StatusDot、Notice", Page: Status },
  { name: "图标", note: "Nucleo 与编辑器图标", Page: Icons },
  { name: "文案", note: "t()：十种界面语言、占位和复数", Page: Words },
  { name: "Token", note: "颜色、阴影、圆角、文档颜色与字号", Page: Tokens },
];


