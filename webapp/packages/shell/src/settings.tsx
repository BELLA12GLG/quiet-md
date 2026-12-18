// 设置 (src/settings_page*.rs): its pages in the sidebar's place, each a column 640 wide in the
// middle of the note — the page's title, then groups under small headings, each group a card of rows
// (the name and a line under it on the left, the control on the right). What only a desktop has (登录时
// 启动, 窗口背景, 打开链接's browsers, Agent's CLI, 网络与隐私's proxy, 回滚, 软件更新) is left out here.
import { Children, Suspense, cloneElement, isValidElement, lazy, useCallback, useEffect, useEffectEvent, useId, useMemo, useState } from "react";
import type { LocalHistory } from "@quiet/backend";
import { Avatar, Badge, Button, Card, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Input, KbdGroup, Popover, PopoverContent, PopoverTrigger, Segmented, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch, cn, setLook, toast } from "@quiet/ui";
import { LANGS, LANG_NAMES, getLang, setLang, t, useT, type Lang } from "@quiet/ui/i18n";
import { useCtx, type ShellCtx } from "./ctx";
import { useShell } from "./store";
import { TopBar } from "./topbar";
import { Glyph } from "./glyph";
import { SHORTCUTS, allShortcuts, caps, conflicts, firstGroupHint, needsModifier, rebind, recording, strokeOf, type Action } from "./keys";
import type { SettingsPage } from "./routes";
import { SETTINGS_PAGES } from "./settings-pages";
import type { DocLook, Prefs } from "./prefs";
import type { DocPrefs } from "@quiet/editor";
import { fontChoices, fontSample, installed, stack, type FontKind } from "./fonts";
import { isDarkNow } from "./theme";
import icon from "../../../../assets/branding/app-icon-352.png";

export const VERSION = "0.2.12";

export function SettingsView({ page, paneFirst }: { page: SettingsPage; paneFirst: boolean }) {
  useT();
  const c = useCtx();
  useShell(c.store);
  const title = SETTINGS_PAGES(c).find((p) => p.id === page)?.title() ?? t("设置", "Settings");
  const [q, setQ] = useState("");
  // a phone's 设置 opens on its list (settings.rs render_settings_index); a wider window shows 通用 for it
  if (page === "index" && c.ui.narrow) return <SettingsIndex paneFirst={paneFirst} />;
  if (page === "index") page = "general";
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={`settings-page-${page}`}>
      {(c.ui.narrow || !c.store.prefs.sidebarOpen) && <TopBar crumbs={[{ label: t("设置", "Settings") }, { label: title }]} actions={null} paneFirst={paneFirst}
        back={() => c.store.open({ t: "settings", page: "index" })} />}
      <div className="scrollbar-quiet min-h-0 flex-1 overflow-y-auto">
        <div className={cn("mx-auto w-full max-w-[688px] px-6 pb-20", c.ui.narrow ? "pt-2" : "pt-[42px]")}>
          <div className="mb-[18px] flex h-[42px] items-center justify-between gap-4">
            <h1 className="text-[20px] leading-7 font-semibold text-[var(--q-text)]">{title}</h1>
            {page === "shortcuts" && Object.keys(c.store.prefs.keys).length > 0 && <Button variant="ghost" size="sm" className="ml-auto" data-testid="shortcuts-reset-all"
              onClick={() => c.store.setPrefs((p) => { p.keys = {}; })}>{t("全部恢复默认", "Reset all")}</Button>}
            {page === "shortcuts" && <div className="relative w-[200px]"><Glyph name="search" size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--q-text-caption)]" />
              <Input size="sm" className="pl-7" placeholder={t("搜索快捷键", "Search shortcuts")} value={q} onChange={(e) => setQ(e.target.value)} /></div>}
          </div>
          {page === "general" && <General />}
          {page === "appearance" && <Appearance />}
          {page === "editing" && <Editing />}
          {page === "shortcuts" && <Shortcuts q={q} />}
          {page === "sync" && (c.syncPanel ?? <Group><Row title={t("同步", "Sync")} desc={t("这个网页版还没有接上同步。", "Sync isn't set up in this web app.")} /></Group>)}
          {page === "changelog" && <Changelog />}
          {page === "about" && <About />}
          {page === "privacy" && <Privacy />}
          {page === "agents" && <Agents />}
          {page === "library" && <Group><Row title={t("只在桌面版里", "Desktop only")} desc={t("这一页的设置只在桌面版 Quiet 里有。", "These settings are only in the desktop app.")} /></Group>}
        </div>
      </div>
    </div>
  );
}

// ---- the pieces

export function Group({ title, children, className }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("mb-10", className)}>
      {title && <h2 className="mb-2 px-1 text-[length:var(--ui-font)] leading-5 font-semibold text-[var(--q-text-caption)]">{title}</h2>}
      <div className="overflow-hidden rounded-[14px] bg-[var(--q-bg-body)] shadow-[0_0_0_0.5px_var(--q-line-sheet)] [&>*+*]:border-t-[0.5px] [&>*+*]:border-[var(--q-line-sheet)]">{children}</div>
    </section>
  );
}

export function Row({ title, desc, children, testid }: { title: React.ReactNode; desc?: React.ReactNode; children?: React.ReactNode; testid?: string }) {
  const id = useId();
  // the row's control is named by its title (and described by its caption) unless it has a name of its own
  // or text (a button's 「打开」): a switch reads 「Markdown 快捷输入，开」, not just 「开」
  const named = Children.map(children, (ch) => isValidElement<Record<string, unknown>>(ch) && !ch.props["aria-label"] && !ch.props["aria-labelledby"] && !ch.props.children
    ? cloneElement(ch, { "aria-labelledby": `${id}-t`, ...(desc ? { "aria-describedby": `${id}-d` } : {}) }) : ch);
  return (
    <div className="flex min-h-[60px] items-center gap-4 px-4 py-3" data-testid={testid}>
      <div className="min-w-0 flex-1">
        <div id={`${id}-t`} className="text-[14px] leading-6 text-[var(--q-text)]">{title}</div>
        {desc && <div id={`${id}-d`} className="text-[13px] leading-5 text-[var(--q-text-caption)]">{desc}</div>}
      </div>
      {children && <div className="flex flex-none items-center gap-2">{named}</div>}
    </div>
  );
}

