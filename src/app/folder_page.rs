//! The window's side of `folder_page` (its `impl Workspace`): moved here from src/folder_page.rs,
//! which keeps the feature's own types and logic.
use crate::app::Workspace; use crate::shell::RowMenu;
use crate::l10n::display_title;
use crate::store::Entry;
use crate::theme::Theme;
use crate::trash::{empty_state, list_header_text, row_hover, row_line};
use crate::design::{MenuItem, MenuSeparator, Popover};
use crate::design::Pointer;
use crate::ui::{ROW_RADIUS, icon, ui_text};
use gpui::{prelude::FluentBuilder, *};
use std::rc::Rc;
use crate::folder_page::{SORT_ROW, SORT_SUB, thumb_page_with};
use crate::app::session::fetch_card_grids;
use crate::folder_page::{CHECK_ROOM, COLS, Col, GRID_ROOM, Order, PageSort, SORTS, SortDir, SortSpec, cell_text, entry_icon, sort_col, sort_glyph, weight3};

/// Opens (`true`) or shuts a folder menu's 排序 submenu; true when that changed something.
pub(crate) type SortSubSet = Rc<dyn Fn(&mut Workspace, bool, &mut App) -> bool>;

/// `SortSubSet` for a row's menu (a folder's, a top-level folder's): its `sub`.
pub(crate) fn row_sort_sub() -> SortSubSet {
    Rc::new(|w, on, _| w.row_menu.as_mut().filter(|m| m.sub != on).map(|m| m.sub = on).is_some())
}

/// `SortSubSet` for the page's 显示 menu.
pub(crate) fn view_sort_sub() -> SortSubSet {
    Rc::new(|w, on, cx| { let changed = w.folder_page.read(cx).sort_sub != on; w.folder_page.update(cx, |p, _| p.sort_sub = on); changed })
}

impl Workspace {

    /// A list header: clicking it sorts by that column; clicking the sorted
    /// one flips the direction. Headers without an order are not clickable.
    fn sort_head(&self, id: SharedString, label: &'static str, sorted: bool, on: Option<PageSort>, order: Order, cx: &Context<Self>) -> Stateful<Div> {
        let dir = order.dir;
        div()
            .id(id)
            .relative()
            .px(px(4.))
            .flex()
            .items_center()
            .gap(px(4.))
            .rounded(px(ROW_RADIUS))
            .text_size(px(13.))
            .line_height(px(24.))
            .text_color(if sorted { Theme::text() } else { list_header_text() })
            .when(sorted, |d| d.font_weight(FontWeight::SEMIBOLD))
            .when(on.is_some(), |d| d.cursor_control().hover(|s| s.bg(Theme::fill_hover())))
            .child(crate::l10n::label(label))
            .when(sorted, |d| d.child(sort_glyph(dir, 12.)))
            .when_some(on, |d, field| d.on_click(cx.listener(move |w, _, _, cx| w.sort_open_folder(field, cx))))
    }

    /// A folder menu's 排序 row (文件夹级排序), `label` for its menu; its submenu (`folder_sort_sub`)
    /// is `open`. Off under 手动排序, which uses no folder's own sort.
    pub(crate) fn folder_sort_row(&self, id: &'static str, label: &'static str, open: bool, set: SortSubSet, cx: &mut Context<Self>) -> MenuItem {
        let manual = self.folder_page.read(cx).sort == PageSort::Manual;
        let (hover, key, click) = (set.clone(), set.clone(), set);
        // a finger on the greyed row learns why (`open_folder_sort`)
        MenuItem::new(id).icon("sort-down").label(label).submenu(true).open(open && !manual).disabled(manual && !crate::design::touch())
            .child(canvas(|b, _, _| SORT_ROW.with(|r| r.set(Some(b))), |_, _, _, _| {}).absolute().inset_0())
            .on_hover(crate::design::sub_hover(cx.listener(move |w, on: &bool, window, cx| { if *on && !w.phone(window) && hover(w, true, cx) { cx.notify(); } })))
            .opens(crate::app::docmenu::on_ws(cx, move |w, cx| { key(w, true, cx); cx.notify(); }))
            // A click opens it too (Radix's sub-trigger), which is all a finger has: a tap leaves no
            // pointer resting on the row for the hover to open it (a phone's 显示 › 仅此文件夹 never did).
            // A phone has no room beside the menu: its sheet (`folder_sort_sheet`) in their place.
            .on_click(cx.listener(move |w, _, window, cx| {
                if w.phone(window) {
                    let id = w.row_menu.as_ref().filter(|m| m.from.is_none()).map(|m| m.id.clone()).or_else(|| w.folder_current.clone());
                    if let Some(id) = id { w.open_folder_sort(&id, cx) }
                } else if !manual { click(w, true, cx); cx.notify(); }
            }))
    }

