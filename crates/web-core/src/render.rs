//! fdl_core's blocks as the contract's `RenderBlock` (webapp/packages/core/src/index.ts), and the
//! contract's kinds and inline objects back into fdl_core's. Span text is a string: JavaScript
//! measures it in UTF-16 itself.
use fdl_core::api::doc::model::{Align, Block, BlockKind, ButtonAction, ColorName, Countdown, FileBlock, FileView, Inline, InlineButton, InlineDocLink, InlineKind, InlineReminder, Marks, RichText};
use serde_json::{Value, json};

fn color(c: &Option<ColorName>) -> Value { c.as_ref().map_or(Value::Null, |c| Value::String(c.0.clone())) }
fn color_of(v: &Value) -> Option<ColorName> { v.as_str().filter(|s| !s.is_empty()).map(|s| ColorName(s.into())) }

pub fn align(a: Align) -> &'static str {
    match a { Align::Left => "left", Align::Center => "center", Align::Right => "right", Align::Justify => "justify" }
}

pub fn align_of(s: &str) -> Align {
    match s { "center" => Align::Center, "right" => Align::Right, "justify" => Align::Justify, _ => Align::Left }
}

fn file_info(f: &FileBlock) -> Value {
    json!({ "src": f.src, "srcKind": f.src_kind, "name": f.name, "view": match f.view { FileView::Card => "card", FileView::Preview => "preview" } })
}

fn file_of(v: &Value) -> FileBlock {
    FileBlock {
        src_kind: v["srcKind"].as_str().unwrap_or("path").into(),
        src: v["src"].as_str().unwrap_or_default().into(),
        name: v["name"].as_str().unwrap_or_default().into(),
        view: if v["view"] == "preview" { FileView::Preview } else { FileView::Card },
    }
}

pub fn inline(i: &Inline) -> Value {
    match &i.kind {
        InlineKind::Equation(src) => json!({ "t": "equation", "latex": src }),
        InlineKind::File(f) => json!({ "t": "file", "file": file_info(f) }),
        InlineKind::Button(b) => json!({ "t": "button", "text": b.text, "action": b.action.name(), "src": b.src, "color": b.color }),
        InlineKind::Reminder(r) => json!({ "t": "reminder", "expire": r.expire, "notify": r.notify, "shouldNotify": r.should_notify, "wholeDay": r.whole_day }),
        InlineKind::DocLink(l) => json!({ "t": "docLink", "id": l.id, "title": l.title }),
        InlineKind::Footnote(id) => json!({ "t": "footnote", "id": id }),
        InlineKind::Other { tag } => json!({ "t": "other", "tag": tag }),
    }
}

/// The contract's `InlineObject` as fdl_core's (footnotes and `other` can't be made from here).
pub fn inline_of(v: &Value) -> Option<InlineKind> {
    let s = |k: &str| v[k].as_str().unwrap_or_default().to_string();
    Some(match v["t"].as_str()? {
        "equation" => InlineKind::Equation(s("latex")),
        "file" => InlineKind::File(file_of(&v["file"])),
        "button" => InlineKind::Button(InlineButton {
            text: s("text"),
            action: match v["action"].as_str() { Some("DuplicatePage") => ButtonAction::DuplicatePage, Some("FollowPage") => ButtonAction::FollowPage, _ => ButtonAction::OpenLink },
            src: s("src"),
            color: v["color"].as_str().unwrap_or(fdl_core::api::doc::model::BUTTON_DEFAULT_COLOR).into(),
        }),
        "reminder" => InlineKind::Reminder(InlineReminder {
            expire: v["expire"].as_i64().unwrap_or(0), notify: v["notify"].as_i64().unwrap_or(0),
            should_notify: v["shouldNotify"].as_bool().unwrap_or(false), whole_day: v["wholeDay"].as_bool().unwrap_or(false),
        }),
        "docLink" => InlineKind::DocLink(InlineDocLink { id: s("id"), title: s("title") }),
        _ => return None,
    })
}

