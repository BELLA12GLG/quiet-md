//! 评论 on a board's elements (docs/design/comments-anywhere.md 5), while the board is open over its
//! document: 评论 in the selection's actions and its context menu opens a card beside the elements
//! to write the comment in; an element with open threads shows a mark at its top right, which opens
//! the thread's card (`comment_card::ThreadCard`, the same as a 数据库 row's).
//!
//! The anchors are the elements' `customData.quietComments` (`fdl_core::board_model::COMMENTS_KEY`);
//! the threads are the document's, which the host (`editor::board`) keeps and hands down with
//! `set_comments`. What the user does goes up as `BoardEvent::Comment`: the host applies it
//! (`Core::add_element_comment`, the thread's own operations) and answers with `anchor_comment`
//! and `set_comments`. Anchors aren't steps to undo: they are set with `CaptureUpdateAction::Never`.

use super::bounds::get_element_absolute_coords;
use super::history::CaptureUpdateAction;
use super::{BoardEvent, BoardView};
use crate::design::{self, color};
use crate::comment_card::{self, ThreadCard, ThreadCardEvent};
use crate::input::{TextField, TextFieldEvent};
use crate::l10n::tr;
use fdl_core::model::Thread;
use gpui::prelude::FluentBuilder;
use gpui::*;

/// What the user did, for the host.
#[derive(Clone, Debug)]
pub enum BoardComment {
    /// 发送 on a new comment: on `elements`, saying `text`.
    Start { elements: Vec<String>, text: String },
    /// On thread `id`'s card.
    Card { id: String, event: ThreadCardEvent },
}

/// The card shown.
pub enum Open {
    /// A new comment being written on these elements.
    New { elements: Vec<String>, field: Entity<TextField>, _sub: Subscription },
    Thread { id: String, card: Entity<ThreadCard>, _sub: Subscription },
}

#[derive(Default)]
pub struct Comments {
    /// The host takes comments (a board in a document, not in 阅读模式).
    pub enabled: bool,
    /// The document's threads.
    pub threads: Vec<Thread>,
    pub open: Option<Open>,
}

/// Card width; the mark's size.
const CARD_W: f32 = 300.;
const MARK: f32 = 22.;

impl BoardView {
    /// The document's threads (all of them: anchors on these elements whose thread is gone are taken
    /// off), and whether comments can be made here.
    pub fn set_comments(&mut self, threads: Vec<Thread>, enabled: bool, cx: &mut Context<Self>) {
        let ids: std::collections::HashSet<&str> = threads.iter().map(|t| t.id.as_str()).collect();
        let stale: Vec<(String, Vec<String>)> = self.scene.non_deleted_elements().filter_map(|e| {
            let have = e.comment_ids();
            let keep: Vec<String> = have.iter().filter(|i| ids.contains(i.as_str())).cloned().collect();
            (keep.len() != have.len()).then(|| (e.id.clone(), keep))
        }).collect();
        let changed = !stale.is_empty();
        for (id, keep) in stale { self.scene.mutate_element(&id, true, |e| { e.set_comment_ids(keep); }); }
        // a card whose thread went
        if let Some(Open::Thread { id, card, .. }) = &self.comments.open {
            match threads.iter().find(|t| t.id == *id) {
                Some(t) => { let t = t.clone(); card.update(cx, |c, cx| c.set_thread(t, cx)); }
                None => self.comments.open = None,
            }
        }
        if !enabled && matches!(self.comments.open, Some(Open::New { .. })) { self.comments.open = None }
        self.comments.threads = threads;
        self.comments.enabled = enabled;
        if changed { self.commit(Some(CaptureUpdateAction::Never), cx); } else { cx.notify(); }
    }

    /// Anchors thread `id` on `elements` (the host made it) and shows its card.
    pub fn anchor_comment(&mut self, elements: &[String], id: &str, window: &mut Window, cx: &mut Context<Self>) {
        for el in elements {
            self.scene.mutate_element(el, true, |e| {
                let mut ids = e.comment_ids();
                fdl_core::comments::add_id(&mut ids, id);
                e.set_comment_ids(ids);
            });
        }
        self.commit(Some(CaptureUpdateAction::Never), cx);
        self.show_thread(id, window, cx);
    }

