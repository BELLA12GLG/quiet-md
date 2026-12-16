// Menus (src/design/menu.rs): shadcn's DropdownMenu and ContextMenu on Base UI (upstream/base-vega/
// dropdown-menu.tsx, context-menu.tsx; the behaviour theirs: keys, typeahead, focus, hover intent,
// flipping, the open and close animation). A dropdown hangs on its trigger's measured edge (side
// bottom, align start, sideOffset 4, flipping when it doesn't fit) and is the same wherever the
// trigger was clicked; a context menu opens at the pointer. Submenus go beside their menu (side
// right, flipping left), one level only: a menu and its submenu, no deeper (docs: 菜单最多两层).
// Widths are set by hand, never by the content or the trigger: `width="sm" | "md" | "lg"` (224 /
// 256 / 288, `design::menu_w`), so a menu is as wide in every language.
//
// Differences from shadcn's, and why:
// - rows take `icon`, `label`, `description`, `shortcut` (the desktop's MenuItem builder) as well as children;
// - `width` instead of `w-(--anchor-width)` (above); `collisionPadding` is hang.ts's room (8 from the
//   window, above a phone's keyboard) rather than Base UI's 5;
// - a submenu sits 4 off its menu's edge with its first row level with the trigger (`design::beside`):
//   sideOffset 8 (the 4 gap plus the menu's p-1), alignOffset −4; shadcn's touches it (0, −3);
// - a label works outside a group (a heading over rows), where Base UI's GroupLabel needs one;
// - 原位钻入 (ours, `design::beside`): a submenu with room on neither side of its menu (a phone)
//   opens in the menu's place, under a 「‹ 返回」 row, rather than overlapping it.
import * as React from "react";
import { Menu as M } from "@base-ui/react/menu";
import { ContextMenu as CM } from "@base-ui/react/context-menu";
import { cn } from "../lib/utils";
import { useRoom, EDGE } from "./hang";
import ChevronLeftIcon from "../icons/shell/chevron-left";
import { t } from "../i18n";
import { usePortalBox } from "./theme";
import { menuSurface, row, label, separator, MenuShortcut, MenuText, Check, ChevronRight, Dot } from "./menu-parts";

export { MenuShortcut };
export type MenuWidth = "sm" | "md" | "lg" | "auto";
const widths: Record<MenuWidth, string> = { sm: "w-menu-sm", md: "w-menu-md", lg: "w-menu-lg", auto: "" };

/** What a row says: a glyph, the label (or children), a caption under it, a shortcut at the end. */
interface RowBits {
  icon?: React.ReactNode;
  label?: React.ReactNode;
  description?: React.ReactNode;
  shortcut?: React.ReactNode;
  /** `destructive`: red words on `destructive/10` when lit. */
  variant?: "default" | "destructive";
  /** Room for a glyph without one, lining up with rows that have it. */
  inset?: boolean;
}
function bits({ icon, label: l, description, shortcut, inset, children }: RowBits & { children?: React.ReactNode }) {
  return (
    <>
      {icon}
      {inset && !icon && <span className="size-4 shrink-0" />}
      {l !== undefined ? <MenuText label={l} description={description} /> : children}
      {shortcut !== undefined && <MenuShortcut>{shortcut}</MenuShortcut>}
    </>
  );
}
/** Base UI's `label` is the text typeahead matches; ours is what the row shows. */
const typeahead = (l: React.ReactNode) => (typeof l === "string" ? l : undefined);
type Omitted = "label" | "children";

/** A submenu on its trigger row, as shadcn's Base UI DropdownMenuSubContent (`sideOffset` 0,
 *  `alignOffset` -3; the desktop's SUB_GAP −4, SUB_RISE 3): its edge on the row's end, so it laps the
 *  menu by the menu's padding (4), its top 3 above the row's. */
const SUB_OFFSET = 0;
const SUB_ALIGN = -3;
/** How far a submenu laps its menu: the menu's padding (p-1) the trigger row sits in. */
const SUB_LAP = 4;

