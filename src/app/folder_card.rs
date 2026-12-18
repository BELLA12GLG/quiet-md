//! The window's side of `folder_card` (its `impl Workspace`): moved here from src/folder_card.rs,
//! which keeps the feature's own types and logic.
use fdl_core::vfs::PathExt as _;
use crate::app::Workspace; use crate::shell::RowMenu;
use crate::design::Pointer;
use crate::l10n::display_title;
use crate::store::Entry;
use crate::theme::{self, Theme, craft, ca};
use crate::ui::{TipExt, icon, ui_text};
use gpui::{prelude::FluentBuilder, *};
use std::collections::HashMap;
use web_time::Instant;
use crate::folder_card::{ART_H, ART_W, Face, FileDrop, FolderFx, PAPERS, Paper, Papers, Pose, TAB, back_plate, glass, seed};

impl Workspace {
    fn folder_papers(&self, id: &str, front: Option<&String>, cx: &App) -> (Vec<Entry>, usize) {
        let key = self.entries.generation();
        let mut p = self.folder_page.read(cx).folders.papers.borrow_mut();
        if p.key != Some(key) {
            let _s = crate::devtools::span("papers-index");
            let mut children: HashMap<String, Vec<usize>> = HashMap::new();
            for (i, e) in self.entries.iter().enumerate() {
                if let Some(parent) = &e.meta.parent { children.entry(parent.clone()).or_default().push(i); }
            }
            *p = Papers { key: Some(key), children, cards: HashMap::new() };
        }
        if let Some(c) = p.cards.get(&(id.to_string(), front.cloned())) { return c.clone(); }
        let n = p.children.get(id).map_or(0, Vec::len);
        // Papers stand for documents. A folder drawn as a paper reads as a note
        // with the folder's name on it, so only documents are painted — but a
        // folder usually holds folders for a while before a document appears,
        // and its documents usually sit deeper, so look all the way down and
        // paint the newest ones (#123).
        let mut kids: Vec<&Entry> = vec![];
        self.documents_below(&p.children, id, &mut kids, 0);
        kids.sort_by(|a, b| {
            let lead = |e: &Entry| front.is_some_and(|f| *f == e.id);
            lead(b).cmp(&lead(a)).then(b.meta.opened.max(b.meta.modified).cmp(&a.meta.opened.max(a.meta.modified)))
        });
        let card = (kids.into_iter().take(PAPERS).cloned().collect(), n);
        p.cards.insert((id.to_string(), front.cloned()), card.clone());
        card
    }

