// 日期提醒's arithmetic, src/editor/reminder.rs line for line: unix ms, days in local time (the
// browser's zone, as the desktop's `time::local_offset`). The chip text, status colours, the
// 设置时间 slots and 提醒 choices, and the edits the popover makes.
import type { InlineObject } from "@quiet/core";

export type Reminder = Extract<InlineObject, { t: "reminder" }>;
export const DAY = 86_400_000, HOUR = 3_600_000, MINUTE = 60_000;
const SLOT = 30 * MINUTE;
/** A whole-day reminder is due at 23:59:59 of its day. */
const DAY_END = DAY - 1000;

/** Local day number of `t` (days since 1970-01-01). */
export function dayOf(t: number) { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY) }
/** (y, m 1–12, d) of a day number. */
export function fromDays(n: number): [number, number, number] { const d = new Date(n * DAY); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()] }
export const daysFromCivil = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / DAY);
/** Local midnight of day number `n`. */
export function startOfDay(n: number) { const [y, m, d] = fromDays(n); return new Date(y, m - 1, d).getTime() }
export const dayStart = (t: number) => startOfDay(dayOf(t));
/** Weekday, Monday 0. */
export const weekday = (n: number) => ((n + 3) % 7 + 7) % 7;
const weeks = (t: number) => Math.floor((dayOf(t) + 3) / 7);
const hm = (t: number) => { const tod = t - dayStart(t); return [Math.floor(tod / HOUR), Math.floor(tod % HOUR / MINUTE)] };
const p2 = (n: number) => String(n).padStart(2, "0");

const WEEK = ["一", "二", "三", "四", "五", "六", "日"];
const WEEKDAY = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

/** `time_string`: 今天 / 明天 / 昨天 / 本周X / 下周X, M月D日, Y年M月D日 in another year; " HH:MM" when timed.
 *  `t` translates a Chinese source string (the templates keep `{y}` `{mo}` `{d}` `{w}`). */
export function timeString(expire: number, timed: boolean, now: number, t: (zh: string) => string): string {
  const [ey, em, ed] = fromDays(dayOf(expire));
  const [ny, nm] = fromDays(dayOf(now));
  const e = dayOf(expire), n = dayOf(now);
  const fill = (tpl: string, v: Record<string, string | number>) => t(tpl).replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
  let s: string;
  if (ey !== ny) s = fill("{y}年{mo}月{d}日", { y: ey, mo: em, d: ed });
  else {
    const dw = weeks(expire) - weeks(now);
    if (dw >= 2 || dw <= -1) s = n - e === 1 && dw === -1 && em === nm ? t("昨天") : fill("{mo}月{d}日", { mo: em, d: ed });
    else if (e === n) s = t("今天");
    else if (n - e === 1) s = t("昨天");
    else if (e - n === 1) s = t("明天");
    else {
      const i = weekday(e);
      // Chinese reads 下周一; elsewhere the weekday's own name fills the template
      const zh = t("今天") === "今天";
      const w = zh ? WEEK[i]! : t(WEEKDAY[i]!);
      s = fill(dw >= 1 ? "下周{w}" : "本周{w}", { w });
    }
  }
  if (timed) { const [h, m] = hm(expire); s += ` ${p2(h!)}:${p2(m!)}` }
  return s;
}

export type Status = "expired" | "soon" | "later";
export const status = (expire: number, now: number): Status => now > expire ? "expired" : expire < now + 7 * DAY ? "soon" : "later";

/** The next moment a chip reads or looks different (a day starts, it falls due, or comes within a week). */
export const nextChange = (r: Reminder, now: number) => Math.min(...[r.expire + 1, r.expire - 7 * DAY, dayStart(now) + DAY].filter(x => x > now));

