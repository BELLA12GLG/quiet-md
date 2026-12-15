// The 日期提醒 arithmetic against src/editor/reminder.rs's own tests (chip text, statuses, times, toggles).
import assert from "node:assert/strict";
import { DAY, HOUR, MINUTE, currentSlot, dayStart, parseTime, status, timeSlots, timeString, toggle, jetLags, type Reminder } from "../src/inline/time.ts";

const t = (y: number, m: number, d: number, h: number, mi: number) => new Date(y, m - 1, d, h, mi).getTime();
const zh = (s: string) => s;
const now = t(2026, 10, 22, 10, 0);
const cases: [number, boolean, string][] = [
  [t(2026, 10, 22, 14, 0), true, "今天 14:00"], [t(2026, 10, 23, 0, 0), false, "明天"], [t(2026, 10, 21, 9, 5), true, "昨天 09:05"],
  [t(2026, 10, 25, 9, 0), false, "本周日"], [t(2026, 10, 20, 9, 0), false, "本周二"], [t(2026, 10, 27, 9, 0), false, "下周二"],
  [t(2026, 11, 3, 9, 0), false, "11月3日"], [t(2026, 10, 12, 9, 0), false, "10月12日"], [t(2027, 1, 3, 9, 0), true, "2027年1月3日 09:00"],
];
for (const [e, timed, want] of cases) assert.equal(timeString(e, timed, now, zh), want);
assert.equal(status(now - 1, now), "expired");
assert.equal(status(now + 6 * DAY, now), "soon");
assert.equal(status(now + 8 * DAY, now), "later");
assert.equal(parseTime("9:5"), 9 * HOUR + 5 * MINUTE);
assert.equal(parseTime("14：30"), 14 * HOUR + 30 * MINUTE);
assert.equal(parseTime("3:00 pm"), 15 * HOUR);
assert.equal(parseTime("24:00"), null);
assert.equal(parseTime("12:60"), null);
assert.equal(parseTime("930"), null);
const v = timeSlots(9 * HOUR + 15 * MINUTE);
assert.equal(v.length, 49);
assert.equal(v[19], 9 * HOUR + 15 * MINUTE);
assert.equal(currentSlot(t(2026, 10, 22, 9, 59)), 9 * HOUR + 30 * MINUTE);
assert.equal(currentSlot(t(2026, 10, 22, 23, 40)), 0);
const n2 = t(2026, 10, 22, 10, 10);
const r: Reminder = { t: "reminder", expire: t(2026, 10, 23, 10, 0), notify: t(2026, 10, 23, 10, 0), shouldNotify: true, wholeDay: false };
const w = toggle(r, true, true, n2);
assert.ok(w.wholeDay);
assert.equal(w.expire, t(2026, 10, 23, 23, 59) + 59_000);
assert.equal(w.notify, t(2026, 10, 23, 9, 0));
assert.equal(w.notify - w.expire, jetLags(true, 0)[0]![1]);
const back = toggle(w, false, true, n2);
assert.equal(back.expire, dayStart(r.expire) + 10 * HOUR);
assert.equal(back.notify, back.expire);
const off = toggle({ ...r, notify: r.expire - HOUR }, false, false, n2);
assert.equal(off.notify, off.expire);
console.log("inline-time: ok");
