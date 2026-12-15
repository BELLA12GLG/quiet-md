// 日期提醒 (`<time>`, src/editor/reminder.rs + text.rs `reminder_geom`/`paint_reminder`): the due date
// in its status colour (red once past due, orange within a week, blue later) after a clock (filled
// when it notifies). Hovering 600 ms shows the full date; a click opens the editor under it: a
// calendar, 设置时间 (a searchable time select) and 提醒 (how early). Every change is written at once.
import { useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from "react";
import { tr, type InlineProps } from "../host";
import { Menu, MenuContent, MenuItem, MenuTrigger, Popover, PopoverAnchor, PopoverContent } from "../ui";
import { Icon } from "../ui/icon";
import { Calendar } from "./calendar";
import { adapt, css, hexRgb, lift, useDark } from "./color";
import { extras, replaceObject, toast } from "./shared";
import { atTime, dayOf, dayStart, fromDays, jetLabel, jetLags, label, nextChange, onDay, parseTime, slotLabel, status, timeSlots, timeString, toggle, withJet, type Reminder, type Status } from "./time";

const SHOW_DELAY = 600, HIDE_DELAY = 300;

// craft::R400, O400, old::O500, B600, B500 (the accent) in src/theme.rs, as `reminder::colors` picks them
const TEXT: Record<Status, string> = { expired: "fb2c36", soon: "ff6900", later: "2f74e0" };
const CLOCK: Record<Status, string> = { expired: "fb2c36", soon: "fe9a00", later: "3a85f7" };
/** Text and clock colours: lifted in the dark to read 4.5:1 and 3:1 on the page. */
export function colors(s: Status, dark: boolean): [string, string] {
  const c = (h: string, min: number) => css(lift(adapt(hexRgb(h)!, dark), min, dark));
  return [c(TEXT[s], 4.5), c(CLOCK[s], 3)];
}

/** Redraws when the chip would read or look different (a day starts, it falls due, within a week). */
function useNow(r: Reminder) {
  const [now, bump] = useReducer(() => Date.now(), Date.now());
  useEffect(() => {
    const t = Math.min(Math.max(nextChange(r, Date.now()) - Date.now(), 1000), 60_000);
    const id = window.setTimeout(bump, t);
    return () => clearTimeout(id);
  }, [r, now]);
  return now;
}

export function ReminderObject({ object, block, offset, editor, selected }: InlineProps) {
  const r = object as Reminder;
  const now = useNow(r);
  const dark = useDark();
  const t = (zh: string) => tr(editor, zh);
  const [fg, clock] = useMemo(() => colors(status(r.expire, now), dark), [r.expire, now, dark]);
  const [open, setOpen] = useState<"card" | "edit" | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const over = useRef({ chip: false, card: false });
  const touch = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const hover = (part: "chip" | "card", on: boolean) => {
    if (touch.current || open === "edit") return;
    over.current[part] = on;
    clearTimeout(timer.current);
    const want = over.current.chip || over.current.card;
    timer.current = window.setTimeout(() => setOpen(want ? "card" : null), want ? SHOW_DELAY : HIDE_DELAY);
  };
  const edit = () => {
    clearTimeout(timer.current);
    if (extras(editor).readOnly) return toast(editor, t("当前文档只读"));
    setOpen("edit");
  };
  const apply = (f: (r: Reminder) => Reminder) => {
    const n = f(r);
    if (n.expire !== r.expire || n.notify !== r.notify || n.shouldNotify !== r.shouldNotify || n.wholeDay !== r.wholeDay) replaceObject(editor, block, offset, n);
  };

  return (
    <Popover open={open !== null} onOpenChange={o => { if (!o) { over.current = { chip: false, card: false }; setOpen(null) } }}>
      <PopoverAnchor asChild>
        <span className="qb-inline-reminder" role="button" tabIndex={-1} data-selected={selected || undefined} data-open={open === "edit" || undefined}
          style={{ "--qb-inline-rm-fg": fg, "--qb-inline-rm-clock": clock } as CSSProperties}
          onPointerDown={e => { touch.current = e.pointerType !== "mouse" }}
          onClick={e => { e.preventDefault(); e.stopPropagation(); edit() }}
          onMouseEnter={() => hover("chip", true)} onMouseLeave={() => hover("chip", false)}>
          <Icon name={r.shouldNotify ? "editor/reminder-filled" : "editor/reminder"} className="qb-inline-reminder-clock" size={14} />
          {timeString(r.expire, !r.wholeDay, now, t)}
        </span>
      </PopoverAnchor>
      {open === "card" && (
        <PopoverContent side="bottom" align="center" className="qb-inline-rm-card" onOpenAutoFocus={e => e.preventDefault()}
          onMouseEnter={() => hover("card", true)} onMouseLeave={() => hover("card", false)}>
          {label(r, t("，"), t)}
        </PopoverContent>
      )}
      {open === "edit" && (
        <PopoverContent side="bottom" align="center" className="qb-inline-rm-pop" onOpenAutoFocus={e => e.preventDefault()}>
          <Editor editor={editor} r={r} apply={apply} />
        </PopoverContent>
      )}
    </Popover>
  );
}

function Check({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} className="qb-inline-check-row" onClick={onToggle}>
      <span className="qb-inline-check" data-on={on || undefined}>{on && <Icon name="check" size={12} />}</span>
      <span>{label}</span>
    </button>
  );
}