    /// Thread `id`'s card, over its elements.
    pub fn show_thread(&mut self, id: &str, window: &mut Window, cx: &mut Context<Self>) {
        let Some(t) = self.comments.threads.iter().find(|t| t.id == id).cloned() else { return };
        let quote = t.quote.clone();
        let card = cx.new(|cx| ThreadCard::new(t, quote, window, cx));
        let tid = id.to_string();
        let sub = cx.subscribe(&card, move |_, _, ev: &ThreadCardEvent, cx| cx.emit(BoardEvent::Comment(BoardComment::Card { id: tid.clone(), event: ev.clone() })));
        self.comments.open = Some(Open::Thread { id: id.to_string(), card, _sub: sub });
        cx.notify();
    }

    /// 评论 (the actions, the context menu): a card for a new comment on the selection; a text in a
    /// container takes the container.
    pub fn start_comment(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if !self.comments.enabled { return }
        let mut elements: Vec<String> = vec![];
        for e in self.selected_elements() {
            let id = e.container_id().map(str::to_string).unwrap_or_else(|| e.id.clone());
            if !elements.contains(&id) { elements.push(id) }
        }
        if elements.is_empty() { return }
        self.finish_pending(window, cx);
        self.menu = None;
        super::chrome::set_pop(None, cx);
        let field = cx.new(|cx| {
            let mut f = TextField::new(crate::l10n::text("输入评论"), cx);
            f.wrap = true;
            f.shift_newline = true;
            f.size = 14.;
            f.line_height = 22.;
            f.max_len = Some(20000);
            f
        });
        let sub = cx.subscribe_in(&field, window, |me: &mut BoardView, _, ev: &TextFieldEvent, window, cx| match ev {
            TextFieldEvent::Submit => send(me, cx),
            TextFieldEvent::Cancel => { me.comments.open = None; me.focus(window, cx); cx.notify() }
            _ => cx.notify(),
        });
        let fh = field.read(cx).focus_handle(cx);
        window.focus(&fh, cx);
        window.defer(cx, move |window, cx| window.focus(&fh, cx));
        self.comments.open = Some(Open::New { elements, field, _sub: sub });
        cx.notify();
    }

    /// Whether 评论 can be offered for the selection.
    pub(crate) fn can_comment(&self) -> bool { self.comments.enabled && !self.app.selected_element_ids.is_empty() }

    /// A press on the canvas: the card closes, unless it is a new comment with words in it.
    pub(crate) fn close_comment(&mut self, cx: &mut Context<Self>) {
        if let Some(Open::New { field, .. }) = &self.comments.open && !field.read(cx).text.trim().is_empty() { return }
        if self.comments.open.take().is_some() { cx.notify() }
    }
}

fn send(me: &mut BoardView, cx: &mut Context<BoardView>) {
    let Some(Open::New { elements, field, .. }) = &me.comments.open else { return };
    let text = field.read(cx).text.trim().to_string();
    if text.is_empty() { return }
    let elements = elements.clone();
    me.comments.open = None;
    cx.emit(BoardEvent::Comment(BoardComment::Start { elements, text }));
    cx.notify();
}

/// Element `e`'s top right, in the board's own coordinates.
fn top_right(me: &BoardView, e: &super::types::Element) -> Point<Pixels> {
    let [x1, y1, x2, y2, ..] = get_element_absolute_coords(e, &me.scene, false);
    let (r, o) = (me.view().rect([x1, y1, x2, y2]), me.bounds.get().origin);
    point(r.origin.x + r.size.width - o.x, r.origin.y - o.y)
}