type PositionerProps = Pick<M.Positioner.Props, "side" | "align" | "sideOffset" | "alignOffset" | "collisionPadding" | "collisionAvoidance" | "anchor" | "positionMethod" | "sticky">;
interface ContentProps extends M.Popup.Props, PositionerProps { width?: MenuWidth }

function Floating({ P, slot, width = "sm", className, side, align, sideOffset, alignOffset, collisionPadding, collisionAvoidance, anchor, positionMethod, sticky, root = false, ...props }: ContentProps & { P: typeof M.Positioner | typeof CM.Positioner; slot: string; root?: boolean }) {
  const room = useRoom();
  // A closed menu gives focus back to its trigger once its exit has played, unless focus has gone on
  // meanwhile (another menu's 「⋯」 tapped right after Esc, a field a row opened): taking it then would
  // close that menu as it opens. Where focus is still the menu's, the caller's finalFocus decides.
  const own = React.useRef<HTMLDivElement>(null);
  const ff = props.finalFocus;
  const back = React.useCallback((how: Parameters<Extract<NonNullable<typeof ff>, (...a: never[]) => unknown>>[0]) => {
    const a = document.activeElement;
    if (a && a !== document.body && !own.current?.contains(a)) return false;
    return typeof ff === "function" ? ff(how) : ff && typeof ff === "object" ? ff.current : ff ?? true;
  }, [ff]);
  return (
    <M.Portal container={usePortalBox()}>
      <P className="isolate z-50 outline-none" side={side} align={align} sideOffset={sideOffset} alignOffset={alignOffset}
        collisionPadding={collisionPadding ?? room} collisionAvoidance={collisionAvoidance} anchor={anchor} positionMethod={positionMethod} sticky={sticky}>
        <M.Popup ref={own} data-slot={slot} data-raised="" className={cn(menuSurface, widths[width], className as string)} {...props} finalFocus={root ? back : ff}>
          <Drill>{props.children as React.ReactNode}</Drill>
        </M.Popup>
      </P>
    </M.Portal>
  );
}

// ---- 原位钻入 (design::beside): beside the menu, else in its place

const SUB_W: Record<MenuWidth, number> = { sm: 224, md: 256, lg: 288, auto: 224 };
interface Drilled { label: React.ReactNode; rows: React.ReactNode }
interface DrillApi { fits(w: MenuWidth): boolean; open(d: Drilled): void }
const DrillCtx = React.createContext<DrillApi | null>(null);

/** A popup's rows, or the submenu opened in its place with a 「‹ 返回」 row over it. Where it stands is
 *  read once Base UI has placed it (the next frame); the drilled rows go when the menu closes. */
function Drill({ children }: { children: React.ReactNode }) {
  const at = React.useRef<HTMLSpanElement>(null);
  const [rect, setRect] = React.useState<DOMRect | null>(null);
  const [stack, setStack] = React.useState<Drilled[]>([]);
  React.useLayoutEffect(() => {
    const f = requestAnimationFrame(() => { const pop = at.current?.parentElement; if (pop) setRect(pop.getBoundingClientRect()); });
    return () => cancelAnimationFrame(f);
  }, []);
  const api = React.useMemo<DrillApi>(() => ({
    // beside on the right, else on the left, lapping the menu by SUB_LAP and EDGE from the window
    fits: (w) => !rect || rect.right - SUB_LAP + SUB_W[w] + EDGE <= innerWidth || rect.left + SUB_LAP - SUB_W[w] - EDGE >= 0,
    open: (d) => setStack((s) => [...s, d]),
  }), [rect]);
  const top = stack[stack.length - 1];
  return (
    <DrillCtx.Provider value={api}>
      <span ref={at} hidden />
      {top ? <>
        <M.Item data-slot="menu-back" data-testid="menu-back" closeOnClick={false} label={t("返回", "Back")} className={row} onClick={() => setStack((s) => s.slice(0, -1))}>
          <ChevronLeftIcon className="size-4" /><span className="min-w-0 flex-1 truncate">{t("返回", "Back")}</span>
          <span className="max-w-[50%] truncate text-muted-foreground">{top.label}</span>
        </M.Item>
        <div role="separator" className={separator} />
        {top.rows}
      </> : children}
    </DrillCtx.Provider>
  );
}