pub fn marks(m: &Marks) -> Value {
    let mut o = serde_json::Map::new();
    for (on, k) in [(m.bold, "bold"), (m.italic, "italic"), (m.underline, "underline"), (m.strike, "strike"), (m.code, "code")] {
        if on { o.insert(k.into(), Value::Bool(true)); }
    }
    if let Some(l) = &m.link { o.insert("link".into(), l.clone().into()); }
    if let Some(c) = &m.text_color { o.insert("color".into(), c.0.clone().into()); }
    if let Some(c) = &m.bg_color { o.insert("bg".into(), c.0.clone().into()); }
    if !m.comments.is_empty() { o.insert("comments".into(), json!(m.comments)); }
    if let Some(i) = &m.inline { o.insert("inline".into(), inline(i)); }
    Value::Object(o)
}

pub fn spans(t: &RichText) -> Value {
    Value::Array(t.spans().map(|(r, m)| json!({ "text": &t.text[r], "marks": marks(m) })).collect())
}

/// Spans as RichText (a comment's text): the plain marks and links; inline objects are dropped.
pub fn rich_of(v: &Value) -> RichText {
    let mut t = RichText::default();
    for s in v.as_array().into_iter().flatten() {
        let m = &s["marks"];
        let on = |k: &str| m[k].as_bool() == Some(true);
        if m.get("inline").is_some_and(|i| !i.is_null()) { continue }
        let marks = Marks { bold: on("bold"), italic: on("italic"), underline: on("underline"), strike: on("strike"), code: on("code"), link: m["link"].as_str().map(str::to_string), ..Default::default() };
        t.push(s["text"].as_str().unwrap_or_default(), marks);
    }
    t
}

pub fn kind(k: &BlockKind) -> Value {
    match k {
        BlockKind::Text => json!({ "t": "text" }),
        BlockKind::Heading { level, seq_auto } => json!({ "t": "heading", "level": level, "seqAuto": seq_auto }),
        BlockKind::Bullet => json!({ "t": "bullet" }),
        BlockKind::Ordered { seq } => json!({ "t": "ordered", "seq": seq }),
        BlockKind::Todo { done } => json!({ "t": "todo", "done": done }),
        BlockKind::Code { lang, caption, wrap, show_code, raw, lines } => json!({ "t": "code", "lang": lang, "caption": caption, "wrap": wrap, "showCode": show_code, "raw": raw, "lines": lines }),
        BlockKind::Quote => json!({ "t": "quote" }),
        BlockKind::Callout { emoji, bg, border, text_color, md } => json!({ "t": "callout", "emoji": emoji, "bg": color(bg), "border": color(border), "textColor": color(text_color), "md": md }),
        BlockKind::Divider => json!({ "t": "divider" }),
        BlockKind::Image { src_kind, src, width, height, caption, crop, share } => json!({ "t": "image", "src": src, "srcKind": src_kind, "width": width, "height": height, "caption": caption, "crop": crop, "share": share }),
        BlockKind::Table(t) => json!({
            "t": "table", "colWidths": t.col_widths, "headerRows": t.header_rows, "headerCol": t.header_col, "caption": t.caption,
            "nowrap": t.nowrap,
            "rows": t.rows.iter().map(|row| row.iter().map(|c| json!({
                "blocks": c.blocks.iter().map(|b| b.id.0).collect::<Vec<_>>(), "bg": color(&c.bg), "valign": c.valign, "colspan": c.colspan, "rowspan": c.rowspan,
            })).collect::<Vec<_>>()).collect::<Vec<_>>(),
        }),
        BlockKind::Grid => json!({ "t": "grid" }),
        BlockKind::Column { ratio } => json!({ "t": "column", "ratio": ratio }),
        BlockKind::SubPageList => json!({ "t": "subPageList" }),
        BlockKind::Countdown(c) => json!({ "t": "countdown", "duration": c.duration, "start": c.start, "notify": c.notify, "color": c.color, "byDate": c.by_date, "dhms": c.dhms, "date": c.date, "time": c.time }),
        BlockKind::File(f) => json!({ "t": "file", "file": file_info(f) }),
        BlockKind::Board(bd) => json!({ "t": "board", "height": bd.height, "scene": bd.scene_json() }),
        BlockKind::DataTable(t) => json!({ "t": "dataTable", "src": t.src, "view": t.view, "table": t.table, "docId": t.doc_id, "height": t.height, "width": t.width }),
        BlockKind::Raw { tag, xml } => { let (summary, _) = fdl_core::api::convert::docxml::raw_summary(xml); json!({ "t": "raw", "tag": tag, "summary": summary }) }
    }
}

