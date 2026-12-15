// 设置 (src/settings_page*.rs): its pages in the sidebar's place, each a column 640 wide in the
// middle of the note — the page's title, then groups under small headings, each group a card of rows
// (the name and a line under it on the left, the control on the right). What only a desktop has (登录时
// 启动, 窗口背景, 打开链接's browsers, Agent's CLI, 网络与隐私's proxy, 回滚, 软件更新) is left out here.
import { Children, cloneElement, isValidElement, useId, useMemo, useState } from "react";
import { Avatar, Button, Input, KbdGroup, Segmented, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch, cn, setLook } from "@quiet/ui";
import { LANGS, LANG_NAMES, getLang, setLang, t, useT, type Lang } from "@quiet/ui/i18n";
import { useCtx, type ShellCtx } from "./ctx";
import { useShell } from "./store";
import { TopBar } from "./topbar";
import { Glyph } from "./glyph";
import { SHORTCUTS, keysOf } from "./keys";
import type { SettingsPage } from "./routes";
import { SETTINGS_PAGES } from "./settings-pages";
import type { Prefs } from "./prefs";
import icon from "../../../../../assets/branding/app-icon-352.png";

export const VERSION = "0.2.12";

export function SettingsView({ page, paneFirst }: { page: SettingsPage; paneFirst: boolean }) {
  useT();
  const c = useCtx();
  useShell(c.store);
  const title = SETTINGS_PAGES(c).find((p) => p.id === page)?.title() ?? t("设置", "Settings");
  const [q, setQ] = useState("");
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={`settings-page-${page}`}>
      {(c.ui.narrow || !c.store.prefs.sidebarOpen) && <TopBar crumbs={[{ label: t("设置", "Settings") }, { label: title }]} actions={null} paneFirst={paneFirst} />}
      <div className="q-scroll min-h-0 flex-1 overflow-y-auto">
        <div className={cn("mx-auto w-full max-w-[688px] px-6 pb-20", c.ui.narrow ? "pt-2" : "pt-[42px]")}>
          <div className="mb-[18px] flex h-[42px] items-center justify-between gap-4">
            <h1 className="text-[20px] leading-7 font-semibold text-[var(--q-text)]">{title}</h1>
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
          {(page === "agents" || page === "library") && <Group><Row title={t("只在桌面版里", "Desktop only")} desc={t("这一页的设置只在桌面版 Quiet 里有。", "These settings are only in the desktop app.")} /></Group>}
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
  // the row's control is named by its title (and described by its caption) unless it has a name of its own:
  // a switch reads 「Markdown 快捷输入，开」, not just 「开」
  const named = Children.map(children, (ch) => isValidElement<Record<string, unknown>>(ch) && !ch.props["aria-label"] && !ch.props["aria-labelledby"]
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

// ---- 外观

function Appearance() {
  const [p, set] = usePrefs();
  return <>
    <Group>
      <Row title={t("外观", "Appearance")}>
        <Segmented value={p.look} onValueChange={(v) => { set((x) => { x.look = v; }); setLook(v); }} data-testid="look"
          options={[{ value: "system", label: t("跟随系统", "System") }, { value: "light", label: t("浅色", "Light") }, { value: "dark", label: t("深色", "Dark") }]} />
      </Row>
      <Row title={t("动画", "Motion")} desc={t("克制：切换即时，只有拖拽带动画。丰富：侧栏开合、展开收起、选中和悬停也带动画。", "Calm: switches are instant, only drags animate. Rich: the sidebar, folding, selection and hover animate too.")}>
        <Segmented value={p.motion} onValueChange={(v) => set((x) => { x.motion = v; })} options={[{ value: "calm", label: t("克制", "Calm") }, { value: "rich", label: t("丰富", "Rich") }]} />
      </Row>
      <Row title={t("表情样式", "Emoji")} desc={t("Fluent：最常用的表情在各个系统上画得一样，其余仍用系统的。", "Fluent: the common emoji look the same everywhere; the rest are the system's.")}>
        <Segmented value={p.emoji} onValueChange={(v) => set((x) => { x.emoji = v; })} options={[{ value: "fluent", label: "Fluent" }, { value: "system", label: t("系统", "System") }]} />
      </Row>
    </Group>
    <Group title={t("界面", "Interface")}>
      <Row title={t("界面字号", "Interface Size")}>
        <Segmented value={p.uiSize} onValueChange={(v) => set((x) => { x.uiSize = v; })} options={[{ value: "small", label: t("小", "Small") }, { value: "standard", label: t("标准", "Standard") }, { value: "large", label: t("大", "Large") }]} />
      </Row>
    </Group>
    <Group title={t("文档", "Documents")}>
      <Row title={t("文档风格", "Document Style")} desc={t("飞书：紧凑、蓝色强调；Craft：宽松、柔和。", "Feishu: compact with blue accents; Craft: airy and soft.")}>
        <Segmented value={p.docLook} onValueChange={(v) => set((x) => { x.docLook = v; })} options={[{ value: "feishu", label: t("飞书", "Feishu") }, { value: "craft", label: "Craft" }]} />
      </Row>
      <Row title={t("正文字号", "Text Size")}>
        <Segmented value={String(p.fontSize)} onValueChange={(v) => set((x) => { x.fontSize = Number(v); })}
          options={[{ value: "14", label: t("小", "Small") }, { value: "15", label: t("标准", "Standard") }, { value: "17", label: t("大", "Large") }, { value: "19", label: t("特大", "X-Large") }]} />
      </Row>
      <Row title={t("页面宽度", "Page Width")} desc={t("新打开的文档用这个宽度；每篇也可以在「…」› 页面设置里单独改。", "For pages you open; each can change it under … › Page Setup.")}>
        <Segmented value={p.pageWidth} onValueChange={(v) => set((x) => { x.pageWidth = v; })} options={[{ value: "standard", label: t("标准", "Standard") }, { value: "wide", label: t("较宽", "Wide") }, { value: "full", label: t("全宽", "Full") }]} />
      </Row>
    </Group>
  </>;
}

// ---- 编辑

function Editing() {
  const [p, set] = usePrefs();
  const tog = (k: keyof Prefs["typing"]) => ({ checked: !!p.typing[k], onCheckedChange: (on: boolean) => set((x) => { (x.typing as Record<string, unknown>)[k] = on; }) });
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
    </Group>
    <Group title={t("新建", "New")}>
      <Row title={t("快捷新建默认类型", "Quick New Makes")} desc={t("⌥N 新建时创建的类型；「记住上次」沿用你上次从新建菜单选的类型。", "What ⌥N makes; 'Last used' follows your last pick in the New menu.")}>
        <Pick value={p.quickNew} options={[{ value: "last", label: t("记住上次", "Last used") }, { value: "doc", label: t("文档", "Document") }, { value: "md", label: "Markdown" }]} set={(v) => set((x) => { x.quickNew = v; })} />
      </Row>
      <Row title={t("代码缩进", "Code Indent")} desc={t("代码块里按 Tab 插入的空格数；0 表示插入制表符。", "Spaces Tab puts in a code block; 0 inserts a tab.")}>
        <Segmented value={String(p.typing.codeIndent)} onValueChange={(v) => set((x) => { x.typing.codeIndent = Number(v) as 0 | 2 | 4; })} options={[{ value: "2", label: "2" }, { value: "4", label: "4" }, { value: "0", label: "Tab" }]} />
      </Row>
    </Group>
  </>;
}

// ---- 快捷键

function Shortcuts({ q }: { q: string }) {
  const c = useCtx();
  useShell(c.store);
  const groups = useMemo(() => {
    const k = q.trim().toLowerCase();
    return SHORTCUTS().map((g) => ({ ...g, rows: g.rows.filter((r) => !k || r.label.toLowerCase().includes(k) || keysOf(c.store.prefs, r).join(" ").toLowerCase().includes(k)) })).filter((g) => g.rows.length);
  }, [q, c.store.prefs.keys]);
  return <>{groups.map((g) => (
    <Group key={g.title} title={g.title}>
      {g.rows.map((r) => (
        <div key={r.id} className="flex h-[47px] items-center gap-4 px-4">
          <span className="min-w-0 flex-1 truncate text-[14px] text-[var(--q-text)]">{r.label}</span>
          <span className="flex h-8 w-[144px] flex-none items-center justify-center rounded-lg bg-[var(--q-bg-body)] shadow-[0_0_0_0.5px_var(--q-line-sheet),0_1px_2px_rgb(0_0_0/0.04)]">
            <KbdGroup strokes={[keysOf(c.store.prefs, r)]} />
          </span>
        </div>
      ))}
    </Group>
  ))}</>;
}

// ---- 更新日志

const NOTES = import.meta.glob("../../../../../assets/releases/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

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
  return <>
    <div className="mb-8 flex flex-col items-center pt-6 text-center">
      <img src={icon} alt="" className="size-[72px]" />
      <div className="mt-3 text-[20px] font-semibold text-[var(--q-text)]">Quiet</div>
      <div className="mt-1.5 text-[13px] text-[var(--q-text-caption)]">{t("版本 {0}", "Version {0}", [VERSION])}</div>
      <div className="mt-2 text-[13px] text-[var(--q-text-caption)]">{t("本地优先的笔记应用：无需账号，文档就是你电脑上的文件。", "A local-first notes app: no account needed; your documents are files on your computer.")}</div>
    </div>
    <Group>
      <Row title={t("官网", "Website")} desc="quiet.md"><Button variant="outline" size="sm" onClick={() => window.open("https://quiet.md", "_blank")}>{t("打开", "Open")}</Button></Row>
      <Row title={t("项目主页", "Project")} desc="github.com/s1dashu/quiet-md"><Button variant="outline" size="sm" onClick={() => window.open("https://github.com/s1dashu/quiet-md", "_blank")}>{t("打开", "Open")}</Button></Row>
    </Group>
  </>;
}
