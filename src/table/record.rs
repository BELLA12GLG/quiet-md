//! 记录详情: one record's fields in a panel beside the view, after 飞书's.
//! ∧ ∨ step through the view's records; the title and every field are listed
//! as「icon + name | value」(the view's hidden fields folded under a line).
//! Text-like values are typed in place, in the panel's one input; options,
//! dates, links and files open the cell editors (`editors`); the checkbox and
//! the stars take clicks directly.

use super::style::*;
use super::*;
use crate::ui::{ui_text};
use crate::comment_card::{self, ThreadCard, ThreadCardEvent};
use fdl_core::table::row_comments::{self, RowThread};

/// The「icon + name」column.
const LABEL_W: f32 = 160.;

fn label(s: &str) -> String { crate::l10n::label(s) }

#[derive(Default)]
pub(crate) struct RecordUi {
    /// The input the text-like values (and the title) are typed in, made when the panel first opens.
    input: Option<Entity<TextField>>,
    /// The value being typed.
    editing: Option<CellId>,
    /// ⋯'s menu, where it hangs.
    menu: Option<Point<Pixels>>,
    /// The view's hidden fields are listed too.
    show_hidden: bool,
    _subs: Vec<Subscription>,
    /// 评论: the record's threads as cards (`comment_card`), made again when the record or its threads change,
    /// and the box a new one is typed in.
    cards: Vec<Entity<ThreadCard>>,
    comment: Option<Entity<TextField>>,
    _card_subs: Vec<Subscription>,
}

pub(crate) fn open(v: &mut TableView, rec: RecId, window: &mut Window, cx: &mut Context<TableView>) {
    // a 文件夹表's row is a page: it opens, there is no panel of its own
    if let Some(page) = v.state.read(cx).folder_page(rec) { cx.emit(TableEvent::OpenPage(page)); return; }
    v.commit_edit(true, window, cx);
    commit(v, true, window, cx);
    if v.record.input.is_none() {
        let input = cx.new(|cx| { let mut t = TextField::new("", cx); t.size = text_sm(); t.wrap = true; t });
        v.record._subs = vec![
            cx.subscribe_in(&input, window, |v, _, ev: &TextFieldEvent, window, cx| match ev {
                TextFieldEvent::Submit => commit(v, true, window, cx),
                TextFieldEvent::Cancel => commit(v, false, window, cx),
                _ => cx.notify(),
            }),
            cx.on_focus_out(&input.focus_handle(cx), window, |v, _, window, cx| commit(v, true, window, cx)),
        ];
        v.record.input = Some(input);
    }
    v.record.menu = None;
    // the record's fields: a note open in the panel gives way (a 笔记 cell opens its note after this)
    notes::close(v, cx);
    v.expanded = Some(rec);
    cards(v, rec, window, cx);
    cx.notify();
}

/// 评论 in a row's menu: its 记录详情, the comment box focused.
pub(crate) fn comment(v: &mut TableView, rec: RecId, window: &mut Window, cx: &mut Context<TableView>) {
    open(v, rec, window, cx);
    if v.expanded != Some(rec) { return }
    if let Some(c) = &v.record.comment { window.focus(&c.focus_handle(cx), cx); }
    // the cards and the box are at the panel's end
    crate::design::scroll::handle("tb-rec-body").scroll_to_bottom();
    cx.notify();
}

/// 记录详情's 评论 for record `rec`: a card per thread, the box made the first time.
fn cards(v: &mut TableView, rec: RecId, window: &mut Window, cx: &mut Context<TableView>) {
    v.record.cards.clear();
    v.record._card_subs.clear();
    if !v.state.read(cx).commentable() { return }
    if v.record.comment.is_none() {
        let input = cx.new(|cx| { let mut t = TextField::new(label("输入评论"), cx); t.size = text_sm(); t.wrap = true; t.shift_newline = true; t.max_len = Some(20000); t });
        v.record._subs.push(cx.subscribe_in(&input, window, |v, input, ev: &TextFieldEvent, window, cx| match ev {
            TextFieldEvent::Submit => start(v, input.clone(), window, cx),
            _ => cx.notify(),
        }));
        v.record.comment = Some(input);
    }
    let made: Vec<(RowThread, String)> = {
        let st = v.state.read(cx);
        let Some(t) = st.doc.base.table(v.table) else { return };
        row_comments::of_record(&st.comments, t.id, rec).into_iter().map(|c| (c.clone(), card_quote(t, c))).collect()
    };
    for (c, quote) in made {
        let e = cx.new(|cx| ThreadCard::new(c.thread.clone(), quote, window, cx));
        v.record._card_subs.push(cx.subscribe_in(&e, window, move |v, e, ev: &ThreadCardEvent, window, cx| on_card(v, &c, e, ev, window, cx)));
        v.record.cards.push(e);
    }
}

