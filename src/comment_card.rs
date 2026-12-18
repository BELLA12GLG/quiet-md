//! 评论卡 (docs/design/comments-anywhere.md): one discussion thread as the document's comment column
//! draws it — its words quoted, each reply with its avatar, name and time, a box to answer, 解决 and
//! 删除 — for threads kept outside a page's text: a 数据库 row's (its detail page), a board file's.
//! The column's own cards (src/editor/comments.rs) are drawn from the same pieces (`card`,
//! `input_box`, `send_row`), so a comment looks the same on any element.
//!
//! The host keeps the thread (in its `.sqlite`, its sidecar); `ThreadCard` shows a copy and says what
//! the user did as a `ThreadCardEvent`, which the host applies (`fdl_core::model::Thread::add_reply`,
//! `solve`, …), writes, and hands back with `set_thread`.

use gpui::{prelude::FluentBuilder, *};

use crate::design::{color, Avatar, Button, ButtonSize};
use crate::input::{TextField, TextFieldEvent};
use crate::l10n::tr;
use crate::editor_ui::TipExt;
use fdl_core::comments;
use fdl_core::model::Thread;

/// What the user did on a card; the host makes it so.
#[derive(Clone, Debug, PartialEq)]
pub enum ThreadCardEvent {
    /// 发送 in the reply box: the words, as typed (Markdown inline).
    Reply(String),
    /// 解决 (true) or 重新打开 (false).
    Solve(bool),
    /// 删除 on reply `.0`; the first reply takes the whole thread (`Thread::delete_reply` says so).
    Delete(String),
    /// 👍 (or another emoji) on reply `.0` given or taken back.
    React(String, String),
}

pub struct ThreadCard {
    thread: Thread,
    /// What the thread is on, as the card's head shows it (a row's title, 原文已删除…).
    quote: String,
    reply: Entity<TextField>,
    hovered: bool,
    _subs: Vec<Subscription>,
}

impl EventEmitter<ThreadCardEvent> for ThreadCard {}

impl ThreadCard {
    pub fn new(thread: Thread, quote: impl Into<String>, window: &mut Window, cx: &mut Context<Self>) -> Self {
        let reply = cx.new(|cx| {
            let mut f = TextField::new(crate::l10n::text("回复"), cx);
            f.wrap = true;
            f.shift_newline = true;
            f.size = 14.;
            f.line_height = 22.;
            f.max_len = Some(20000);
            f
        });
        let subs = vec![cx.subscribe_in(&reply, window, |c: &mut ThreadCard, _, ev: &TextFieldEvent, _, cx| match ev {
            TextFieldEvent::Submit => c.send(cx),
            _ => cx.notify(),
        })];
        ThreadCard { thread, quote: quote.into(), reply, hovered: false, _subs: subs }
    }

    /// The thread as the host now keeps it (after applying an event, or a sync).
    pub fn set_thread(&mut self, thread: Thread, cx: &mut Context<Self>) {
        self.thread = thread;
        cx.notify();
    }

    pub fn thread(&self) -> &Thread { &self.thread }

    fn send(&mut self, cx: &mut Context<Self>) {
        let text = self.reply.read(cx).text.trim().to_string();
        if text.is_empty() { return }
        self.reply.update(cx, |f, cx| f.set_text("", cx));
        cx.emit(ThreadCardEvent::Reply(text));
    }
}

impl Render for ThreadCard {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let t = &self.thread;
        let me = crate::profile::name();
        let solved = t.solved.is_some();
        let focused = self.reply.read(cx).is_focused(window);
        let empty = self.reply.read(cx).text.trim().is_empty();
        let head = div().h(px(24.)).flex().items_center().gap(px(4.))
            .child(div().flex_1().min_w_0().when(!self.quote.is_empty(), |d| d.child(quote_line(&self.quote, true)))) // a record's own thread quotes nothing
            .when(self.hovered || solved, |d| d.child(
                Button::ghost(SharedString::from(format!("tc-solve-{}", t.id))).sized(ButtonSize::Xs).editor_icon(if solved { "rotate-ccw" } else { "check" })
                    .tip(if solved { tr("重新打开", "Reopen") } else { tr("解决", "Resolve") }, None)
                    .on_click(cx.listener(move |_, _, _, cx| { cx.stop_propagation(); cx.emit(ThreadCardEvent::Solve(!solved)) }))));
        let mut c = card(SharedString::from(format!("tc-{}", t.id)), false).child(head);
        for r in &t.replies {
            let (rid, liked) = (r.id.clone(), r.reactions.iter().any(|(e, w)| e == "👍" && *w == me));
            let group = SharedString::from(format!("tc-r-{}", r.id));
            let tools = div().flex().items_center().gap(px(2.)).invisible().group_hover(group.clone(), |s| s.visible())
                .child(Button::ghost(SharedString::from(format!("tc-like-{}", r.id))).sized(ButtonSize::Xs).editor_icon("thumbs-up").selected(liked)
                    .on_click(cx.listener({ let rid = rid.clone(); move |_, _, _, cx| { cx.stop_propagation(); cx.emit(ThreadCardEvent::React(rid.clone(), "👍".into())) } })))
                .child(Button::ghost(SharedString::from(format!("tc-rm-{}", r.id))).sized(ButtonSize::Xs).editor_icon("bin").tip(tr("删除", "Delete"), None)
                    .on_click(cx.listener({ let rid = rid.clone(); move |_, _, _, cx| { cx.stop_propagation(); cx.emit(ThreadCardEvent::Delete(rid.clone())) } })));
            let reactions: Vec<String> = comments::reactions_of(r).into_iter().map(|(e, who)| format!("{e} {}", who.join("、"))).collect();
            c = c.child(div().group(group).flex().gap(px(8.))
                .child(avatar(&r.author, 28.))
                .child(div().flex_1().min_w_0().flex().flex_col().gap(px(2.))
                    .child(div().h(px(20.)).flex().items_center().gap(px(6.))
                        .child(div().flex_none().text_size(px(13.)).child(r.author.clone()))
                        .child(div().flex_1().min_w_0().overflow_hidden().whitespace_nowrap().text_size(px(12.)).text_color(color::muted_foreground())
                            .child(if r.edited.is_some() { format!("{} · {}", when(r.at), tr("已编辑", "edited")) } else { when(r.at) }))
                        .child(tools))
                    .child(div().text_size(px(14.)).line_height(px(22.)).whitespace_normal().child(r.text.plain_text()))
                    .when(!reactions.is_empty(), |d| d.child(div().pt(px(4.)).text_size(px(12.)).text_color(color::muted_foreground()).child(reactions.join("  "))))));
        }
        if !solved {
            c = c.child(input_box("tc-reply-box", &self.reply, focused, cx))
                .when(!empty, |c| c.child(send_row("tc-reply",
                    cx.listener(|c: &mut ThreadCard, _, _, cx| c.reply.update(cx, |f, cx| f.set_text("", cx))),
                    cx.listener(|c: &mut ThreadCard, _, _, cx| c.send(cx)), tr("发送", "Send"))));
        }
        c.on_hover(cx.listener(|c, on: &bool, _, cx| { if c.hovered != *on { c.hovered = *on; cx.notify() } }))
    }
}