function Pick<T extends string>({ value, options, set, width, ...aria }: { value: T; options: { value: T; label: string }[]; set(v: T): void; width?: number; "aria-labelledby"?: string; "aria-describedby"?: string }) {
  return (
    <Select value={value} onValueChange={(v) => set(v as T)}>
      <SelectTrigger size="sm" style={{ minWidth: width }} {...aria}><SelectValue /></SelectTrigger>
      <SelectContent align="end">{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}

function usePrefs() {
  const c = useCtx();
  const s = useShell(c.store);
  return [s.prefs, (f: (p: Prefs) => void) => s.setPrefs(f)] as const;
}

// ---- 通用

function General() {
  const [p, set] = usePrefs();
  const [name, setName] = useState(p.name);
  const pick = () => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*";
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => set((x) => { x.avatar = String(r.result); });
      r.readAsDataURL(f);
    };
    input.click();
  };
  return <>
    <Group title={t("你的资料", "Your Profile")}>
      <Row title={t("头像", "Avatar")} desc={t("用在评论、版本历史等处。没有设置时显示名字的首字。", "Shown on comments and versions. Without one, your name's first letter.")}>
        <Avatar name={p.name || t("我", "Me")} src={p.avatar ?? undefined} size={40} tint />
        {p.avatar && <Button variant="ghost" size="sm" onClick={() => set((x) => { x.avatar = null; })}>{t("移除", "Remove")}</Button>}
        <Button variant="outline" size="sm" onClick={pick}>{t("选择图片…", "Choose Image…")}</Button>
      </Row>
      <Row title={t("昵称", "Name")} desc={t("评论和版本历史里显示的名字。", "The name on your comments and versions.")}>
        <Input size="sm" className="w-[200px]" placeholder={t("我", "Me")} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => set((x) => { x.name = name.trim(); })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} data-testid="nickname" />
      </Row>
    </Group>
    <Group title={t("基本", "Basics")}>
      <Row title={t("界面语言", "Language")}>
        <Pick value={getLang()} width={120} options={LANGS.map((l) => ({ value: l, label: LANG_NAMES[l] }))} set={(l: Lang) => { set((x) => { x.lang = l; }); void setLang(l); }} />
      </Row>
      <Row title={t("启动时打开", "On Open")} desc={t("上次阅读的文档，或文档文件夹。", "The page you were reading, or the folder.")}>
        <Segmented value={p.start} onValueChange={(v) => set((x) => { x.start = v; })} options={[{ value: "last", label: t("上次文档", "Last Page") }, { value: "folder", label: t("文档文件夹", "Folder") }]} />
      </Row>
      <Row title={t("点击文件夹名时展开", "Clicking a folder's name unfolds it")} desc={t("关闭后，点文件夹名只打开文件夹页，点左侧箭头才展开或收起。", "Off, the name only opens the folder's page; its arrow unfolds and folds it.")}>
        <Switch checked={p.folderNameUnfolds !== false} onCheckedChange={(v) => set((x) => { x.folderNameUnfolds = v; })} data-testid="pref-folder-name-unfolds" />
      </Row>
    </Group>
    <Group title={t("链接与搜索", "Links & Search")}>
      <Row title={t("网页搜索", "Web Search")} desc={t("选中文字后「网页搜索」用哪个网站。", "The site 'Web Search' on selected text uses.")}>
        <Pick value={p.webSearch} options={[{ value: "google", label: "Google" }, { value: "bing", label: "Bing" }, { value: "baidu", label: t("百度", "Baidu") }, { value: "duckduckgo", label: "DuckDuckGo" }]} set={(v) => set((x) => { x.webSearch = v; })} />
      </Row>
    </Group>
  </>;
}

// ---- 网络与隐私 (settings.rs `privacy_page`, its web rows: no updates to check, no crash reports, no usage counts sent)

function Privacy() {
  const [p, set] = usePrefs();
  return <Group>
    <Row title={t("自动下载网络图片", "Download web images")} desc={t("关闭后不联网，网络图片显示为占位，点击单独加载。", "When off the app stays offline; web images show a placeholder you can click to load.")}>
      <Switch checked={p.remoteImages !== false} onCheckedChange={(v) => set((x) => { x.remoteImages = v; })} data-testid="pref-remote" />
    </Row>
  </Group>;
}

// ---- 外观 (settings.rs appearance_page: 外观 / 动画 / 表情样式, then 界面, then 文档 — each font before
// its size, the theme last; no 窗口背景 in a browser, no 主题 CSS: the theme files live with the desktop's library)

function Appearance() {
  const [p, set] = usePrefs();
  const seg = <K extends keyof Prefs>(k: K, opts: [Prefs[K] & string, string][]) => (
    <Segmented value={p[k] as string} onValueChange={(v) => set((x) => { (x as unknown as Record<string, unknown>)[k] = v; })} options={opts.map(([value, label]) => ({ value, label }))} />
  );
  return <>
    <Group>
      <Row title={t("外观", "Appearance")}>
        <Segmented value={p.look} onValueChange={(v) => { set((x) => { x.look = v; }); setLook(v); }} data-testid="look"
          options={[{ value: "system", label: t("跟随系统", "System") }, { value: "light", label: t("浅色", "Light") }, { value: "dark", label: t("深色", "Dark") }]} />
      </Row>
      <Row title={t("动画", "Motion")} desc={t("克制：切换即时，只有拖拽带动画。丰富：侧栏开合、展开收起、选中和悬停也带动画。", "Calm: switches are instant, only dragging animates. Rich: the sidebar, folding, selection and hover animate too.")}>
        {seg("motion", [["calm", t("克制", "Calm")], ["rich", t("丰富", "Rich")]])}
      </Row>
      <Row title={t("表情样式", "Emoji")} desc={t("Fluent：最常用的表情在各个系统上画得一样，其余仍用系统的。", "Fluent: the common emoji look the same everywhere; the rest are the system's.")}>
        {seg("emoji", [["fluent", "Fluent"], ["system", t("系统", "System")]])}
      </Row>
    </Group>
    <Group title={t("界面", "Interface")}>
      <Row title={t("界面字体", "Interface Font")} desc={fontDesc(p.uiFont, t("侧栏、菜单和设置页用这个字体；文档用下面的「文档字体」。", "The sidebar, menus and settings use it; the note has its own below."))}>
        <FontPick kind="ui" value={p.uiFont} set={(v) => set((x) => { x.uiFont = v; })} />
      </Row>
      <Row title={t("界面字号", "Interface Size")}>
        {seg("uiSize", [["small", t("小", "Small")], ["standard", t("标准", "Standard")], ["large", t("大", "Large")]])}
      </Row>
    </Group>
    <Group title={t("文档", "Document")}>
      <Row title={t("文档字体", "Document Font")} desc={fontDesc(p.docFont, t("正文和标题用这个字体；代码用下面的「代码字体」。", "Body text and headings use it; code has its own below."))}>
        <FontPick kind="doc" value={p.docFont} set={(v) => set((x) => { x.docFont = v; })} />
      </Row>
      <Row title={t("代码字体", "Code Font")} desc={fontDesc(p.codeFont, t("行内代码和代码块用这个字体，建议选等宽字体。", "Inline code and code blocks use it; a monospace face suits best."))}>
        <FontPick kind="code" value={p.codeFont} set={(v) => set((x) => { x.codeFont = v; })} />
      </Row>
      <Row title={t("第二字体", "Fallback Font")} desc={fontDesc(p.fallbackFont, t("文档字体或代码字体缺字时，先用这个字体显示，再交给系统。", "Characters the document or code font lacks use it before the system's own."))}>
        <FontPick kind="fallback" value={p.fallbackFont} set={(v) => set((x) => { x.fallbackFont = v; })} />
      </Row>
      <Row title={t("正文字号", "Text Size")}>
        <Custom value={p.docSize} presets={[["small", t("小", "Small")], ["", t("标准", "Default")], ["large", t("大", "Large")], ["xlarge", t("特大", "Extra Large")]]}
          step={1} min={12} max={28} unit=" pt" start={DOC_PT} set={(v) => set((x) => { x.docSize = v; })} testid="doc-size" />
      </Row>
      <Row title={t("行高", "Line Height")} desc={t("正文行与行之间的距离，所有文档统一生效。", "Space between lines of body text, in every note.")}>
        <Custom value={p.lineHeight} presets={[["compact", t("紧凑", "Compact")], ["", t("标准", "Default")], ["loose", t("宽松", "Relaxed")]]}
          step={0.1} min={1.2} max={2.5} unit="" start={LINE_F} set={(v) => set((x) => { x.lineHeight = v; })} testid="line-height" />
      </Row>
      <Row title={t("段间距", "Paragraph Spacing")} desc={t("段落、列表项之间的距离，所有文档统一生效。", "Space between paragraphs and list items, in every note.")}>
        <Custom value={p.paraGap} presets={[["compact", t("紧凑", "Compact")], ["", t("标准", "Default")], ["loose", t("宽松", "Relaxed")]]}
          step={2} min={0} max={40} unit=" pt" start={GAP_PT} set={(v) => set((x) => { x.paraGap = v; })} testid="para-gap" />
      </Row>
      <Row title={t("默认页宽", "Default Page Width")} desc={t("文档的正文宽度。在单篇文档的「…」菜单里选过页宽的，按它自己的。", "How wide a note's text runs. A note given its own width in its … menu keeps it.")}>
        {seg("pageWidth", [["standard", t("标准", "Standard")], ["wide", t("较宽", "Wide")], ["full", t("全宽", "Full Width")]])}
      </Row>
      <Row title={t("标题", "Title")} desc={t("文档顶部的大标题。隐藏后只在光标移到标题时显示，标题和文件名不受影响。", "The large title at the top of a note. When hidden it shows only when the caret is on it; the title and file name stay.")}>
        {seg("titleSize", [["", t("标准", "Default")], ["small", t("小", "Small")], ["hidden", t("隐藏", "Hidden")]])}
      </Row>
      <Row title={t("文档信息", "Document Info")} desc={t("在标题下方显示创建时间和最近修改时间。", "Shows when a note was created and last modified, under its title.")}>
        <Switch checked={p.docInfo} onCheckedChange={(v) => set((x) => { x.docInfo = v; })} data-testid="pref-doc-info" />
      </Row>
      <Row title={t("文档属性", "Document Properties")} desc={t("在标题下方显示文档的属性，可以从标题的「添加属性」添加。关闭后属性仍保留在文件里。", "Shows a note's properties under its title; add them from the title's Add property. Off, they stay in the file.")}>
        <Switch checked={p.docProps} onCheckedChange={(v) => set((x) => { x.docProps = v; })} data-testid="pref-doc-props" />
      </Row>
      <Row title={t("文档大纲", "Outline")} desc={t("在正文旁显示标题目录。", "Shows the headings beside the text.")}>
        {seg("outline", [["left", t("左侧", "Left")], ["right", t("右侧", "Right")], ["off", t("关闭", "Off")]])}
      </Row>
      <Row title={t("文档主题", "Document Theme")}>
        <Pick value={p.docLook} width={120} options={THEMES()} set={(v) => set((x) => { x.docLook = v; })} />
      </Row>
      <ThemePreview />
    </Group>
  </>;
}

