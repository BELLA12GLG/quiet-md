//! The web stack's design tokens (docs/design/web-stack.md, L4): every colour, radius, size and
//! shadow the web UI (webapp/packages/ui) draws with, read from the desktop's own `Theme`,
//! `crate::design` and the document themes (`themes::PROPS` and the bundled themes, feishu the default), light and dark, and
//! written to webapp/packages/ui/src/tokens.{css,ts}. Nothing is copied by hand: change a token
//! here in Rust and regenerate (tools/web-tokens/run.sh, `cargo test web_tokens -- --ignored`);
//! `web_tokens_are_current` fails while the committed files lag behind.
//! Included into the root crate as a test module (src/main.rs), so it calls the real functions.

use crate::design::{self, chip, color, menu_w, radius, shadow, Geo, G, R, T};
use crate::theme::{self, with_dark};
use gpui::{BoxShadow, Hsla, Rgba};
use std::fmt::Write as _;

fn css(c: Hsla) -> String {
    let Rgba { r, g, b, a } = Rgba::from(c);
    let (r, g, b) = ((r * 255.).round() as u8, (g * 255.).round() as u8, (b * 255.).round() as u8);
    if a >= 0.9995 { format!("#{r:02x}{g:02x}{b:02x}") } else { format!("rgb({r} {g} {b} / {})", num(a * 100.) + "%") }
}
fn num(v: f32) -> String { let s = format!("{:.3}", v); s.trim_end_matches('0').trim_end_matches('.').to_string() }
fn len(v: f32) -> String { if v == 0. { "0".into() } else { format!("{}px", num(v)) } }
// No shadow is Tailwind's own transparent one, not `none`: Tailwind joins `--tw-shadow` into one list with
// the ring (`ring-[3px]`), and a `none` in it voids the whole list, the focus ring of a dark field included.
fn shadows(v: Vec<BoxShadow>) -> String {
    if v.is_empty() { return "0 0 #0000".into() }
    v.iter().map(|s| format!("{}{} {} {} {} {}", if s.inset { "inset " } else { "" }, len(s.offset.x.into()), len(s.offset.y.into()), len(s.blur_radius.into()), len(s.spread_radius.into()), css(s.color))).collect::<Vec<_>>().join(", ")
}
fn kebab(s: &str) -> String { s.replace(['_', '.'], "-") }

/// (name, light, dark) for one token.
type Pair = (String, String, String);
fn both(name: impl Into<String>, f: impl Fn() -> String) -> Pair { (name.into(), with_dark(false, &f), with_dark(true, &f)) }

fn colours() -> Vec<Pair> {
    macro_rules! ds { ($($n:ident),* $(,)?) => { vec![$(both(kebab(stringify!($n)), || css(color::$n()))),*] } }
    let mut v = ds!(foreground, background, popover, card, primary, primary_foreground, secondary, secondary_foreground,
        muted, muted_foreground, placeholder, accent, accent_hover, accent_foreground, destructive, destructive_soft,
        destructive_hover, warning, warning_foreground, warning_soft, success, success_foreground, border, input, ring,
        field, field_hover, muted_half, primary_hover, secondary_hover, focus_ring, switch_off, disabled, overlay,
        sidebar, sidebar_foreground, sidebar_primary, sidebar_primary_foreground, sidebar_accent, sidebar_accent_foreground,
        sidebar_border, sidebar_ring, chart_1, chart_2, chart_3, chart_4, chart_5);
    // `base::raised()`'s ghost-on-a-raised-surface rule: the popover's colour, so menus can test it
    // shadcn's `sidebar`: the browser has no window glass, so the sidebar's colour opaque (as `window-opaque`)
    if let Some(s) = v.iter_mut().find(|p| p.0 == "sidebar") { *s = both("sidebar", || css(theme::ca(theme::craft::WINDOW, 1.))) }
    v.push(both("popover-foreground", || css(color::foreground())));
    v.push(both("card-foreground", || css(color::foreground())));
    v
}

/// The document and shell palette (`Theme`, the tokens a theme file may override) as the theme
/// being drawn (`themes::with_style`) has it.
fn theme_colours() -> Vec<Pair> {
    let mut v: Vec<Pair> = crate::editor_theme::TOKENS.iter()
        .map(|n| both(kebab(n), move || css(crate::themes::active().token(n)))).collect();
    use crate::theme::Theme as Th;
    macro_rules! extra { ($($n:ident),* $(,)?) => { $(v.push(both(kebab(stringify!($n)), || css(Th::$n())));)* } }
    extra!(line_sheet, ring_sheet, sidebar_text_on, sidebar_chevron, sidebar_drop, sidebar_drop_slot, sidebar_field_edge,
        sidebar_field_ring, sidebar_landed, icon, icon_muted);
    // The browser's window is opaque: the sidebar's colour without the glass.
    v.push(both("window-opaque", || css(theme::ca(theme::craft::WINDOW, 1.))));
    v
}