    /// Every document anywhere under `id`, newest first once sorted by the caller.
    fn documents_below<'a>(&'a self, children: &HashMap<String, Vec<usize>>, id: &str, out: &mut Vec<&'a Entry>, depth: usize) {
        // A folder that contains itself would otherwise recurse forever.
        if depth > 32 {
            return;
        }
        for &i in children.get(id).map_or(&[][..], Vec::as_slice) {
            let e = &self.entries[i];
            if e.meta.folder.is_some() {
                self.documents_below(children, &e.id, out, depth + 1);
            } else {
                out.push(e);
            }
        }
    }

    /// `w`: the grid's column width, this frame's (the recorded bounds are last
    /// frame's, stale for a frame after the sidebar opens or closes).
    pub(crate) fn render_folder_card(&mut self, e: &Entry, w: f32, card_h: f32, window: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        self.folder_card(e, w, card_h, true, window, cx)
    }

    /// The card with its name alone, no count under it: the 瀑布流's row of subfolders.
    pub(crate) fn render_folder_card_named(&mut self, e: &Entry, w: f32, card_h: f32, window: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        self.folder_card(e, w, card_h, false, window, cx)
    }

    fn folder_card(&mut self, e: &Entry, w: f32, card_h: f32, counted: bool, window: &mut Window, cx: &mut Context<Self>) -> AnyElement {
        let id = e.id.clone();
        let h = card_h;
        // Carried away: its place an empty slot of a card's shape, below the tab as a document's.
        if self.card_dragging(&id, cx) {
            return div().id(SharedString::from(format!("page-folder-{id}"))).relative().w_full().min_w_0().h(px(h)).flex().flex_col().justify_end()
                .child(self.record_card(&id, cx))
                .child(crate::ui::squircle_surface(32., Theme::fill_hover()).w_full().h(px(h * (1. - TAB))))
                .into_any_element();
        }
        // Touch has no hover: a tap only opens the folder (the papers rise for a card held over it).
        let hot = self.folder_page.read(cx).folders.hovered.as_ref() == Some(&id) && self.folder_page.read(cx).folders.drag.is_none() && !crate::design::touch();
        let over = self.folder_page.read(cx).folders.drag.as_ref().is_some_and(|d| d.started && !d.returning && d.over.as_ref() == Some(&id)) || self.file_drop_over(&id, cx);
        let front = self.folder_page.read(cx).folders.fx.get(&id).and_then(|f| f.front.clone());
        let (kids, count) = self.folder_papers(&id, front.as_ref(), cx);
        // A folder of pictures and no pages: its papers are its first pictures, the front one shown
        // and the two behind it blank, like prints in a stack (`masonry::folder_cover`).
        let (photos, pictured) = self.folder_cover(&id, if kids.is_empty() { PAPERS } else { 0 }, cx);
        let count = count + pictured;

        // ---- Springs.
        let mut fx = self.folder_page.update(cx, |p, _| p.folders.fx.remove(&id)).unwrap_or_else(FolderFx::new);
        let now = Instant::now();
        let dt = fx.last.replace(now).map_or(1. / 120., |t| now.duration_since(t).as_secs_f32().min(0.032));
        fx.open.to = if hot || over { 1. } else { 0. };
        fx.mouth.to = if over { 1. } else { 0. };
        for p in &mut fx.papers { p.to = fx.open.to + 0.35 * fx.mouth.to; }
        let mut moving = fx.open.step(dt) | fx.mouth.step(dt) | fx.dip.step(dt);
        for p in &mut fx.papers { moving |= p.step(dt); }
        let (o, m, dip) = (fx.open.p, fx.mouth.p, fx.dip.p);
        let lift = -5. * o - 2. * m + 3. * dip;
        let pose_of = |i: usize, r: f32| -> Paper {
            // (dx, top, tilt°) at rest; how far hover moves them; how far a held card parts them.
            let (rest, rise, part) = [
                // Kept inside the card: tilted corners stay clear of the neighbours.
                ((0.0, 0.16, 0.0), (0.0, -0.07, 0.0), (0.0, -0.03, 0.0)),
                ((0.03, 0.135, 2.5), (0.03, -0.055, 2.0), (0.01, -0.02, 1.5)),
                ((-0.035, 0.115, -3.0), (-0.03, -0.05, -2.5), (-0.01, -0.02, -1.5)),
            ][i];
            let (pw, ph) = (0.80 * w, 0.64 * h);
            let dx = (rest.0 + rise.0 * r + part.0 * m) * w;
            let top = (rest.1 + rise.1 * r + part.1 * m) * h + lift;
            Paper { cx: w / 2. + dx, cy: top + ph / 2., w: pw, h: ph, rot: (rest.2 + rise.2 * r + part.2 * m).to_radians(), seed: 0 }
        };
        let mut papers: Vec<Paper> = if photos.is_empty() { kids.iter().enumerate().map(|(i, k)| Paper { seed: seed(&k.id), ..pose_of(i, fx.papers[i].p) }).collect() }
            else { photos.iter().enumerate().map(|(i, p)| Paper { seed: seed(&p.to_string_lossy()), ..pose_of(i, fx.papers[i].p) }).collect() };
        if let Some((aid, s)) = &mut fx.arrival {
            let t = pose_of(0, fx.papers[0].p);
            s.target = [t.cx - t.w / 2., t.cy - t.h / 2., t.w, t.h];
            let still = !s.step(dt);
            moving |= !still;
            if let Some(first) = papers.first_mut().filter(|_| kids.first().is_some_and(|k| &k.id == aid)) {
                let [x, y, pw, ph] = s.p;
                *first = Paper { cx: x + pw / 2., cy: y + ph / 2., w: pw, h: ph, rot: 0., seed: first.seed };
            }
            if still { fx.arrival = None; }
        }
        self.folder_page.update(cx, |p, _| { p.folders.fx.insert(id.clone(), fx); });
        if moving { window.request_animation_frame(); }
        let lean = 0.03 * h * o + 0.045 * h * m + 0.05 * h * dip;
        let pose = Pose { w, h, lift, open: o, yl: 0.49 * h + lean, yr: 0.54 * h + lean, inset: -(3. * o + 7. * m), papers };

        // ---- Elements: back canvas, the front paper's title, the glass, the labels.
        let record = self.folder_page.read(cx).folders.bounds.clone();
        let rid = id.clone();
        // The front paper is never tilted, so it carries the document's real first page.
        let front_face = if kids.first().is_some_and(|k| k.meta.folder.is_none()) || !photos.is_empty() { Face::Content } else { Face::Titled };
        let blank = !photos.is_empty();
        let back = { let pose = pose.clone(); canvas(move |b, _, _| { record.borrow_mut().insert(rid.clone(), b); }, move |b, _, window, _| {
            back_plate(b.origin, &pose, window);
            for (i, p) in pose.papers.iter().enumerate().rev() { p.paint(b.origin, if i == 0 || blank { front_face } else { Face::Sketch }, window); }
        }).absolute().inset_0() };
        let photo = pose.papers.first().zip(photos.first()).map(|(p, path)| {
            // a hairline inside the print's edge, so a white picture still reads as a print
            div().absolute().left(px(p.cx - p.w / 2.)).top(px(p.cy - p.h / 2.)).w(px(p.w)).h(px(p.h)).p(px(4.)).rounded(px(10.)).overflow_hidden()
                .child(crate::pictures::picture(path, p.w.max(p.h)).size_full().rounded(px(7.)).object_fit(ObjectFit::Cover))
        });
        let title = pose.papers.first().zip(kids.first()).map(|(p, k)| if front_face == Face::Content {
            div().absolute().left(px(p.cx - p.w / 2.)).top(px(p.cy - p.h / 2.)).w(px(p.w)).h(px(p.h)).rounded(px(10.)).overflow_hidden()
                .child(self.thumb_page(k, 12., cx))
        } else {
            div().absolute().left(px(p.cx - p.w / 2. + 12.)).top(px(p.cy - p.h / 2. + 10.)).w(px(p.w - 24.))
                .flex().items_center().gap(px(4.)).overflow_hidden()
                .text_size(px(11.)).line_height(px(16.)).font_weight(FontWeight::SEMIBOLD).text_color(Theme::text())
                .when_some(k.icon.clone(), |d, em| d.child(div().flex_none().child(em)))
                .when(k.meta.folder.is_some(), |d| d.child(icon("folder", 12., Theme::icon())))
                .child(div().min_w_0().overflow_hidden().whitespace_nowrap().text_ellipsis().child(ui_text(display_title(&k.title))))
        });
        let front_glass = { let pose = pose.clone(); canvas(|_, _, _| {}, move |b, _, window, _| glass(b.origin, &pose, window)).absolute().inset_0() };
        let menu_on = self.row_menu.as_ref().is_some_and(|r| r.id == id);
        // The buttons come with hover only, not under a carried card.
        let reveal = if menu_on { 1. } else { (o - m).clamp(0., 1.) };
        let (open_id, menu_id, new_id) = (id.clone(), id.clone(), id.clone());
        let hover_id = id.clone();
        // Named alone, the buttons float over the label's end and the name gives way to them only
        // as they come, so a narrow card's name reads whole at rest.
        let float = !counted && !self.batch.read(cx).on();
        let room = if float { reveal * (2. * crate::design::geo().tool_h + 8.) } else { 0. };
        let label = div().absolute().left(px(16.)).right(px(14.)).bottom(px(14. - lift)).flex().items_end().gap(px(8.))
            .child(div().flex_1().min_w_0().mr(px(room)).flex().flex_col()
                .child(div().text_size(px(15.)).line_height(px(22.)).font_weight(FontWeight::SEMIBOLD).text_color(Theme::text())
                    .overflow_hidden().whitespace_nowrap().text_ellipsis().child(ui_text(display_title(&e.title))))
                .when(counted, |d| d.child(div().text_size(px(12.)).line_height(px(18.)).text_color(Theme::text_caption())
                    .child(crate::localized_count!(count, "{} 项", "{} item", "{} items", count)))))
            // touch: no hover to show them by (a long press is the folder's menu), and they would take the name's room
            .when(!self.batch.read(cx).on() && !crate::design::touch(), |d| d.child(div().flex().items_end().gap(px(8.)).when(float, |b| b.absolute().right_0().bottom_0())
                // Outline buttons floating on the tile, round.
                .child(crate::design::Button::outline(SharedString::from(format!("page-fnew-{id}"))).sized(crate::design::ButtonSize::Tool).rounded_full().opacity(reveal)
                    .tip(crate::l10n::tr("新建文档", "New document"), None)
                    .child(crate::design::icon("plus", 16., crate::design::color::muted_foreground()).with_transformation(Transformation::scale(size(0.7 + 0.3 * reveal, 0.7 + 0.3 * reveal))))
                    .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                    .on_click(cx.listener(move |w, _, window, cx| { cx.stop_propagation(); w.new_child(&new_id, window, cx); })))
                .child(self.card_more(e, format!("page-fmore-{id}"), cx).variant(crate::design::ButtonVariant::Outline).sized(crate::design::ButtonSize::Tool).rounded_full().opacity(reveal))));
        // 批量管理: checked like a document card, its box where a card's is (12 into the folder's body).
        let check = self.card_check(e, cx).map(|c| div().absolute().left(px(12.)).top(px(TAB * h + 12. + lift)).child(c));
        div().id(SharedString::from(format!("page-folder-{id}"))).relative().w_full().min_w_0().h(px(h)).cursor_control()
            .on_hover(cx.listener(move |w, on: &bool, _, cx| {
                if *on { w.folder_page.update(cx, |p, _| p.folders.hovered = Some(hover_id.clone())); }
                else if w.folder_page.read(cx).folders.hovered.as_ref() == Some(&hover_id) { w.folder_page.update(cx, |p, _| p.folders.hovered = None); }
                cx.notify();
            }))
            .on_mouse_down(MouseButton::Left, cx.listener({ let id = id.clone(); move |w, ev: &MouseDownEvent, _, cx| {
                // A press sinks the front a little; the release springs it back (not a tap, which just opens it).
                if !crate::design::touch() { w.folder_page.update(cx, |p, _| if let Some(f) = p.folders.fx.get_mut(&id) { f.dip.v += 2.2; }); }
                // Picked up like a document card (not in 批量管理, where a press checks it).
                if !w.batch.read(cx).on() { w.arm_card_drag(&id, ev.position, cx); }
                cx.notify();
            }}))
            .on_mouse_up(MouseButton::Middle, cx.listener({ let id = open_id.clone(); move |w, _, window, cx| if !w.batch.read(cx).on() { w.open_in(&id, crate::shell::OpenIn::Behind, window, cx); } }))
            .on_click(cx.listener(move |w, ev: &ClickEvent, window, cx| if w.batch.read(cx).on() { w.card_click(&open_id, window, cx) } else { w.open_in(&open_id, crate::shell::OpenIn::click(&ev.modifiers(), cx), window, cx); }))
            .when(!self.batch.read(cx).on(), |d| d
                .on_mouse_down(MouseButton::Right, cx.listener(move |w, ev: &MouseDownEvent, _, cx| {
                    w.row_menu = Some(RowMenu { id: menu_id.clone(), pos: crate::design::menu::at_pointer(ev.position), corner: Anchor::TopLeft, sub: false, batch: false, from: None });
                    cx.notify();
                })))
            .child(back).children(photo).children(title).child(front_glass).child(label).children(check)
            // Touch: a long press picks it up (a phone's page: its menu first, `phone.rs`).
            .when(!self.batch.read(cx).on() && crate::design::touch(), |d| d.child(self.doc_card_hold(&id, cx)))
            .children(crate::devtools::anchor_probe(format!("card:{}", display_title(&e.title))))
            .into_any_element()
    }
}