    /// For the menu holding the 排序 row: the pointer on any other row shuts its submenu (Radix),
    /// after the grace on the way to it (`design::sub_move`).
    pub(crate) fn sort_sub_shut(&self, set: SortSubSet, cx: &mut Context<Self>) -> impl Fn(&MouseMoveEvent, &mut Window, &mut App) + 'static {
        crate::design::sub_move(cx.listener(move |w, ev: &MouseMoveEvent, _, cx| {
            if SORT_ROW.with(|r| r.get()).is_some_and(|b| b.contains(&ev.position)) { return }
            if set(w, false, cx) { cx.notify(); }
        }))
    }

    /// The 排序 row's submenu, beside the row, when `open`: 跟随全局, the five automatic orders,
    /// and 升序 / 降序 once `folder` sorts on its own. Picking the order it has flips it, as the
    /// global rows do.
    pub(crate) fn folder_sort_sub(&self, folder: &str, open: bool, set: SortSubSet, cx: &mut Context<Self>) -> Option<AnyElement> {
        let row = SORT_ROW.with(|r| r.get()).filter(|_| open && self.folder_page.read(cx).sort != PageSort::Manual);
        let Some(row) = row else { SORT_SUB.with(|s| s.set(None)); return None };
        let pad = px(crate::design::menu::PAD);
        let own = self.folder_page.read(cx).own_sort(folder);
        // the menu's span across, its top a row's padding above this one: the first row levels with it;
        // lifted as far as it would reach under a phone's home indicator (the window only snaps a menu
        // back that runs off its edge, not one that stops in the safe area)
        use crate::design::menu::{PAD, ROW_H, SEP_H};
        let h = 2. * PAD + if own.is_some() { 8. * ROW_H + 2. * SEP_H } else { 6. * ROW_H + SEP_H };
        let top = row.top() - px(crate::design::menu::SUB_RISE);
        let top = top - px((h - crate::design::room(point(row.left(), top), Anchor::TopLeft)).max(0.));
        let span = Bounds::new(point(row.left() - pad, top), size(row.size.width + pad * 2., px(0.)));
        let follow = folder.to_string();
        let mut sub = Popover::new("folder-sort-sub").menu().submenu().w(px(crate::design::menu_w::SM))
            .keyboard(crate::app::docmenu::on_ws(cx, move |w, cx| { set(w, false, cx); cx.notify(); }))
            .child(canvas(|b, _, _| SORT_SUB.with(|s| s.set(Some(b))), |_, _, _, _| {}).absolute().inset_0())
            .child(MenuItem::new("folder-sort-follow").label(crate::l10n::tr("跟随全局", "Follow global")).checked(own.is_none())
                .on_click(cx.listener(move |w, _, _, cx| w.set_folder_sort(&follow, None, cx))))
            .child(MenuSeparator::new());
        for (index, field) in SORTS[1..].iter().copied().enumerate() {
            let f = folder.to_string();
            sub = sub.child(MenuItem::new(SharedString::from(format!("folder-sort-{index}"))).label(crate::l10n::label(field.label()))
                .checked(own.is_some_and(|s| s.field == field))
                .on_click(cx.listener(move |w, _, _, cx| {
                    let dir = match w.folder_page.read(cx).own_sort(&f) { Some(s) if s.field == field => s.dir.flip(), _ => field.default_dir() };
                    w.set_folder_sort(&f, Some(SortSpec { field, dir }), cx);
                })));
        }
        if let Some(spec) = own {
            sub = sub.child(MenuSeparator::new());
            for (index, dir) in [SortDir::Asc, SortDir::Desc].into_iter().enumerate() {
                let f = folder.to_string();
                sub = sub.child(MenuItem::new(SharedString::from(format!("folder-dir-{index}"))).label(dir.label()).checked(spec.dir == dir)
                    .on_click(cx.listener(move |w, _, _, cx| w.set_folder_sort(&f, Some(SortSpec { field: spec.field, dir }), cx))));
            }
        }
        Some(deferred(crate::design::beside(span, crate::design::menu::SUB_GAP, false).child(sub)).with_priority(2).into_any_element())
    }

    /// The sheet `open_folder_sort` brings up: what `folder_sort_sub` lists. A pick shows behind it
    /// at once and the sheet stays, so the direction can be picked after the order.
    pub(crate) fn folder_sort_sheet(&self, window: &Window, cx: &mut Context<Self>) -> Option<AnyElement> {
        let folder = self.folder_page.read(cx).sort_sheet.clone().filter(|_| self.phone(window))?;
        let own = self.folder_page.read(cx).own_sort(&folder);
        let pick = |id: SharedString, label: SharedString, on: bool, spec: Option<SortSpec>| {
            let f = folder.clone();
            MenuItem::new(id).label(label).checked(on).on_click(cx.listener(move |w, _, _, cx| {
                crate::platform::haptic(crate::platform::Haptic::Selection);
                w.set_folder_sort(&f, spec, cx);
            })).into_any_element()
        };
        let mut rows = vec![pick("folder-sort-follow".into(), crate::l10n::tr("跟随全局", "Follow global").into(), own.is_none(), None), MenuSeparator::new().into_any_element()];
        for (index, field) in SORTS[1..].iter().copied().enumerate() {
            let on = own.filter(|s| s.field == field);
            rows.push(pick(format!("folder-sort-{index}").into(), crate::l10n::label(field.label()).into(), on.is_some(), Some(on.unwrap_or(SortSpec { field, dir: field.default_dir() }))));
        }
        if let Some(spec) = own {
            rows.push(MenuSeparator::new().into_any_element());
            for (index, dir) in [SortDir::Asc, SortDir::Desc].into_iter().enumerate() {
                rows.push(pick(format!("folder-dir-{index}").into(), dir.label().into(), spec.dir == dir, Some(SortSpec { field: spec.field, dir })));
            }
        }
        let name = self.entries.iter().find(|e| e.id == folder).map(|e| display_title(&e.title).to_string()).unwrap_or_default();
        let title = crate::localized_format!("「{}」的排序", "Sort “{}”", name);
        Some(crate::settings::phone_sheet("folder-sort-sheet", title.into(), false, crate::settings::sheet_rows("folder-sort-list", rows), |w, _, cx| { w.folder_page.update(cx, |p, _| p.sort_sheet = None); cx.notify(); }, window, cx))
    }

    fn open_row_menu(&mut self, id: &str, key: &str, cx: &mut Context<Self>) {
        let b = self.more_bounds.borrow().get(key).copied();
        let Some(b) = b else { return };
        let (pos, corner) = crate::design::hang(b, crate::design::Align::End, None);
        self.row_menu = Some(RowMenu { id: id.to_string(), pos, corner, sub: false, batch: false, from: Some(key.to_string()) });
        cx.notify();
    }

    pub(crate) fn card_more(&self, e: &Entry, key: String, cx: &mut Context<Self>) -> crate::design::Button {
        let id = e.id.clone();
        let (rec, k2) = (self.more_bounds.clone(), key.clone());
        let open = self.row_menu.as_ref().is_some_and(|m| m.id == e.id && m.from.as_deref() == Some(key.as_str()));
        crate::design::Button::ghost(SharedString::from(key.clone()))
            .sized(crate::design::ButtonSize::Xs)
            .relative()
            .icon("ellipsis")
            .has_popup().selected(open)
            .child(canvas(move |b, _, _| {
                rec.borrow_mut().insert(key.clone(), b);
            }, |_, _, _, _| {}).absolute().inset_0())
            .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
            .on_click(cx.listener(move |w, _, _, cx| {
                cx.stop_propagation();
                w.open_row_menu(&id, &k2, cx);
            }))
    }

    /// No folder open (2.8): nothing to list or sort, a way to open one.
    pub(crate) fn render_empty(&mut self, cx: &mut Context<Self>) -> AnyElement {
        let header = crate::app::regions::page_header_with(self, div(), 18., cx);
        div().flex_1().min_w_0().h_full().flex().flex_col().child(header).child(self.empty_main(cx)).into_any_element()
    }

    fn page_row_lit(&self, entry: &Entry, cx: &App) -> bool {
        self.folder_page.read(cx).list_hover.as_ref().is_some_and(|h| *h == format!("page-row-{}", entry.id))
            || self.row_menu.as_ref().is_some_and(|m| m.id == entry.id)
    }

    pub(crate) fn render_page_list(&self, entries: &Rc<Vec<Entry>>, cx: &mut Context<Self>) -> AnyElement {
        let list_scroll = &self.folder_page.read(cx).folder_list_scroll;
        self.page_nav.cols.set(1);
        let cols: Vec<Col> = COLS.into_iter().filter(|c| !self.folder_page.read(cx).hidden_cols.contains(c)).collect();
        // The arrows and the lit title follow the order shown (文件夹级排序 included).
        let order = self.level_order(self.folder_current.as_deref(), cx);
        let sort = sort_col(order);
        // The title is sized at about three times a column.
        let title_cell = || div().flex_grow_1().flex_shrink_1().flex_basis(relative(0.)).min_w(px(200.));
        let col_cell = || div().flex_grow_1().flex_shrink_1().flex_basis(relative(0.)).max_w(px(240.)).min_w(px(120.));
        // The list: 13pt tertiary headers over a hairline; the
        // sorted column in the text colour, semibold, with its arrow.
        // A row is lit while hovered or holding its menu; the lines touching it hide.
        // its top where the grid's first row starts, 64pt down the window
        let mut header = div()
            .h(px(33.))
            .mt(px(8.))
            .flex_none()
            .flex()
            .items_center()
            .border_b_1()
            .border_color(row_line(entries.first().is_some_and(|e| self.page_row_lit(e, cx))))
            .child(
                weight3(title_cell()).pl(px(20.)).child(
                    self.sort_head(SharedString::from("page-col-title"), "标题", order.field == PageSort::Title, Some(PageSort::Title), order, cx),
                ),
            );
        for c in &cols {
            let sorted = sort == Some(*c);
            header = header.child(
                col_cell().pl(px(20.)).child(
                    self.sort_head(SharedString::from(format!("page-col-{}", c.label())), c.label(), sorted, c.sort(), order, cx),
                ),
            );
        }
        header = header.child(div().w(px(60.)).flex_none());
        let entries = entries.clone();
        // Nothing here: the illustration in the rows' place, as before the rows were virtual.
        let rows = if entries.is_empty() {
            div().id("page-rows").flex_1().min_h_0().overflow_y_scroll().track_scroll(&list_scroll.0.borrow().base_handle).px(px(24.)).pb(px(24.))
                .child(div().pt(px(72.)).child(empty_state("illus/empty-list.svg", crate::l10n::text("当前列表暂无内容")))).into_any_element()
        } else { uniform_list("page-rows", entries.len(), cx.processor(move |ws, range: std::ops::Range<usize>, _, cx| {
            ws.folder_page.read(cx).folders.clear_row_bounds();
            range.map(|i| {
                let e = &entries[i];
                let (id, id2, arm) = (e.id.clone(), e.id.clone(), e.id.clone());
                let menu_on = ws.row_menu.as_ref().is_some_and(|m| m.id == e.id);
                let check = ws.card_check(e, cx);
                let key = SharedString::from(format!("page-row-{}", e.id));
                // Carried away: its place an empty row, as a card's is.
                if ws.card_dragging(&e.id, cx) {
                    let slot = div().id(key).relative().h(px(56.)).child(ws.record_card(&e.id, cx))
                        .child(div().absolute().inset_0().rounded(px(ROW_RADIUS)).bg(Theme::fill_hover()));
                    return div().px(px(24.)).child(ws.card_motion(&e.id, slot.into_any_element(), cx)).into_any_element();
                }
                let over = ws.card_drop_over(&e.id, cx);
                let mut row = div()
                    .id(key.clone())
                    .relative().child(ws.record_card(&e.id, cx)).children(crate::devtools::anchor_probe(format!("list:{}", display_title(&e.title))))
                    .when(check.is_none(), |d| d.on_mouse_down(MouseButton::Left, cx.listener(move |w, ev: &MouseDownEvent, _, cx| w.arm_card_drag(&arm, ev.position, cx))))
                    // Touch: a long press picks the row up, as a card's.
                    .when(check.is_none() && crate::design::touch(), |d| d.child(ws.doc_card_hold(&e.id, cx)))
                    .when(over, |d| d.bg(Theme::sidebar_drop()).rounded(px(ROW_RADIUS)))
                    .h(px(56.))
                    .flex()
                    .items_center()
                    .when(i > 0, |d| d.border_t_1().border_color(row_line(ws.page_row_lit(&entries[i - 1], cx) || ws.page_row_lit(e, cx))))
                    .cursor_default()
                    .hover(row_hover)
                    .on_hover(cx.listener(move |w, on: &bool, _, cx| if w.folder_page.update(cx, |p, _| p.hover_row(&key, *on)) { cx.notify() }))
                    .when(menu_on, |d| d.bg(Theme::fill_hover()).rounded(px(ROW_RADIUS)))
                    .on_mouse_up(MouseButton::Middle, cx.listener({ let id = id.clone(); move |w, _, window, cx| if !w.batch.read(cx).on() { w.open_in(&id, crate::shell::OpenIn::Behind, window, cx); } }))
                    .on_click(cx.listener(move |w, ev: &ClickEvent, window, cx| if ev.modifiers().secondary(cx) && !w.batch.read(cx).on() { w.open_in(&id, crate::shell::OpenIn::Behind, window, cx); } else { w.card_click(&id, window, cx) }))
                    .when(check.is_none(), |d| d.on_mouse_down(
                        MouseButton::Right,
                        cx.listener(move |w, ev: &MouseDownEvent, _, cx| {
                            w.row_menu = Some(RowMenu { id: id2.clone(), pos: crate::design::menu::at_pointer(ev.position), corner: Anchor::TopLeft, sub: false, batch: false, from: None });
                            cx.notify();
                        }),
                    ))
                    .child(
                        weight3(title_cell())
                            .pl(px(24.))
                            .pr(px(16.))
                            .flex()
                            .items_center()
                            .when_some(check, |d, c| d.child(c.mr(px(12.))))
                            .child(entry_icon(e))
                            .child(div().min_w_0().text_size(px(15.)).line_height(px(22.)).overflow_hidden().whitespace_nowrap().text_ellipsis().child(ui_text(display_title(&e.title))))
                            .when(e.meta.pinned, |d| d.child(icon("pin-filled", 14., Theme::pinned()).ml(px(6.)))),
                    );
                for c in &cols {
                    row = row.child(col_cell().pl(px(24.)).text_size(px(13.)).text_color(Theme::text_caption()).whitespace_nowrap().overflow_hidden().child(cell_text(e, *c)));
                }
                row = row.child(div().w(px(60.)).flex_none().flex().justify_end().pr(px(12.)).when(!ws.batch.read(cx).on(), |d| d.child(ws.card_more(e, format!("page-more-{}", e.id), cx))));
                div().px(px(24.)).child(ws.card_motion(&e.id, row.into_any_element(), cx)).into_any_element()
            }).collect::<Vec<_>>()
        })).flex_1().min_h_0().pb(px(24.)).track_scroll(list_scroll).into_any_element() };
        div().flex_1().min_h_0().flex().flex_col().child(header.mx(px(24.)))
            .child(div().relative().flex_1().min_h_0().flex().flex_col()
                .on_mouse_move(cx.listener(|w, ev: &MouseMoveEvent, _, cx| w.track_card_press(ev, cx)))
                .child(rows).child(self.folder_page.read(cx).list_scrollbar.render(&list_scroll.0.borrow().base_handle))).into_any_element()
    }

    pub(crate) fn render_page_grid(&self, entries: &Rc<Vec<Entry>>, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let grid_scroll = &self.folder_page.read(cx).folder_grid_scroll;
        let main_w = self.pane_w(window);
        let avail = (main_w - 48.).max(1.);
        let entries = entries.clone();
        let mixed = entries.iter().any(|e| e.meta.folder.is_some() && e.note.is_none());
        // Folders spill past their cell (shadow, tab, the front flaring open), so
        // a level holding them gets more air between cells.
        let gap = if mixed { 24. } else { 16. };
        let wide_cols = (((avail + gap) / (200. + gap)).floor() as usize).max(1);
        let n = if wide_cols >= 4 { (((avail + gap) / (240. + gap)).floor() as usize).max(4) } else { (((avail + gap) / (160. + gap)).floor() as usize).clamp(1, 3) };
        // A card is always 5:6 at its column's width, a folder's too: its tab
        // inside that height, so folders and documents share top and bottom
        // edges (the maintainer, 2026-11-27).
        let col_w = (avail - gap * (n - 1) as f32) / n as f32;
        let card_h = col_w * (6. / 5.);
        let rows = entries.len().div_ceil(n);
        self.page_nav.cols.set(n);
        let grid = uniform_list("page-grid-area", rows, cx.processor(move |workspace, range: std::ops::Range<usize>, window, cx| {
            let cards: Vec<AnyElement> = range.map(|row| {
                let start = row * n;
                let end = (start + n).min(entries.len());
                div().w_full().h(px(card_h + gap)).px(px(24.)).pb(px(gap))
                    .grid().grid_cols(n as u16).gap(px(gap))
                    .children(entries[start..end].iter().map(|e| {
                        // A folder with a 正文 is a document with child pages: a document's card (#357).
                        let card = if e.meta.folder.is_some() && e.note.is_none() { workspace.render_folder_card(e, col_w, card_h, window, cx) }
                        else { workspace.render_doc_card(e, card_h, cx) };
                        workspace.card_motion(&e.id, card, cx)
                    }))
                    .into_any_element()
            }).collect();
            fetch_card_grids(cx);
            cards
        }))
        // The last row's own 16 plus 32 more: 48 below the cards at the end,
        // clear of the window's rounded corner. (32: GPUI 0.2's uniform_list
        // counted its padding twice, and the cards end where that put them.)
        // The top padding sits inside the list's clip, so a folder's papers can
        // rise above the first row without being cut off — and that clip line is
        // where a row scrolling out of sight stops. It used to sit 4pt higher,
        // the list lifted into the tab row above it, so a scrolling row drew over
        // the tabs and the buttons beside them (#238). 16 under the header (the
        // maintainer, 2026-11-26): the first row's top 64pt down the window, the list
        // view's header where it starts; rows scroll right up to the header.
        .flex_1().min_h_0().pt(px(16.)).pb(px(32.)).track_scroll(grid_scroll);
        let scroll = grid_scroll.0.borrow().base_handle.clone();
        div().relative().flex_1().min_h_0().flex().flex_col()
            .on_mouse_move(cx.listener(|w, ev: &MouseMoveEvent, _, cx| w.track_card_press(ev, cx)))
            .child(grid).child(self.folder_page.read(cx).grid_scrollbar.render(&scroll)).into_any_element()
    }

    /// A document's first page in miniature: a card's face, and the papers
    /// in a folder that show one (`folder_card.rs`). `pad`: its margin.
    pub(crate) fn thumb_page(&self, e: &Entry, pad: f32, cx: &App) -> Div {
        let thumb = self.thumb(e, cx);
        thumb_page_with(e, &thumb, pad, 0., GRID_ROOM)
    }

    pub(crate) fn render_doc_card(&self, e: &Entry, card_h: f32, cx: &mut Context<Self>) -> AnyElement { self.render_doc_card_with(e, card_h, true, cx) }

    /// `drag`: pressed, it starts a drag (not in a 瀑布流, whose order is the sort's).
    pub(crate) fn render_doc_card_with(&self, e: &Entry, card_h: f32, drag: bool, cx: &mut Context<Self>) -> AnyElement {
            const RING: f32 = 3.;
            let id = e.id.clone();
            let id2 = e.id.clone();
            let thumb = self.thumb(e, cx);
            let radius = 32.;
            let menu_on = self.row_menu.as_ref().is_some_and(|m| m.id == e.id);
            let check = self.card_check(e, cx);
            // 批量管理: the title steps aside for the checkbox, which sits on its first line.
            let page = thumb_page_with(e, &thumb, 18., if check.is_some() { CHECK_ROOM } else { 0. }, card_h);
            let arm = e.id.clone();
            // Carried away as a paper: its place stays as an empty slot of the
            // card's shape (no page, no cover), so nothing half-shows through.
            if self.card_dragging(&e.id, cx) {
                return div().id(SharedString::from(format!("page-card-{}", e.id))).w_full().min_w_0().h(px(card_h)).relative()
                    .child(self.record_card(&e.id, cx))
                    .child(crate::ui::squircle_surface(radius, Theme::fill_hover()).size_full())
                    .into_any_element();
            }
                div()
                    .id(SharedString::from(format!("page-card-{}", e.id)))
                    .when(check.is_none() && drag, |d| d.on_mouse_down(MouseButton::Left, cx.listener(move |w, ev: &MouseDownEvent, _, cx| w.arm_card_drag(&arm, ev.position, cx))))
                    .child(self.record_card(&e.id, cx)).children(crate::devtools::anchor_probe(format!("card:{}", display_title(&e.title))))
                    .when(check.is_none(), |d| d.child(self.doc_card_hold(&e.id, cx)))
                    .w_full().min_w_0().h(px(card_h)).relative().group("page-card")
                    .flex_none()
                    // A loose sheet on a folder page: squircle corners, a 0.5pt
                    // hairline and the faintest lift; hover darkens the hairline.
                    .cursor_control()
                    // Inset as the folder card's shadow box is (6 a side, 10 from the top).
                    .child(div().absolute().left(px(6.)).right(px(6.)).top(px(10.)).bottom_0().rounded(px(radius * 0.6)).shadow(crate::design::shadow::sheet()))
                    .on_mouse_up(MouseButton::Middle, cx.listener({ let id = id.clone(); move |w, _, window, cx| if !w.batch.read(cx).on() { w.open_in(&id, crate::shell::OpenIn::Behind, window, cx); } }))
                    .on_click(cx.listener(move |w, ev: &ClickEvent, window, cx| if ev.modifiers().secondary(cx) && !w.batch.read(cx).on() { w.open_in(&id, crate::shell::OpenIn::Behind, window, cx); } else { w.card_click(&id, window, cx) }))
                    .when(check.is_none(), |d| d.on_mouse_down(
                        MouseButton::Right,
                        cx.listener(move |w, ev: &MouseDownEvent, _, cx| {
                            w.row_menu = Some(RowMenu { id: id2.clone(), pos: crate::design::menu::at_pointer(ev.position), corner: Anchor::TopLeft, sub: false, batch: false, from: None });
                            cx.notify();
                        }),
                    ))
                    .child(crate::ui::squircle_surface(radius, Theme::bg_body()).size_full().overflow_hidden().child(page.relative()))
                    .child(crate::ui::squircle_outline(radius, 0.5, Theme::line_sheet()))
                    // Hovered, or its menu open: a soft grey ring around the card.
                    .child(div().absolute().left(px(-RING)).right(px(-RING)).top(px(-RING)).bottom(px(-RING))
                        .when(!menu_on, |d| d.opacity(0.).group_hover("page-card", |s| s.opacity(1.)))
                        .child(crate::ui::squircle_outline(radius + RING, RING, Theme::ring_sheet())))
                    .when_some(check, |d, c| d.child(div().absolute().top(px(18.)).left(px(18.)).h(px(20.)).flex().items_center().child(c)))
                    .when(!self.batch.read(cx).on() && !crate::design::touch(), |d| d.child(
                        div().absolute().top(px(8.)).right(px(8.))
                            .when(!menu_on, |d| d.opacity(0.).group_hover("page-card", |s| s.opacity(1.)))
                            .child(self.card_more(e, format!("page-gmore-{}", e.id), cx).rounded_full().bg(Theme::bg_overlay())),
                    ))
            .into_any_element()
    }

    /// 显示设置 and the sort dropdown: the menu panel; the sort item is a
    /// native menu row.
    pub(crate) fn render_page_menus(&self, window: &Window, cx: &mut Context<Self>) -> Vec<AnyElement> {
        let mut out = vec![];
        if !matches!(self.view, crate::shell::View::Default | crate::shell::View::Folder) {
            return out;
        }
        let place = |pos: Point<Pixels>, corner: Anchor, menu: Popover| {
            deferred(anchored().anchor(corner).position(pos).snap_to_window_with_margin(crate::design::menu::margin()).child(menu.fit(crate::design::room(pos, corner)))).with_priority(2).into_any_element()
        };
        if self.folder_page.read(cx).view_menu && let Some(b) = self.folder_page.read(cx).anchor("page-view") {
            let (pos, corner) = crate::design::hang(b, crate::design::Align::End, None);
            out.push(place(pos, corner, self.view_menu(self.phone_pages(window, cx), cx)));
            if let Some(folder) = self.folder_current.as_deref() { out.extend(self.folder_sort_sub(folder, self.folder_page.read(cx).sort_sub, view_sort_sub(), cx)); }
        }
        out
    }
}
