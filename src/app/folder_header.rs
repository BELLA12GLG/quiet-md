//! The window's side of `folder_page::header` (its `impl Workspace`): moved here from src/folder_header.rs,
//! which keeps the feature's own types and logic.
use crate::app::Workspace;
use crate::design::{Align, Button, ButtonSize, hang};
use crate::design::Pointer;
use crate::l10n::tr;
use crate::theme::Theme;
use crate::ui::{TipExt, TitleBarExt};
use gpui::{prelude::FluentBuilder, *};
use crate::folder_page::header::TB_MORE;

impl Workspace {
    fn main_w(&self, window: &Window) -> f32 {
        self.pane_w(window)
    }

    /// Folder `folder`'s header; in 批量管理 the whole row is its toolbar. Its "…" and "+" are its
    /// sidebar row's: what acts on the folder, and 新建 with 导入 at its end.
    pub(crate) fn topbar(&self, folder: &str, window: &Window, cx: &mut Context<Self>) -> AnyElement {
        let main = self.main_w(window);
        if let Some(sel) = &self.batch.read(cx).ids { return self.batch_bar(folder, sel.len(), main, cx) }
        // the clip leaves room for a crumb's focus ring, in where it stood
        let ring = crate::design::focus::RING_W;
        let left = div().relative().min_w_0().m(px(-ring)).p(px(ring)).overflow_hidden().flex().items_center().child(self.folder_crumbs(folder, main < 640., cx));
        let icon_btn = crate::ui::header_icon;
        // Menu state at render: a popover's outside press clears it on mouse-down, before a click would fire.
        let view_open = self.folder_page.read(cx).view_menu;
        let search = icon_btn("tb-search", "search").has_popup()
            .tip(tr("搜索文档", "Search documents"), Some(crate::shortcuts::hint("workspace::FocusSearch", "⌘ + J")))
            .on_click(cx.listener(|w, _, window, cx| w.open_search(window, cx)));
        let shown = self.page_view(folder, &self.level_entries(Some(folder), cx), cx).unwrap_or(crate::masonry::PageView::Masonry);
        let display = icon_btn("page-view", shown.icon()).relative().has_popup().selected(view_open).child(self.folder_page.read(cx).track("page-view"))
            .when(!view_open, |d| d.tip(tr("显示", "View"), None))
            .on_mouse_down(MouseButton::Left, cx.listener(move |w, _, _, cx| { cx.stop_propagation(); w.folder_page.update(cx, |p, _| p.view_menu = !view_open); w.folder_page.update(cx, |p, _| p.sort_sub = false); cx.notify(); }))
            .on_click(crate::design::focus::keyboard_click(cx.listener(move |w, _, _, cx| { w.folder_page.update(cx, |p, _| p.view_menu = !view_open); w.folder_page.update(cx, |p, _| p.sort_sub = false); cx.notify(); })))
            .on_key_down(crate::design::menu::arrows_open(cx.listener(|w, _, _, cx| { w.folder_page.update(cx, |p, _| p.view_menu = true); w.folder_page.update(cx, |p, _| p.sort_sub = false); cx.notify(); })));
        // the folder's "…": its sidebar row's menu (`folder_row_menu`), 批量管理 first
        let more = {
            let (id, open) = (folder.to_string(), self.row_menu.as_ref().is_some_and(|m| m.from.as_deref() == Some(TB_MORE)));
            icon_btn("tb-more", "ellipsis").relative().has_popup().selected(open).child(self.folder_page.read(cx).track("tb-more"))
                .when(!open, |d| d.tip(tr("更多", "More"), None))
                .on_mouse_down(MouseButton::Left, cx.listener(move |w, _, _, cx| {
                    cx.stop_propagation();
                    let Some(b) = w.folder_page.read(cx).anchor("tb-more") else { return };
                    let (pos, corner) = hang(b, Align::End, None);
                    w.row_menu = (!open).then(|| crate::shell::RowMenu { id: id.clone(), pos, corner, sub: false, batch: false, from: Some(TB_MORE.into()) });
                    cx.notify();
                }))
        };
        // its "+", last and in sight: the 新建 menu every "+" opens, its 导入 submenu at its end (`render_create_menu`)
        let primary = {
            let parent = Some(folder.to_string());
            let open = self.create.read(cx).open_from("create-folder");
            icon_btn("folder-new", "plus").relative().has_popup().selected(open).child(self.folder_page.read(cx).track("create-folder"))
                .when(!open, |d| d.tip(tr("新建", "New"), Some(crate::shortcuts::hint("workspace::NewDoc", "⌘ + N"))))
                .on_mouse_down(MouseButton::Left, |_, _, cx| cx.stop_propagation())
                .on_click(cx.listener(move |w, _: &ClickEvent, window, cx| { let Some(b) = w.folder_page.read(cx).anchor("create-folder") else { return }; let pos = hang(b, Align::End, None).0; w.set_create_menu(if open { None } else { Some((parent.clone(), pos, "create-folder".into())) }, window, cx); }))
        };
        let right = div().relative().flex_none().flex().items_center().gap(px(crate::design::HEADER_ACTIONS_GAP))
            .child(primary).child(display).child(search).child(more).child(self.folder_page.read(cx).track("tb-right"));
        crate::app::regions::page_header_with(self, left, 18., cx).child(div().w(px(16.)).flex_none()).child(right).into_any_element()
    }