impl Workspace {
    /// Files dragged over a folder's page (the pointer, the folder
    /// card under it, whether it is over the tray).
    pub(crate) fn file_drag_move(&mut self, ev: &DragMoveEvent<ExternalPaths>, cx: &mut Context<Self>) {
        // Every listener hears every move: off the page (over the sidebar) it steps back.
        if !ev.bounds.contains(&ev.event.position) {
            if self.folder_page.update(cx, |p, _| p.folders.file_drop.as_mut().map(|d| d.leave()).is_some()) { cx.notify(); }
            return;
        }
        let paths = ev.drag(cx).paths().to_vec();
        self.file_drag_at(ev.event.position, paths, cx);
    }

    /// `file_drag_move` from a position and the dragged paths (scripted runs too).
    pub(crate) fn file_drag_at(&mut self, at: Point<Pixels>, paths: Vec<std::path::PathBuf>, cx: &mut Context<Self>) {
        if !matches!(self.view, crate::shell::View::Default | crate::shell::View::Folder) { return; }
        let fresh = self.folder_page.read(cx).folders.file_drop.as_ref().is_none_or(|d| d.landed.is_some());
        if fresh { self.folder_page.update(cx, |p, _| p.folders.file_drop = Some(FileDrop::new(paths))); }
        let shown = self.level_entries(self.folder_current.as_deref(), cx);
        let over = shown.iter().filter(|e| e.meta.folder.is_some() && e.note.is_none())
            .find(|e| self.folder_page.read(cx).folders.bounds.borrow().get(&e.id).is_some_and(|b| b.contains(&at)))
            .map(|e| e.id.clone());
        let moved = self.folder_page.update(cx, |p, _| {
            let folders = &mut p.folders;
            let Some(d) = folders.file_drop.as_mut() else { return false };
            d.leaving = false;
            if over != d.over {
                // The folder notices, as it does for a dragged card.
                if let Some(f) = over.as_ref().and_then(|k| folders.fx.get_mut(k)) { f.dip.v -= 1.6; }
                d.over = over;
            }
            d.at = at;
            d.inside = d.zone.get().is_some_and(|z| z.contains(&at));
            true
        });
        if !moved { return }
        cx.notify();
    }