/// DocxXML's named colours (`fdl_core::palette`) as the page draws them.
fn palette() -> Vec<Pair> {
    let mut v = vec![];
    let hues = theme::HUES;
    for h in hues { v.push(both(format!("text-{h}"), || theme::text_color(h).map_or("inherit".into(), css))); }
    let names: Vec<String> = hues.iter().flat_map(|h| [format!("light-{h}"), format!("medium-{h}"), h.to_string()]).collect();
    for n in &names {
        let n = n.as_str();
        if theme::bg_color(n).is_some() { v.push(both(format!("highlight-{n}"), || css(theme::bg_color(n).unwrap()))); }
        if theme::block_bg(n).is_some() { v.push(both(format!("block-{n}"), || css(theme::block_bg(n).unwrap()))); }
        if theme::bg_swatch(n).is_some() { v.push(both(format!("swatch-{n}"), || css(theme::bg_swatch(n).unwrap()))); }
        if theme::callout_bg(n).is_some() { v.push(both(format!("callout-{n}"), || css(theme::callout_bg(n).unwrap()))); }
    }
    for h in hues {
        v.push(both(format!("callout-border-{h}"), || css(theme::callout_border(h).unwrap())));
        v.push(both(format!("border-swatch-{h}"), || css(theme::callout_border_swatch(h).unwrap())));
    }
    for s in 0..chip::SLOTS {
        v.push(both(format!("chip-{s}"), move || css(chip::slot(s).0)));
        v.push(both(format!("chip-{s}-text"), move || css(chip::slot(s).1)));
    }
    v
}

fn shadow_pairs() -> Vec<Pair> {
    macro_rules! sh { ($($n:ident),* $(,)?) => { vec![$(both(format!("shadow-{}", stringify!($n)), || shadows(shadow::$n()))),*] } }
    sh!(xs, rest, sheet, plane, sm, frame, picked, toast, popover, sticky, dialog)
}

/// A family as CSS: the system's faces by their CSS names, others quoted, ahead of a generic.
fn family(f: &str, mono: bool) -> String {
    use crate::themes::{SYSTEM, SYSTEM_MONO};
    let generic = if mono { "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" } else { "system-ui, -apple-system, \"PingFang SC\", \"Microsoft YaHei\", sans-serif" };
    if f == SYSTEM || f == SYSTEM_MONO || f.starts_with('.') { generic.into() } else { format!("\"{f}\", {generic}") }
}