/// A card's head on the record's own page: the field for a cell's thread (its name then, for a gone
/// field's: the thread's quote keeps it), nothing for the record's.
fn card_quote(t: &Table, c: &RowThread) -> String {
    match (c.field, c.field_in(t)) {
        (_, Some(f)) => t.field(f).map(|f| f.name.clone()).unwrap_or_default(),
        (Some(_), None) => c.thread.quote.clone(),
        (None, None) => String::new(),
    }
}

/// 发送 in the comment box: a new thread on the shown record.
fn start(v: &mut TableView, input: Entity<TextField>, window: &mut Window, cx: &mut Context<TableView>) {
    let text = input.read(cx).text.trim().to_string();
    let Some(rec) = v.expanded else { return };
    if text.is_empty() { return }
    let (tid, state) = (v.table, v.state.clone());
    let c = {
        let st = state.read(cx);
        let Some(t) = st.doc.base.table(tid) else { return };
        RowThread::start(tid, rec, None, row_comments::quote(&st.doc.base, t, rec, None), &comment_card::me(), fdl_core::model::RichText::plain(text), row_comments::next_position(&st.comments))
    };
    let id = c.thread.id.clone();
    match state.update(cx, |s, cx| s.put_comment(&id, Some(c), cx)) {
        Ok(()) => { input.update(cx, |f, cx| f.set_text("", cx)); cards(v, rec, window, cx); }
        Err(e) => { log::error!("行评论写入失败: {e:#}"); cx.emit(TableEvent::Toast("无法保存评论")); }
    }
    cx.notify();
}

/// What was done on a card, made so in the file.
fn on_card(v: &mut TableView, c: &RowThread, e: &Entity<ThreadCard>, ev: &ThreadCardEvent, window: &mut Window, cx: &mut Context<TableView>) {
    let me = comment_card::me();
    let mut t = e.read(cx).thread().clone();
    let gone = match ev {
        ThreadCardEvent::Reply(text) => { t.add_reply(&me, fdl_core::model::RichText::plain(text.clone())); false }
        ThreadCardEvent::Solve(on) => { t.solve(on.then_some(me.as_str())); false }
        ThreadCardEvent::React(r, emoji) => { t.react(r, &me, emoji); false }
        ThreadCardEvent::Delete(r) => t.delete_reply(r),
    };
    let id = c.thread.id.clone();
    let kept = (!gone).then(|| RowThread { thread: t.clone(), ..c.clone() });
    match v.state.clone().update(cx, |s, cx| s.put_comment(&id, kept, cx)) {
        Ok(()) if gone => { if let Some(rec) = v.expanded { cards(v, rec, window, cx); } }
        Ok(()) => e.update(cx, |card, cx| card.set_thread(t, cx)),
        Err(err) => { log::error!("行评论写入失败: {err:#}"); cx.emit(TableEvent::Toast("无法保存评论")); }
    }
    cx.notify();
}

pub(crate) fn close(v: &mut TableView, window: &mut Window, cx: &mut Context<TableView>) {
    commit(v, true, window, cx);
    notes::close(v, cx);
    v.record.menu = None;
    v.expanded = None;
    cx.notify();
}

