//! The open page as the window holds it: its mode (编辑 / 阅读), its 锁定 and the meta shown
//! with it. The features that change them (`modes`, `lock_ui`, the info row) ask the window here.
use crate::app::Workspace;
use crate::ui::ToastKind;
use gpui::*;

impl Workspace {
    /// The open document is in 阅读模式.
    pub fn reading(&self) -> bool {
        self.current.as_ref().and_then(|id| self.entries.iter().find(|e| &e.id == id)).is_some_and(|e| e.meta.reading || e.meta.html())
    }

    pub fn set_mode(&mut self, reading: bool, window: &mut Window, cx: &mut Context<Self>) {
        self.mode_menu = false;
        cx.notify();
        let Some(id) = self.current.clone() else { return };
        // An HTML page is only read (#438).
        if !reading && self.entries.iter().any(|e| e.id == id && e.meta.html()) { self.show_toast_kind(ToastKind::Info, crate::l10n::tr("HTML 文件只能阅读", "HTML files are read-only"), cx); return }
        // 锁定: read-only until unlocked (lock_ui.rs)
        if !reading && crate::lock_ui::refuse(&self.store, &id, self.window, cx) { return }
        if self.reading() == reading {
            return;
        }
        // The snapshot reading mode keeps must be what is on disk.
        if !self.save_before(cx, move |w, window, cx| w.set_mode(reading, window, cx)) {
            return;
        }
        if let Some(e) = self.entries.edit().iter_mut().find(|e| e.id == id) {
            e.meta.reading = reading;
        }
        let _ = self.store.update_meta(&id, |m| m.reading = reading);
        if let Some(ed) = &self.editor {
            ed.update(cx, |e, cx| { let locked = e.locked; e.set_read_only(reading || locked, cx) });
            { let f = ed.read(cx).focus.clone(); window.focus(&f, cx); }
        }
        self.show_toast_kind(ToastKind::Info, if reading { crate::l10n::text("已切换为阅读模式") } else { crate::l10n::text("已切换为编辑模式") }, cx);
    }

    pub fn set_info_row(&mut self, info: crate::store::InfoRow) {
        let Some(id) = self.current.clone() else { return };
        if let Some(e) = self.entries.edit().iter_mut().find(|e| e.id == id) {
            e.meta.info = info;
        }
        let _ = self.store.update_meta(&id, |m| m.info = info);
    }

    /// The open page is locked, itself or by a folder it is in.
    pub(crate) fn current_locked(&self) -> bool { self.current.as_deref().is_some_and(|id| self.store.lock_of(id).is_some()) }

    /// 锁定 / 解锁 `id`. The open page's edits are written first: what is locked is what is on disk.
    pub(crate) fn set_locked(&mut self, id: &str, on: bool, window: &mut Window, cx: &mut Context<Self>) {
        self.row_menu = None;
        self.doc_menu = false;
        self.doc_sub = None;
        self.phone.drop_held();
        let later = id.to_string();
        if on && self.current.is_some() && !self.save_before(cx, move |w, window, cx| w.set_locked(&later, on, window, cx)) { return }
        match self.store.set_locked(id, on) {
            Ok(()) => {
                if let Some(e) = self.entries.edit().iter_mut().find(|e| e.id == id) { e.meta.locked = on; }
                self.follow_lock(cx);
                crate::platform::haptic(crate::platform::Haptic::Selection);
                self.show_toast(if on { crate::l10n::tr("已锁定", "Locked") } else { crate::l10n::tr("已解锁", "Unlocked") }, cx);
            }
            Err(e) => self.show_toast_kind(ToastKind::Error, &crate::lock_ui::message(&e).unwrap_or_else(|| crate::l10n::diagnostic(&e.to_string())), cx),
        }
        let _ = window;
        cx.notify();
    }

    /// The open page as its lock says: read-only while locked (its board in view mode, its table
    /// taking no edits), as its mode says once unlocked.
    pub(crate) fn follow_lock(&mut self, cx: &mut Context<Self>) {
        let locked = self.current_locked();
        let reading = self.current.as_deref().and_then(|id| self.entries.iter().find(|e| e.id == id)).is_some_and(|e| e.meta.reading || e.meta.html());
        if let Some(ed) = &self.editor && ed.read(cx).locked != locked { ed.update(cx, |e, cx| e.set_locked(locked, reading, cx)); }
    }
}