    /// Let go over the list: import into the folder under the pointer, the
    /// folder page shown, or the top of 我的文档; nothing to import, a shake.
    pub(crate) fn file_dropped(&mut self, paths: &ExternalPaths, window: &mut Window, cx: &mut Context<Self>) {
        self.file_drop_paths(paths.paths().to_vec(), window, cx);
    }

    pub(crate) fn file_drop_paths(&mut self, paths: Vec<std::path::PathBuf>, window: &mut Window, cx: &mut Context<Self>) {
        if !matches!(self.view, crate::shell::View::Default | crate::shell::View::Folder) { return; }
        // The first listing still running: Markdown files and folders open where they are, as from the Finder.
        if self.store.loading() {
            self.folder_page.update(cx, |p, _| p.folders.file_drop = None);
            let open: Vec<_> = paths.into_iter().filter(|p| p.fs_is_dir() || crate::local_files::is_markdown_path(p)).collect();
            if open.is_empty() { self.still_loading(cx); } else { self.open_paths(&open, crate::local_files::Landing::Tab, window, cx); }
            return;
        }
        if self.folder_page.read(cx).folders.file_drop.is_none() { self.folder_page.update(cx, |p, _| p.folders.file_drop = Some(FileDrop::new(paths))); }
        let page = if self.view == crate::shell::View::Folder { self.folder_current.clone() } else { None };
        // None: no drop; Some(None): nothing to import, a shake
        let landed = self.folder_page.update(cx, |fp, _| {
            let folders = &mut fp.folders;
            let d = folders.file_drop.as_mut()?;
            if d.importable() == 0 {
                d.shake.v += 34.;
                d.leaving = true;
                return Some(None);
            }
            let target = d.over.clone().or(page);
            d.landed = Some(target.clone());
            d.drop_at = d.at;
            d.land.to = 1.;
            d.dip.v += 5.5;
            if let Some(f) = d.over.as_ref().and_then(|k| folders.fx.get_mut(k)) { f.dip.v += 5.5; }
            // Files and folders in one import: one at a time, a second would be dropped while the first runs.
            let paths: Vec<_> = d.paths.iter().filter(|p| p.fs_is_dir() || crate::local_files::is_markdown_path(p) || p.extension().is_some_and(|x| x.eq_ignore_ascii_case("xml"))
                || crate::transfer::is_csv_path(p) || crate::transfer::is_siyuan_zip(p)).cloned().collect();
            Some(Some((target, paths)))
        });
        let Some(landed) = landed else { return };
        let Some((target, paths)) = landed else { cx.notify(); return };
        if !paths.is_empty() { self.import_paths(&paths, target, false, window, cx); }
        cx.notify();
    }

