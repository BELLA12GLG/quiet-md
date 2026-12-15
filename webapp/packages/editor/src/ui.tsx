// Small stand-ins for @quiet/ui (L4) the editor's overlays need: Icon, a Popover hung on an anchor
// rect by floating-ui (Radix's side / align / sideOffset 4, flip, shift 8: useHang), menu rows and toolbar
// toggles in the desktop's design-system metrics (src/design: popover radius 10 padding 4, rows 32
// radius 8, toolbar 40 / toggles 36×32). Swap for L4's components when they land; the call sites
// keep their props.
import { createContext, useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { autoUpdate, flip, offset as gap, shift, size, useFloating, type VirtualElement } from "@floating-ui/react-dom";
import { createPortal } from "react-dom";
import { ICONS } from "./icons";

export function Icon({ name, size = 16, color, style }: { name: string; size?: number; color?: string; style?: CSSProperties }) {
  return <span aria-hidden className="q-ic" style={{ width: size, height: size, color, ...style }} dangerouslySetInnerHTML={{ __html: ICONS[name] ?? "" }} />;
}

export type Side = "top" | "bottom" | "left" | "right";
export interface Anchor { left: number; top: number; right: number; bottom: number }

/** A placement: a side, and along it the start / end (left / top) or the middle. */
export type Placement = Side | `${Side}-start` | `${Side}-end`;
/** What a floating piece hangs on: a rect (viewport coordinates), or a function read again on every
 *  scroll and resize (a selection, cells), with the element whose scrolling moves it. */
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

/** The window less what covers its bottom on a phone (the key bar, the keyboard): `pad` inside that. */
export function room(pad: number) {
  const vv = typeof visualViewport !== "undefined" ? visualViewport : null;
  const bar = document.querySelector("[data-keybar]")?.getBoundingClientRect().top ?? innerHeight;
  const bottom = Math.min(bar, vv ? vv.offsetTop + vv.height : innerHeight);
  return { top: pad + (vv?.offsetTop ?? 0), left: pad, right: pad, bottom: pad + Math.max(0, innerHeight - bottom) };
}

/** design::hang through floating-ui: `offset` off the anchor's side, flipped to the other side when
 *  it doesn't fit (or to `fallback`), kept `pad` inside the window, its height capped to the room
 *  there (`--q-avail-h`; the piece scrolls the rest). Never on the pointer, never over its anchor. */
export function useHang(on: HangOn | null, { placement = "bottom-start", offset = 4, fallback, pad = 8, context }: {
  placement?: Placement; offset?: number; fallback?: Placement[]; pad?: number; context?: Element | null;
} = {}) {
  const cur = useRef(on); cur.current = on;
  const last = useRef<Anchor>({ left: 0, top: 0, right: 0, bottom: 0 });
  const key = on == null ? "" : typeof on === "function" ? on : `${on.left},${on.top},${on.right},${on.bottom}`;
  const reference: VirtualElement | null = useMemo(() => on == null ? null : {
    getBoundingClientRect() {
      const a = cur.current, r = (typeof a === "function" ? a() : a) ?? last.current;
      last.current = r;
      return DOMRect.fromRect({ x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top });
    },
    contextElement: context ?? (typeof on === "function" ? on.context : null) ?? undefined,
  }, [key, context]); // eslint-disable-line react-hooks/exhaustive-deps
  const f = useFloating({
    strategy: "fixed", placement,
    elements: { reference },
    middleware: [
      gap(offset),
      flip(() => ({ padding: room(pad), fallbackPlacements: fallback })),
      shift(() => ({ padding: room(pad), crossAxis: true })),
      size(() => ({ padding: room(pad), apply({ availableHeight, elements }) { elements.floating.style.setProperty("--q-avail-h", `${Math.max(0, Math.floor(availableHeight))}px`) } })),
    ],
    whileElementsMounted: autoUpdate,
  });
  // unseen until placed, but not visibility: hidden, which would keep a field's autoFocus from taking
  return { ref: f.refs.setFloating, style: { ...f.floatingStyles, opacity: f.isPositioned ? undefined : 0 } as CSSProperties, placement: f.placement, update: f.update };
}

/** A submenu shown in its menu's place, where neither side has room for it beside the menu (a phone):
 *  the Popover a Sub is in gives the way to (null: back). */
export const DrillIn = createContext<((d: { label: string; body: ReactNode } | null) => void) | null>(null);

export function Popover({ anchor, side = "bottom", align = "start", offset = 4, fallback, onClose, children, width, className, dark, look, style, onPointerEnter, onPointerLeave }: {
  anchor: HangOn; side?: Side; align?: "start" | "center" | "end"; offset?: number; fallback?: Placement[]; onClose?: () => void; children: ReactNode; width?: number; className?: string; dark?: boolean; look?: string; style?: CSSProperties;
  onPointerEnter?: () => void; onPointerLeave?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const hang = useHang(anchor, { placement: align === "center" ? side : `${side}-${align}`, offset, fallback });
  useLayoutEffect(() => {
    if (!onClose) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest?.(".q-sub-pop")) onClose() };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose() } };
    const t = setTimeout(() => window.addEventListener("pointerdown", down, true));
    window.addEventListener("keydown", key, true);
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", down, true); window.removeEventListener("keydown", key, true) };
  }, [onClose]);
  const setRef = useCallback((el: HTMLDivElement | null) => { ref.current = el; hang.ref(el) }, [hang.ref]); // eslint-disable-line react-hooks/exhaustive-deps
  const [drill, setDrill] = useState<{ label: string; body: ReactNode } | null>(null);
  return createPortal(
    <div ref={setRef} className={`q-editor-portal q-look-${look ?? "feishu"}${dark ? " q-dark" : ""}`} data-theme={dark ? "dark" : "light"} data-doc-theme={look ?? "feishu"} data-side={hang.placement} style={{ ...hang.style, zIndex: 60 }} onMouseDown={e => { if (!(e.target as HTMLElement).closest("input")) e.preventDefault() }} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <div className={`q-pop ${className ?? ""}`} style={{ width, ...style }}>
        <DrillIn.Provider value={setDrill}>
          {drill
            ? <><div role="menuitem" className="q-mi q-mi-back" onMouseDown={e => e.preventDefault()} onClick={() => setDrill(null)}><Icon name="chevron-left" size={16} /><span className="q-mi-label">{drill.label}</span></div><div className="q-msep" />{drill.body}</>
            : children}
        </DrillIn.Provider>
      </div>
    </div>,
    document.body,
  );
}

