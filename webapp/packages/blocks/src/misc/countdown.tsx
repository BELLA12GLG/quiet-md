// 倒计时 (src/editor/countdown.rs): four coloured tiles (天 时 分 秒) under a translucent wash that
// drains with the time left. Hovering (a tap on a touch screen) shows 设置 (倒计时设置: a length, or an
// end date and time) and 颜色 (seven swatches). The block keeps the length and its start; the digits
// tick four times a second while it is on screen, and 倒计时已结束 shows when one ends with 提醒 on.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { BlockKind } from "@quiet/core";
import { tr, type BlockHost, type BlockProps } from "../host";
import { Button, Dialog, DialogClose, DialogContent, Popover, PopoverAnchor, PopoverContent, PopoverTrigger, Tooltip } from "../ui";
import { Icon } from "../ui/icon";
import { Calendar, type Day } from "../inline/calendar";
import { css, hexRgb, lift, underWhite, useDark } from "../inline/color";
import { toast } from "../inline/shared";

interface Countdown { t: "countdown"; duration: number; start: number; notify: boolean; color: string; byDate: boolean; dhms: [number, number, number, number]; date: string; time: string }

/** `COUNTDOWN_COLORS` (crates/core model.rs) and the palette hue each is drawn in. */
const COLORS = ["#F76964", "#FF8800", "#FFC60A", "#62D256", "#4E83FD", "#935AF6", "#BBBFC4"];
const HUES = ["red", "orange", "yellow", "green", "blue", "purple", "gray"];
const COLOR_NAMES = ["红色", "橙色", "黄色", "绿色", "蓝色", "紫色", "灰色"];
const UNITS = ["天", "时", "分", "秒"];
/** Largest value each duration field takes typed, and how many its list offers. */
const MAX = [999, 23, 59, 59];
const OPTIONS = [100, 24, 60, 60];
/** `.timer-item` / `.timer-separate` right offsets. */
const ITEM_RIGHT = [204, 136, 68, 0];
const SEP_RIGHT = [188, 120, 52];

/** The tile behind the white figures: the colour as the light look draws it (the document theme's
 *  callout border swatch of its hue, `--qb-misc-cd-<hue>` in styles.css: 飞书 by default, Craft under
 *  [data-doc-theme=craft]), lowered until white reads 3.6:1 (light) or 6:1 (dark, under the wash).
 *  `el` is where the variables are read; fallback craft::old::O500 (#fe9a00), as `hex` falls back. */
function tile(color: string, dark: boolean, el: Element | null) {
  const i = COLORS.findIndex(c => c.toLowerCase() === color.toLowerCase());
  const swatch = i >= 0 && el ? hexRgb(getComputedStyle(el).getPropertyValue(`--qb-misc-cd-${HUES[i]}`)) : null;
  const base = swatch ?? hexRgb(color) ?? hexRgb("fe9a00")!;
  const t = underWhite(base, dark ? 6 : 3.6);
  // the units and colons: the tile's colour reading 4.5:1 on the page
  const unit = dark ? lift(t, 4.5, true) : underWhite(t, 4.5);
  return { tile: css(t), unit: css(unit) };
}

/** Whole seconds left at `now` (`round(duration) - ceil(elapsed)`), never below 0. */
export function remaining(c: Countdown, now: number) {
  if (!c.start) return 0;
  return Math.max(0, Math.round(c.duration) - Math.ceil(Math.max(0, now - c.start) / 1000));
}

/** Ticks while on screen (#497: an off-screen countdown doesn't redraw). */
function useTicking(el: React.RefObject<HTMLElement | null>) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let id: number | undefined;
    const stop = () => { clearInterval(id); id = undefined };
    const start = () => { if (id === undefined) { setNow(Date.now()); id = window.setInterval(() => setNow(Date.now()), 250) } };
    const io = new IntersectionObserver(([e]) => e?.isIntersecting ? start() : stop());
    if (el.current) io.observe(el.current); else start();
    return () => { io.disconnect(); stop() };
  }, [el]);
  return now;
}