pub fn block(b: &Block) -> Value {
    json!({
        "id": b.id.0,
        "kind": kind(&b.kind),
        "spans": spans(&b.text),
        "align": align(b.align),
        "bg": color(&b.bg),
        "folded": b.folded,
        "comments": b.comments,
        "children": b.children.iter().map(|c| c.id.0).collect::<Vec<_>>(),
    })
}

fn f32_of(v: &Value) -> Option<f32> { v.as_f64().map(|x| x as f32) }

/// A new block's kind for `turnInto`: `t` and, for headings, `level`.
pub fn new_kind(t: &str, level: Option<u8>) -> Option<BlockKind> {
    Some(match t {
        "text" => BlockKind::Text,
        "heading" => BlockKind::Heading { level: level.unwrap_or(1).clamp(1, 9), seq_auto: false },
        "bullet" => BlockKind::Bullet,
        "ordered" => BlockKind::Ordered { seq: None },
        "todo" => BlockKind::Todo { done: false },
        "code" => BlockKind::code(""),
        "quote" => BlockKind::Quote,
        "callout" => BlockKind::Callout { emoji: "💡".into(), bg: Some(ColorName("light-orange".into())), border: Some(ColorName("orange".into())), text_color: None, md: None },
        "divider" => BlockKind::Divider,
        _ => return None,
    })
}

