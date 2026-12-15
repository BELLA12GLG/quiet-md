// The emoji picker (src/editor/emoji_picker.rs): the search box with 随机 beside it, 最近 and the seven
// categories under titles that stick to the top, the category bar along the bottom; 文档图标's has a
// 表情符号 heading and 移除. The data (@quiet/core/emoji, the desktop's emoji.tsv) is fetched the first
// time a picker opens. On a desktop it hangs below its trigger (else beside it, 20 inside the window);
// a phone gets a sheet up from the bottom edge, as iOS presents one.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnchoredPopover, Button, Drawer, DrawerContent, DrawerTitle, Tip } from "@quiet/ui";
import { CATEGORIES, emojiState, loadEmoji, PER_LINE, type Emoji, type EmojiData } from "@quiet/core/emoji";
import { t } from "../strings";
import { Icon, lookOf } from "../ui";

/** 456 wide, 390 tall (the doc icon's 434: its heading for the top padding); the grid 262 tall. */
const W = 456, H = 390, TABS_H = 54, SCROLL_H = 262;
const TITLE_H = 32.5, RESULTS_TITLE_H = 16, ROW_H = 36, CELL = 36, INSET = 23;
const NAV: [string, string][] = [
  ["最近", "emoji-frequent"], ["表情符号", "emoji-people"], ["动物", "emoji-nature"], ["食物", "emoji-foods"],
  ["活动", "emoji-activity"], ["地点", "emoji-places"], ["物件", "emoji-objects"], ["符号", "emoji-symbols"],
];

interface Section { title: string; emojis: Emoji[]; top: number; titleH: number }
const height = (s: Section) => s.titleH + Math.ceil(s.emojis.length / PER_LINE) * ROW_H;
function sections(d: EmojiData, q: string): Section[] {
  const g: [string, Emoji[], number][] = q
    ? [["", d.search(q), RESULTS_TITLE_H]]
    : [["最近", d.frequent(emojiState()), TITLE_H], ...CATEGORIES.map((c, i) => [c, d.category(i), TITLE_H] as [string, Emoji[], number])];
  let top = 0;
  return g.map(([title, emojis, titleH]) => { const s = { title, emojis, top, titleH }; top += height(s); return s });
}

const phone = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches && innerWidth < 600;

export interface EmojiPickerProps {
  /** Its trigger (the doc icon, a callout's emoji): it hangs below it. */
  anchor: Element;
  /** 文档图标: the 表情符号 heading and 移除. */
  doc?: boolean;
  dark?: boolean; look?: string;
  /** A pick (`record`: from the grid, counted for 最近; 随机 isn't), or null for 移除. */
  onPick(e: Emoji | null, record: boolean): void;
  onClose(): void;
}

export function EmojiPicker(p: EmojiPickerProps) {
  const [data, setData] = useState<EmojiData | null>(null);
  useEffect(() => { let live = true; void loadEmoji().then(d => { if (live) setData(d) }); return () => { live = false } }, []);
  const lk = lookOf(p.dark, p.look);
  const rect = useMemo(() => p.anchor.getBoundingClientRect(), [p.anchor]);
  if (phone()) return (
    <Drawer open onOpenChange={o => { if (!o) p.onClose() }}>
      <DrawerContent {...lk} className={`${lk.className} q-emoji-picker q-emoji-sheet`}>
        <DrawerTitle className="sr-only">{t("表情符号")}</DrawerTitle>
        <Body {...p} data={data} sheet />
      </DrawerContent>
    </Drawer>
  );
  return (
    <AnchoredPopover open rect={rect} within={p.anchor} keepKeys={false} side="bottom" align="start" sideOffset={9} collisionPadding={20} padded={false}
      onOpenChange={o => { if (!o) p.onClose() }} {...lk} className={`${lk.className} q-emoji-picker`} style={{ width: W, height: (p.doc ? H + TABS_H - 10 : H) }}>
      <Body {...p} data={data} />
    </AnchoredPopover>
  );
}