export function CountdownBlock({ block, editor, selected }: BlockProps) {
  const c = block.kind as unknown as Countdown;
  const ref = useRef<HTMLDivElement>(null);
  const now = useTicking(ref);
  const dark = useDark();
  const left = remaining(c, now);
  // the look is read off the page once mounted (the first frame uses the colour as written)
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { tile: fill, unit } = useMemo(() => tile(c.color, dark, ref.current), [c.color, dark, mounted]);
  const progress = c.duration > 0 ? Math.min(1, Math.max(0, left / c.duration)) : 0;
  const parts = [Math.floor(left / 86_400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
  const [tools, setTools] = useState(false);
  const [palette, setPalette] = useState(false);
  const [dialog, setDialog] = useState(false);
  const touch = useRef(false);

  // 倒计时已结束 when it runs out while shown (not when a finished one is opened)
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (last.current !== null && last.current > 0 && left === 0 && c.notify) toast(editor, tr(editor, "倒计时已结束"), "success");
    last.current = left;
  }, [left, c.notify, editor]);
  useEffect(() => { last.current = null }, [c.start, c.duration]);

  const set = (k: Partial<Countdown>) => editor.exec({ op: "setBlock", block: block.id, kind: { ...c, ...k } as unknown as BlockKind });
  // the wash's top falls from above the tiles (all the time left) to their foot (none)
  const top = 49 - 60 * progress;
  const showTools = tools || palette;

  return (
    <div ref={ref} className="qb-misc-cd" contentEditable={false} data-selected={selected || undefined}
      style={{ "--qb-misc-cd-tile": fill, "--qb-misc-cd-unit": unit } as CSSProperties}
      onPointerDown={e => { touch.current = e.pointerType !== "mouse" }}
      onClick={() => { if (touch.current) setTools(t => !t) }}
      onMouseEnter={() => { if (!touch.current) setTools(true) }} onMouseLeave={() => { if (!touch.current) setTools(false) }}>
      <div className="qb-misc-cd-content" role="timer" aria-label={parts.map((v, i) => `${v}${tr(editor, UNITS[i]!)}`).join(" ")}>
        {parts.map((v, i) => (
          <div key={i} className="qb-misc-cd-item" style={{ right: ITEM_RIGHT[i] }}>
            <div className="qb-misc-cd-tile">
              {String(v).padStart(2, "0")}
              <div className="qb-misc-cd-wash" style={{ top: Math.max(0, top) }} data-full={top <= 0 || undefined} />
            </div>
            <div className="qb-misc-cd-unit">{tr(editor, UNITS[i]!)}</div>
          </div>
        ))}
        {SEP_RIGHT.map(r => <div key={r} className="qb-misc-cd-sep" style={{ right: r }}>:</div>)}
      </div>
      {showTools && !dialog && !editor.readOnly && (
        <div className="qb-misc-cd-tools" onClick={e => e.stopPropagation()}>
          <Tooltip label={tr(editor, "设置")}><Button size="icon-xs" aria-label={tr(editor, "设置")} onClick={() => { setPalette(false); setDialog(true) }}><Icon name="pen-line" /></Button></Tooltip>
          <Popover open={palette} onOpenChange={setPalette}>
            <PopoverTrigger asChild>
              <Button size="icon-xs" aria-label={tr(editor, "颜色")} selected={palette}><Icon name="palette" /></Button>
            </PopoverTrigger>
            <PopoverContent side="bottom" align="end" className="qb-misc-cd-palette" onOpenAutoFocus={e => e.preventDefault()}>
              <div className="qb-misc-cd-palette-label">{tr(editor, "颜色")}</div>
              <div className="qb-misc-cd-swatches">
                {COLORS.map((h, i) => {
                  const sw = tile(h, dark, ref.current).tile;
                  return <Tooltip key={h} label={tr(editor, COLOR_NAMES[i]!)}>
                    <button type="button" aria-label={tr(editor, COLOR_NAMES[i]!)} className="qb-misc-cd-swatch" data-on={c.color.toLowerCase() === h.toLowerCase() || undefined} style={{ "--sw": sw } as CSSProperties}
                      onClick={() => { if (c.color.toLowerCase() !== h.toLowerCase()) set({ color: h }) }}><span /></button>
                  </Tooltip>;
                })}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      )}
      <Dialog open={dialog} onOpenChange={o => { setDialog(o); if (!o) setTools(false) }}>
        {dialog && <Settings editor={editor} c={c} onClose={() => { setDialog(false); setTools(false) }} onConfirm={k => { setDialog(false); setTools(false); set(k) }} />}
      </Dialog>
    </div>
  );
}

