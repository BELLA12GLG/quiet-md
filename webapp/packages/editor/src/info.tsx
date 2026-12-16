// 文档信息 under the title (src/editor/reading.rs info_row_el, info_menu): 「今天修改」 as Feishu's row,
// 14 / 22 in the caption colour, 12 under the title and 8 over the blocks; a click opens 选择要展示的文档信息
// (创建时间, 修改时间: one stays picked) and 隐藏文档信息. Shown while 设置 › 外观 › 文档信息 is on.
import { useEffect, useRef, useState } from "react";
import type { EditorApi, InfoRow } from "./api";
import { MenuItem, MenuLabel, MenuSep, Popover, follow } from "./ui";
import { t } from "./strings";

/** Which day `secs` falls on, in local time, as the row names it (reading.rs day_of). */
function dayWords(secs: number, what: "创建" | "修改", now = new Date()): string {
  // the fixed words through the reader's table; a date in its order when that isn't Chinese
  const d = new Date(secs * 1000), en = t(`今天${what}`) !== `今天${what}`;
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]!;
  const verb = what === "创建" ? "Created" : "Modified";
  if (diff === 0) return t(`今天${what}`);
  if (diff === 1) return t(`昨天${what}`);
  if (d.getFullYear() === now.getFullYear()) return en ? `${verb} ${M} ${d.getDate()}` : `${d.getMonth() + 1}月${d.getDate()}日${what}`;
  return en ? `${verb} ${M} ${d.getDate()}, ${d.getFullYear()}` : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日${what}`;
}

type Info = { created: number; modified: number; row: InfoRow };

/** The page's row as the library gave it, 今天修改 after a change made here (without asking again),
 *  and a setter that saves what 选择要展示的文档信息 picks. */
export function useDocInfo(api: EditorApi, changed: Set<() => void>): [Info | null, (r: InfoRow) => void] {
  const hooks = api;
  const [info, setInfo] = useState<Info | null>(() => hooks?.docInfo?.() ?? null);
  useEffect(() => setInfo(hooks?.docInfo?.() ?? null), [hooks]);
  useEffect(() => {
    // the row names a day: within it, nothing to redraw (the page isn't drawn again a key)
    const touch = () => setInfo(i => {
      const now = Math.floor(Date.now() / 1000);
      return !i || new Date(i.modified * 1000).toDateString() === new Date(now * 1000).toDateString() ? i : { ...i, modified: now };
    });
    changed.add(touch);
    return () => { changed.delete(touch) };
  }, [changed]);
  return [hooks?.doc?.info ? info : null, (r: InfoRow) => { setInfo(i => i && { ...i, row: r }); hooks?.setInfoRow?.(r) }];
}

export function InfoLine({ api, info, set }: { api: EditorApi; info: Info | null; set: (r: InfoRow) => void }) {
  const hooks = api;
  const [menu, setMenu] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  if (!info || info.row.hidden) return null;
  const row = info.row;
  const parts = [row.created && info.created > 0 && dayWords(info.created, "创建"), row.modified && info.modified > 0 && dayWords(info.modified, "修改")].filter(Boolean) as string[];
  if (!parts.length) return null;
  const canMenu = !api.readOnly && !!hooks.setInfoRow;
  return (
    <div className="q-info" contentEditable={false}>
      <div ref={rowRef} className="q-info-row" data-testid="doc-info-row" data-menu={canMenu || undefined}
        onMouseDown={e => { e.preventDefault(); if (canMenu) setMenu(m => !m) }}>
        {parts.map(p => <span key={p}>{p}</span>)}
      </div>
      {menu && rowRef.current && (
        <Popover anchor={follow(rowRef.current.getBoundingClientRect(), rowRef.current)} onClose={() => setMenu(false)} width={200}>
          <MenuLabel>{t("选择要展示的文档信息")}</MenuLabel>
          <MenuItem label={t("创建时间")} selected={row.created} disabled={row.created && !row.modified} onSelect={() => set({ ...row, created: !row.created })} />
          <MenuItem label={t("修改时间")} selected={row.modified} disabled={row.modified && !row.created} onSelect={() => set({ ...row, modified: !row.modified })} />
          <MenuSep />
          <MenuItem label={t("隐藏文档信息")} onSelect={() => { setMenu(false); set({ ...row, hidden: true }) }} />
        </Popover>
      )}
    </div>
  );
}

/** The header's 展示文档信息 (cover.rs): back with 修改时间 if nothing was picked (reading.rs show_info). */
export const shownAgain = (r: InfoRow): InfoRow => ({ hidden: false, created: r.created, modified: r.modified || !r.created });
