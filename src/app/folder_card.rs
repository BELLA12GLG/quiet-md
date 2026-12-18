//! The window's side of `folder_card` (its `impl Workspace`): moved here from src/folder_card.rs,
//! which keeps the feature's own types and logic.
use crate::app::Workspace; use crate::shell::RowMenu;
use crate::design::Pointer;
use crate::l10n::display_title;
use crate::store::Entry;
use crate::theme::Theme;
use crate::ui::{TipExt, icon, ui_text};
use gpui::{prelude::FluentBuilder, *};
use std::collections::HashMap;
use web_time::Instant;
use crate::folder_card::{Face, FolderFx, PAPERS, Paper, Papers, Pose, TAB, back_plate, glass, seed};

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