/** 文档主题: themes.rs BUNDLED, by the names their CSS gives. */
const THEMES = (): { value: DocLook; label: string }[] => [{ value: "craft", label: "Craft" }, { value: "feishu", label: t("飞书", "Feishu") }, { value: "notion", label: "Notion" }, { value: "obsidian", label: "Obsidian" }];

// 自定义's starting values where a preset was in force: the default theme's (飞书: 16 / 26, gap 8)
const DOC_PT = 16, LINE_F = 1.6, GAP_PT = 8;

/** 正文字号 / 行高 / 段间距: the presets and 自定义, which shows − value + under them (settings.rs). */
function Custom({ value, presets, step, min, max, unit, start, set, testid, ...aria }: { value: string; presets: [string, string][]; step: number; min: number; max: number; unit: string; start: number; set(v: string): void; testid: string; "aria-labelledby"?: string; "aria-describedby"?: string }) {
  const preset = presets.some(([v]) => v === value);
  const [custom, setCustom] = useState(!preset);
  const n = preset ? start : Number(value);
  const go = (d: number) => { const next = Math.round(Math.min(max, Math.max(min, n + d)) * 10) / 10; set(String(next)); };
  return (
    <div className={cn("flex flex-col gap-2.5", useCtx().ui.narrow ? "items-start" : "items-end")}>
      <Segmented {...aria} value={custom ? "custom" : value} data-testid={testid}
        onValueChange={(v) => { if (v === "custom") { setCustom(true); set(String(n)); } else { setCustom(false); set(v); } }}
        options={[...presets.map(([v, label]) => ({ value: v, label })), { value: "custom", label: t("自定义", "Custom") }]} />
      {custom && <div className="flex items-center gap-3">
        <Button variant="outline" size="icon-sm" aria-label={t("减小", "Less")} disabled={n <= min} onClick={() => go(-step)} data-testid={`${testid}-minus`}>−</Button>
        <span className="w-14 text-center text-[length:var(--ui-font)] text-[var(--q-text)]">{step < 1 ? n.toFixed(1) : n}{unit}</span>
        <Button variant="outline" size="icon-sm" aria-label={t("增大", "More")} disabled={n >= max} onClick={() => go(step)} data-testid={`${testid}-plus`}>+</Button>
      </div>}
    </div>
  );
}

/** A font: shadcn's combobox (a button, then a list to search), as the desktop's font menu with its
 *  search field. 跟随系统字体 / 跟随主题 first; a family set here that this machine lacks still shows,
 *  with the row saying the default stands in. */