/// A document theme (`themes::PROPS` as `st` has them): its lengths, weights, fonts and switches
/// as `--doc-<key>`, the frame of its base's code block (`editor::CODE_FRAME`) as `--doc-code-*`,
/// and its colours, light and dark (the props' as `--doc-<key>`, its tokens as `--q-<token>`).
fn document(st: &'static crate::themes::Style) -> (Vec<(String, String)>, Vec<Pair>) {
    use crate::themes::{Kind, LineStyle, PROPS};
    let (mut lens, mut cols) = (vec![], vec![]);
    crate::themes::with_style(st, || {
        for p in PROPS.iter() {
            let (k, key) = (format!("doc-{}", kebab(&p.key)), p.key.as_str());
            let flag = |on: &str, off: &str| (if st.flag(key) { on } else { off }).to_string();
            match p.kind {
                Kind::Len => lens.push((k, len(st.num(key)))),
                Kind::Weight => lens.push((k, num(st.num(key)))),
                Kind::Font => lens.push((k, family(st.font(key), key.starts_with("pre") || key.starts_with("code")))),
                Kind::Underline => lens.push((k, flag("underline", "none"))),
                Kind::Strike => lens.push((k, flag("line-through", "none"))),
                Kind::Display => lens.push((k, flag("block", "none"))),
                Kind::Italic => lens.push((k, flag("italic", "normal"))),
                Kind::LineStyle => lens.push((k, match st.line(key) { LineStyle::Dotted => "dotted", LineStyle::Solid => "solid", LineStyle::Dashed => "dashed" }.into())),
                Kind::Color => {
                    let key = p.key.clone();
                    let f = move || st.color(&key).map_or("inherit".into(), css);
                    cols.push(both(k, f))
                }
            }
        }
        let g = &crate::editor::CODE_FRAME[st.feishu as usize];
        for (n, v) in [("head-h", g.head_h), ("head-pad", g.head_pt), ("folded-h", g.folded_h), ("pad-top", g.pt), ("pad-bottom", g.pb), ("pad-right", g.pr),
            ("pad-left", g.pl), ("pad-left-short", g.pl_no_lines), ("gutter-w", g.gutter_w), ("number-pad", g.number_pr), ("number-gap", g.number_mr), ("number-size", g.number_size), ("fold-x", g.fold_x), ("tool-icon", g.tool_icon)] {
            lens.push((format!("doc-code-{n}"), len(v)));
        }
        let cell = &crate::editor::table::CELL[st.feishu as usize];
        for (n, v) in [("px", cell.px), ("pt", cell.pt), ("pb", cell.pb)] { lens.push((format!("doc-cell-{n}"), len(v))); }
        lens.push(("doc-code-gutter-fill".into(), (if g.gutter_fill { "1" } else { "0" }).into()));
        // the named colours (DocxXML's palette) as this theme draws them: its own, else its base's
        use crate::palette::{BG_COLORS, CALLOUT_BG_COLORS, HUES};
        let named = |cols: &mut Vec<Pair>, prefix: &str, kind: &'static str, names: Vec<&'static str>| for n in names {
            if with_dark(false, || st.named(kind, n)).is_some() { cols.push(both(format!("doc-{prefix}-{n}"), move || css(st.named(kind, n).unwrap()))) }
        };
        named(&mut cols, "text", "color", HUES.to_vec());
        named(&mut cols, "highlight", "highlight", BG_COLORS.iter().flatten().copied().collect());
        named(&mut cols, "bg", "background", CALLOUT_BG_COLORS.iter().flatten().copied().collect());
        named(&mut cols, "callout-bg", "callout", CALLOUT_BG_COLORS.iter().flatten().copied().collect());
        named(&mut cols, "callout-border", "border", HUES.to_vec());
        for h in HUES { if crate::editor_theme::callout_border_swatch(h).is_some() { cols.push(both(format!("doc-callout-border-swatch-{h}"), move || css(crate::editor_theme::callout_border_swatch(h).unwrap()))) } }
        // a raised surface on the page (a file card): the page's colour, lifted a step in the dark
        cols.push(both("doc-raised", || css(theme::raised(crate::themes::active().token("bg_body")))));
        let hover = g.hover;
        cols.push(both("doc-pre-hover", move || css(hover())));
        cols.extend(theme_colours().into_iter().map(|(n, l, d)| (format!("q-{n}"), l, d)));
    });
    (lens, cols)
}

/// The bundled document themes, the default first: a new install draws feishu (`Preferences::theme_id`).
fn doc_themes() -> Vec<(&'static str, &'static crate::themes::Style)> {
    let mut v: Vec<_> = crate::themes::BUNDLED.iter().map(|(id, css)| (*id, &*Box::leak(Box::new(crate::themes::parse(css, &[]).unwrap().0)))).collect();
    let def = crate::prefs::Preferences::default().theme_id();
    v.sort_by_key(|(id, _)| *id != def);
    v
}

fn geo_pairs(g: &Geo) -> Vec<(String, f32)> {
    macro_rules! f { ($($n:ident),* $(,)?) => { vec![$((kebab(stringify!($n)), g.$n)),*] } }
    f!(text, text_xs, button_h, button_r, button_px, button_sm_h, field_h, field_r, field_sm_h, field_sm_r, field_px,
        area_r, area_px, area_py, menu_r, menu_pad, menu_row_h, menu_row_r, menu_row_px, menu_gap, rule_inset, sidebar_gap,
        popover_pad, popover_gap, panel_gap, label_gap, field_group_gap, section_gap, dialog_r, dialog_pad, dialog_gap, badge_h, badge_r,
        badge_px, checkbox, checkbox_r, switch_w, switch_h, thumb, tool_h, tool_r, seg_h, seg_pad, seg_r, table_head,
        row_short, row_medium, cell_px, frame_r, card_r, item_px, item_py, toast_r, toast_px, toast_py, tip_r,
        tip_px, tip_py, add_row_h, footer_h, group_h)
}