function Body({ data, doc, onPick, onClose, sheet }: EmojiPickerProps & { data: EmojiData | null; sheet?: boolean }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [off, setOff] = useState(0);
  // the box takes the keys from the start, but looks focused only once clicked or typed into
  const [active, setActive] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const query = q.trim();
  const secs = useMemo(() => data ? sections(data, query) : [], [data, query]);
  const searching = !!query;
  const n = searching ? secs[0]?.emojis.length ?? 0 : 0;
  const current = Math.max(0, secs.findLastIndex(s => s.top <= off + 0.5));
  const scrollH = sheet ? Math.max(SCROLL_H, innerHeight * 0.5) : SCROLL_H;
  // a phone's cells share its width (eleven of the desktop's don't fit)
  const cell = sheet ? Math.min(CELL, Math.floor((innerWidth - 16) / PER_LINE - 1)) : CELL;
  const rowX = sheet ? Math.max(4, (innerWidth - PER_LINE * (cell + 1)) / 2) : INSET;
  useLayoutEffect(() => { if (!sheet) field.current?.focus() }, [sheet]);

  const pick = (e: Emoji, record: boolean) => { onPick(e, record); onClose() };
  const to = (top: number) => { if (scroll.current) scroll.current.scrollTop = top; setOff(top) };
  const move = (s: number) => {
    setSel(s);
    // the highlighted row kept in view
    const y = RESULTS_TITLE_H + Math.floor(s / PER_LINE) * ROW_H, el = scroll.current;
    if (el) { if (y < el.scrollTop) el.scrollTop = y; else if (y + ROW_H > el.scrollTop + scrollH) el.scrollTop = y + ROW_H - scrollH }
  };
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const step = (d: number) => { e.preventDefault(); move(Math.max(0, Math.min(n - 1, sel + d))) };
    const f = e.currentTarget, at0 = f.selectionStart === 0 && f.selectionEnd === 0, atEnd = f.selectionStart === f.value.length;
    if (e.key === "ArrowUp" && n) step(-PER_LINE);
    else if (e.key === "ArrowDown" && n) step(PER_LINE);
    else if (e.key === "ArrowLeft" && n && at0) step(-1);
    else if (e.key === "ArrowRight" && n && atEnd) step(1);
    else if (e.key === "Enter") { e.preventDefault(); const x = secs[0]?.emojis[sel]; if (searching && x) pick(x, true) }
  };

  const rows: ReactNode[] = [];
  secs.forEach((s, si) => {
    // the current section's title is drawn stuck to the top instead
    if (searching || si !== current) rows.push(<Title key={`t${si}`} text={s.title} h={s.titleH} top={s.top} />);
    for (let r = 0; r * PER_LINE < s.emojis.length; r++) {
      const y = s.top + s.titleH + r * ROW_H;
      if (y > off + scrollH + ROW_H * 4 || y + ROW_H < off - ROW_H * 4) continue;
      rows.push(
        <div key={`r${si}-${r}`} className="q-emoji-row" style={{ top: y, left: rowX }}>
          {s.emojis.slice(r * PER_LINE, (r + 1) * PER_LINE).map((e, c) => {
            const i = r * PER_LINE + c;
            return <button key={e.id} type="button" className="q-emoji-cell" data-on={(searching && i === sel) || undefined} style={{ width: cell }}
              title={e.name} aria-label={e.name} onPointerEnter={() => { if (searching) setSel(i) }} onClick={() => pick(e, true)}>{e.char}</button>;
          })}
        </div>,
      );
    }
  });
  const contentH = secs.length ? secs[secs.length - 1]!.top + height(secs[secs.length - 1]!) : 0;
  const next = secs[current + 1]?.top ?? Infinity;

  return (
    <div className="q-emoji-body" style={sheet ? { height: scrollH + 128 } : undefined}>
      {doc && <div className="q-emoji-head">
        <span>{t("表情符号")}</span>
        <Button variant="ghost" size="tool" className="q-emoji-remove" onClick={() => { onPick(null, false); onClose() }}>{t("移除")}</Button>
      </div>}
      <div className="q-emoji-search" style={{ paddingTop: doc ? INSET - 10 : INSET, paddingRight: sheet ? INSET : undefined }}>
        <div className="q-emoji-field" data-sheet={sheet || undefined} data-active={active || undefined} onPointerDown={() => setActive(true)}>
          <Icon name="search" size={16} />
          <input ref={field} value={q} placeholder={t("搜索")} aria-label={t("搜索表情")} onKeyDown={key}
            onChange={e => { setActive(true); setQ(e.target.value); setSel(0); to(0) }} />
          {q && <Button variant="ghost" size="icon-xs" className="q-emoji-clear" aria-label={t("清除")} onClick={() => { setQ(""); setSel(0); to(0); field.current?.focus() }}><Icon name="x" size={16} /></Button>}
        </div>
        <Tip label={t("随机")} side="top">
          <Button variant="outline" size="icon" aria-label={t("随机")} disabled={!data} onClick={() => { if (data) pick(data.randomPick(), false) }}><Icon name="shuffle" size={16} /></Button>
        </Tip>
      </div>
      <div className="q-emoji-area" style={{ height: scrollH }}>
        <div ref={scroll} className="q-emoji-scroll" onScroll={e => setOff(e.currentTarget.scrollTop)}>
          <div style={{ position: "relative", height: contentH }}>{rows}</div>
        </div>
        {!searching && secs[current] && <Title text={secs[current]!.title} h={TITLE_H} top={Math.min(0, next - off - TITLE_H)} stuck />}
      </div>
      <div className="q-emoji-nav" style={{ paddingLeft: INSET, paddingRight: INSET }}>
        {NAV.map(([label, ic], i) => (
          <Tip key={label} label={t(label)} side="top">
            <Button variant="ghost" size="icon-tool" selected={!searching && i === current} aria-label={t(label)} className="q-emoji-tab"
              onClick={() => { setQ(""); requestAnimationFrame(() => to(data ? sections(data, "")[i]?.top ?? 0 : 0)) }}><Icon name={ic} size={16} /></Button>
          </Tip>
        ))}
      </div>
    </div>
  );
}

const Title = ({ text, h, top, stuck }: { text: string; h: number; top: number; stuck?: boolean }) =>
  <div className={`q-emoji-title${stuck ? " q-emoji-stuck" : ""}`} style={{ height: h, top }}>{text && t(text)}</div>;