function FontPick({ kind, value, set, ...aria }: { kind: FontKind; value: string; set(v: string): void; "aria-labelledby"?: string; "aria-describedby"?: string }) {
  useT();
  const [p, setPrefs] = usePrefs();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [others, setOthers] = useState(false);
  const lang = getLang();
  const list = useMemo(() => open ? fontChoices(q, kind, p.fontFavorites, p.fontRecent[kind], lang, others) : [], [open, q, kind, p.fontFavorites, p.fontRecent, lang, others]);
  const reset = kind === "ui" ? t("跟随系统字体", "System font") : kind === "fallback" ? t("跟随系统", "System default") : t("跟随主题", "Theme default");
  const sample = fontSample(lang);
  // settings.rs pick_font: the family in use, and first in this list's 最近使用
  const pick = (f: string) => {
    set(f);
    if (f) setPrefs((x) => { x.fontRecent[kind] = [f, ...x.fontRecent[kind].filter((r) => r.toLowerCase() !== f.toLowerCase())].slice(0, 10); });
    setOpen(false);
  };
  const star = (f: string) => setPrefs((x) => { const has = x.fontFavorites.some((r) => r.toLowerCase() === f.toLowerCase()); x.fontFavorites = has ? x.fontFavorites.filter((r) => r.toLowerCase() !== f.toLowerCase()) : [...x.fontFavorites, f]; });
  const zh = lang === "zh" || lang === "zh-TW";
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setQ(""); setOthers(false); } }}>
      <PopoverTrigger render={<Button variant="outline" size="sm" role="combobox" aria-expanded={open} className="min-w-[140px] max-w-[200px] justify-between" {...aria} data-testid={`${kind}-font-picker`} />}>
        <span className="truncate" style={value ? { fontFamily: stack(value, "inherit") } : undefined}>{value || reset}</span>
        <Glyph name="chevron-down" size={14} className="flex-none opacity-60" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(440px,calc(100vw-32px))] p-0" data-testid={`${kind}-font-list`}>
        <Command shouldFilter={false}>
          <CommandInput placeholder={t("搜索字体", "Search fonts")} value={q} onValueChange={setQ} />
          <CommandList className="max-h-[360px]">
            <CommandEmpty>{t("没有找到字体", "No font found")}</CommandEmpty>
            {list.map((ch, i) => {
              if (ch.t === "reset") return <CommandItem key="reset" value="\u0000reset" onSelect={() => { set(""); setOpen(false); }} data-testid="font-reset">
                <span className="flex-1">{t("恢复默认", "Default")}<span className="ml-2 text-muted-foreground">{reset}</span></span>
                {!value && <Glyph name="check" size={14} />}</CommandItem>;
              if (ch.t === "head") return <div key={`h${i}`} className="flex h-7 items-center px-3 pt-1 text-xs text-muted-foreground" data-testid="font-head">{t(...ch.label)}</div>;
              if (ch.t === "others") return <CommandItem key="others" value="\u0000others" onSelect={() => setOthers(!ch.open)} data-testid="font-others">
                <Glyph name={ch.open ? "chevron-down" : "chevron-right"} size={14} className="text-muted-foreground" />
                <span className="flex-1 text-muted-foreground">{t("其他语言和符号", "Other languages and symbols")}</span>
                <span className="text-xs text-muted-foreground">{ch.n}</span></CommandItem>;
              const f = ch.info.family, fav = p.fontFavorites.some((r) => r.toLowerCase() === f.toLowerCase());
              const tags: string[] = [];
              if (zh && (ch.info.cls === "latinSans" || ch.info.cls === "latinSerif" || ch.info.cls === "mono") && ch.info.script !== "sc" && (ch.flat || ch.info.cls === "mono")) tags.push(t("西文", "Latin"));
              if (lang === "zh" && ch.info.script === "tc") tags.push(t("繁体为主", "Traditional"));
              return (
                <CommandItem key={`${i}:${f}`} value={`${i}:${f}`} onSelect={() => pick(f)} data-testid="font-row" data-family={f}>
                  <span className="w-[130px] flex-none truncate">{zh && ch.info.zh ? ch.info.zh : f}</span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground" style={{ fontFamily: stack(f, "inherit") }}>{sample}</span>
                  {tags.map((x) => <Badge key={x} variant="secondary">{x}</Badge>)}
                  <span className="flex w-4 flex-none justify-center">{value.toLowerCase() === f.toLowerCase() && <Glyph name="check" size={14} />}</span>
                  <button type="button" aria-label={fav ? t("取消收藏", "Unfavorite") : t("收藏", "Favorite")} aria-pressed={fav} data-testid="font-star"
                    className={cn("flex size-6 flex-none items-center justify-center rounded-md hover:bg-accent", fav ? "text-primary" : "text-muted-foreground/50")}
                    onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); e.preventDefault(); star(f); }}><Glyph name="star" size={14} /></button>
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** settings.rs font_row's description: a family picked here that this machine doesn't draw says so. */
function fontDesc(value: string, about: string): string {
  return value && !installed(value) ? t("这个字体没有安装，暂时用默认字体显示。", "That font isn't installed; the default face stands in for now.") : about;
}

// ---- 编辑 (settings.rs editing_page, its groups in its order; no 快速笔记 (a desktop's window), no
// 自动切换输入法 (a page can't switch it), no 打印和 PDF (printing::SUPPORTED is the desktop apps'))

function Editing() {
  const c = useCtx();
  const [p, set] = usePrefs();
  const tog = (k: keyof Prefs["typing"]) => ({ checked: !!p.typing[k], onCheckedChange: (on: boolean) => set((x) => { (x.typing as Record<string, unknown>)[k] = on; }) });
  const sw = (k: "vim" | "codeWrap" | "smoothCaret" | "typewriter" | "paraFocus", testid: string) => <Switch checked={p[k]} onCheckedChange={(v) => set((x) => { x[k] = v; })} data-testid={testid} />;
  const phone = useCtx().ui.narrow;
  return <>
    <Group>
      <Row title={t("退格键回到标题", "Backspace to Title")} desc={t("在正文开头按退格键时回到标题，第一段文字并入标题。关闭后光标留在正文。", "Backspace at the start of the body goes back to the title. Off: the caret stays in the body.")}><Switch {...tog("backspaceToTitle")} /></Row>
      <Row title={t("中英文之间自动加空格", "Space Between CJK and Latin")} desc={t("输入时在汉字和英文字母、数字之间自动加一个空格，代码、链接和公式里不加。", "Adds a space between Chinese and Latin letters or digits as you type; not in code, links or math.")}><Switch {...tog("cjkSpacing")} /></Row>
      <Row testid="typing-markdown" title={t("Markdown 快捷输入", "Markdown Shortcuts")} desc={t("输入 #、-、>、``` 加空格变成标题、列表、引用、代码块，**粗体**、`代码` 等变成对应样式。", "#, -, > and ``` with a space make headings, lists, quotes and code; **bold**, `code` and the like become styles.")}><Switch {...tog("mdShortcuts")} /></Row>
      <Row title={t("自动配对括号和引号", "Pair Brackets and Quotes")} desc={t("输入左括号或引号时补上右边的；选中文字时输入，会把它括起来。", "Typing an opening bracket or quote adds the closing one; with text selected, wraps it.")}><Switch {...tog("autoPair")} /></Row>
      <Row title={t("智能标点", "Smart Punctuation")} desc={t("直引号变成弯引号，-- 变成破折号 —，... 变成省略号 …，代码里保持原样。", "Straight quotes curl, -- becomes —, ... becomes …; code stays as typed.")}><Switch {...tog("smartPunct")} /></Row>
      <Row title={t("输入算式得出结果", "Calculate on =")} desc={t("在算式后面输入 = 时补上结果，如 3.14*2.5+144^0.5=。支持加减乘除、乘方（开方写 ^0.5 或 √）和括号，代码里不算。", "Typing = after a sum fills in the result, as 3.14*2.5+144^0.5=; + − × ÷, powers (^0.5 or √) and brackets; not in code.")}><Switch {...tog("calc")} /></Row>
      <Row title={t("插入菜单样式", "Insert Menu")} desc={t("输入「/」或点块左侧的「+」时，可插入的块按列表显示，或按类别分列平铺、一屏看全。", "What / and a block's + show: a list, or tiles in columns by kind, all on one screen.")}>
        <Segmented value={p.insert} onValueChange={(v) => set((x) => { x.insert = v; })} options={[{ value: "list", label: t("列表", "List") }, { value: "tiles", label: t("平铺", "Tiles") }]} />
      </Row>
      {!phone && <Row title={t("Vim 编辑模式", "Vim Mode")} desc={t("在正文里使用 Vim 的按键：普通、插入和可视模式，按 Esc 回到普通模式。按 ⌘⇧J 随时开关。", "Use Vim keys in the document: Normal, Insert and Visual modes, Esc back to Normal. ⌘⇧J turns it on or off.")}>{sw("vim", "pref-vim")}</Row>}
    </Group>
    {!phone && <Group title={t("新建", "New")}>
      <Row title={t("快捷新建默认类型", "Quick New Makes")} desc={t("{} 新建时创建的类型；「记住上次」沿用你上次从新建菜单选的类型。", "What {} makes; 'Last used' follows your last pick in the New menu.", [caps(p.keys.new ?? "alt-cmd-n").join("")])}>
        <Pick value={p.quickNew} options={[{ value: "last", label: t("记住上次", "Last used") }, { value: "doc", label: t("文档", "Document") }, { value: "md", label: "Markdown" }]} set={(v) => set((x) => { x.quickNew = v; })} />
      </Row>
    </Group>}
    <Group title={t("代码块", "Code Blocks")}>
      <Row title={t("代码块自动换行", "Wrap Code Blocks")} desc={t("新建和粘贴的代码块把长行折到下一行显示，Markdown 文件里的代码块也是。单个代码块仍可在它的菜单里改。", "New and pasted code blocks wrap long lines, as do Markdown files' blocks. Each block can still change it in its menu.")}>{sw("codeWrap", "pref-code-wrap")}</Row>
      <Row title={t("代码缩进", "Code Indent")} desc={t("在代码块里按 Tab 插入的内容。", "What Tab puts in a code block.")}>
        <Segmented value={String(p.typing.codeIndent)} onValueChange={(v) => set((x) => { x.typing.codeIndent = Number(v) as 0 | 2 | 4; })}
          options={[{ value: "4", label: t("4 个空格", "4 spaces") }, { value: "2", label: t("2 个空格", "2 spaces") }, { value: "0", label: t("制表符", "Tab") }]} />
      </Row>
    </Group>
    <Group title={t("粘贴", "Paste")}>
      <Row title={t("粘贴其他应用的内容", "Pasting from Other Apps")} desc={t("从网页和其他应用复制的内容，保留标题、列表、粗体等格式，或只粘贴文字。从 Quiet 复制的和图片照原样粘贴。", "What's copied from web pages and other apps keeps its headings, lists and bold, or comes as text alone. What's copied from Quiet, and pictures, paste as they are.")}>
        <Segmented value={p.pastePlain ? "plain" : "rich"} onValueChange={(v) => set((x) => { x.pastePlain = v === "plain"; })} options={[{ value: "rich", label: t("保留格式", "Keep Formatting") }, { value: "plain", label: t("只粘贴文字", "Text Only") }]} />
      </Row>
    </Group>
    <Group title={t("专注写作", "Focused Writing")}>
      <Row title={t("平滑光标", "Smooth Caret")} desc={t("光标移动时滑到新位置，不直接跳过去。系统开启“减弱动态效果”时不滑动。", "The caret slides to where it goes instead of jumping; not with the system's Reduce Motion on.")}>{sw("smoothCaret", "pref-smooth-caret")}</Row>
      <Row title={t("打字机模式", "Typewriter Mode")} desc={t("正在输入的一行始终停在页面中间。", "The line you're typing stays in the middle of the page.")}>{sw("typewriter", "pref-typewriter")}</Row>
      <Row title={t("段落聚焦", "Paragraph Focus")} desc={t("正在写的段落保持清晰，其余变淡。", "The paragraph you're writing stays clear; the rest fade.")}>{sw("paraFocus", "pref-paragraph-focus")}</Row>
    </Group>
    <Group title={t("图片", "Pictures")}>
      <Row title={t("插入图片的默认宽度", "Width of New Pictures")} desc={t("拖入、粘贴或选取的图片插入时的宽度。之后仍可拖动图片边缘调整；把图片拖到另一张图片的左右两侧，可以并排放在一行。", "How wide a dropped, pasted or picked picture comes in. You can still drag its edge; drop it beside another picture to set them in a row.")}>
        <Pick value={p.imageWidth || "orig"} width={140} set={(v) => set((x) => { x.imageWidth = (v === "orig" ? "" : v) as Prefs["imageWidth"]; })}
          options={[{ value: "orig", label: t("原始大小", "Original Size") }, { value: "25", label: t("页宽的 25%", "25% of the Page") }, { value: "half", label: t("页宽的 50%", "50% of the Page") }, { value: "75", label: t("页宽的 75%", "75% of the Page") }, { value: "fit", label: t("页宽的 100%", "100% of the Page") }]} />
      </Row>
      <Row title={t("插入图片的对齐方式", "Alignment of New Pictures")} desc={t("拖入、粘贴或选取的图片插入时的位置。之后仍可在图片工具条上改。", "Where a dropped, pasted or picked picture sits. You can still change it on its toolbar.")}>
        <Segmented value={p.imageAlign || "center"} onValueChange={(v) => set((x) => { x.imageAlign = v === "left" ? "left" : ""; })} options={[{ value: "center", label: t("居中", "Center") }, { value: "left", label: t("靠左", "Left") }]} />
      </Row>
    </Group>
    <Group title={t("评论", "Comments")}>
      <Row title={t("评论栏", "Comments Pane")} desc={t("需要时打开：文档不再自动展开评论栏，点顶栏的评论按钮打开；鼠标停在评论的文字上可以快速查看。", "When needed: documents no longer open the comments pane by themselves; the top bar's comments button opens it, and hovering commented text shows the comment.")}>
        <Segmented value={p.commentPane || "always"} onValueChange={(v) => set((x) => { x.commentPane = v === "demand" ? "demand" : ""; })} options={[{ value: "always", label: t("始终显示", "Always") }, { value: "demand", label: t("需要时打开", "When Needed") }]} />
      </Row>
    </Group>
    {c.backend.localHistory && <History />}
  </>;
}

// 编辑 › 版本历史 (settings.rs history_rows): every top-level folder's versions kept in this browser
function History() {
  const c = useCtx();
  const b = c.backend;
  const phone = c.ui.narrow; // a phone is no computer (settings.rs: on Chinese 本机 says either)
  const [h, setH] = useState<LocalHistory | null>(null);
  const load = useCallback(() => { void b.localHistory!().then(setH, () => {}); }, [b]);
  useEffect(load, [load]);
  const fail = (e: unknown) => toast(String((e as Error)?.message ?? e), {}, "error");
  if (!h) return null;
  const keep = (on: boolean) => on ? void b.setKeepsHistory!(true).then(load, fail) : c.ui.confirm({
    title: phone ? t("不再在这台设备上保存历史版本？", "Stop keeping versions on this device?") : t("不再保存本机历史版本？", "Stop keeping versions on this computer?"),
    body: phone ? t("以后改文档时，这台设备不再记录旧版本。已经保存的版本会留着，可以在这里手动清除。云同步的历史版本照常保存，不受影响。", "From now on, this device won't keep earlier versions of your documents. The versions already kept stay, and you can clear them here. Cloud sync keeps its own history as before.") : t("以后改文档时，这台电脑不再记录旧版本。已经保存的版本会留着，可以在这里手动清除。云同步的历史版本照常保存，不受影响。", "From now on, this computer won't keep earlier versions of your documents. The versions already kept stay, and you can clear them here. Cloud sync keeps its own history as before."),
    action: t("不再保存", "Stop keeping"), run: () => void b.setKeepsHistory!(false).then(load, fail),
  });
  const limit = (d: number) => void b.setHistoryLimit!(h.limit + d).then((n) => setH({ ...h, limit: n }), fail);
  const clear = () => c.ui.confirm({
    title: phone ? t("清除这台设备上的历史版本？", "Clear the versions on this device?") : t("清除本机历史版本？", "Clear the versions on this computer?"),
    body: t("{} 个版本（{}）将被删除，无法恢复。文档本身和云同步的历史版本不变。", "{} versions ({}) will be deleted. This cannot be undone. Your documents and the cloud's history stay.", [h.count, bytes(h.bytes)]),
    action: t("清除", "Clear"), destructive: true,
    run: () => void b.clearLocalHistory!().then(() => { toast(phone ? t("已清除这台设备上的历史版本", "Cleared the versions on this device") : t("已清除本机历史版本", "Cleared the versions on this computer"), {}, "success"); load(); }, fail),
  });
  return <Group title={t("版本历史", "Version History")}>
    <Row title={phone ? t("在这台设备上保存历史版本", "Keep Versions on This Device") : t("保存本机历史版本", "Keep Versions on This Computer")} desc={t("每篇文档的旧版本保存在这个浏览器里。云同步的历史版本另外保存，不受影响。", "Each document's earlier versions are kept in this browser. Cloud sync keeps its own history, which this doesn't change.")}>
      <Switch checked={h.keep} onCheckedChange={keep} data-testid="pref-local-history" />
    </Row>
    {h.keep && <Row title={t("保留份数", "Versions Kept")} desc={t("每篇文档保留的历史版本数（1–30 份）", "Snapshots kept for each document (1–30)")}>
      <div className="flex items-center gap-3">
        <Button variant="outline" size="icon-sm" aria-label={t("减少", "Fewer")} disabled={h.limit <= 1} onClick={() => limit(-1)} data-testid="history-minus">−</Button>
        <span className="w-10 text-center tabular-nums" data-testid="history-limit">{h.limit}</span>
        <Button variant="outline" size="icon-sm" aria-label={t("增加", "More")} disabled={h.limit >= 30} onClick={() => limit(1)} data-testid="history-plus">+</Button>
      </div>
    </Row>}
    <Row title={phone ? t("清除这台设备上的历史版本", "Clear Versions on This Device") : t("清除本机历史版本", "Clear Versions on This Computer")} desc={phone ? t("删除这台设备上保存的所有版本，包括命名的版本。文档本身和云端历史不变。", "Deletes every version kept on this device, named ones too. Your documents and the cloud's history stay.") : t("删除已经保存的所有本机版本，包括命名的版本。文档本身和云端历史不变。", "Deletes every version kept on this computer, named ones too. Your documents and the cloud's history stay.")}>
      <Button variant="outline" size="sm" onClick={clear} data-testid="history-clear">{t("清除…", "Clear…")}</Button>
    </Row>
  </Group>;
}

/** A size as 文档信息 words it (docinfo.rs format_size). */
const bytes = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(2)} KB` : `${(n / 1048576).toFixed(2)} MB`;

// ---- 快捷键

function Shortcuts({ q }: { q: string }) {
  const c = useCtx();
  useShell(c.store);
  // shortcuts.rs's groups: the shell's keys (each can be recorded anew), then the page's own (the editor's EDITOR_SHORTCUTS, fixed)
  const groups = useMemo(() => {
    const k = q.trim().toLowerCase();
    return allShortcuts(c.store.prefs).map((g) => ({ ...g, rows: g.rows.filter((r) => !k || r.label.toLowerCase().includes(k) || r.caps.join(" ").toLowerCase().includes(k)) })).filter((g) => g.rows.length);
    // the prefs change in place (store.ts setPrefs): their keys' text is what moves
  }, [q, c.store.prefs, JSON.stringify(c.store.prefs.keys)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [rec, setRec] = useState<{ id: Action; keys: string; error?: string } | null>(null);
  const save = (r: { id: Action; keys: string }) => { if (!r.keys) return; c.store.setPrefs((p) => rebind(p, r.id, r.keys)); setRec(null); };
  const saveNow = useEffectEvent(save);
  // shortcuts.rs record_shortcut: ↩ keeps it, Esc lets go, ⌫ records again; a first stroke needs ⌘ ⌃ or ⌥
  useEffect(() => {
    if (!rec) return;
    recording.on = true;
    const down = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      const plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
      if (plain && e.key === "Escape") return setRec(null);
      if (plain && e.key === "Enter") return saveNow(rec);
      if (plain && e.key === "Backspace") return setRec({ id: rec.id, keys: "" });
      const k = strokeOf(e);
      if (!k) return;
      setRec(needsModifier(k) ? { ...rec, error: firstGroupHint() } : { id: rec.id, keys: k });
    };
    addEventListener("keydown", down, true);
    return () => { recording.on = false; removeEventListener("keydown", down, true); };
  }, [rec]);
  const label = (id: Action) => SHORTCUTS().flatMap((g) => g.rows).find((r) => r.id === id)?.label ?? id;
  return <>{groups.map((g) => (
    <Group key={g.title} title={g.title}>
      {g.rows.map((r) => {
        const on = !!r.id && rec?.id === r.id;
        const taken = on && rec!.keys ? conflicts(c.store.prefs, r.id!, rec!.keys).map((s) => label(s.id)) : [];
        return (
          <div key={r.label} className="group/sc flex flex-col gap-0.5 px-4 py-[7px]" data-testid={r.id ? `shortcut-${r.id}` : undefined}>
            <div className="flex min-h-8 items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-[14px] text-[var(--q-text)]">{r.label}</span>
              {r.id && r.custom && !on && <Button variant="ghost" size="sm" data-testid="shortcut-reset" onClick={() => c.store.setPrefs((p) => { delete p.keys[r.id!]; })}>{t("恢复默认", "Reset")}</Button>}
              {r.id && r.caps.length > 0 && !on && <Button variant="ghost" size="icon-sm" className="invisible group-hover/sc:visible group-focus-within/sc:visible focus-visible:visible" aria-label={t("移除", "Remove")} title={t("移除", "Remove")} data-testid="shortcut-clear"
                onClick={() => c.store.setPrefs((p) => { p.keys[r.id!] = ""; })}><Glyph name="bin" size={16} /></Button>}
              {r.id ? (
                <button type="button" data-testid="shortcut-key" onClick={() => setRec(on ? null : { id: r.id!, keys: "" })}
                  className={cn("flex h-8 min-w-[144px] flex-none items-center justify-center rounded-lg bg-[var(--q-bg-body)] px-2 shadow-[0_0_0_0.5px_var(--q-line-sheet),0_1px_2px_rgb(0_0_0/0.04)] outline-none",
                    on && "ring-[3px] ring-ring/50 shadow-[0_0_0_1px_var(--ring)]")}>
                  {on ? (rec!.keys ? <KbdGroup strokes={[caps(rec!.keys)]} /> : <span className="text-[13px] text-muted-foreground">{t("按下新的组合键…", "Press keys…")}</span>)
                    : r.caps.length ? <KbdGroup strokes={[r.caps]} /> : <span className="text-[13px] text-muted-foreground">{t("未设置", "Not set")}</span>}
                </button>
              ) : (
                <span className="flex h-8 w-[144px] flex-none items-center justify-center rounded-lg bg-[var(--q-bg-body)] shadow-[0_0_0_0.5px_var(--q-line-sheet),0_1px_2px_rgb(0_0_0/0.04)]">
                  <KbdGroup strokes={[r.caps]} />
                </span>
              )}
            </div>
            {on && <div className="flex flex-col gap-1.5 py-1.5" data-testid="shortcut-recorder">
              <span className="text-[12px] text-[var(--q-text-caption)]">{t("按下组合键，回车保存 · Esc 取消 · 退格重录", "Press a shortcut, Enter to save · Esc to cancel · Backspace to edit")}</span>
              {taken.length > 0 && <span className="text-[12px] text-[var(--q-text-caption)]" data-testid="shortcut-taken">{t("保存后将取消以下快捷键绑定：", "Saving will unbind: ")}{taken.join(t("、", ", "))}</span>}
              <div className="flex gap-2">
                {rec!.keys && <Button variant="ghost" size="sm" data-testid="shortcut-save" onClick={() => save(rec!)}>{t("保存", "Save")}</Button>}
                <Button variant="ghost" size="sm" onClick={() => setRec(null)}>{t("取消", "Cancel")}</Button>
              </div>
            </div>}
            {on && rec!.error && <span className="text-[12px] leading-[17px] text-destructive" data-testid="shortcut-error">{rec!.error}</span>}
          </div>
        );
      })}
    </Group>
  ))}</>;
}

// ---- 更新日志

const NOTES = import.meta.glob("../../../../assets/releases/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

interface Release { version: string; date: string; zh: string; en: string }
function releases(): Release[] {
  const out: Release[] = [];
  for (const raw of Object.values(NOTES)) {
    const head = /^---\n([\s\S]*?)\n---/.exec(raw);
    const meta = Object.fromEntries((head?.[1] ?? "").split("\n").map((l) => l.split(/:\s*/, 2) as [string, string]));
    const body = raw.slice(head?.[0].length ?? 0);
    const part = (h: string) => { const m = new RegExp(`## ${h}\\n([\\s\\S]*?)(?=\\n## |$)`).exec(body); return m?.[1]?.trim() ?? ""; };
    out.push({ version: meta.version ?? "", date: meta.date ?? "", zh: part("中文"), en: part("English") });
  }
  const n = (v: string) => v.split(".").map((x) => x.padStart(4, "0")).join(".");
  return out.sort((a, b) => n(b.version).localeCompare(n(a.version)));
}