/// When a reply was written, as the column says it.
/// Who signs what is written here (Settings › 你的资料): the cards' callers ask this rather than profile.
pub(crate) fn me() -> String { crate::profile::name() }

/// A signer's picture, tinted by name where there is none.
pub(crate) fn avatar(name: &str, size: f32) -> Avatar { Avatar::new(name).tinted(name).picture(crate::profile::picture_of(name)).sized(size) }

pub fn when(ms: u64) -> String { crate::ui::format_visit(ms / 1000) }

/// A card: the column's (and every other host's) surface for one thread, lifted while `active`.
pub(crate) fn card(id: impl Into<ElementId>, active: bool) -> Stateful<Div> {
    let r = crate::design::R - 4.;
    div().id(id).relative().flex().flex_col().gap(px(10.)).px(px(12.)).pt(px(8.)).pb(px(12.)).rounded(px(r))
        .text_color(color::foreground()).cursor_default()
        // the edge stays when picked, unseen, for the card to keep its height; the bar lies over it,
        // flush with the card's outer edge and corners
        .border_1().map(|d| if active { d.bg(color::popover()).border_color(gpui::transparent_black()).shadow(crate::design::shadow::picked()) } else { d.bg(color::card()).border_color(color::border()) })
}

/// A card's head: a short bar and what the thread is on, one line, cut with an ellipsis.
pub(crate) fn quote_line(text: &str, on: bool) -> AnyElement {
    div().flex().items_center().gap(px(6.)).min_w_0().h(px(18.)).text_size(px(12.)).text_color(color::muted_foreground())
        .child(div().flex_none().w(px(2.)).h(px(12.)).rounded(px(1.)).bg(if on { crate::editor_theme::Theme::comment_line() } else { color::border() }))
        .child(div().min_w_0().overflow_hidden().text_ellipsis().whitespace_nowrap().child(text.replace('\n', " ")))
        .into_any_element()
}

/// The box a comment or reply is typed in: a line high, growing with what is typed.
pub(crate) fn input_box(id: &'static str, f: &Entity<TextField>, focused: bool, cx: &App) -> impl IntoElement {
    let b = div().id(id).min_h(px(REPLY_H)).px(px(10.)).py(px(4.)).flex().items_center().rounded(px(crate::design::R - 6.)).bg(color::field()).border_1()
        // 飞书: typing, the edge takes the emphasis colour; ours is every field's focus ring (design::field)
        .map(|d| if focused { d.border_color(color::ring()).shadow(vec![crate::design::shadow::ring(color::focus_ring(), 3.)]) } else { d.border_color(color::input()) });
    crate::input::text_in(f, b, cx)
}

/// A reply box's height with one line in it.
pub(crate) const REPLY_H: f32 = 32.;

/// 取消 and 发送 (or 确认), at the right under a box.
pub(crate) fn send_row(id: &'static str, cancel: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static, send: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static, label: &'static str) -> impl IntoElement {
    div().flex().justify_end().gap(px(8.))
        .child(Button::outline(SharedString::from(format!("{id}-cancel"))).sized(ButtonSize::Sm).label(tr("取消", "Cancel")).on_click(move |e, w, cx| { cx.stop_propagation(); cancel(e, w, cx) }))
        .child(Button::primary(SharedString::from(format!("{id}-send"))).sized(ButtonSize::Sm).label(label).on_click(move |e, w, cx| { cx.stop_propagation(); send(e, w, cx) }))
}