/// Type in a value: the input takes the cell's text. 文本 takes line breaks; the title and the rest end on Enter.
fn begin(v: &mut TableView, cell: CellId, window: &mut Window, cx: &mut Context<TableView>) {
    commit(v, true, window, cx);
    let Some(input) = v.record.input.clone() else { return };
    let got = {
        let st = v.state.read(cx);
        st.doc.base.table(v.table).and_then(|t| Some((t, t.field(cell.1)?, t.record(cell.0)?)))
            .map(|(t, f, r)| (editors::edit_text(f, r.get(f.id)), t.primary().is_some_and(|p| p.id == f.id), f.ty == FieldType::Text))
    };
    let Some((text, title, long)) = got else { return };
    input.update(cx, |t, cx| {
        t.multiline = long && !title;
        (t.size, t.line_height) = if title { (20., 28.) } else { (text_sm(), 20.) };
        t.set_text(&text, cx);
    });
    window.focus(&input.focus_handle(cx), cx);
    v.record.editing = Some(cell);
    cx.notify();
}

/// Done typing: the text becomes the cell's value (when it changed), or is dropped.
fn commit(v: &mut TableView, save: bool, window: &mut Window, cx: &mut Context<TableView>) {
    let Some((rec, fid)) = v.record.editing.take() else { return };
    let Some(input) = v.record.input.clone() else { return };
    if save {
        let (text, tid) = (input.read(cx).text.clone(), v.table);
        v.edit(cx, |d| {
            let Some((new, old)) = d.base.table(tid).and_then(|t| Some((t.field(fid)?, t.record(rec)?))).map(|(f, r)| (field::parse(f, &text).normal(), r.get(fid).clone().normal())) else { return };
            if new != old { d.set_cells(tid, vec![(rec, fid, new)]); }
        });
    }
    if input.read(cx).is_focused(window) { window.focus(&v.focus, cx); }
    cx.notify();
}

/// A value was clicked at `at`: edit it the way its type is edited.
fn activate(v: &mut TableView, cell: CellId, at: Point<Pixels>, window: &mut Window, cx: &mut Context<TableView>) {
    commit(v, true, window, cx);
    let Some(ty) = v.state.read(cx).doc.base.table(v.table).and_then(|t| t.field(cell.1)).map(|f| f.ty) else { return };
    if ty.computed() { return; }
    let under = point(at.x - px(16.), at.y + px(16.));
    match ty {
        FieldType::Checkbox => v.toggle_check(cell, cx),
        FieldType::SingleSelect | FieldType::MultiSelect | FieldType::Person => editors::open_select(v, cell, under, window, cx),
        FieldType::Date => editors::open_date(v, cell, under, cx),
        FieldType::Link => editors::open_links(v, cell, under, window, cx),
        FieldType::Attachment => v.open_popup(under, Popup::Files { rec: cell.0, field: cell.1 }, cx),
        FieldType::Note => notes::open_cell(v, cell, under, window, cx),
        // the stars take their own clicks
        FieldType::Rating => {}
        _ => begin(v, cell, window, cx),
    }
}

/// What an empty value says in its place.
fn placeholder(ty: FieldType) -> &'static str {
    match ty {
        FieldType::SingleSelect | FieldType::MultiSelect => "请选择选项",
        FieldType::Person => "请选择人员",
        FieldType::Date => "请选择日期",
        FieldType::Link => "请选择记录",
        FieldType::Attachment => "添加附件",
        FieldType::Note => "新建笔记",
        _ if ty.computed() => "空",
        _ => "请输入",
    }
}