function Changelog() {
  const list = useMemo(releases, []);
  const [open, setOpen] = useState<Set<string>>(() => new Set(list.slice(0, 1).map((r) => r.version)));
  const zh = getLang().startsWith("zh");
  return (
    <Group title={t("所有版本", "All Versions")}>
      {list.map((r) => {
        const on = open.has(r.version);
        return (
          <div key={r.version} className="px-4 py-3" data-testid={`release-${r.version}`}>
            <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen((s) => { const n = new Set(s); if (on) n.delete(r.version); else n.add(r.version); return n; })}>
              <Glyph name={on ? "chevron-down" : "chevron-right"} size={12} className="text-[var(--q-text-caption)]" />
              <span className="text-[14px] font-semibold text-[var(--q-text)]">{r.version}</span>
              <span className="text-[13px] text-[var(--q-text-caption)]">{r.date}</span>
              {r.version === VERSION && <span className="rounded-md px-1.5 text-[11px] leading-[18px] text-[var(--q-text-caption)] shadow-[0_0_0_0.5px_var(--q-line-sheet)]">{t("当前版本", "Current")}</span>}
            </button>
            {on && <Notes md={zh ? r.zh : r.en} />}
          </div>
        );
      })}
    </Group>
  );
}

/** The notes' Markdown: lists two deep, **bold**, `code`; the cards' comments left out. */
function Notes({ md }: { md: string }) {
  const lines = md.split("\n").filter((l) => l.trim() && !l.trim().startsWith("<!--"));
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) => p.startsWith("**") ? <b key={i} className="font-semibold">{p.slice(2, -2)}</b> : p.startsWith("`") ? <code key={i} className="rounded bg-[var(--q-sidebar-hover)] px-1 text-[12px]">{p.slice(1, -1)}</code> : p);
  return (
    <ul className="mt-2 flex flex-col gap-1.5 pl-6 text-[13px] leading-[21px]">
      {lines.map((l, i) => {
        const deep = /^\s{2,}-/.test(l);
        const text = l.replace(/^\s*-\s*/, "");
        return <li key={i} className={cn("relative", deep ? "ml-4 text-[var(--q-text-caption)]" : "text-[var(--q-text)]")}>
          <span className="absolute -left-3.5 text-[var(--q-text-caption)]">{deep ? "–" : "•"}</span>{inline(text)}
        </li>;
      })}
    </ul>
  );
}