const p2 = (n: number) => String(n).padStart(2, "0");
const parseDate = (s: string): Day | null => { const m = /^(\d+)-(\d+)-(\d+)$/.exec(s); if (!m) return null; const [y, mo, d] = [+m[1]!, +m[2]!, +m[3]!]; return mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(y, mo, 0).getDate() ? [y, mo, d] : null };
const parseHm = (s: string): [number, number] | null => { const m = /^(\d+):(\d+)$/.exec(s); return m && +m[1]! < 24 && +m[2]! < 60 ? [+m[1]!, +m[2]!] : null };

/** 倒计时设置: 输入倒计时时长 or 选择具体日期 as two option cards, 倒计时结束时显示气泡提醒, 取消 / 确定. */
function Settings({ editor, c, onClose, onConfirm }: { editor: BlockHost; c: Countdown; onClose: () => void; onConfirm: (k: Partial<Countdown>) => void }) {
  const t = (zh: string) => tr(editor, zh);
  const nowD = new Date();
  const [byDate, setByDate] = useState(c.byDate);
  const [notify, setNotify] = useState(c.notify);
  const [dhms, setDhms] = useState<string[]>(c.dhms.map(String));
  const [date, setDate] = useState<Day>(parseDate(c.date) ?? [nowD.getFullYear(), nowD.getMonth() + 1, nowD.getDate()]);
  const [time, setTime] = useState<[number, number]>(parseHm(c.time) ?? [nowD.getHours(), nowD.getMinutes()]);
  const [month, setMonth] = useState<[number, number]>([date[0], date[1]]);
  const [drop, setDrop] = useState<string | null>(null);
  // empty fields read 0, values past a field's range clamp to it
  const value = (i: number) => Math.min(MAX[i]!, parseInt(dhms[i] || "0", 10) || 0);
  const normalize = () => setDhms(d => d.map((_, i) => String(value(i))));

  const confirm = () => {
    const now = Date.now();
    const v = [0, 1, 2, 3].map(value) as Countdown["dhms"];
    let duration: number;
    if (byDate) {
      const end = new Date(date[0], date[1] - 1, date[2], time[0], time[1]).getTime();
      if (end < now) return toast(editor, t("设置的倒计时时间必须晚于当前 GMT+8 的时间"), "error");
      duration = (end - now) / 1000 + 1;
    } else duration = v[0] * 86_400 + v[1] * 3600 + v[2] * 60 + v[3] + 1;
    onConfirm({ duration, start: now, notify, byDate, dhms: v, date: `${String(date[0]).padStart(4, "0")}-${p2(date[1])}-${p2(date[2])}`, time: `${p2(time[0])}:${p2(time[1])}` });
  };

  return (
    <DialogContent title={t("倒计时设置")} onEscapeKeyDown={e => { if (drop) { e.preventDefault(); setDrop(null) } }}>
      <div className="qb-misc-cdd" onKeyDown={e => { if (e.key === "Enter" && !drop && (e.target as HTMLElement).tagName !== "BUTTON") { e.preventDefault(); normalize() } }}>
        <div className="qb-misc-cdd-head"><span className="qb-misc-cdd-title">{t("倒计时设置")}</span><DialogClose asChild><Button size="icon" aria-label={t("关闭")}><Icon name="x" /></Button></DialogClose></div>
        <div className="qb-misc-cdd-opt" data-on={!byDate || undefined} onClick={() => setByDate(false)}>
          <div className="qb-misc-cdd-opt-title"><span className="qb-misc-radio" data-on={!byDate || undefined} /> {t("输入倒计时时长")}</div>
          <div className="qb-misc-cdd-dur">
            {UNITS.map((u, i) => (
              <div key={u} className="qb-misc-cdd-dur-item">
                <ListPicker open={drop === `d${i}`} onOpen={o => setDrop(o ? `d${i}` : null)} n={OPTIONS[i]!} pad={i > 0} cur={parseInt(dhms[i] ?? "", 10)} width={64}
                  onPick={v => { setDhms(d => d.map((x, j) => j === i ? String(v) : x)); setDrop(null) }}>
                  <input className="qb-misc-cdd-num" inputMode="numeric" disabled={byDate} value={dhms[i]} maxLength={i === 0 ? 3 : 2} aria-label={t(u)}
                    onFocus={() => setDrop(`d${i}`)} onBlur={normalize}
                    onChange={e => { const s = e.target.value.replace(/\D/g, ""); setDhms(d => d.map((x, j) => j === i ? s : x)) }} />
                </ListPicker>
                <span>{t(u)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="qb-misc-cdd-opt" data-on={byDate || undefined} onClick={() => setByDate(true)}>
          <div className="qb-misc-cdd-opt-title"><span className="qb-misc-radio" data-on={byDate || undefined} /> {t("选择具体日期")}</div>
          <div className="qb-misc-cdd-stamp" data-disabled={!byDate || undefined} data-open={(byDate && !!drop) || undefined}>
            <Popover open={byDate && drop === "date"} onOpenChange={o => setDrop(o ? "date" : null)}>
              <PopoverTrigger asChild><button type="button" className="qb-misc-cdd-seg" data-on={drop === "date" || undefined} disabled={!byDate}>{`${String(date[0]).padStart(4, "0")}-${p2(date[1])}-${p2(date[2])}`}</button></PopoverTrigger>
              <PopoverContent className="qb-misc-cdd-cal" onOpenAutoFocus={e => e.preventDefault()}>
                <Calendar editor={editor} mondayFirst month={month} selected={date} onMonth={(y, m) => setMonth([y, m])} onPick={d => { setDate(d); setMonth([d[0], d[1]]); setDrop(null) }} />
              </PopoverContent>
            </Popover>
            <Popover open={byDate && drop === "time"} onOpenChange={o => setDrop(o ? "time" : null)}>
              <PopoverTrigger asChild><button type="button" className="qb-misc-cdd-seg" data-on={drop === "time" || undefined} disabled={!byDate}>{`${p2(time[0])}:${p2(time[1])}`}</button></PopoverTrigger>
              <PopoverContent className="qb-misc-cdd-time" onOpenAutoFocus={e => e.preventDefault()}>
                <Column n={24} cur={time[0]} onPick={h => setTime([h, time[1]])} />
                <div className="qb-misc-cdd-vsep" />
                <Column n={60} cur={time[1]} onPick={m => setTime([time[0], m])} />
              </PopoverContent>
            </Popover>
            <span className="qb-misc-cdd-cal-icon"><Icon name="editor/calendar" /></span>
          </div>
        </div>
        <div className="qb-misc-cdd-footer">
          <button type="button" role="checkbox" aria-checked={notify} className="qb-misc-cdd-notify" onClick={() => setNotify(n => !n)}>
            <span className="qb-misc-check" data-on={notify || undefined}>{notify && <Icon name="check" size={12} />}</span>{t("倒计时结束时显示气泡提醒")}
          </button>
          <div className="qb-misc-cdd-buttons">
            <Button variant="outline" size="sm" onClick={onClose}>{t("取消")}</Button>
            <Button variant="primary" size="sm" onClick={() => { normalize(); confirm() }}>{t("确定")}</Button>
          </div>
        </div>
      </div>
    </DialogContent>
  );
}

/** A scrolling column of 0…n-1 (menu rows), the current value highlighted and scrolled into view. */
function Column({ n, cur, pad = true, onPick }: { n: number; cur: number | null; pad?: boolean; onPick: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current?.querySelector<HTMLElement>("[data-on]"); if (el && ref.current) ref.current.scrollTop = el.offsetTop - 4 }, []);
  return (
    <div ref={ref} className="qb-misc-col" role="listbox">
      {Array.from({ length: n }, (_, v) => (
        <div key={v} role="option" aria-selected={v === cur} className="qb-row qb-misc-col-row" data-on={v === cur || undefined} onPointerDown={e => e.preventDefault()} onClick={() => onPick(v)}>
          <span className="qb-row-label">{pad ? p2(v) : v}</span>
        </div>
      ))}
    </div>
  );
}

/** A duration field with its list hanging under it. */
function ListPicker({ open, onOpen, n, cur, pad, width, onPick, children }: { open: boolean; onOpen: (o: boolean) => void; n: number; cur: number; pad: boolean; width: number; onPick: (v: number) => void; children: React.ReactNode }) {
  const anchor = useRef<HTMLLabelElement>(null);
  return (
    <Popover open={open} onOpenChange={onOpen}>
      <PopoverAnchor asChild><label ref={anchor} className="qb-misc-field" data-open={open || undefined}>{children}</label></PopoverAnchor>
      <PopoverContent className="qb-misc-cdd-list" style={{ width }} onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}
        onInteractOutside={e => { if (anchor.current?.contains(e.target as Node)) e.preventDefault() }}>
        <Column n={n} cur={Number.isNaN(cur) ? null : cur} pad={pad} onPick={onPick} />
      </PopoverContent>
    </Popover>
  );
}