/// `setBlock`'s kind over the block's `old` one: what the contract can't carry (an image's source
/// attribute, a raw element's XML, a table's cell contents) is kept from `old`.
pub fn kind_of(v: &Value, old: &BlockKind) -> Option<BlockKind> {
    let s = |k: &str| v[k].as_str().map(str::to_string);
    let b = |k: &str, d: bool| v[k].as_bool().unwrap_or(d);
    Some(match v["t"].as_str()? {
        "heading" => BlockKind::Heading { level: v["level"].as_u64().unwrap_or(1).clamp(1, 9) as u8, seq_auto: b("seqAuto", false) },
        "ordered" => BlockKind::Ordered { seq: v["seq"].as_u64().map(|n| n as u32) },
        "todo" => BlockKind::Todo { done: b("done", false) },
        "code" => BlockKind::Code { lang: s("lang").unwrap_or_default(), caption: s("caption"), wrap: b("wrap", false), show_code: b("showCode", false), raw: b("raw", false), lines: b("lines", true) },
        "callout" => BlockKind::Callout {
            emoji: s("emoji").unwrap_or_default(), bg: color_of(&v["bg"]), border: color_of(&v["border"]), text_color: color_of(&v["textColor"]),
            md: match old { BlockKind::Callout { md, .. } => md.clone(), _ => None },
        },
        "image" => BlockKind::Image {
            src_kind: s("srcKind").or_else(|| match old { BlockKind::Image { src_kind, .. } => Some(src_kind.clone()), _ => None }).unwrap_or_else(|| "path".into()),
            src: s("src").unwrap_or_default(), width: f32_of(&v["width"]), height: f32_of(&v["height"]), caption: s("caption"),
            crop: v["crop"].as_array().filter(|a| a.len() == 4).map(|a| [0, 1, 2, 3].map(|i| a[i].as_f64().unwrap_or(0.) as f32)),
            share: f32_of(&v["share"]),
        },
        "table" => {
            let BlockKind::Table(t) = old else { return None };
            let mut t = t.clone();
            if let Some(w) = v["colWidths"].as_array() { t.col_widths = w.iter().filter_map(|x| x.as_f64().map(|x| x as f32)).collect(); }
            t.header_rows = v["headerRows"].as_u64().unwrap_or(t.header_rows as u64) as usize;
            t.header_col = b("headerCol", t.header_col);
            t.caption = s("caption");
            if let Some(n) = v["nowrap"].as_array() { t.nowrap = n.iter().map(|x| x.as_bool().unwrap_or(false)).collect(); }
            if let Some(rows) = v["rows"].as_array() {
                for (r, row) in rows.iter().enumerate() {
                    for (c, cell) in row.as_array().into_iter().flatten().enumerate() {
                        let Some(slot) = t.rows.get_mut(r).and_then(|x| x.get_mut(c)) else { continue };
                        slot.bg = color_of(&cell["bg"]);
                        slot.valign = cell["valign"].as_str().map(str::to_string);
                    }
                }
            }
            BlockKind::Table(t)
        }
        "column" => BlockKind::Column { ratio: f32_of(&v["ratio"]).unwrap_or(1.) },
        "countdown" => {
            let d = Countdown::default();
            let dhms = v["dhms"].as_array().filter(|a| a.len() == 4).map(|a| [0, 1, 2, 3].map(|i| a[i].as_u64().unwrap_or(0) as u32)).unwrap_or(d.dhms);
            BlockKind::Countdown(Countdown {
                duration: v["duration"].as_f64().unwrap_or(d.duration), start: v["start"].as_u64().unwrap_or(d.start), notify: b("notify", d.notify),
                color: s("color").unwrap_or(d.color), by_date: b("byDate", d.by_date), dhms, date: s("date").unwrap_or_default(), time: s("time").unwrap_or_default(),
            })
        }
        "file" => BlockKind::File(file_of(&v["file"])),
        "board" => {
            let height = f32_of(&v["height"]).unwrap_or(fdl_core::api::board::whiteboard::DEFAULT_HEIGHT);
            let bd = match v["scene"].as_str() { Some(scene) => fdl_core::api::board::whiteboard::Board::from_scene(scene, height)?, None => match old { BlockKind::Board(bd) => fdl_core::api::board::whiteboard::Board { height, ..(**bd).clone() }, _ => return None } };
            BlockKind::Board(std::sync::Arc::new(bd))
        }
        "dataTable" => {
            let mut t = match old { BlockKind::DataTable(t) => t.clone(), _ => fdl_core::api::table::TableRef::new("") };
            if let Some(src) = s("src") { t.src = src; }
            t.view = s("view");
            if v.get("table").is_some() { t.table = s("table"); }
            if let Some(h) = f32_of(&v["height"]) { t.height = h; }
            if v.get("width").is_some() { t.width = f32_of(&v["width"]); }
            BlockKind::DataTable(t)
        }
        "grid" => BlockKind::Grid,
        "subPageList" => BlockKind::SubPageList,
        "raw" => match old { BlockKind::Raw { .. } => old.clone(), _ => return None },
        t => new_kind(t, None)?,
    })
}

/// `Engine.highlight`: fdl_core::api::render::highlight's tokens of a code block's text as
/// `[{from, to, cls}]`, UTF-16 offsets (one pass over the text, the ranges in order).
pub fn highlight(code: &str, lang: &str) -> serde_json::Value {
    let (mut b, mut u) = (0usize, 0usize);
    let mut at = |byte: usize| {
        if byte < b { b = 0; u = 0 }
        u += crate::utf16::len16(&code[b..byte]);
        b = byte;
        u
    };
    serde_json::Value::Array(fdl_core::api::render::highlight::spans(lang, code).into_iter().map(|(r, t)| {
        let from = at(r.start);
        let to = at(r.end);
        serde_json::json!({ "from": from, "to": to, "cls": t.class() })
    }).collect())
}