/** The hover card's full date (`InlineReminder::label`): 2026年10月23日，14:00. */
export function label(r: Reminder, sep: string, t: (zh: string) => string) {
  const d = new Date(Math.max(0, r.expire));
  const day = t("{y}年{mo}月{d}日").replace("{y}", String(d.getFullYear())).replace("{mo}", String(d.getMonth() + 1)).replace("{d}", String(d.getDate()));
  return r.wholeDay ? day : `${day}${sep}${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

export const slotLabel = (t: number) => `${p2(Math.floor(t / HOUR))}:${p2(Math.floor(t % HOUR / MINUTE))}`;
/** 00:00, 00:30 … 23:30, an off-grid `set` in its place. */
export function timeSlots(set: number) {
  const v = Array.from({ length: 48 }, (_, i) => i * SLOT);
  if (!v.includes(set)) { const i = v.findIndex(s => s > set); v.splice(i < 0 ? v.length : i, 0, set) }
  return v;
}
/** The slot a reminder made timed starts at: the last one not after now (00:00 from 23:30 on). */
export function currentSlot(now: number) { const k = Math.floor((now - dayStart(now)) / SLOT); return k >= 47 ? 0 : k * SLOT }

/** A typed time ("9:5", "14：30", "3:00 pm") as ms of the day. */
export function parseTime(s: string): number | null {
  s = s.replace(/：/g, ":");
  const pm = s.toLowerCase().includes("pm");
  const t = [...s].filter(c => /[0-9:]/.test(c)).join("");
  const i = t.indexOf(":");
  if (i < 0) return null;
  const [h, m] = [t.slice(0, i), t.slice(i + 1)];
  const ok = (p: string, lead: string) => p.length > 0 && p.length <= 2 && /^\d+$/.test(p) && (p.length === 1 || p[0]! <= lead);
  if (!ok(h, "2") || !ok(m, "5")) return null;
  let hh = Number(h);
  if (hh > 23) return null;
  if (pm && hh < 12) hh += 12;
  return hh * HOUR + Number(m) * MINUTE;
}

/** 提醒 choices of a timed reminder (notify − expire). */
const TIMED: [string, number][] = [["事件发生时", 0], ["提前 5 分钟", -5 * MINUTE], ["提前 15 分钟", -15 * MINUTE], ["提前 30 分钟", -30 * MINUTE], ["提前 1 小时", -HOUR], ["提前 2 小时", -2 * HOUR], ["提前 1 天", -DAY], ["提前 2 天", -2 * DAY], ["提前 1 周", -7 * DAY]];
const NINE = 9 * HOUR - DAY_END;
const WHOLE: [string, number][] = [["当天 (09:00)", NINE], ["提前 1 天 (09:00)", NINE - DAY], ["提前 2 天 (09:00)", NINE - 2 * DAY], ["提前 1 周 (09:00)", NINE - 7 * DAY]];
/** Listed only while chosen (older documents). */
const EVENING: [string, number] = ["当天 (18:00)", 18 * HOUR - DAY_END];
export function jetLags(wholeDay: boolean, cur: number): [string, number][] {
  if (!wholeDay) return TIMED;
  return cur === EVENING[1] ? [EVENING, ...WHOLE] : WHOLE;
}
export function jetLabel(wholeDay: boolean, cur: number, t: (zh: string) => string) {
  const hit = jetLags(wholeDay, cur).find(([, v]) => v === cur);
  return hit ? t(hit[0]) : t("提前 {} 分钟").replace("{}", String(-cur / MINUTE));
}

/** 设置时间 / 提醒 toggled: made timed takes the current slot, made whole-day ends its day, the 提醒 resets. */
export function toggle(r: Reminder, wholeDay: boolean, shouldNotify: boolean, now: number): Reminder {
  let jet = r.notify - r.expire;
  const day = dayStart(r.expire);
  const changedDay = wholeDay !== r.wholeDay;
  const tod = changedDay ? (wholeDay ? DAY_END : currentSlot(now)) : r.expire - day;
  const expire = day + tod;
  if (changedDay || shouldNotify !== r.shouldNotify) jet = jetLags(wholeDay, jet)[0]![1];
  return { ...r, expire, notify: expire + jet, shouldNotify, wholeDay };
}
/** Moved to local day `n`, keeping its time and 提醒. */
export function onDay(r: Reminder, n: number): Reminder { const expire = startOfDay(n) + (r.expire - dayStart(r.expire)); return { ...r, expire, notify: expire + (r.notify - r.expire) } }
export function atTime(r: Reminder, tod: number): Reminder { const expire = dayStart(r.expire) + tod; return { ...r, expire, notify: expire + (r.notify - r.expire) } }
export const withJet = (r: Reminder, jet: number): Reminder => ({ ...r, notify: r.expire + jet });