/** The popover's body: calendar (Sunday first), 设置时间 and 提醒. */
function Editor({ editor, r, apply }: { editor: InlineProps["editor"]; r: Reminder; apply: (f: (r: Reminder) => Reminder) => void }) {
  const t = (zh: string) => tr(editor, zh);
  const [month, setMonth] = useState<[number, number]>(() => { const [y, m] = fromDays(dayOf(r.expire)); return [y, m] });
  const jet = r.notify - r.expire;
  return (
    <div className="qb-inline-rm-body">
      <div className="qb-inline-rm-cal">
        <Calendar editor={editor} month={month} selected={fromDays(dayOf(r.expire))} onMonth={(y, m) => setMonth([y, m])}
          onPick={([y, m, d]) => { setMonth([y, m]); apply(x => onDay(x, Math.round(Date.UTC(y, m - 1, d) / 86_400_000))) }} />
      </div>
      <div className="qb-inline-rm-options">
        <div className="qb-inline-rm-opt">
          <Check on={!r.wholeDay} label={t("设置时间")} onToggle={() => apply(x => toggle(x, !x.wholeDay, x.shouldNotify, Date.now()))} />
          {!r.wholeDay && <TimeSelect editor={editor} r={r} apply={apply} />}
        </div>
        <div className="qb-inline-rm-opt">
          <Check on={r.shouldNotify} label={t("提醒")} onToggle={() => apply(x => toggle(x, x.wholeDay, !x.shouldNotify, Date.now()))} />
          {r.shouldNotify && (
            <Menu modal={false}>
              <MenuTrigger asChild>
                <button type="button" className="qb-inline-field qb-inline-select qb-inline-rm-select"><span>{jetLabel(r.wholeDay, jet, t)}</span><Icon name="chevron-down" /></button>
              </MenuTrigger>
              <MenuContent className="qb-inline-rm-list" onCloseAutoFocus={e => e.preventDefault()}>
                {jetLags(r.wholeDay, jet).map(([l, v]) => <MenuItem key={v} selected={v === jet} onSelect={() => apply(x => withJet(x, v))}>{t(l)}</MenuItem>)}
              </MenuContent>
            </Menu>
          )}
        </div>
      </div>
    </div>
  );
}

/** 设置时间: a search field over the half-hour slots. Typing opens the list; Enter or leaving the field
 *  takes a typed time ("9:5", "14：30", "3:00 pm"), anything else puts the current one back. */
function TimeSelect({ editor, r, apply }: { editor: InlineProps["editor"]; r: Reminder; apply: (f: (r: Reminder) => Reminder) => void }) {
  const tod = r.expire - dayStart(r.expire);
  const [text, setText] = useState(slotLabel(tod));
  const [list, setList] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => setText(slotLabel(tod)), [tod]);
  const commit = () => {
    const v = parseTime(text);
    if (v !== null && v !== tod) apply(x => atTime(x, v)); else setText(slotLabel(tod));
  };
  // the current slot in the middle of the list when it opens
  useEffect(() => {
    if (!list) return;
    requestAnimationFrame(() => { const el = listRef.current?.querySelector<HTMLElement>("[data-current]"); if (el && listRef.current) listRef.current.scrollTop = el.offsetTop - listRef.current.clientHeight / 2 + el.offsetHeight });
  }, [list]);
  return (
    <Popover open={list} onOpenChange={setList}>
      <PopoverAnchor asChild>
        <label className="qb-inline-field qb-inline-select qb-inline-rm-select" data-open={list || undefined}>
          <input ref={input} value={text} aria-label={tr(editor, "设置时间")}
            onFocus={e => { e.target.select(); setList(true) }} onClick={() => setList(true)}
            onChange={e => { setText(e.target.value); setList(true) }}
            onBlur={commit}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); commit(); setList(false); input.current?.blur() }
              if (e.key === "Escape" && list) { e.stopPropagation(); setText(slotLabel(tod)); setList(false) }
            }} />
          <Icon name="chevron-down" />
        </label>
      </PopoverAnchor>
      <PopoverContent side="bottom" align="start" className="qb-inline-rm-list qb-inline-rm-times" onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}
        onInteractOutside={e => { if (input.current?.contains(e.target as Node)) e.preventDefault() }}>
        <div ref={listRef} className="qb-inline-rm-scroll">
          {timeSlots(tod).map(v => (
            <div key={v} role="option" aria-selected={v === tod} className="qb-row qb-inline-rm-slot" data-current={v === tod || undefined}
              onPointerDown={e => e.preventDefault()}
              onClick={() => { setList(false); apply(x => atTime(x, v)) }}>
              <span className="qb-row-label">{slotLabel(v)}</span>{v === tod && <span className="qb-row-check">✓</span>}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
