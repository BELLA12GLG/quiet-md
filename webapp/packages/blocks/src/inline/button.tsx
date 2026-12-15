// 按钮 (`<button>`, src/editor/button.rs + text.rs `button_geom`/`paint_button`): a coloured label in
// the line. A click runs its action on release over it; hovering shows 编辑 above it (200 ms in, 300 ms
// out), which opens 按钮设置 (text, colour, action, link) under it, the button drawn lifted with the
// values being edited. On a touch screen a tap shows that card with the action beside 编辑.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { InlineObject } from "@quiet/core";
import { tr, type InlineProps } from "../host";
import { Button, Menu, MenuContent, MenuItem, MenuTrigger, Popover, PopoverAnchor, PopoverContent, Tooltip } from "../ui";
import { Icon } from "../ui/icon";
import { adapt, css, hexRgb, liftOn, useDark } from "./color";
import { isLinkInput, normalizeLink, openable, replaceObject, toast } from "./shared";

type Btn = Extract<InlineObject, { t: "button" }>;
type Action = Btn["action"];

/** The colour picker's two rows (`COLORS`). */
const COLORS = [
  ["light-red", "light-orange", "light-green", "light-wathet", "light-blue", "light-carmine", "light-purple", "light-neutral"],
  ["deep-red", "deep-orange", "deep-green", "deep-wathet", "deep-blue", "deep-carmine", "deep-purple", "deep-neutral"],
];
const DEFAULT = "light-blue";
/** `normalize_color`: orange is also written `origin`; anything unknown draws the default. */
export const normalizeColor = (n: string) => n === "light-origin" ? "light-orange" : n === "deep-origin" ? "deep-orange" : COLORS.flat().includes(n) ? n : DEFAULT;

// The 100…600 (700) steps of each hue, measured in src/editor/button.rs `palette` (red/orange/blue are
// theme.rs `craft::R*`/`O*`/`B*`, the others the Tailwind v4 ramps it lists) and the neutrals it uses.
const RAMP: Record<string, number[]> = {
  red: [0xffe2e2, 0xffc9c9, 0xffa2a2, 0xff6467, 0xfb2c36, 0xe7000b, 0xc10007],
  orange: [0xffedd4, 0xffd6a8, 0xffb86a, 0xff8904, 0xff6900, 0xf54900, 0xca3500],
  green: [0xd0fae5, 0xa4f4cf, 0x5ee9b5, 0x00d492, 0x00bc7d, 0x009966, 0x007a55],
  wathet: [0xcefafe, 0xa2f4fd, 0x53eafd, 0x00d3f3, 0x00b8db, 0x0092b8, 0x007595],
  carmine: [0xfce7f3, 0xfccee8, 0xfda5d5, 0xfb64b6, 0xf6339a, 0xe60076, 0xc6005c],
  purple: [0xede9fe, 0xddd6ff, 0xc4b4ff, 0xa684ff, 0x8e51ff, 0x7f22fe, 0x7008e7],
  blue: [0xe3edfd, 0xc6dafc, 0x9cc0fa, 0x5d99f8, 0x3a85f7, 0x2f74e0, 0x2660c0],
};
// craft::N00, N200, N300, N400, N650, N800, N900, N950 (src/theme.rs)
const N = { n00: 0xffffff, n200: 0xf1f2f3, n300: 0xeaebeb, n400: 0xc9cacb, n650: 0x5d6064, n800: 0x303335, n900: 0x1f2225, n950: 0x141517 };