fn scalars() -> Vec<(String, String)> {
    let mut v = vec![("radius".to_string(), len(R))];
    for (n, d) in [("sm", -4.), ("md", -2.), ("lg", 0.), ("xl", 4.), ("2xl", 8.)] { v.push((format!("radius-{n}"), len(R + d))); }
    v.push(("radius-pill".into(), len(radius::PILL)));
    for (n, w) in [("sm", menu_w::SM), ("md", menu_w::MD), ("lg", menu_w::LG)] { v.push((format!("menu-w-{n}"), len(w))); }
    for (n, s) in [("text-sm", design::text::SM), ("text-sm-line", design::text::SM_LINE), ("text-xs", design::text::XS), ("text-xs-line", design::text::XS_LINE)] { v.push((n.into(), len(s))); }
    v.push(("ui-font".into(), len(13.)));
    v.push(("ui-font-small".into(), len(12.)));
    use crate::editor::table::{BAR, CELL_EDGE, STICKY_TOP};
    for (n, x) in [("table-bar", BAR), ("table-cell-edge", CELL_EDGE), ("table-sticky-top", STICKY_TOP)] { v.push((n.into(), len(x))); }
    use crate::editor::{file_kind_color as kc, FileKind as K};
    for (n, k) in [("pdf", K::Pdf), ("word", K::Word), ("excel", K::Excel), ("ppt", K::Ppt), ("video", K::Video), ("audio", K::Audio), ("image", K::Image), ("zip", K::Zip), ("text", K::Text), ("code", K::Code), ("other", K::Other)] {
        v.push((format!("file-{n}"), css(theme::c(kc(k)))));
    }
    v.push(("sidebar-width".into(), len(theme::SIDEBAR_WIDTH)));
    v.push(("sidebar-min".into(), len(theme::SIDEBAR_MIN)));
    v.push(("sidebar-max".into(), len(theme::SIDEBAR_MAX)));
    v
}

const HEAD: &str = "Generated by tools/web-tokens (cargo test web_tokens -- --ignored) from src/theme.rs, src/design/mod.rs and src/themes.rs. Do not edit.";

/// tokens.css and tokens.ts as the browser draws them, whatever machine runs this: no window glass
/// (`platform::glass`, `theme::glass`: macOS 26's, the Mac's, Windows 11's), and before any theme is
/// chosen (`themes::active` the plain style, `prefs::feishu` off, not the globals other tests select).
pub fn render() -> (String, String) {
    let was = crate::platform::NO_GLASS.with(|g| g.replace(true));
    let r = crate::themes::with_style(Box::leak(Box::new(crate::themes::Style::plain(false))), render_as_drawn);
    crate::platform::NO_GLASS.with(|g| g.set(was));
    r
}