pub(crate) fn render(v: &TableView, base: &Base, t: &Table, view: &View, r: &Record, window: &mut Window, cx: &Context<TableView>) -> AnyElement {
    let rid = r.id;
    // a table in a page opens the record as a dialog over the window (飞书 docx), not beside the table
    let modal = !v.full;
    let label_w = if modal { 240. } else { LABEL_W };
    let ui = &v.record;
    // the neighbours in the view's order (a record the filter leaves out has none)
    let place = v.order.get(&rid).copied();
    let id_at = |p: Option<usize>| p.and_then(|p| v.result.records.get(p)).and_then(|i| t.records.get(*i)).map(|r| r.id);
    let (prev, next) = (id_at(place.and_then(|p| p.checked_sub(1))), id_at(place.map(|p| p + 1)));
    // the head's tools: ghost buttons of the design system (28)
    let button = |id: &'static str, glyph: &'static str, on: bool| crate::design::Button::ghost(id).icon(glyph).disabled(!on);
    // ∧ ∨: the one chevron, turned for ∧ (the set has no chevron-up, and a `Button` draws its glyph as it is),
    // in a ghost button's box and fills
    let nav = |id: &'static str, up: bool, to: Option<RecId>| {
        let glyph = icon("chevron-down", 16., crate::design::color::foreground());
        div().id(id).flex_none().size(px(crate::design::geo().tool_h)).rounded(px(crate::design::geo().button_r.min(10.))).flex().items_center().justify_center()
            .when(to.is_some(), |d| d.cursor_control().hover(|s| s.bg(crate::design::color::muted()))).when(to.is_none(), |d| d.opacity(0.5))
            .child(if up { glyph.with_transformation(Transformation::rotate(percentage(0.5))) } else { glyph })
            .on_click(cx.listener(move |v, _, window, cx| if let Some(to) = to { open(v, to, window, cx) }))
    };
    let head = div().flex_none().h(px(if modal { 64. } else { 48. })).px(px(if modal { 24. } else { 12. })).flex().items_center().gap(px(4.))
        .child(nav("tb-rec-prev", true, prev))
        .child(nav("tb-rec-next", false, next))
        .when_some(place, |d, p| d.child(div().pl(px(4.)).text_size(px(12.)).text_color(Theme::text_placeholder()).child(format!("{}/{}", p + 1, v.result.records.len()))))
        .child(div().flex_1())
        .child(button("tb-rec-more", "ellipsis", true).on_click(cx.listener(|v, ev: &ClickEvent, window, cx| {
            commit(v, true, window, cx);
            let p = ev.position();
            v.record.menu = Some(point(p.x - px(150.), p.y + px(18.)));
            cx.notify();
        })))
        .child(button("tb-rec-close", "x", true).on_click(cx.listener(|v, _, window, cx| close(v, window, cx))));

    // a value's box: a hairline while it is typed in, a tint under the pointer when a click would edit it
    let value_box = |id: ElementId, editing: bool, clickable: bool| div().id(id).flex_1().min_w_0().min_h(px(crate::design::geo().field_h)).px(px(8.)).py(px(6.)).flex().items_center().rounded(px(crate::design::geo().tool_r)).border_1()
        .border_color(if editing { Theme::primary() } else { transparent_black() })
        .when(clickable && !editing, |d| d.cursor_default().hover(|s| s.bg(Theme::fill_hover())));
    let input = |d: Stateful<Div>| d.children(ui.input.clone().map(|i| div().flex_1().min_w_0().child(i)));
    let empty = |text: &str| div().text_color(Theme::text_placeholder()).child(label(text));

    let primary = t.primary();
    let title = t.title(r);
    let title_cell = primary.map(|f| (rid, f.id));
    let title_editing = title_cell.is_some() && ui.editing == title_cell;
    let title_el = div().px(px(16.)).pt(px(if modal { 24. } else { 16. })).pb(px(if modal { 16. } else { 8. })).flex().text_size(px(if modal { 24. } else { 20. })).line_height(px(if modal { 32. } else { 28. })).font_weight(if modal { FontWeight::SEMIBOLD } else { FontWeight::MEDIUM })
        .child(value_box("tb-rec-title".into(), title_editing, primary.is_some_and(|f| !f.ty.computed()))
            .map(|d| if title_editing { input(d) } else if title.is_empty() { d.child(empty("未命名记录")) } else { d.child(div().w_full().child(SharedString::from(title))) })
            .when_some(title_cell.filter(|_| !title_editing), |d, cell| d.on_click(cx.listener(move |v, ev: &ClickEvent, window, cx| activate(v, cell, ev.position(), window, cx)))));

    let row = |f: &Field| {
        let (fid, val) = (f.id, r.get(f.id));
        let cell: CellId = (rid, fid);
        let editing = ui.editing == Some(cell);
        let content = match f.ty {
            _ if editing => None,
            FieldType::Checkbox => Some(checkbox(matches!(val, Value::Bool(true))).into_any_element()),
            FieldType::Rating => {
                let n = val.as_number().unwrap_or(0.);
                Some(div().flex().items_center().gap(px(2.)).children((1..=f.stars()).map(|s| div().id(("tb-rec-star", (fid as usize) << 4 | s as usize)).cursor_control()
                    .child(icon("star", 16., if (s as f64) <= n { star() } else { crate::design::color::border() }))
                    .on_click(cx.listener(move |v, _, window, cx| {
                        commit(v, true, window, cx);
                        let tid = v.table;
                        // the same star again clears it
                        v.edit(cx, |d| d.set_cells(tid, vec![(rid, fid, if s as f64 == n { Value::Empty } else { Value::Number(s as f64) })]));
                    })))).into_any_element())
            }
            FieldType::Note if !val.is_empty() => Some(notes::row_value(v, cell, val)),
            _ if val.is_empty() => Some(empty(placeholder(f.ty)).into_any_element()),
            // what the table works out is read, not edited: a shade lighter
            _ if f.ty.computed() => Some(div().w_full().opacity(0.7).child(value(base, f, val)).into_any_element()),
            FieldType::Progress => Some(div().w_full().max_w(px(260.)).child(value(base, f, val)).into_any_element()),
            _ => Some(value(base, f, val)),
        };
        div().w_full().px(px(16.)).flex().items_start().gap(px(8.))
            .child(div().flex_none().w(px(label_w)).h(px(36.)).pl(px(8.)).flex().items_center().gap(px(6.))
                .child(icon(field_glyph(f.ty), 15., Theme::icon()))
                .child(div().flex_1().min_w_0().text_color(Theme::text_caption()).overflow_hidden().whitespace_nowrap().text_ellipsis().child(ui_text(f.name.clone()))))
            .child(value_box(("tb-rec-val", fid).into(), editing, !f.ty.computed() && f.ty != FieldType::Rating)
                .map(|d| match content { Some(c) => d.child(c), None => input(d) })
                .when(!editing && !f.ty.computed(), |d| d.on_click(cx.listener(move |v, ev: &ClickEvent, window, cx| activate(v, cell, ev.position(), window, cx)))))
    };

    let fields = t.ordered_fields(view);
    let (shown, hidden): (Vec<&Field>, Vec<&Field>) = fields.into_iter().skip(1).partition(|f| !view.opts.hidden.contains(&f.id));
    let mut list = div().w_full().flex().flex_col().gap(px(2.)).child(title_el).children(shown.into_iter().map(row));
    if !hidden.is_empty() {
        list = list.child(div().px(px(16.)).pt(px(8.)).flex().child(crate::design::Button::ghost("tb-rec-hidden").sized(crate::design::ButtonSize::Xs)
            .icon(if ui.show_hidden { "triangle-down" } else { "triangle-right" }).label({ let n = hidden.len(); crate::localized_count!(n, "{n} 个隐藏字段", "{n} hidden field", "{n} hidden fields") })
            .on_click(cx.listener(|v, _, _, cx| { v.record.show_hidden = !v.record.show_hidden; cx.notify(); }))));
        if ui.show_hidden { list = list.children(hidden.into_iter().map(row)); }
    }
    list = list
        .child(div().px(px(16.)).pt(px(8.)).flex().child(div().relative().child(v.anchor("tb-rec-add")).child(ghost_btn("tb-rec-add", "plus", label("新增字段")).sized(crate::design::ButtonSize::Sm)
            .on_click(cx.listener(|v, _: &ClickEvent, window, cx| {
                commit(v, true, window, cx);
                // hung from the button, as its menus are
                v.hang_popup("tb-rec-add", crate::design::Align::Start, |v, pos| menus::add_field(v, None, pos, window, cx));
            })))))
        .when(ui.comment.is_some() && v.state.read(cx).commentable(), |d| d.child(comments_section(ui)))
        .child(div().px(px(24.)).pt(px(16.)).pb(px(24.)).text_size(px(12.)).line_height(px(18.)).text_color(Theme::text_placeholder())
            .child(format!("{} {}", label("创建于"), field::format_date(r.created, DateFmt::Dash, true)))
            .child(format!("{} {}", label("最后更新于"), field::format_date(r.modified, DateFmt::Dash, true))));

    let menu = ui.menu.map(|pos| deferred(anchored().position(pos).snap_to_window_with_margin(crate::design::menu::margin()).child(
        crate::design::Popover::new("tb-rec-menu").occlude().w(px(crate::design::menu_w::SM)).py(px(4.)).on_mouse_down_out(cx.listener(|v, _, _, cx| { v.record.menu = None; cx.notify(); }))
            .child(menu_item("tb-rec-dup", "copy", label("创建副本"), false).on_click(cx.listener(move |v, _, _, cx| {
                v.record.menu = None;
                let tid = v.table;
                v.edit(cx, |d| d.duplicate_records(tid, &[rid]));
            })))
            .child(menu_item("tb-rec-del", "bin", label("删除记录"), true).on_click(cx.listener(move |v, _, window, cx| {
                commit(v, true, window, cx);
                v.record.menu = None;
                notes::remove_records(v, vec![rid], window, cx);
            }))))).with_priority(5));

    if modal {
        // 飞书's record dialog: the page dimmed, the record centred (781×675 in a 1161×795 window, measured)
        let vp = window.viewport_size();
        let (w, h) = ((f32::from(vp.width) * 0.86).min(1200.), (f32::from(vp.height) * 0.86).min(900.));
        return deferred(anchored().position(point(px(0.), px(0.))).child(
            crate::design::scrim().id("tb-record-scrim").occlude().relative().w(vp.width).h(vp.height)
                .on_mouse_down(MouseButton::Left, cx.listener(|v, _, window, cx| close(v, window, cx)))
                .child(crate::design::Dialog::new("tb-record").w(px(w)).h(px(h)).p_0().gap_0().overflow_hidden().text_size(px(text_sm()))
                    .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                    .child(head)
                    .child(crate::design::Separator::new())
                    .child(div().id("tb-rec-body").flex_1().min_h_0().overflow_y_scroll().track_scroll(&crate::design::scroll::handle("tb-rec-body")).px(px(40.)).pb(px(24.)).child(list).child(crate::design::scroll::bar_corners("tb-rec-body", &crate::design::scroll::handle("tb-rec-body"), 0., crate::design::geo().dialog_r)))
                    .children(menu)))).with_priority(4).into_any_element();
    }
    let panel = div().id("tb-record").relative().flex_none().w(px(notes::panel_w(v))).h_full().flex().flex_col().bg(Theme::bg_body()).border_l_1().border_color(line());
    // a 笔记 cell's note: the note alone, under a page's head
    if let Some(note) = notes::pane(v, rid, cx) { return panel.child(note).child(notes::grip(v, cx)).into_any_element(); }
    panel
        .child(head)
        .child(crate::design::Separator::new())
        .child(div().id("tb-rec-body").flex_1().min_h_0().overflow_y_scroll().track_scroll(&crate::design::scroll::handle("tb-rec-body")).child(list).child(crate::design::scroll::bar_corners("tb-rec-body", &crate::design::scroll::handle("tb-rec-body"), 0., crate::design::scroll::WINDOW_R)))
        .child(notes::grip(v, cx))
        .children(menu)
        .into_any_element()
}