interface Pal { text: string; bg: string; hoverText: string; hoverBg: string; activeText: string; activeBg: string; disabledBg: string }
/** `palette(name)` in the given look (`c()` adapts each step; light tints lift their label to 4.5:1 in the dark). */
export function palette(name: string, dark: boolean): Pal {
  const c = (v: number) => adapt(hexRgb(v.toString(16).padStart(6, "0"))!, dark);
  const n = normalizeColor(name);
  const [lvl, h] = n.split("-");
  const deep = lvl === "deep";
  if (h === "neutral") {
    const [w, k] = [c(N.n00), c(N.n900)];
    const p: [number, number, number][] = deep ? [w, c(N.n800), w, c(N.n650), w, c(N.n950), c(N.n200)] : [k, c(N.n200), k, c(N.n300), k, c(N.n400), c(N.n200)];
    return { text: css(p[0]!), bg: css(p[1]!), hoverText: css(p[2]!), hoverBg: css(p[3]!), activeText: css(p[4]!), activeBg: css(p[5]!), disabledBg: css(p[6]!) };
  }
  const v = (RAMP[h ?? "blue"] ?? RAMP.blue)! as [number, number, number, number, number, number, number];
  if (deep) {
    // the 500 fill, 400 under the pointer, 600 pressed; a white label
    const w = css(c(N.n00));
    return { text: w, bg: css(c(v[4])), hoverText: w, hoverBg: css(c(v[3])), activeText: w, activeBg: css(c(v[5])), disabledBg: css(c(v[0])) };
  }
  // a 100 tint with the 600 label, a step deeper per state; orange and wathet darken the label too
  const on = (fg: number, bg: number) => css(dark ? liftOn(c(fg), c(bg), 4.5) : c(fg));
  const deeper = h === "orange" || h === "wathet" ? v[6] : v[5];
  return { text: on(v[5], v[0]), bg: css(c(v[0])), hoverText: on(deeper, v[1]), hoverBg: css(c(v[1])), activeText: on(deeper, v[2]), activeBg: css(c(v[2])), disabledBg: css(c(v[0])) };
}

/** The actions a button can be given here (关注文档更新 needs the cloud), with the type menu's labels. */
const ACTIONS: Action[] = ["OpenLink", "DuplicatePage"];
const LABEL: Record<Action, string> = { OpenLink: "打开超链接", DuplicatePage: "创建副本", FollowPage: "关注文档更新" };
const ICON: Record<Action, string> = { OpenLink: "editor/button-link", DuplicatePage: "copy", FollowPage: "copy" };
const MAX_TEXT = 200;
const SHOW_DELAY = 200, HIDE_DELAY = 300;

const textError = (t: string) => !t.trim() ? "按钮不能为空" : [...t].length > MAX_TEXT ? "按钮文字不能超过 200 个字" : null;

/** The button as drawn (also the panel's preview). */
function Face({ b, lifted, selected, onPointerDown, onClick, onEnter, onLeave }: { b: Btn; lifted?: boolean; selected?: boolean; onPointerDown?: (e: React.PointerEvent) => void; onClick?: (e: React.MouseEvent) => void; onEnter?: () => void; onLeave?: () => void }) {
  const dark = useDark();
  const p = useMemo(() => palette(b.color, dark), [b.color, dark]);
  const disabled = b.action === "FollowPage";
  const style = {
    "--qb-btn-fg": disabled ? "var(--q-text-disabled)" : p.text, "--qb-btn-bg": disabled && normalizeColor(b.color).startsWith("deep") ? p.disabledBg : p.bg,
    "--qb-btn-hfg": p.hoverText, "--qb-btn-hbg": p.hoverBg, "--qb-btn-afg": p.activeText, "--qb-btn-abg": p.activeBg,
  } as CSSProperties;
  return (
    <span className="qb-inline-btn-wrap" data-selected={selected || undefined}>
      <span role="button" tabIndex={-1} className="qb-inline-btn" data-disabled={disabled || undefined} data-lifted={lifted || undefined} style={style}
        onPointerDown={onPointerDown} onClick={onClick} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        {[...b.text].slice(0, MAX_TEXT).join("")}
      </span>
    </span>
  );
}