fn render_as_drawn() -> (String, String) {
    let (cols, pal, sh) = (colours(), palette(), shadow_pairs());
    let themes: Vec<_> = doc_themes().into_iter().map(|(id, st)| (id, document(st))).collect();
    let (doc_lens, doc_cols) = themes[0].1.clone();
    let geo = geo_pairs(&G);
    let touch = geo_pairs(&T);
    let sc = scalars();
    let mut c = format!("/* {HEAD} */\n\n");
    let pairs = |out: &mut String, dark: bool| {
        for (pre, set) in [("", &cols), ("p-", &pal), ("", &sh), ("", &doc_cols)] {
            for (n, l, d) in set.iter() { let _ = writeln!(out, "  --{pre}{n}: {};", if dark { d } else { l }); }
        }
    };
    c.push_str(":root {\n");
    for (n, v) in &sc { let _ = writeln!(c, "  --{n}: {v};"); }
    for (n, v) in &geo { let _ = writeln!(c, "  --g-{n}: {};", len(*v)); }
    for (n, v) in &doc_lens { let _ = writeln!(c, "  --{n}: {v};"); }
    c.push_str("}\n\n");
    // the light colours on the root and on any part of the page set light inside a dark one
    c.push_str(":root, [data-theme=light] {\n  color-scheme: light;\n");
    pairs(&mut c, false);
    c.push_str("}\n\n");
    // Touch (phones; the HIG's 44pt targets, 17pt body): what differs from `G`.
    c.push_str("[data-density=touch] {\n");
    for ((n, g), (_, t)) in geo.iter().zip(&touch) { if g != t { let _ = writeln!(c, "  --g-{n}: {};", len(*t)); } }
    c.push_str("}\n\n");
    let mut dark = String::new();
    pairs(&mut dark, true);
    let _ = write!(c, "[data-theme=dark] {{\n  color-scheme: dark;\n{dark}}}\n\n@media (prefers-color-scheme: dark) {{\n  :root:not([data-theme=light]) {{\n    color-scheme: dark;\n{}  }}\n}}\n", dark.lines().map(|l| format!("  {l}\n")).collect::<String>());
    // The document themes: the default (feishu) is the root's above; `data-doc-theme` on the page
    // (or any element; on or inside the one carrying `data-theme`) picks another.
    let _ = writeln!(c, "\n/* Document themes: data-doc-theme={}. */", themes.iter().map(|t| t.0).collect::<Vec<_>>().join(" | "));
    for (id, (lens, cols)) in &themes {
        let set = |dark: bool| cols.iter().map(|(n, l, d)| format!("  --{n}: {};\n", if dark { d } else { l })).collect::<String>();
        let _ = write!(c, "\n[data-doc-theme={id}] {{\n{}{}}}\n", lens.iter().map(|(n, v)| format!("  --{n}: {v};\n")).collect::<String>(), set(false));
        let _ = write!(c, "[data-theme=dark][data-doc-theme={id}], [data-theme=dark] [data-doc-theme={id}] {{\n{}}}\n", set(true));
        let _ = write!(c, "@media (prefers-color-scheme: dark) {{\n  :root:not([data-theme=light])[data-doc-theme={id}], :root:not([data-theme=light]) [data-doc-theme={id}] {{\n{}  }}\n}}\n", set(true).lines().map(|l| format!("  {l}\n")).collect::<String>());
    }

    let mut t = format!("// {HEAD}\n\n");
    let obj = |t: &mut String, name: &str, set: &[Pair]| {
        let _ = writeln!(t, "export const {name} = {{");
        for (n, l, d) in set { let _ = writeln!(t, "  {:?}: {{ light: {l:?}, dark: {d:?} }},", n); }
        t.push_str("} as const;\n\n");
    };
    obj(&mut t, "color", &cols);
    obj(&mut t, "palette", &pal);
    obj(&mut t, "shadow", &sh);
    obj(&mut t, "docColor", &doc_cols);
    let nums = |t: &mut String, name: &str, set: &[(String, f32)]| {
        let _ = writeln!(t, "export const {name} = {{");
        for (n, v) in set { let _ = writeln!(t, "  {:?}: {},", n, num(*v)); }
        t.push_str("} as const;\n\n");
    };
    nums(&mut t, "geo", &geo);
    nums(&mut t, "geoTouch", &touch);
    let strs = |t: &mut String, name: &str, set: &[(String, String)]| {
        let _ = writeln!(t, "export const {name} = {{");
        for (n, v) in set { let _ = writeln!(t, "  {:?}: {:?},", n, v); }
        t.push_str("} as const;\n\n");
    };
    strs(&mut t, "scale", &sc);
    strs(&mut t, "doc", &doc_lens);
    let _ = writeln!(t, "/** The bundled document themes (\\`data-doc-theme\\`), the default first. */\nexport const DOC_THEMES = {:?} as const;\n", themes.iter().map(|t| t.0).collect::<Vec<_>>());
    t.push_str("/** The option colours (单选 / 多选) by slot, as files store them: `chip(slot)` → CSS variables. */\nexport const CHIP_SLOTS = ");
    let _ = writeln!(t, "{};", chip::SLOTS);
    (c, t)
}

fn out() -> std::path::PathBuf { std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("webapp/packages/ui/src") }

#[test]
#[ignore = "writes webapp/packages/ui/src/tokens.{css,ts}: tools/web-tokens/run.sh"]
fn web_tokens() {
    let (c, t) = render();
    std::fs::write(out().join("tokens.css"), c).unwrap();
    std::fs::write(out().join("tokens.ts"), t).unwrap();
}

/// Every variable shadcn's own components read (the theme's names, globals.css): the web UI is shadcn's
/// Base UI version, so a name missing here is a component drawn without its colour.
const SHADCN: [&str; 32] = ["background", "foreground", "card", "card-foreground", "popover", "popover-foreground", "primary",
    "primary-foreground", "secondary", "secondary-foreground", "muted", "muted-foreground", "accent", "accent-foreground",
    "destructive", "border", "input", "ring", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "sidebar",
    "sidebar-foreground", "sidebar-primary", "sidebar-primary-foreground", "sidebar-accent", "sidebar-accent-foreground",
    "sidebar-border", "sidebar-ring", "radius"];

#[test]
fn web_tokens_have_shadcn_names() {
    let (c, _) = render();
    let missing: Vec<_> = SHADCN.iter().filter(|n| !c.contains(&format!("\n  --{n}: "))).collect();
    assert!(missing.is_empty(), "tokens.css lacks shadcn's {missing:?}: give design::color the name and list it in colours()");
}

#[test]
fn web_tokens_are_current() {
    let Ok(have) = std::fs::read_to_string(out().join("tokens.css")) else { return };
    let (c, _) = render();
    assert!(have == c, "webapp/packages/ui/src/tokens.css is behind the desktop's tokens: run tools/web-tokens/run.sh");
}