export function MenuItem({ icon, iconColor, label, hint, onSelect, selected, on, destructive, disabled, sub, active }: {
  icon?: string; iconColor?: string; label: ReactNode; hint?: ReactNode; onSelect?: () => void; selected?: boolean;
  /** A switch at the row's end (标题行), on or off. */
  on?: boolean;
  destructive?: boolean; disabled?: boolean; sub?: boolean; active?: boolean;
}) {
  return (
    <div role="menuitem" aria-disabled={disabled} className={`q-mi${destructive ? " q-mi-danger" : ""}${disabled ? " q-mi-off" : ""}${active ? " q-mi-active" : ""}`} onMouseDown={e => e.preventDefault()} onClick={() => !disabled && onSelect?.()}>
      {icon && <Icon name={icon} size={16} color={iconColor} />}
      <span className="q-mi-label">{label}</span>
      {hint && <span className="q-mi-hint">{hint}</span>}
      {selected && <Icon name="check" size={16} />}
      {on !== undefined && <span className={`q-mi-switch${on ? " q-on" : ""}`} role="switch" aria-checked={on} />}
      {sub && <Icon name="chevron-right" size={16} style={{ opacity: 0.6 }} />}
    </div>
  );
}
export const MenuSep = () => <div className="q-msep" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <div className="q-mlabel">{children}</div>;

export function ToolButton({ icon, label, pressed, onClick, width, children, color }: { icon?: string; label: string; pressed?: boolean; onClick: (e: React.MouseEvent) => void; width?: number; children?: ReactNode; color?: string }) {
  return (
    <button type="button" className={`q-tb${pressed ? " q-tb-on" : ""}`} aria-label={label} title={label} aria-pressed={pressed} style={{ width }} onMouseDown={e => e.preventDefault()} onClick={onClick}>
      {icon && <Icon name={icon} size={16} color={color} />}{children}
    </button>
  );
}
export const ToolSep = () => <span className="q-tsep" />;
