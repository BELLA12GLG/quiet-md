// Small stand-ins for @quiet/ui (L4) the editor's overlays need: Icon, a Popover hung on an anchor
// rect (Radix's side / align / sideOffset 4, flipping when it doesn't fit), menu rows and toolbar
// toggles in the desktop's design-system metrics (src/design: popover radius 10 padding 4, rows 32
// radius 8, toolbar 40 / toggles 36×32). Swap for L4's components when they land; the call sites
// keep their props.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ICONS } from "./icons";

export function Icon({ name, size = 16, color, style }: { name: string; size?: number; color?: string; style?: CSSProperties }) {
  return <span aria-hidden className="q-ic" style={{ width: size, height: size, color, ...style }} dangerouslySetInnerHTML={{ __html: ICONS[name] ?? "" }} />;
}

export type Side = "top" | "bottom" | "left" | "right";
export interface Anchor { left: number; top: number; right: number; bottom: number }

/** Place `size` against `anchor` (viewport coordinates) like Radix Popper: side, align, offset 4,
 *  flip to the other side when it doesn't fit, then shift to stay 8 inside the viewport. */
export function place(anchor: Anchor, size: { w: number; h: number }, side: Side = "bottom", align: "start" | "center" | "end" = "start", offset = 4) {
  const vw = window.innerWidth, vh = window.innerHeight, pad = 8;
  const fits = (s: Side) => s === "bottom" ? anchor.bottom + offset + size.h <= vh - pad : s === "top" ? anchor.top - offset - size.h >= pad : s === "right" ? anchor.right + offset + size.w <= vw - pad : anchor.left - offset - size.w >= pad;
  const opp: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };
  if (!fits(side) && fits(opp[side])) side = opp[side];
  let x: number, y: number;
  if (side === "top" || side === "bottom") {
    y = side === "bottom" ? anchor.bottom + offset : anchor.top - offset - size.h;
    x = align === "start" ? anchor.left : align === "end" ? anchor.right - size.w : (anchor.left + anchor.right) / 2 - size.w / 2;
  } else {
    x = side === "right" ? anchor.right + offset : anchor.left - offset - size.w;
    y = align === "start" ? anchor.top : align === "end" ? anchor.bottom - size.h : (anchor.top + anchor.bottom) / 2 - size.h / 2;
  }
  x = Math.max(pad, Math.min(x, vw - pad - size.w));
  y = Math.max(pad, Math.min(y, vh - pad - size.h));
  return { x, y, side };
}

export function Popover({ anchor, side = "bottom", align = "start", offset = 4, onClose, children, width, className, dark, look, style }: {
  anchor: Anchor; side?: Side; align?: "start" | "center" | "end"; offset?: number; onClose?: () => void; children: ReactNode; width?: number; className?: string; dark?: boolean; look?: string; style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const p = place(anchor, { w: el.offsetWidth, h: el.offsetHeight }, side, align, offset);
    setPos(p);
  }, [anchor.left, anchor.top, anchor.right, anchor.bottom, side, align, offset]);
  useLayoutEffect(() => {
    if (!onClose) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose() };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose() } };
    const t = setTimeout(() => window.addEventListener("pointerdown", down, true));
    window.addEventListener("keydown", key, true);
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", down, true); window.removeEventListener("keydown", key, true) };
  }, [onClose]);
  return createPortal(
    <div ref={ref} className={`q-editor-portal q-look-${look ?? "feishu"}${dark ? " q-dark" : ""}`} data-theme={dark ? "dark" : "light"} data-doc-theme={look ?? "feishu"} style={{ position: "fixed", left: pos?.x ?? -9999, top: pos?.y ?? -9999, zIndex: 60 }} onMouseDown={e => { if (!(e.target as HTMLElement).closest("input")) e.preventDefault() }}>
      <div className={`q-pop ${className ?? ""}`} style={{ width, ...style }}>{children}</div>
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