// ---- the rows both menus share

const InGroup = React.createContext(false);
export function MenuGroup(props: M.Group.Props) {
  return <InGroup.Provider value><M.Group data-slot="menu-group" {...props} /></InGroup.Provider>;
}
export function MenuRadioGroup(props: M.RadioGroup.Props) {
  return <InGroup.Provider value><M.RadioGroup data-slot="menu-radio-group" {...props} /></InGroup.Provider>;
}
export function MenuItem({ className, variant = "default", inset, icon, label: l, description, shortcut, children, ...props }: Omit<M.Item.Props, Omitted> & RowBits & { children?: React.ReactNode }) {
  return <M.Item data-slot="menu-item" data-variant={variant} data-inset={inset || undefined} label={typeahead(l)} className={cn(row, className as string)} {...props}>{bits({ icon, label: l, description, shortcut, inset, children })}</M.Item>;
}
/** A row with a tick at its end when on (the desktop's `checked`; shadcn's tick sits absolute in pr-8). */
export function MenuCheckboxItem({ className, icon, label: l, description, shortcut, inset, children, ...props }: Omit<M.CheckboxItem.Props, Omitted> & RowBits & { children?: React.ReactNode }) {
  return (
    <M.CheckboxItem data-slot="menu-checkbox-item" data-inset={inset || undefined} label={typeahead(l)} className={cn(row, "pr-2", className as string)} {...props}>
      {bits({ icon, label: l, description, shortcut, inset, children })}
      <span className="ml-auto flex size-4 shrink-0 items-center justify-center"><M.CheckboxItemIndicator><Check /></M.CheckboxItemIndicator></span>
    </M.CheckboxItem>
  );
}
/** shadcn's radio row has a tick; a context menu's (the desktop's) a dot: `mark`. */
export function MenuRadioItem({ className, icon, label: l, description, inset, children, mark = "check", ...props }: Omit<M.RadioItem.Props, Omitted> & RowBits & { children?: React.ReactNode; mark?: "check" | "dot" }) {
  return (
    <M.RadioItem data-slot="menu-radio-item" data-inset={inset || undefined} label={typeahead(l)} className={cn(row, className as string)} {...props}>
      {bits({ icon, label: l, description, inset, children })}
      <span className="ml-auto flex size-4 shrink-0 items-center justify-center"><M.RadioItemIndicator>{mark === "dot" ? <Dot /> : <Check />}</M.RadioItemIndicator></span>
    </M.RadioItem>
  );
}
export function MenuLabel({ className, inset, ...props }: React.ComponentProps<"div"> & { inset?: boolean }) {
  const grouped = React.useContext(InGroup);
  const cls = cn(label, className);
  return grouped ? <M.GroupLabel data-slot="menu-label" data-inset={inset || undefined} className={cls} {...props} /> : <div role="presentation" data-slot="menu-label" data-inset={inset || undefined} className={cls} {...props} />;
}
export function MenuSeparator({ className, ...props }: React.ComponentProps<typeof M.Separator>) {
  return <M.Separator data-slot="menu-separator" className={cn(separator, className as string)} {...props} />;
}
/** A submenu: beside its menu, or (no room on either side) a row that opens it in the menu's place. */
export function MenuSub({ children, ...props }: M.SubmenuRoot.Props) {
  const d = React.useContext(DrillCtx);
  const parts = React.Children.toArray(children) as React.ReactElement<Record<string, unknown>>[];
  const trig = parts.find((x) => x.type === MenuSubTrigger);
  const content = parts.find((x) => x.type === MenuSubContent);
  if (d && trig && content && !d.fits((content.props.width as MenuWidth | undefined) ?? "sm")) {
    const { className, inset, icon, label: l, description, children: tc, disabled, ...rest } = trig.props as RowBits & { className?: string; inset?: boolean; children?: React.ReactNode; disabled?: boolean };
    return (
      <M.Item data-slot="menu-sub-trigger" data-drill="" data-inset={inset || undefined} label={typeahead(l)} disabled={disabled} closeOnClick={false}
        className={cn(row, className)} {...rest} onClick={() => d.open({ label: l ?? tc, rows: content.props.children as React.ReactNode })}>
        {bits({ icon, label: l, description, inset, children: tc })}
        <ChevronRight />
      </M.Item>
    );
  }
  return <M.SubmenuRoot data-slot="menu-sub" {...props}>{children}</M.SubmenuRoot>;
}
export function MenuSubTrigger({ className, inset, icon, label: l, description, children, ...props }: Omit<M.SubmenuTrigger.Props, Omitted> & RowBits & { children?: React.ReactNode }) {
  return (
    <M.SubmenuTrigger data-slot="menu-sub-trigger" data-inset={inset || undefined} label={typeahead(l)} className={cn(row, className as string)} {...props}>
      {bits({ icon, label: l, description, inset, children })}
      <ChevronRight />
    </M.SubmenuTrigger>
  );
}
export function MenuSubContent({ side = "inline-end", align = "start", sideOffset = SUB_OFFSET, alignOffset = SUB_ALIGN, ...props }: ContentProps) {
  return <Floating P={M.Positioner} slot="menu-sub-content" side={side} align={align} sideOffset={sideOffset} alignOffset={alignOffset} {...props} />;
}