    pub(crate) fn file_drop_over(&self, id: &str, cx: &App) -> bool {
        self.folder_page.read(cx).folders.file_drop.as_ref().is_some_and(|d| d.landed.is_none() && !d.leaving && d.importable() > 0 && d.over.as_deref() == Some(id))
    }

    /// The veil and the tray, over the page while files are dragged in.
    pub(crate) fn render_file_drop(&mut self, window: &mut Window, cx: &mut Context<Self>) -> Option<AnyElement> {
        if !matches!(self.view, crate::shell::View::Default | crate::shell::View::Folder) { self.folder_page.update(cx, |p, _| p.folders.file_drop = None); return None; }
        let dragging = cx.has_active_drag() || crate::devtools::file_drag();
        let target_title = |w: &Self, id: Option<&String>| id.and_then(|id| w.entries.iter().find(|e| &e.id == id)).map(|e| display_title(&e.title))
            .unwrap_or_else(|| w.front_top_name());
        let page = if self.view == crate::shell::View::Folder { self.folder_current.clone() } else { None };
        let d = self.folder_page.read(cx).folders.file_drop.as_ref()?;
        let place = target_title(self, d.landed.clone().flatten().as_ref().or(d.over.as_ref()).or(page.as_ref()));
        // None: the tray is gone
        let shown = self.folder_page.update(cx, |p, _| {
            let d = p.folders.file_drop.as_mut()?;
            let el = file_drop_layer(d, dragging, place.into(), window);
            if el.is_none() { p.folders.file_drop = None; }
            Some(el)
        })?;
        if shown.is_none() { cx.notify(); }
        shown
    }
}

