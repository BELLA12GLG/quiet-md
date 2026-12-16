# @quiet/ui

The web stack's design system: the desktop's `crate::design` (shadcn/ui with Nova's colours and Vega's geometry, popovers and cards edged the affectUI way) rebuilt on React, Base UI and Tailwind v4: the components are shadcn/ui's Base UI versions (style `base-vega`), their behaviour untouched, their looks moved onto the desktop's tokens. Colours, radii, shadows, sizes and the document palette come from the Rust code, never copied by hand.

## Use

```css
/* the app's stylesheet */
@import "tailwindcss";
@import "@quiet/ui/styles.css";
@source "../node_modules/@quiet/ui/src";
```

```tsx
import { Button, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, Toaster, toast, TooltipProvider } from "@quiet/ui";
import { PlusIcon } from "@quiet/ui/icons";
import { t, setLang } from "@quiet/ui/i18n";
```

- Light or dark: `setLook("light" | "dark" | "system")` (sets `data-theme` on `<html>`); with none set the system's setting wins. `setDensity(true)` switches to the touch sizes.
- Popups hang on their trigger (side bottom, align start, sideOffset 4, flipping when they don't fit), 8 from the window and above a phone's keyboard (`hang.ts`); only `ContextMenu` follows the pointer. Menus go two levels deep at most. `AnchoredPopover` hangs one on a rectangle (a selection, the caret) and leaves the keys where they are; it goes off screen with its anchor (a format bar whose selection scrolled away), and one that must stay in the window (a table's corner cell below the fold) passes `sticky` and `collisionAvoidance={{ side: "flip", align: "shift" }}`.
- Another element for a part: `render` (Base UI's; Radix's `asChild` is gone): `<DropdownMenuTrigger render={<Button variant="ghost" />}>…</DropdownMenuTrigger>`, `<Button nativeButton={false} render={<a href="…" />}>`.
- Popups inside a `LookScope` open inside it (`usePortalBox`), so a menu in the gallery's dark half is dark, and a submenu takes its menu's look.
- States are props: `selected`, `disabled`, `variant="destructive"`; don't restyle hover.
- Copy: `t("中文原文")` gives the text in the current language; `t("已删除 {} 篇", [n])` fills placeholders the way `localized_format!` does; plurals are `{n|one:# day|other:# days}`. `setLang("ja")` loads that language's table.

## Generated files (commit them)

| File | From | Remake with |
| --- | --- | --- |
| `src/tokens.css`, `src/tokens.ts` | `src/design`, `src/theme.rs`, `src/themes.rs`, `editor_theme`, the DocxXML palette | `tools/web-tokens/run.sh` (a test in the desktop crate; `web_tokens_are_current` fails when they are stale) |
| `src/icons/**` | `assets/icons` (Nucleo UI Outline 18 and project artwork) | `npm run icons` |
| `src/i18n/locales/*.json` | `src/l10n/*.rs` and the `tr(…)` calls in `src/` | `npm run l10n` |

## Gallery

`npm run gallery` (port 5190): every component live, light, dark or both side by side (`?look=pair`), one page or all (`?all=1`), touch sizes (`?density=touch`), any language (`?lang=ja`). `npm run shots <dir>` takes the gallery's screenshots headless (desktop 1440×900 and phone 390×844, light and dark, menus and dialogs open). `tools/web-tokens/desktop_gallery.py` shoots the desktop's 组件库 offscreen and `tools/web-tokens/compare.py` sets the two side by side.

## Built on shadcn's Base UI components (对照表)

`upstream/base-vega/` holds shadcn's own files as `npx shadcn@4.24.1 add` wrote them for `base-vega` (Base UI 1.9.0, `components.json` here), not compiled: the reference each file in `src/components/` is read against. Behaviour — keys, focus, typeahead, dismissal, collision flipping, animation, ARIA — is theirs; what we change is colours, sizes and the desktop's hard rules, each change commented in the file. Refresh: `npx shadcn@latest init -t vite -b base -p vega` in an empty folder, `add` the same names, copy `src/components/ui/*.tsx` to `upstream/base-vega/`, read the diff.

| Ours (`src/components/`) | shadcn Base UI (`upstream/base-vega/`) | What we changed | Why |
| --- | --- | --- | --- |
| `button.tsx` Button | button.tsx (Base UI Button) | colours on our tokens (`primary-hover`, `ghost-hover`, `ghost-on`) for `/80`, `/50` mixes; regular weight; sizes `tool` 28 and `icon-tool`; `selected` | Nova's colours from the desktop's tokens; the desktop has no medium weight; toolbars' 28 buttons (`design::button`) |
| `menu.tsx` DropdownMenu, ContextMenu, submenus | dropdown-menu.tsx, context-menu.tsx (Base UI Menu, ContextMenu) | a submenu with no room on either side opens in its menu's place under 「‹ 返回」 (ours); `width` sm/md/lg 224/256/288 for `w-(--anchor-width)`; rows take `icon`/`label`/`description`/`shortcut`; submenu sideOffset 8, alignOffset −4 (shadcn 0, −3); collision padding 8 and above the keyboard; labels outside a group; one set of row parts for both menus | `design::menu_w` (menus as wide in every language); the desktop's MenuItem builder; `design::beside` (4 off the menu's edge, first rows level); `design::hang` EDGE |
| `menu-parts.tsx` surface, rows | the classes inside dropdown-menu.tsx | `shadow-popover` for `shadow-md ring-1 ring-foreground/10`; rows `min-h-8 leading-5`; labels 28 high, regular; separators 0.5px, 12 in from the edges | affectUI's edge (one 0.5pt ring and a soft drop, 阴影层级); `design::menu_row`, `menu_label`, `menu_sep` |
| `popover.tsx` Popover, PopoverAnchor, AnchoredPopover | popover.tsx (Base UI Popover) | align `start` (shadcn `center`); `padded`; at most `100vw − 16` wide; `PopoverAnchor` (an element other than the trigger, through the Positioner's `anchor`); `AnchoredPopover` and `follow` (ours: on a rectangle, moving with its block, keys left in place) | `design::hang` hangs from the start edge; the editor's format bar, slash menu and link card |
| `hang.ts` (ours) | — | the room a popup has: 8 from the visual viewport, above `[data-keybar]`; `--q-avail-h`; `keepFocus` | the editor's rules for phones (keyboard and its bar), shared by every popup |
| `tooltip.tsx` Tooltip, Tip | tooltip.tsx (Base UI Tooltip) | sideOffset 10 (shadcn 4); `whitespace-pre-line`, no `max-w-xs` | the desktop's bubble stands 10 off with the arrow 5 into the gap (`ui.rs` TIP_GAP, TIP_ARROW); its bubbles don't wrap |
| `dialog.tsx` Dialog, AlertDialog | dialog.tsx, alert-dialog.tsx | `bg-overlay`; `shadow-dialog` for the ring; centred in `dvh` and scrolling; `closable` = `showCloseButton`; regular-weight titles | the desktop's dimming and dialog edge; a phone's keyboard mustn't hide the buttons |
| `drawer.tsx` Drawer | drawer.tsx (Base UI Drawer) | `bg-overlay`; 0.5px edge; regular-weight title | as above; the hairline everywhere is 0.5px |
| `action-sheet.tsx` ActionSheet | built on drawer.tsx (no shadcn original; iOS action sheet, trash.rs `action_sheet`) | see-through popup, cards 8 in from the edges, `alertdialog` role, no handle | a phone's destructive confirm: the question over the red action, 取消 in a card of its own |
| `command.tsx` Command | command.tsx (cmdk) | rows are the menus' (`commandRow`); the input 40 high on a 0.5px rule, no InputGroup | one row look for menus and pickers (`design::menu_row`) |
| `select.tsx` Select | select.tsx (Base UI Select) | the list hangs under the trigger (`alignItemWithTrigger` off, shadcn on); `Select` reads its items' words for `SelectValue`; menu rows and face | the desktop's select is a dropdown (`Field::select`); Radix showed the row's words without an `items` list |
| `toggle.tsx` Toggle, ToggleGroup, Tabs, Segmented | toggle.tsx, toggle-group.tsx, tabs.tsx | `toggle-hover` / `ghost-on` fills; default size `sm`; `field` face for the picked segment in the dark; Segmented picks as the arrows move | the desktop's toolbar toggles and segmented control (`design::Segmented`) |
| `control.tsx` Checkbox, RadioGroup, Switch, Slider, Swatch | checkbox.tsx, radio-group.tsx, switch.tsx, slider.tsx | `field` fill; the desktop's tick; `checked="indeterminate"`; `switch-off`; the thumb on `background`; Swatch is ours | the desktop's controls (`design::control`) |
| `field.tsx` Input, Textarea, Label, Field | input.tsx, textarea.tsx, label.tsx, field.tsx | one `fieldBox` for all fields (`field` fill, `placeholder`, `selection` tokens); a smaller Field (label, description, error, group) | `design::field` |
| `scroll-area.tsx` ScrollArea | scroll-area.tsx (Base UI ScrollArea) | the bars show under the pointer or while scrolling and fade 600ms after; both bars | the desktop's overlay scrollbars (`design::scroll`) |
| `toolbar.tsx` Toolbar, ButtonGroup | — (Base UI Toolbar; shadcn's button-group.tsx) | the bar's face; scrolls sideways within `100vw − 16` | `design::toolbar`; the format bar on a phone |
| `card.tsx` Card, Item, Separator | card.tsx, separator.tsx (Base UI Separator) | `shadow-frame` for the ring; Item is ours | affectUI's frame edge (`design::card`) |
| `status.tsx` Progress, Avatar, Spinner, Notice | progress.tsx, avatar.tsx (Base UI) | Progress takes 0–1 and a second run (`then`); Avatar tints by name | the desktop's storage bar and avatars (`design::status`) |
| `calendar.tsx`, `badge.tsx`, `toast.tsx` | calendar.tsx (react-day-picker), badge.tsx, sonner.tsx | the desktop's sizes and chip colours | `design::calendar`, `chip`, `toast` |

### From Radix to Base UI: what behaves differently (checked)

| What | Radix (before) | Base UI (now) | Done |
| --- | --- | --- | --- |
| Another element for a part | `asChild` | `render={<El />}`; a non-button needs `nativeButton={false}` | every caller in the shell, the table and backend-web moved over |
| A menu row picked | `onSelect(e)`, `e.preventDefault()` keeps the menu open | `onClick`; `closeOnClick={false}` keeps it open; `onSelect` is the DOM's text-selection event and never fires | every menu row moved to `onClick`; the shell's `keep` rows and the table's 自动换行 use `closeOnClick={false}` |
| A checkbox row picked | closes the menu | stays open unless `closeOnClick` | the table's 统计 rows set `closeOnClick`; the folder page's 列 rows stay open on purpose (desktop) |
| Focus on open / close | `onOpenAutoFocus` / `onCloseAutoFocus` with `preventDefault` | `initialFocus` / `finalFocus` on the popup (`false`: don't move it) | table menus and panels use `finalFocus={false}` |
| Open state in CSS | `data-[state=open]` | `data-popup-open` on the trigger, `data-open` / `data-closed` on the popup, `data-checked`, `data-pressed`, `data-active` | the shell's classes moved over |
| A context menu that can't open | `disabled` on the trigger | `disabled` on the root | the table's read-only rows |
| An alert's action | `AlertDialogAction` closes the dialog | a plain button; the caller closes it | the one caller closes it itself |
| A select's shown value | the picked row's text | the raw value unless `items` | `Select` collects its rows' words |
| Toggle groups | `type="single" \| "multiple"`, a string value for single | `multiple`, always an array | the gallery |
| Labels in menus | anywhere | `GroupLabel` only in a group | `MenuLabel` falls back to a plain heading outside a group |
| Popups in a LookScope | portalled to `<body>`, the page's look | the same, unless `container` | `usePortalBox`: inside the scope, its look |