// ---- DropdownMenu

export const DropdownMenu = (props: M.Root.Props) => <M.Root data-slot="dropdown-menu" {...props} />;
export const DropdownMenuPortal = M.Portal;
/** The trigger: a menu's trigger never sinks when pressed (`aria-haspopup`), so the menu opens where it rests. */
export const DropdownMenuTrigger = (props: M.Trigger.Props) => <M.Trigger data-slot="dropdown-menu-trigger" {...props} />;
export function DropdownMenuContent({ side = "bottom", align = "start", sideOffset = 4, alignOffset = 0, ...props }: ContentProps) {
  return <Floating P={M.Positioner} slot="dropdown-menu-content" root side={side} align={align} sideOffset={sideOffset} alignOffset={alignOffset} {...props} />;
}
export const DropdownMenuGroup = MenuGroup;
export const DropdownMenuRadioGroup = MenuRadioGroup;
export const DropdownMenuItem = MenuItem;
export const DropdownMenuCheckboxItem = MenuCheckboxItem;
export const DropdownMenuRadioItem = MenuRadioItem;
export const DropdownMenuLabel = MenuLabel;
export const DropdownMenuSeparator = MenuSeparator;
export const DropdownMenuSub = MenuSub;
export const DropdownMenuSubTrigger = MenuSubTrigger;
export const DropdownMenuSubContent = MenuSubContent;

// ---- ContextMenu: at the pointer

export const ContextMenu = (props: CM.Root.Props) => <CM.Root data-slot="context-menu" {...props} />;
/** The area that opens it (a div unless `render` gives the element: `render={<button …/>}`). */
export const ContextMenuTrigger = (props: CM.Trigger.Props) => <CM.Trigger data-slot="context-menu-trigger" {...props} />;
export function ContextMenuContent({ side = "right", align = "start", sideOffset = 0, alignOffset = 0, ...props }: ContentProps) {
  return <Floating P={CM.Positioner} slot="context-menu-content" root side={side} align={align} sideOffset={sideOffset} alignOffset={alignOffset} {...props} />;
}
export const ContextMenuGroup = MenuGroup;
export const ContextMenuRadioGroup = MenuRadioGroup;
export const ContextMenuItem = MenuItem;
export const ContextMenuCheckboxItem = MenuCheckboxItem;
export const ContextMenuRadioItem = (props: React.ComponentProps<typeof MenuRadioItem>) => <MenuRadioItem mark="dot" {...props} />;
export const ContextMenuLabel = MenuLabel;
export const ContextMenuSeparator = MenuSeparator;
export const ContextMenuSub = MenuSub;
export const ContextMenuSubTrigger = MenuSubTrigger;
export const ContextMenuSubContent = MenuSubContent;
