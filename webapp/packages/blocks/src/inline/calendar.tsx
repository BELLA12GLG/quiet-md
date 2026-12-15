// Calendar (src/design/calendar.rs, shadcn's react-day-picker look): the month between two outline
// arrows, weekday heads, six weeks of 32px day cells always (the popover keeps its height): the picked
// day on primary, today on accent, other months' days muted. Sunday first unless `mondayFirst`.
import { tr, type BlockHost } from "../host";
import { Button } from "../ui";
import { Icon } from "../ui/icon";
import { daysFromCivil, dayOf, fromDays, weekday } from "./time";

export type Day = [number, number, number];
export const stepMonth = (y: number, m: number, by: number): [number, number] => { const k = y * 12 + m - 1 + by; return [Math.floor(k / 12), ((k % 12) + 12) % 12 + 1] };
const HEADS = ["日", "一", "二", "三", "四", "五", "六"];

export function Calendar({ editor, month, selected, mondayFirst, onMonth, onPick }: { editor: BlockHost; month: [number, number]; selected: Day | null; mondayFirst?: boolean; onMonth: (y: number, m: number) => void; onPick: (d: Day) => void }) {
  const [vy, vm] = month;
  const first = daysFromCivil(vy, vm, 1);
  const lead = mondayFirst ? weekday(first) : (weekday(first) + 1) % 7;
  const start = first - lead;
  const today = dayOf(Date.now());
  const sel = selected ? daysFromCivil(...selected) : null;
  const shift = mondayFirst ? 1 : 0;
  const title = tr(editor, "{y}年{mo}月").replace("{y}", String(vy)).replace("{mo}", String(vm));
  const nav = (by: number) => (e: React.MouseEvent) => { e.stopPropagation(); onMonth(...stepMonth(vy, vm, by)) };
  return (
    <div className="qb-inline-cal">
      <div className="qb-inline-cal-caption">
        <Button variant="outline" size="icon" className="qb-inline-cal-prev" aria-label={tr(editor, "上个月")} onClick={nav(-1)}><Icon name="chevron-left" /></Button>
        <span className="qb-inline-cal-title">{title}</span>
        <Button variant="outline" size="icon" className="qb-inline-cal-next" aria-label={tr(editor, "下个月")} onClick={nav(1)}><Icon name="chevron-right" /></Button>
      </div>
      <div className="qb-inline-cal-grid">
        <div className="qb-inline-cal-row">{HEADS.map((_, i) => <span key={i} className="qb-inline-cal-head">{tr(editor, HEADS[(i + shift) % 7]!)}</span>)}</div>
        {Array.from({ length: 6 }, (_, w) => (
          <div key={w} className="qb-inline-cal-row">
            {Array.from({ length: 7 }, (_, c) => {
              const n = start + w * 7 + c;
              const d = fromDays(n);
              return <button key={c} type="button" className="qb-inline-cal-day" data-on={n === sel || undefined} data-today={n === today || undefined} data-outside={d[0] !== vy || d[1] !== vm || undefined}
                onClick={e => { e.stopPropagation(); onPick(d) }}>{d[2]}</button>;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