/// The marks on commented elements, and the open card: over the canvas, under the chrome's popups.
pub(crate) fn layer(me: &BoardView, window: &mut Window, cx: &mut Context<BoardView>) -> Option<Div> {
    if me.comments.threads.is_empty() && me.comments.open.is_none() { return None }
    let open_ids: std::collections::HashSet<&str> = me.comments.threads.iter().filter(|t| t.solved.is_none()).map(|t| t.id.as_str()).collect();
    let active = match &me.comments.open { Some(Open::Thread { id, .. }) => Some(id.clone()), _ => None };
    let mut out = div().absolute().top_0().left_0().size_full().overflow_hidden();
    for e in me.scene.non_deleted_elements() {
        let all = e.comment_ids();
        if all.is_empty() { continue }
        let ids: Vec<String> = all.iter().filter(|i| open_ids.contains(i.as_str())).cloned().collect();
        let on = active.as_ref().is_some_and(|a| all.contains(a));
        if ids.is_empty() && !on { continue }
        let p = top_right(me, e);
        if ids.is_empty() { continue }
        let first = ids[0].clone();
        let n = ids.len();
        let fg = if on { color::primary_foreground() } else { crate::editor_theme::Theme::comment_line() };
        out = out.child(super::chrome::eat(div().id(SharedString::from(format!("board-cmark-{}", e.id))))
            .absolute().left(p.x - px(MARK / 2.)).top(p.y - px(MARK / 2.)).h(px(MARK)).min_w(px(MARK)).px(px(5.))
            .flex().items_center().justify_center().gap(px(2.)).rounded(px(MARK / 2.)).cursor_pointer()
            .bg(if on { crate::editor_theme::Theme::comment_line() } else { color::popover() })
            .border_1().border_color(if on { gpui::transparent_black() } else { crate::editor_theme::Theme::comment_line() })
            .shadow(crate::design::shadow::picked())
            .children(crate::devtools::anchor_probe("board-cmark"))
            .child(design::icon("comment", 12., fg))
            .when(n > 1, |d| d.child(div().text_size(px(11.)).text_color(fg).child(n.to_string())))
            .on_click(cx.listener(move |me, _, window, cx| { cx.stop_propagation(); me.show_thread(&first, window, cx) })));
    }
    let card = match &me.comments.open {
        Some(Open::Thread { card, .. }) => Some(AnyView::from(card.clone()).into_any_element()),
        Some(Open::New { elements, field, .. }) => {
            let quote: Vec<String> = elements.iter().filter_map(|id| me.scene.get_non_deleted_element(id)).map(|e| {
                let bound = e.bound_elements.iter().flatten().find(|b| b.kind == super::types::BoundType::Text).and_then(|b| me.scene.get_non_deleted_element(&b.id));
                e.comment_label(bound)
            }).collect();
            let focused = field.read(cx).is_focused(window);
            let empty = field.read(cx).text.trim().is_empty();
            let name = comment_card::me();
            Some(comment_card::card("board-cnew", true)
                .child(comment_card::quote_line(&quote.join(" "), true))
                .child(div().flex().items_center().gap(px(8.)).child(comment_card::avatar(&name, 28.))
                    .child(div().text_size(px(13.)).child(name.clone())))
                .child(comment_card::input_box("board-cnew-box", field, focused, cx))
                .when(!empty, |c| c.child(comment_card::send_row("board-cnew",
                    cx.listener(|me: &mut BoardView, _, window, cx| { me.comments.open = None; me.focus(window, cx); cx.notify() }),
                    cx.listener(|me: &mut BoardView, _, _, cx| send(me, cx)), tr("发送", "Send"))))
                .into_any_element())
        }
        None => None,
    };
    if let Some(card) = card {
        // at the board's right, under its top-right button, as the document's comment column is: the
        // elements stay in view, the picked one's mark lit
        let size = me.bounds.get().size;
        let x = (size.width - px(CARD_W + 16.)).max(px(12.));
        out = out.child(super::chrome::eat(div().id("board-ccard")).occlude().absolute().left(x).top(px(72.)).w(px(CARD_W))
            .max_h(size.height - px(140.)).child(card));
    }
    Some(out)
}

#[cfg(feature = "devtools")]
/// The test harness's view of it: the marks, and what card is open.
pub(crate) fn state(me: &BoardView) -> String {
    let marks = me.scene.non_deleted_elements().filter(|e| !e.comment_ids().is_empty()).count();
    let open = match &me.comments.open { Some(Open::New { elements, .. }) => format!("new {}", elements.join(",")), Some(Open::Thread { id, .. }) => format!("thread {id}"), None => "none".into() };
    format!("enabled={} threads={} marked={marks} open={open}", me.comments.enabled, me.comments.threads.len())
}