/// 记录详情's 评论: the record's threads, then the box for a new one (as the column's 全文评论).
fn comments_section(ui: &RecordUi) -> Div {
    div().px(px(16.)).pt(px(16.)).flex().flex_col().gap(px(8.))
        .child(crate::design::Separator::new())
        .child(div().pt(px(8.)).px(px(8.)).flex().items_center().gap(px(6.)).text_color(Theme::text_caption())
            .child(crate::design::icon("comment", 15., Theme::icon()))
            .child(if ui.cards.is_empty() { label("评论") } else { format!("{} ({})", label("评论"), ui.cards.len()) }))
        .children(ui.cards.iter().map(|c| div().w_full().child(c.clone())))
        .children(ui.comment.clone().map(|i| div().w_full().px(px(8.)).py(px(6.)).rounded(px(crate::design::geo().tool_r)).border_1().border_color(crate::design::color::input()).child(i)))
}

/// A value in 记录详情: `cell::value_view`, flush left.
fn value(base: &Base, f: &Field, v: &Value) -> AnyElement {
    match v {
        Value::Bool(b) => checkbox(*b).into_any_element(),
        Value::Number(n) if !matches!(f.ty, FieldType::Rating | FieldType::Progress) => div().w_full().line_height(px(20.)).child(ui_text(field::format_number(*n, f))).into_any_element(),
        _ => cell::value_view(base, f, v, true),
    }
}