export function ButtonObject({ object, block, offset, editor, selected }: InlineProps) {
  const b = object as Btn;
  const [card, setCard] = useState(false);
  const [panel, setPanel] = useState<Btn | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const touch = useRef(false);
  const over = useRef({ btn: false, card: false });
  useEffect(() => () => clearTimeout(timer.current), []);

  // 200 ms after the pointer reaches the button the card shows; 300 ms after it leaves both it hides.
  const sync = () => {
    clearTimeout(timer.current);
    const want = over.current.btn || over.current.card;
    if (want === card) return;
    timer.current = window.setTimeout(() => setCard(want), want ? SHOW_DELAY : HIDE_DELAY);
  };
  // 阅读 (a ReadView): no card and no 编辑; a click (or tap) does what the button says
  const hover = (part: "btn" | "card", on: boolean) => { if (touch.current || panel || editor.readOnly) return; over.current[part] = on; sync() };

  const run = () => {
    const x = editor;
    switch (b.action) {
      case "OpenLink": {
        const src = b.src.trim();
        if (!isLinkInput(src)) return toast(editor, tr(editor, "请输入有效的链接"), "error");
        const url = normalizeLink(src);
        if (!openable(url)) return toast(editor, tr(editor, "这种链接不能直接打开"));
        if (x.openLink) x.openLink(url); else window.open(url, "_blank", "noopener,noreferrer");
        return;
      }
      case "DuplicatePage":
        if (x.duplicatePage) x.duplicatePage(); else toast(editor, tr(editor, "当前位置暂不支持该功能"));
        return;
      case "FollowPage": return toast(editor, tr(editor, "当前位置暂不支持该功能"));
    }
  };
  const click = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (panel) return;
    if (editor.readOnly) { run(); return }
    if (touch.current) { clearTimeout(timer.current); setCard(c => !c); return }
    run();
  };
  const openPanel = () => { clearTimeout(timer.current); over.current = { btn: false, card: false }; setCard(false); setPanel({ ...b, color: normalizeColor(b.color) }) };

  return (
    <Popover open={card || !!panel} onOpenChange={o => { if (!o) { setCard(false); setPanel(null) } }}>
      <PopoverAnchor asChild>
        <span className="qb-inline-anchor">
          <Face b={panel ?? b} lifted={!!panel} selected={selected}
            onPointerDown={e => { touch.current = e.pointerType !== "mouse" }}
            onClick={click} onEnter={() => hover("btn", true)} onLeave={() => hover("btn", false)} />
        </span>
      </PopoverAnchor>
      {panel
        ? <PopoverContent side="bottom" align="start" className="qb-inline-bp" onOpenAutoFocus={e => e.preventDefault()}>
            <Panel editor={editor} value={panel} onChange={setPanel} onClose={() => setPanel(null)}
              onSubmit={nb => { setPanel(null); if (nb.text !== b.text || nb.src !== b.src || nb.color !== b.color || nb.action !== b.action) replaceObject(editor, block, offset, nb) }} />
          </PopoverContent>
        : <PopoverContent side="top" align="center" className="qb-inline-bcard" onOpenAutoFocus={e => e.preventDefault()}
            onMouseEnter={() => hover("card", true)} onMouseLeave={() => hover("card", false)}>
            {touch.current && b.action !== "FollowPage" && (
              <Tooltip label={tr(editor, LABEL[b.action])}><Button size="icon" aria-label={tr(editor, LABEL[b.action])} onClick={() => { setCard(false); run() }}><Icon name={ICON[b.action]} /></Button></Tooltip>
            )}
            <Tooltip label={tr(editor, "编辑")}><Button size="icon" aria-label={tr(editor, "编辑")} onClick={openPanel}><Icon name="pen-line" /></Button></Tooltip>
          </PopoverContent>}
    </Popover>
  );
}

