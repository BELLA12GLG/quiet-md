pub(crate) mod ui;

use crate::app::Workspace;
use crate::cloud::Ask;
use gpui::App;

/// What sync asks of the windows (`cloud::Ask`): the front one shows, every one saves and lists.
pub fn answer(ask: Ask, cx: &mut App) -> bool {
    let all: Vec<_> = cx.windows().into_iter().filter_map(|w| w.downcast::<Workspace>()).collect();
    let Some(&front) = all.first() else { return false };
    match ask {
        Ask::Open => {}
        Ask::Toast(t) => crate::design::toast::show(front.into(), t, cx),
        Ask::Flush { in_use } => for h in all { let _ = h.update(cx, |w, _, cx| if !w.store.file_task_busy() && !w.tree_writes_pending() { if in_use { w.flush_in_use(cx); } else { w.flush(cx); } }); },
        Ask::DropRemoved(key) => { let _ = front.update(cx, |w, window, cx| w.drop_removed_folder(&key, window, cx)); }
        Ask::AddDownload(into) => { let _ = front.update(cx, |w, window, cx| w.add_download_folder(&into, window, cx)); }
        Ask::RenameTop { key, name } => { let _ = front.update(cx, |w, window, cx| { w.tops_changed(cx); w.rename_folder_top(&key, &name, window, cx) }); }
        Ask::TopRenamed(key) => for h in all { let _ = h.update(cx, |w, _, cx| w.top_renamed(&key, cx)); },
        Ask::OpenSync => { let _ = front.update(cx, |w, _, cx| w.open_settings(crate::settings::Page::Sync, cx)); }
        Ask::ClearBrowser(shown) => { let _ = front.update(cx, |w, _, cx| { w.confirm = Some(crate::app::Confirm::ClearBrowser(shown)); cx.notify() }); }
        Ask::Loaded(entries) => for h in all { let entries = entries.clone(); let _ = h.update(cx, |w, window, cx| w.loaded(entries, window, cx)); },
        Ask::OpenFolder(key) => { let _ = front.update(cx, |w, window, cx| { w.open_folder(&crate::shared_store::top_row(&key), window, cx); }); }
    }
    true
}
