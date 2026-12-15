# @quiet/ui

The web stack's design system: the desktop's `crate::design` (shadcn/ui with Nova's colours and Vega's geometry, popovers and cards edged the affectUI way) rebuilt on React, Radix and Tailwind v4. Colours, radii, shadows, sizes and the document palette come from the Rust code, never copied by hand.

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
- Popups hang on their trigger (side bottom, align start, sideOffset 4, flipping when they don't fit); only `ContextMenu` follows the pointer. Menus go two levels deep at most.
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