/** 按钮设置: 按钮文字, 按钮颜色, 执行操作, 超链接地址, then 取消 / 确定. Enter confirms, Esc cancels. */
function Panel({ editor, value, onChange, onClose, onSubmit }: { editor: InlineProps["editor"]; value: Btn; onChange: (b: Btn) => void; onClose: () => void; onSubmit: (b: Btn) => void }) {
  const [text, setText] = useState(value.text);
  const [link, setLink] = useState(value.src);
  const [errs, setErrs] = useState<{ text: string | null; link: boolean }>({ text: null, link: false });
  const textRef = useRef<HTMLInputElement>(null);
  const dark = useDark();
  useEffect(() => { textRef.current?.focus(); textRef.current?.select() }, []);
  const isLink = value.action === "OpenLink";

  const submit = () => {
    const l = link.trim();
    const e = { text: textError(text), link: isLink && !isLinkInput(l) };
    setErrs(e);
    if (e.text || e.link) return;
    onSubmit({ ...value, text, src: isLink ? normalizeLink(l) : "" });
  };
  const setAction = (a: Action) => {
    if (a === value.action) return;
    // the default text follows the type
    let t = text;
    if (t === LABEL[value.action] || t === tr(editor, LABEL[value.action])) { t = tr(editor, LABEL[a]); setText(t) }
    setLink(""); setErrs(x => ({ ...x, link: false }));
    onChange({ ...value, action: a, text: [...t].slice(0, MAX_TEXT).join("") });
    textRef.current?.focus();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); submit() }
  };
  return (
    <div className="qb-inline-bp-in" onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); onClose() } }}>
      <div className="qb-inline-bp-body">
        <div className="qb-inline-bp-item">
          <div className="qb-inline-bp-label">{tr(editor, "按钮文字")}</div>
          <input ref={textRef} className="qb-inline-field" data-error={errs.text ? "" : undefined} value={text} placeholder={tr(editor, "请输入按钮")} onKeyDown={keys}
            onChange={e => { const t = e.target.value; setText(t); setErrs(x => ({ ...x, text: textError(t) })); onChange({ ...value, text: [...t].slice(0, MAX_TEXT).join("") }) }} />
          {errs.text && <div className="qb-inline-bp-error">{tr(editor, errs.text)}</div>}
        </div>
        <div className="qb-inline-bp-item">
          <div className="qb-inline-bp-label">{tr(editor, "按钮颜色")}</div>
          <div className="qb-inline-bp-swatches">
            {COLORS.map((row, i) => <div key={i} className="qb-inline-bp-swrow">
              {row.map(name => <button key={name} type="button" aria-label={name} className="qb-inline-bp-sw" data-on={value.color === name || undefined}
                style={{ background: palette(name, dark).bg }} onClick={() => onChange({ ...value, color: name })} />)}
            </div>)}
          </div>
        </div>
        <div className="qb-inline-bp-item" data-last={!isLink || undefined}>
          <div className="qb-inline-bp-label">{tr(editor, "执行操作")}</div>
          <Menu modal={false}>
            <MenuTrigger asChild>
              <button type="button" className="qb-inline-field qb-inline-select"><span>{tr(editor, LABEL[value.action])}</span><Icon name="chevron-down" size={16} /></button>
            </MenuTrigger>
            <MenuContent className="qb-inline-bp-actions" onCloseAutoFocus={e => e.preventDefault()}>
              {ACTIONS.map(a => <MenuItem key={a} selected={a === value.action} onSelect={() => setAction(a)}>{tr(editor, LABEL[a])}</MenuItem>)}
            </MenuContent>
          </Menu>
        </div>
        {isLink && <div className="qb-inline-bp-item" data-last>
          <div className="qb-inline-bp-label">{tr(editor, "超链接地址")}</div>
          <input className="qb-inline-field" data-error={errs.link ? "" : undefined} value={link} placeholder={tr(editor, "请输入链接地址")} onKeyDown={keys}
            onChange={e => { setLink(e.target.value); setErrs(x => ({ ...x, link: false })) }} />
          {errs.link && <div className="qb-inline-bp-error">{tr(editor, "超链接不合法，请重新输入")}</div>}
        </div>}
      </div>
      <div className="qb-inline-bp-footer">
        <Button variant="outline" size="sm" onClick={onClose}>{tr(editor, "取消")}</Button>
        <Button variant="primary" size="sm" onClick={submit}>{tr(editor, "确定")}</Button>
      </div>
    </div>
  );
}