// ---- 关于

function About() {
  const c = useCtx();
  // 开始指南 › 重新导入 (settings.rs about_page, Workspace::import_guides): this version's guides in a new folder
  const guides = c.backend.importGuides?.bind(c.backend);
  const reimport = async () => {
    const id = toast(t("正在导入…", "Importing…"));
    try {
      const at = await guides!();
      await c.store.refresh();
      // as transfer.rs: shown in the sidebar, its first page (欢迎使用 Quiet) opened, the toast naming both
      const first = c.store.children(at).find((e) => e.kind !== "folder");
      c.store.open(first ? { t: "doc", path: first.path } : { t: "folder", path: at });
      const root = c.store.root(at);
      toast.dismiss(id);
      toast(t("已导入「{}」到「{}」", "Imported “{}” into “{}”", [c.store.byPath.get(at)?.title ?? "", root?.name ?? ""]), { description: t("已有的指南和文档保持原样", "Your existing guides and documents stay as they were") }, "success");
    } catch (e) {
      toast.dismiss(id);
      toast(t("未能导入开始指南", "Couldn’t import the guide"), { description: String((e as Error)?.message ?? e) }, "error");
    }
  };
  return <>
    <div className="mb-8 flex flex-col items-center pt-6 text-center">
      <img src={icon} alt="" className="size-[72px]" />
      <div className="mt-3 text-[20px] font-semibold text-[var(--q-text)]">Quiet</div>
      <div className="mt-1.5 text-[13px] text-[var(--q-text-caption)]">{t("版本 {0}", "Version {0}", [VERSION])}</div>
      <div className="mt-2 text-[13px] text-[var(--q-text-caption)]">{t("本地优先的笔记应用：无需账号，文档就是你电脑上的文件。", "A local-first notes app: no account needed; your documents are files on your computer.")}</div>
    </div>
    {guides && <Group>
      <Row title={t("开始指南", "Getting Started")} desc={t("把这个版本的开始指南放进一个新文件夹，已有的指南和文档不变。", "Puts this version's guides in a new folder; the guides and documents you have stay as they are.")}>
        <Button variant="outline" size="sm" onClick={() => void reimport()} data-testid="import-guide">{t("重新导入", "Re-import")}</Button>
      </Row>
    </Group>}
    <Group>
      <Row title={t("官网", "Website")} desc="quiet.md"><Button variant="outline" size="sm" onClick={() => window.open("https://quiet.md", "_blank")}>{t("打开", "Open")}</Button></Row>
      <Row title={t("项目主页", "Project")} desc="github.com/s1dashu/quiet-md"><Button variant="outline" size="sm" onClick={() => window.open("https://github.com/s1dashu/quiet-md", "_blank")}>{t("打开", "Open")}</Button></Row>
    </Group>
  </>;
}