/// The veil and the tray of files dragged in, `d` stepped a frame on; None once they're gone.
fn file_drop_layer(d: &mut FileDrop, dragging: bool, place: SharedString, window: &mut Window) -> Option<AnyElement> {
    // The drag went away without a drop here (left the window, or let go elsewhere).
    if !dragging && d.landed.is_none() { d.leaving = true; }
    let now = Instant::now();
    let dt = d.last.replace(now).map_or(1. / 120., |t| now.duration_since(t).as_secs_f32().min(0.032));
    let reject = d.importable() == 0;
    // Over a folder card (and after a drop into one) the folder answers; the tray steps back.
    let over = d.over.is_some() && !reject && d.landed.as_ref().is_none_or(|t| t.is_some() && *t == d.over);
    d.show.to = if d.leaving { 0. } else { 1. };
    d.veil.to = if d.leaving { 0. } else if over { 0.12 } else { 1. };
    d.arm.to = if !reject && !d.leaving && (d.inside || d.landed.is_some()) { 1. } else { 0. };
    for (i, r) in d.rise.iter_mut().enumerate() { r.to = if d.leaving && d.landed.is_none() { 0. } else { 1. - 0.12 * i as f32 }; }
    let zone = d.zone.get();
    d.tilt.target = match zone.filter(|_| d.inside && d.landed.is_none()) {
        Some(z) => [((d.at.x - z.center().x) / (z.size.width / 2.)).clamp(-1., 1.), ((d.at.y - z.center().y) / (z.size.height / 2.)).clamp(-1., 1.)],
        None => [0., 0.],
    };
    for f in [&mut d.show, &mut d.veil, &mut d.arm, &mut d.dip, &mut d.land, &mut d.shake] { f.step(dt); }
    d.tilt.step(dt);
    for r in &mut d.rise { r.step(dt); }
    // Landed and settled: the tray goes.
    if d.landed.is_some() && d.land.p > 0.97 && !d.leaving { d.leaving = true; }
    if d.leaving && d.show.p < 0.01 && d.veil.p < 0.01 { return None; }
    // The tray breathes while it waits, so it draws every frame while shown.
    window.request_animation_frame();

    // ---- The illustration's pose.
    // `lit`: the pane's glow, full while the pointer is over it. The glass folder
    // opens only a little with it, so it keeps its shape.
    let (show, lit, land, dip) = (d.show.unit(), d.arm.p, d.land.p, d.dip.p);
    let arm = 0.3 * lit;
    let t = d.born.elapsed().as_secs_f32();
    let breath = 0.5 + 0.5 * (t * std::f32::consts::TAU / 1.8).sin();
    let shake = d.shake.p * (t * 46.).sin() * 0.35;
    let n = d.importable().clamp(1, PAPERS);
    let (w, h) = (ART_W, ART_H);
    let (o, m) = (arm.max(0.35 * show), arm);
    let lift = -5. * o - 2. * m + 3. * dip + 6. * land;
    let [tx, ty] = d.tilt.p;
    let pose_of = |i: usize, r: f32| -> Paper {
        let (rest, rise, part) = [
            ((0.0, 0.16, 0.0), (0.0, -0.07, 0.0), (0.0, -0.03, 0.0)),
            ((0.03, 0.135, 2.5), (0.03, -0.055, 2.0), (0.06, -0.02, 4.0)),
            ((-0.035, 0.115, -3.0), (-0.03, -0.05, -2.5), (-0.06, -0.02, -4.0)),
        ][i];
        let (pw, ph) = (0.62 * w, 0.62 * h);
        // Out of the folder by `r`, higher while armed, sunk back in by `land`.
        let up = r * (1.6 + 1.1 * arm) - 2.4 * land;
        let dx = (rest.0 + rise.0 * up + part.0 * m) * w + tx * (5. + 3. * i as f32) * (1. - land);
        let top = (rest.1 + rise.1 * up + part.1 * m) * h + lift + ty * 3. * (1. - land);
        Paper { cx: w / 2. + dx, cy: top + ph / 2., w: pw, h: ph, rot: (rest.2 + rise.2 * up + part.2 * m + 2.5 * tx * (1. - land)).to_radians(), seed: 7 + i as u64 }
    };
    let papers: Vec<Paper> = (0..n).map(|i| pose_of(i, d.rise[i].p)).collect();
    let lean = 0.03 * h * o + 0.045 * h * m + 0.05 * h * dip;
    let pose = Pose { w, h, lift, open: o, yl: 0.49 * h + lean, yr: 0.54 * h + lean, inset: -(3. * o + 7. * m), papers };
    let tag = d.tag();
    // The front paper's name: the first file of the kind it shows.
    let first = d.paths.iter().find(|p| match tag { Some("MD") => crate::local_files::is_markdown_path(p), Some("CSV") => crate::transfer::is_csv_path(p), Some(_) => p.extension().is_some_and(|x| x.eq_ignore_ascii_case("xml")), None => p.fs_is_dir() })
        .or(d.paths.first()).and_then(|p| p.file_name()).map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let summary = d.summary();
    let record = d.zone.clone();
    let (at, drop_at, landed, veil_p, shake_x) = (d.at, d.drop_at, d.landed.is_some(), d.veil.p, shake * 18.);

    // ---- Elements.
    let accent = Theme::primary();
    let quiet = if reject { 1. } else { 0. };
    let (title, sub) = if reject {
        (crate::l10n::tr("这些文件不能导入", "These files can't be imported").to_string(), crate::l10n::tr("支持 Markdown、DocxXML 文件和文件夹", "Markdown, DocxXML files and folders are supported").to_string())
    } else if d.landed.is_some() {
        (crate::localized_format!("已复制到「{}」", "Copied into “{}”", place), crate::l10n::tr("原文件没有改动", "The originals are untouched").to_string())
    } else {
        // 导入 copies: say so where the drop lands, and that the originals stay as they are.
        let _ = over;
        (crate::localized_format!("松手即复制到「{}」", "Release to copy into “{}”", place), crate::localized_format!("{} · 原文件不变", "{} · originals untouched", summary))
    };
    let back = { let pose = pose.clone(); canvas(|_, _, _| {}, move |b, _, window, _| {
        back_plate(b.origin, &pose, window);
        // The front paper is the first file: its kind and name in place of a heading.
        for (i, p) in pose.papers.iter().enumerate().rev() { p.paint(b.origin, if i == 0 { Face::Titled } else { Face::Sketch }, window); }
    }).absolute().inset_0() };
    let chip = pose.papers.first().copied().map(|p| div().absolute().left(px(p.cx - p.w / 2. + 10.)).top(px(p.cy - p.h / 2. + 9.)).w(px(p.w - 20.))
        .flex().items_center().gap(px(5.)).overflow_hidden()
        .map(|d| match tag {
            Some(t) => d.child(div().flex_none().px(px(4.)).h(px(14.)).rounded(px(4.)).bg(accent).flex().items_center()
                .text_size(px(8.5)).line_height(px(12.)).font_weight(FontWeight::BOLD).text_color(gpui::white()).child(t)),
            None => d.child(icon("folder", 12., Theme::icon())),
        })
        .child(div().min_w_0().overflow_hidden().whitespace_nowrap().text_ellipsis().text_size(px(10.)).line_height(px(14.))
            .font_weight(FontWeight::SEMIBOLD).text_color(Theme::text()).child(ui_text(first.clone()))));
    let front = { let pose = pose.clone(); canvas(|_, _, _| {}, move |b, _, window, _| glass(b.origin, &pose, window)).absolute().inset_0() };
    let grow = 0.9 + 0.1 * show + 0.05 * lit;
    let art = div().relative().flex_none().w(px(w)).h(px(h)).ml(px(shake_x)).opacity(1. - 0.35 * quiet)
        .child(back).children(chip).child(front);
    // The middle: the glass folder on a halo of the accent, the line under it. No box:
    // the whole pane is the place to drop.
    let middle = div().relative().flex().flex_col().items_center().gap(px(6.))
        .opacity(show * (0.08 + 0.92 * ((veil_p - 0.12) / 0.88).clamp(0., 1.)).min(show))
        .child(div().relative().flex_none().w(px(w * grow)).h(px(h * grow)).flex().items_center().justify_center()
            .child(div().absolute().left(px(w * grow / 2. - 40.)).top(px(h * grow / 2. - 30.)).size(px(80.)).rounded_full()
                .shadow(vec![BoxShadow { color: if reject { ca(craft::N1000, 0.06) } else { accent.opacity(0.10 + 0.10 * lit + 0.06 * breath) }, offset: point(px(0.), px(0.)), blur_radius: px(90.), spread_radius: px(40. + 24. * lit), inset: false }]))
            .child(art))
        .child(div().mt(px(14.)).text_size(px(18.)).line_height(px(26.)).font_weight(FontWeight::SEMIBOLD)
            .text_color(if reject { Theme::text_caption() } else { Theme::text() }).child(ui_text(title)))
        .child(div().text_size(px(13.)).line_height(px(20.)).text_color(Theme::text_caption()).child(ui_text(sub)));
    // The pane's edge: a glow breathing in from every side, a dashed line settling
    // onto it, a halo under the pointer, and on a drop a
    // ripple from where it landed while the edge flares.
    let flare = if landed { (land * std::f32::consts::PI).sin().max(0.) } else { 0. };
    let edge = canvas(move |b, _, _| record.set(Some(b)), move |b, _, window, _| window.with_content_mask(Some(ContentMask { bounds: b }), |window| {
        let tint = if reject { ca(craft::N1000, 1.) } else { accent };
        let clear = tint.opacity(0.);
        let (x0, y0, wd, ht) = (f32::from(b.origin.x), f32::from(b.origin.y), f32::from(b.size.width), f32::from(b.size.height));
        let rect = |x: f32, y: f32, w: f32, h: f32| Bounds::new(point(px(x), px(y)), size(px(w.max(0.)), px(h.max(0.))));
        // A dashed edge, set in from the pane: the place to let go. It settles
        // from further inside onto its place as it shows.
        let inset = 22. + 30. * (1. - show);
        let r: f32 = 88.;
        let ring = rect(x0 + inset + shake_x * 0.4, y0 + inset, wd - 2. * inset, ht - 2. * inset);
        // The glow starts at the dashed line and fades inward: the blurred shadow of a
        // frame just outside it, seen only inside. Blur keeps the falloff continuous
        // and rounds the corners.
        let depth = (46. + 34. * lit + 30. * flare) * show;
        let a = if reject { 0.10 } else { (0.16 + 0.06 * breath + 0.16 * lit + 0.2 * flare) * show };
        let (l, t, rw, rh, big) = (f32::from(ring.left()), f32::from(ring.top()), f32::from(ring.size.width), f32::from(ring.size.height), 400.);
        let glow = [BoxShadow { color: tint.opacity(a), offset: point(px(0.), px(0.)), blur_radius: px(depth), spread_radius: px(0.), inset: false }];
        // Masks are only rectangles, so the ring's squircle inside (see `ui::squircle_path`)
        // is cut in 1px rows through the corner bands (the dashed line covers the steps);
        // one rect between.
        let rr = r.min(rw / 2.).min(rh / 2.).max(0.);
        let n = rr.ceil() as usize;
        let rows = (0..n).flat_map(|i| {
            let (y, hh) = (i as f32, (rr - i as f32).min(1.));
            let dx = rr - (rr.powi(4) - (rr - y - hh / 2.).powi(4)).max(0.).powf(0.25);
            [rect(l + dx, t + y, rw - 2. * dx, hh), rect(l + dx, t + rh - y - hh, rw - 2. * dx, hh)]
        }).chain([rect(l, t + rr, rw, rh - 2. * rr)]);
        for clip in rows {
            window.with_content_mask(Some(ContentMask { bounds: clip }), |window| {
                // Each strip reaches a point inside, or GPUI culls a shadow wholly outside the clip.
                for side in [rect(l - big, t - big, rw + 2. * big, big + 1.), rect(l - big, t + rh - 1., rw + 2. * big, big + 1.), rect(l - big, t, big + 1., rh), rect(l + rw - 1., t, big + 1., rh)] {
                    window.paint_drop_shadows(side, px(0.).into(), &glow);
                }
            });
        }
        // The halo under the pointer.
        if !reject && !landed {
            let c = point(at.x.max(b.left()).min(b.right()), at.y.max(b.top()).min(b.bottom()));
            window.paint_drop_shadows(Bounds::centered_at(c, size(px(40.), px(40.))), px(20.).into(),
                &[BoxShadow { color: accent.opacity(0.12 * lit * show), offset: point(px(0.), px(0.)), blur_radius: px(120.), spread_radius: px(70.), inset: false }]);
        }
        let ring_a = if reject { 0.22 } else { (0.40 + 0.12 * breath + 0.35 * lit + 0.2 * flare).min(1.) } * show;
        if let Some(p) = crate::ui::squircle_path(ring, r, 1., PathBuilder::stroke(px(2.)).dash_array(&[px(6.), px(5.)])) { window.paint_path(p, tint.opacity(ring_a)); }
        // The ripple from the drop.
        if landed {
            let far = wd.hypot(ht);
            for (k, delay) in [(0, 0.), (1, 0.18)] {
                let q = ((land - delay) / (1. - delay)).clamp(0., 1.);
                if q <= 0. { continue; }
                let e = 1. - (1. - q).powi(3);
                let rad = 30. + e * far * 0.8;
                let c = point(drop_at.x, drop_at.y);
                window.paint_quad(quad(Bounds::centered_at(c, size(px(2. * rad), px(2. * rad))), px(rad), clear, px(3. - k as f32), accent.opacity(0.5 * (1. - q)), BorderStyle::Solid));
            }
        }
    })).absolute().inset_0();
    let veil = theme::raised(Theme::bg_body()).opacity(0.86 * d.veil.p.clamp(0., 1.));
    Some(div().absolute().inset_0().bg(veil).child(edge).flex().items_center().justify_center().child(middle).into_any_element())
}
