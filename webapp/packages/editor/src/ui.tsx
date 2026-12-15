// The editor's overlay pieces on @quiet/ui (L4): Icon; a Popover hung on a rectangle (@quiet/ui's
// AnchoredPopover: Base UI's positioner, side / align / sideOffset 4, flipping when it doesn't fit, 8
// from the window and above a phone's keyboard and key bar, its height capped to the room there, the
// keys left in the text); menu rows and toolbar toggles in the desktop's design-system metrics
// (src/design: rows 32 radius 8, toolbar 40 / toggles 36×32).
import { createContext, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { AnchoredPopover } from "@quiet/ui";
import { Check, ChevronRight, label as labelCls, MenuShortcut, MenuText, row, separator } from "@quiet/ui/menu-parts";
import { ICONS } from "./icons";

export function Icon({ name, size = 16, color, style }: { name: string; size?: number; color?: string; style?: CSSProperties }) {
  return <span aria-hidden className="q-ic" style={{ width: size, height: size, color, ...style }} dangerouslySetInnerHTML={{ __html: ICONS[name] ?? "" }} />;
}

export type Side = "top" | "bottom" | "left" | "right";
export interface Anchor { left: number; top: number; right: number; bottom: number }

/** What a floating piece hangs on: a rect (viewport coordinates), or a function read again on every
 *  render (a selection, cells), with the element whose scrolling moves it. */
export type HangOn = Anchor | ((() => Anchor | null) & { context?: Element | null });

/** `r` (taken now) moving with `el`: the page or a pane scrolls, the menu stays on its block. */
export function follow(r: Anchor, el: Element | null | undefined): HangOn {
  if (!el?.isConnected) return r;
  const base = el.getBoundingClientRect();
  const f = () => {
    if (!el.isConnected) return null;
    const now = el.getBoundingClientRect(), dx = now.left - base.left, dy = now.top - base.top;
    return { left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy };
  };
  return Object.assign(f, { context: el });
}

/** `on` as @quiet/ui's AnchoredPopover takes it: the rectangle now, and the element it moves with
 *  (the positioner follows that one's scrolling between renders). */
export function useAnchor(on: HangOn | null): { rect: DOMRect | null; within: Element | null } {
  const a = on == null ? null : typeof on === "function" ? on() : on;
  const key = a ? `${a.left},${a.top},${a.right},${a.bottom}` : "";
  const rect = useMemo(() => (a ? new DOMRect(a.left, a.top, a.right - a.left, a.bottom - a.top) : null), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { rect, within: typeof on === "function" ? on.context ?? null : null };
}

/** The editor's look on a piece drawn outside it (popups go to the body): its theme's variables,
 *  and light or dark for @quiet/ui's tokens. */
export const lookOf = (dark?: boolean, look?: string) => ({
  className: `q-editor-portal q-look-${look ?? "feishu"}${dark ? " q-dark" : ""}`,
  "data-theme": dark ? "dark" : "light", "data-doc-theme": look ?? "feishu",
});

/** A submenu shown in its menu's place, where neither side has room for it beside the menu (a phone):
 *  the Popover a Sub is in gives the way to (null: back). */
export const DrillIn = createContext<((d: { label: string; body: ReactNode } | null) => void) | null>(null);

/** A menu or panel on `anchor`: @quiet/ui's face (surface, edge, radius), the editor's rows inside. */
export function Popover({ anchor, side = "bottom", align = "start", offset = 4, onClose, children, width, className, dark, look, style, onPointerEnter, onPointerLeave }: {
  anchor: HangOn; side?: Side; align?: "start" | "center" | "end"; offset?: number; onClose?: () => void; children: ReactNode; width?: number; className?: string; dark?: boolean; look?: string; style?: CSSProperties;
  onPointerEnter?: () => void; onPointerLeave?: () => void;
}) {
  const { rect, within } = useAnchor(anchor);
  const [drill, setDrill] = useState<{ label: string; body: ReactNode } | null>(null);
  const lk = lookOf(dark, look);
  return (
    <AnchoredPopover open rect={rect} within={within} side={side} align={align} sideOffset={offset} padded={false}
      onOpenChange={o => { if (!o) onClose?.() }} {...lk} className={`${lk.className} q-pop${width == null ? " w-auto" : ""} ${className ?? ""}`}
      style={{ width, ...style }} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <DrillIn.Provider value={setDrill}>
        {drill
          ? <><div role="menuitem" className={`q-mi q-mi-back ${row}`} onMouseDown={e => e.preventDefault()} onClick={() => setDrill(null)}><Icon name="chevron-left" size={16} /><MenuText label={drill.label} /></div><MenuSep />{drill.body}</>
          : children}
      </DrillIn.Provider>
    </AnchoredPopover>
  );
}

export function MenuItem({ icon, iconColor, label, hint, onSelect, selected, on, destructive, disabled, sub, active }: {
  icon?: string; iconColor?: string; label: ReactNode; hint?: ReactNode; onSelect?: () => void; selected?: boolean;
  /** A switch at the row's end (标题行), on or off. */
  on?: boolean;
  destructive?: boolean; disabled?: boolean; sub?: boolean; active?: boolean;
}) {
  return (
    // @quiet/ui's menu row (menu-parts: 32 high, the glyph 8 from the words, lit accent, destructive
    // on destructive-soft, disabled at 50%), the pointer lighting it as Base UI's keys do
    <div role="menuitem" aria-disabled={disabled} className={`q-mi ${row}`} data-variant={destructive ? "destructive" : undefined}
      data-disabled={disabled || undefined} data-popup-open={active || undefined} onMouseDown={e => e.preventDefault()} onClick={() => !disabled && onSelect?.()}>
      {icon && <Icon name={icon} size={16} color={iconColor} />}
      <MenuText label={label} />
      {hint && <MenuShortcut>{hint}</MenuShortcut>}
      {selected && <span className="ml-auto flex"><Check /></span>}
      {on !== undefined && <span className={`q-mi-switch${on ? " q-on" : ""}`} role="switch" aria-checked={on} />}
      {sub && <ChevronRight />}
    </div>
  );
}
export const MenuSep = () => <div role="separator" className={`q-msep ${separator}`} />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <div className={`q-mlabel ${labelCls}`}>{children}</div>;

export function ToolButton({ icon, label, pressed, onClick, width, children, color }: { icon?: string; label: string; pressed?: boolean; onClick: (e: React.MouseEvent) => void; width?: number; children?: ReactNode; color?: string }) {
  return (
    <button type="button" className={`q-tb${pressed ? " q-tb-on" : ""}`} aria-label={label} title={label} aria-pressed={pressed} style={{ width }} onMouseDown={e => e.preventDefault()} onClick={onClick}>
      {icon && <Icon name={icon} size={16} color={color} />}{children}
    </button>
  );
}
export const ToolSep = () => <span className="q-tsep" />;