// ---- Agent (agent_connect.rs `page`): the skill's install line, a sentence for the agent, the CLI

/** What the agent follows to install the skill and the CLI (docs/AGENT_INSTALL.md). */
const AGENT_GUIDE = "https://github.com/s1dashu/quiet-md/blob/main/docs/AGENT_INSTALL.md";
const SKILL_ADD = "npx skills add s1dashu/quiet-md";

/** Text on the muted fill with its copy button; `mono` the monospace face (a command), else the interface's (a sentence). */
function Snippet({ text, mono, testid }: { text: string; mono?: boolean; testid: string }) {
  return (
    <div className="flex w-full items-start gap-2 rounded-md bg-muted py-1 pr-1 pl-3" data-testid={testid}>
      <div className={cn("min-w-0 flex-1 py-1 whitespace-pre-wrap text-foreground", mono ? "font-mono text-xs leading-[1.6]" : "text-[length:var(--ui-font)] leading-normal")}>{text}</div>
      <Button variant="ghost" size="icon-sm" aria-label={t("复制", "Copy")} onClick={() => { void navigator.clipboard.writeText(text).then(() => toast(t("已复制", "Copied"), {}, "success")); }}><Glyph name="copy" size={16} /></Button>
    </div>
  );
}

function AgentPart({ title, badge, line, children, testid }: { title: string; badge?: string; line: string; children: React.ReactNode; testid: string }) {
  return (
    <Card className="w-full gap-2.5 overflow-hidden px-4 py-3.5" data-testid={testid}>
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 text-[length:var(--ui-font)] leading-[1.375] text-foreground">{title}{badge && <Badge>{badge}</Badge>}</div>
        <div className="text-[length:var(--ui-font)] leading-normal text-muted-foreground">{line}</div>
      </div>
      {children}
    </Card>
  );
}

function Agents() {
  useT();
  return (
    <div className="flex flex-col gap-6">
      <AgentPart testid="agents-skill" title={t("安装 Skill", "Install the skill")} badge={t("推荐", "Recommended")}
        line={t("把这行粘贴给你的 Agent，它会自己装好，之后就知道怎么用 Quiet。", "Paste this line to your agent. It installs itself and learns how to use Quiet.")}>
        <Snippet testid="copy-skill" text={SKILL_ADD} mono />
      </AgentPart>
      <AgentPart testid="agents-ask" title={t("让 Agent 帮你安装", "Let your agent set it up")} line={t("或者把这句话发给你的 Agent。", "Or copy this to your agent.")}>
        <Snippet testid="copy-prompt" text={t("按照 {0} 安装 Quiet 的 skill 和 CLI。", "Install the Quiet skill and CLI by following {0}", [AGENT_GUIDE])} />
      </AgentPart>
      <AgentPart testid="agents-cli" title="CLI" line={t("Skill 配套的命令行工具：在终端里用 quiet 命令列出、读写、搜索文档和数据库。", "The command the skill uses: list, read, write and search documents and databases with quiet.")}>
        <Snippet testid="copy-cli" text={t("quiet ls\nquiet read 文件夹/文档\nquiet help", "quiet ls\nquiet read Folder/Note\nquiet help")} mono />
      </AgentPart>
    </div>
  );
}