    /// 批量管理's row: 全选 and the count where the path was, the actions where the controls were.
    fn batch_bar(&self, folder: &str, n: usize, main: f32, cx: &mut Context<Self>) -> AnyElement {
        use crate::sidebar::{BATCH_LIMIT, Check, checkbox};
        let ids: Vec<String> = self.level_entries(Some(folder), cx).iter().take(BATCH_LIMIT).map(|e| e.id.clone()).collect();
        let all = n > 0 && ids.iter().all(|id| self.batch.read(cx).has(id));
        let compact = main < 640.;
        let left = div().flex().items_center().min_w_0()
            .child(div().id("page-batch-all").no_drag().flex_none().ml(px(4.)).size(px(16.)).flex().items_center().justify_center().cursor_control().group("page-batch-all")
                .child(checkbox(if all { Check::On } else if n > 0 { Check::Partial } else { Check::Off }, false))
                .tip(crate::l10n::text("全选"), None)
                .on_click(cx.listener(move |w, _, _, cx| { w.batch.update(cx, |b, _| b.ids = Some(if all { vec![] } else { ids.clone() })); cx.notify(); })))
            .child(div().ml(px(8.)).text_size(px(15.)).line_height(px(24.)).font_weight(FontWeight::SEMIBOLD).text_color(Theme::text()).whitespace_nowrap()
                .child(crate::localized_format!("已选 {n} 项", "Selected: {n}")));
        let act = |id: &'static str, ic: &'static str, label: &'static str| Button::ghost(id).icon(ic).no_drag().disabled(n == 0).relative().children(crate::devtools::anchor_probe(id))
            .when(!compact, |d| d.label(crate::l10n::label(label))).when(compact, |d| d.size(px(crate::design::HEADER_ACTIONS_H)).tip(label, None));
        let right = div().flex_none().flex().items_center().gap(px(2.))
            .child(act("page-batch-copy", "copy", crate::l10n::text("创建副本")).when(n > 0, |d| d.on_click(cx.listener(|w, _, window, cx| w.batch_copy(window, cx)))))
            .child(act("page-batch-move", "folder-input", crate::l10n::text("移动到")).when(n > 0, |d| d.on_click(cx.listener(|w, _, window, cx| w.batch_move(window, cx)))))
            .child(act("page-batch-delete", "bin", crate::l10n::text("删除")).when(n > 0, |d| d.on_click(cx.listener(|w, _, _, cx| w.ask_batch_delete(cx)))))
            .child(Button::secondary("page-batch-exit").sized(ButtonSize::Sm).no_drag().ml(px(6.)).label(tr("完成", "Done")).relative().child(self.folder_page.read(cx).track("page-batch-exit"))
                .tip(crate::l10n::text("退出批量操作"), None)
                .on_click(cx.listener(|w, _, _, cx| { w.batch.update(cx, |b, _| b.ids = None); w.row_menu = None; cx.notify(); })));
        crate::app::regions::page_header_with(self, left, 18., cx).child(right).into_any_element()
    }

}
