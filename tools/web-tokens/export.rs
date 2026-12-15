//! The web stack's design tokens (docs/design/web-stack.md, L4): every colour, radius, size and
//! shadow the web UI (webapp/packages/ui) draws with, read from the desktop's own `Theme`,
//! `crate::design` and the document theme (`themes::PROPS`, the craft base), light and dark, and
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
fn shadows(v: Vec<BoxShadow>) -> String {
    if v.is_empty() { return "none".into() }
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
        field, field_hover, muted_half, primary_hover, secondary_hover, focus_ring, switch_off, disabled, overlay);
    // `base::raised()`'s ghost-on-a-raised-surface rule: the popover's colour, so menus can test it
    v.push(both("popover-foreground", || css(color::foreground())));
    v.push(both("card-foreground", || css(color::foreground())));
    v
}

/// The document and shell palette (`Theme`, the tokens a theme file may override) at the craft base.
fn theme_colours() -> Vec<Pair> {
    let mut v: Vec<Pair> = crate::editor_theme::TOKENS.iter().enumerate()
        .map(|(i, n)| both(kebab(n), move || css(crate::editor_theme::base_color(i, false)))).collect();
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

/// The document's type (the craft theme every library opens in): each length and weight of
/// `themes::PROPS`, and its colours, light and dark.
fn document() -> (Vec<(String, String)>, Vec<Pair>) {
    use crate::themes::{Kind, PROPS};
    let st = crate::themes::active();
    let (mut lens, mut cols) = (vec![], vec![]);
    for p in PROPS.iter() {
        let k = kebab(&p.key);
        match p.kind {
            Kind::Len => lens.push((format!("doc-{k}"), len(st.num(&p.key)))),
            Kind::Weight => lens.push((format!("doc-{k}"), num(st.num(&p.key)))),
            Kind::Color => {
                let key = p.key.clone();
                if with_dark(false, || st.color(&key)).is_some() { cols.push(both(format!("doc-{k}"), move || css(st.color(&key).unwrap()))) }
            }
            _ => {}
        }
    }
    (lens, cols)
}

fn geo_pairs(g: &Geo) -> Vec<(String, f32)> {
    macro_rules! f { ($($n:ident),* $(,)?) => { vec![$((kebab(stringify!($n)), g.$n)),*] } }
    f!(text, text_xs, button_h, button_r, button_px, button_sm_h, field_h, field_r, field_sm_h, field_sm_r, field_px,
        area_r, area_pad, menu_r, menu_pad, menu_row_h, menu_row_r, menu_row_px, menu_gap, rule_inset, sidebar_gap,
        popover_pad, popover_gap, panel_gap, label_gap, section_gap, dialog_r, dialog_pad, dialog_gap, badge_h, badge_r,
        badge_px, checkbox, checkbox_r, switch_w, switch_h, thumb, tool_h, tool_r, seg_h, seg_pad, seg_r, table_head,
        row_short, row_medium, cell_px, frame_r, card_r, item_h, item_px, item_py, toast_r, toast_px, toast_py, tip_r,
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
    v.push(("sidebar-width".into(), len(theme::SIDEBAR_WIDTH)));
    v.push(("sidebar-min".into(), len(theme::SIDEBAR_MIN)));
    v.push(("sidebar-max".into(), len(theme::SIDEBAR_MAX)));
    v
}

const HEAD: &str = "Generated by tools/web-tokens (cargo test web_tokens -- --ignored) from src/theme.rs, src/design/mod.rs and src/themes.rs. Do not edit.";

pub fn render() -> (String, String) {
    let (cols, th, pal, sh) = (colours(), theme_colours(), palette(), shadow_pairs());
    let (doc_lens, doc_cols) = document();
    let geo = geo_pairs(&G);
    let touch = geo_pairs(&T);
    let sc = scalars();
    let mut c = format!("/* {HEAD} */\n\n");
    let pairs = |out: &mut String, dark: bool| {
        for (pre, set) in [("", &cols), ("q-", &th), ("p-", &pal), ("", &sh), ("", &doc_cols)] {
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

    let mut t = format!("// {HEAD}\n\n");
    let obj = |t: &mut String, name: &str, set: &[Pair]| {
        let _ = writeln!(t, "export const {name} = {{");
        for (n, l, d) in set { let _ = writeln!(t, "  {:?}: {{ light: {l:?}, dark: {d:?} }},", n); }
        t.push_str("} as const;\n\n");
    };
    obj(&mut t, "color", &cols);
    obj(&mut t, "theme", &th);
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

#[test]
fn web_tokens_are_current() {
    let Ok(have) = std::fs::read_to_string(out().join("tokens.css")) else { return };
    let (c, _) = render();
    assert!(have == c, "webapp/packages/ui/src/tokens.css is behind the desktop's tokens: run tools/web-tokens/run.sh");
}