// ---- a phone's 设置 (settings.rs render_settings_index): the pages as iOS's grouped list, each pushing its
// page, whose 返回 comes back here; 快捷键 and Agent need a keyboard and a terminal a phone hasn't

function SettingsIndex({ paneFirst }: { paneFirst: boolean }) {
  useT();
  const c = useCtx();
  const pages = SETTINGS_PAGES(c);
  const item = (id: string) => {
    const p = pages.find((x) => x.id === id);
    if (!p) return null;
    return (
      <button key={id} type="button" data-testid={`settings-index-${id}`} className="flex h-12 w-full items-center gap-3 px-4 text-left active:bg-accent"
        onClick={() => c.store.open(id === "trash" ? { t: "trash", root: c.store.roots[0]?.path ?? "" } : { t: "settings", page: id as SettingsPage })}>
        <Glyph name={p.icon} size={22} className="text-foreground" />
        <span className="min-w-0 flex-1 truncate text-[17px] text-foreground">{p.title()}</span>
        <Glyph name="chevron-right" size={18} className="text-muted-foreground" />
      </button>
    );
  };
  const card = (ids: string[]) => (
    <div className="flex w-full flex-col overflow-hidden rounded-lg bg-muted [&>*+*]:relative [&>*+*]:before:absolute [&>*+*]:before:top-0 [&>*+*]:before:right-0 [&>*+*]:before:left-[50px] [&>*+*]:before:h-[0.5px] [&>*+*]:before:bg-border">
      {ids.map(item)}
    </div>
  );
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="settings-index">
      <TopBar crumbs={[]} actions={null} paneFirst={paneFirst} />
      <div className="scrollbar-quiet min-h-0 flex-1 overflow-y-auto">
        <div className="flex w-full flex-col gap-6 px-4 pb-16">
          <h1 className="px-1 text-[28px] leading-[34px] font-bold text-foreground">{t("设置", "Settings")}</h1>
          {card(["general", "appearance", "editing", "sync", "privacy"])}
          {card(["trash", "changelog", "about"])}
        </div>
      </div>
    </div>
  );
}

// ---- 文档主题's preview (settings.rs sample_page): a page of the theme, 640 high, at 0.9, fading into its
// paper at the bottom; what 外观 › 文档 sets (字号, 行高, 段间距, 字体) shows in it as it is changed

const ReadView = lazy(() => import("@quiet/editor/read").then((m) => ({ default: m.ReadView })));

/** The 开始指南's opening as settings.rs draws it: heading, paragraphs with bold, italics, a chip and a link,
 *  a callout, a task list, lists, a quote, mixed scripts, a table, a divider and code. */
const sample = () => `<title>${t("开始指南", "Getting started")}</title>
<p>${t("Quiet 是一款<b>安静的本地笔记应用</b>，文档就是电脑上的文件。输入 <code>/</code> 插入内容，详见<a href=\"https://quiet.md\">写作基础</a>。", "Quiet is a <b>quiet, local notes app</b>, your notes are files. Type <code>/</code> to insert, see <a href=\"https://quiet.md\">Writing basics</a>.")}</p>
<p>${t("好的阅读字体让长文不累眼：字距匀称，标点端正，笔画在小字号下依然清楚。正文用<b>文档字体</b>排版，标题跟着一起变；<em>代码块仍然用主题的等宽字体</em>，不受影响。", "A good reading face keeps long text easy on the eyes: even spacing, upright punctuation, strokes that stay clear at small sizes. Body text uses the <b>document font</b> and headings follow; <em>code blocks keep the theme's monospace face</em>.")}</p>
<callout emoji="💡" background-color="light-yellow" border-color="yellow"><p>${t("一边读一边动手试，记得最快。", "Try things as you read; it sticks faster.")}</p></callout>
<h1>${t("五分钟上手", "Five minutes")}</h1>
<checkbox done="true">${t("打开这份指南", "Open this guide")}</checkbox>
<checkbox done="false">${t("按 ⌘ N 新建一篇文档", "Press ⌘ N for a new document")}</checkbox>
<h2>${t("三种输入方式", "Three ways to write")}</h2>
<ul><li>${t("斜杠菜单：输入 / 插入任意内容块", "Slash menu: type / to insert any block")}</li><li>${t("Markdown：# 加空格变标题", "Markdown: # and a space make a heading")}</li></ul>
<ol><li>${t("先读「写作基础」", "Read Writing basics first")}</li><li>${t("再看「内容块」", "Then Content blocks")}</li></ol>
<blockquote><p>${t("每一篇指南都是用 Quiet 写成的，放心修改。", "Every guide is written in Quiet. Edit them freely.")}</p></blockquote>
<h2>${t("中英混排", "Mixed scripts")}</h2>
<p>${t("笔记存成 Markdown（.md）和 DocxXML 文件，同步交给 iCloud、Git 或 Syncthing。中文与 English 混排时，引号写作“这样”，书名写作《瓦尔登湖》（<em>Walden, 1854</em>），数字 0123456789 对齐。", "Notes are stored as Markdown (.md) and DocxXML files; syncing is left to iCloud, Git or Syncthing. Mixed text keeps its own punctuation — “quotes”, (parentheses), <em>Walden</em> (1854) — and the figures 0123456789 line up.")}</p>
<h3>${t("最常用的快捷键", "Shortcuts to know")}</h3>
<table><thead><tr><th><p>${t("按键", "Keys")}</p></th><th><p>${t("作用", "Does")}</p></th></tr></thead><tbody><tr><td><p>⌘ N</p></td><td><p>${t("新建文档", "New document")}</p></td></tr><tr><td><p>⌘ J</p></td><td><p>${t("搜索", "Search")}</p></td></tr></tbody></table>
<hr/>
<pre lang="bash"><code># ${t("备份文档库", "back up your documents")}
cd ~/Documents &amp;&amp; tar -czf "Quiet.tar.gz" "Quiet Notes"
echo "done"</code></pre>`;

function ThemePreview() {
  useT();
  const c = useCtx();
  const p = useShell(c.store).prefs;
  const lang = getLang();
  // one sample a language: the engine's session, opened again only when the words change
  const doc = useMemo(() => {
    try { return c.engine?.open(new TextEncoder().encode(sample()), "xml", "sample.xml") ?? null; } catch { return null; }
  }, [c.engine, lang]);
  // the page's type only: its width the frame's, no title, info or properties
  const hooks = useMemo(() => ({ doc: { size: p.docSize, line: p.lineHeight, gap: p.paraGap, width: "standard", font: p.docFont, codeFont: p.codeFont, fallbackFont: p.fallbackFont, title: "",
    info: false, props: false, codeWrap: true, pastePlain: false, smoothCaret: false, typewriter: false, paraFocus: false, vim: false, imageWidth: p.imageWidth, imageAlign: p.imageAlign, commentPane: p.commentPane } satisfies DocPrefs }),
    [p.docSize, p.lineHeight, p.paraGap, p.docFont, p.codeFont, p.fallbackFont, p.imageWidth, p.imageAlign, p.commentPane]);
  if (!doc) return null;
  return (
    <div className="relative h-[640px] overflow-hidden bg-[var(--q-bg-body)]" data-testid="theme-preview" data-look={p.docLook} aria-hidden inert>
      <div className="pointer-events-none origin-top-left select-none [&_.q-cat-lane]:!hidden [&_.q-cat]:!hidden [&_.q-editor]:min-h-0 [&_.q-header]:!pt-0 [&_.q-root]:!pt-8 [&_.q-root]:!pb-0" style={{ zoom: 0.9 }}>
        <Suspense fallback={null}><ReadView doc={doc} dark={isDarkNow()} look={p.docLook} lang={lang === "zh" ? "zh-CN" : lang} hooks={hooks} /></Suspense>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-b from-transparent to-[var(--q-bg-body)]" />
    </div>
  );
}
