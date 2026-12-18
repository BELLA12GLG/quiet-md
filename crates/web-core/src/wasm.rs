//! The bindings: JSON strings and byte arrays across, the TypeScript wrapper
//! (webapp/packages/core/src/engine.ts) parses them into the contract's types.
#[cfg(feature = "library")]
use crate::library::Library;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = console, js_name = error)]
    fn console_error(s: &str);
}

/// A panic says what it was in the console before the module traps.
#[wasm_bindgen(start)]
pub fn start() {
    std::panic::set_hook(Box::new(|p| console_error(&format!("quiet engine: {p}"))));
}

fn js(e: String) -> JsError { JsError::new(&e) }
fn opt(s: &str) -> Option<&str> { Some(s).filter(|s| !s.is_empty()) }

// ---- the library, in a Worker (its own build: feature `library`)
#[cfg(feature = "library")]
mod lib {
use super::*;
use js_sys::Uint8Array;
use std::path::Path;
/// JSON `[[tag, …], …]` (pages' tags) in.
fn tags_of(pages: &str) -> Result<Vec<Vec<String>>, JsError> { serde_json::from_str(pages).map_err(|e| js(e.to_string())) }

#[wasm_bindgen(js_name = Library)]
pub struct WasmLibrary(Library);


#[wasm_bindgen(js_class = Library)]
impl WasmLibrary {
    /// The library at `root` in the in-memory file system; `settings`: where the app's settings live there.
    pub fn open(root: &str, settings: &str) -> Result<WasmLibrary, JsError> {
        fdl_core::api::library::store::Store::set_web_settings_dir(settings.into());
        Ok(WasmLibrary(Library::open(root).map_err(js)?))
    }
    pub fn list(&mut self) -> String { self.0.list().to_string() }
    /// `options`: JSON `{ case?, word?, titleOnly?, propKeys? }` ("" for none).
    pub fn search(&mut self, q: &str, limit: u32, options: &str) -> String {
        let o: serde_json::Value = serde_json::from_str(options).unwrap_or_default();
        self.0.search(q, limit as usize, &o).to_string()
    }
    #[wasm_bindgen(js_name = propKeys)]
    pub fn prop_keys(&mut self) -> Vec<String> { self.0.prop_keys() }
    /// JSON `[[tag, …], …]`: each page's tags.
    #[wasm_bindgen(js_name = pageTags)]
    pub fn page_tags(&mut self) -> String { serde_json::Value::from(self.0.page_tags()).to_string() }
    /// `pages`: JSON, every searched library's `pageTags` together.
    #[wasm_bindgen(js_name = tagCounts)]
    pub fn tag_counts(pages: &str) -> Result<String, JsError> { Ok(Library::tag_counts(&tags_of(pages)?).to_string()) }
    #[wasm_bindgen(js_name = tagLine)]
    pub fn tag_line(pages: &str, raw: &str) -> Result<String, JsError> { Ok(Library::tag_line(&tags_of(pages)?, raw).to_string()) }
    /// A chip of the 标签 line picked (`search::pick_tag`): the field's next text.
    #[wasm_bindgen(js_name = pickTag)]
    pub fn pick_tag(raw: &str, tag: &str) -> String { fdl_core::api::library::search::pick_tag(raw, tag) }
    /// The tag being typed at the end of the field (`#读`, `tag:读`), for Tab: null when none.
    #[wasm_bindgen(js_name = tagPrefix)]
    pub fn tag_prefix(raw: &str) -> Option<String> { fdl_core::api::library::search::tag_prefix(raw).map(str::to_string) }
    #[wasm_bindgen(js_name = keepsHistory)]
    pub fn keeps_history(&self) -> bool { self.0.keeps_history() }
    #[wasm_bindgen(js_name = setKeepsHistory)]
    pub fn set_keeps_history(&mut self, on: bool) -> Result<(), JsError> { self.0.set_keeps_history(on).map_err(js) }
    #[wasm_bindgen(js_name = historyLimit)]
    pub fn history_limit(&self) -> u32 { self.0.history_limit() }
    #[wasm_bindgen(js_name = setHistoryLimit)]
    pub fn set_history_limit(&mut self, n: u32) -> Result<u32, JsError> { self.0.set_history_limit(n).map_err(js) }
    #[wasm_bindgen(js_name = historyUsage)]
    pub fn history_usage(&self) -> String { self.0.history_usage().to_string() }
    #[wasm_bindgen(js_name = clearHistory)]
    pub fn clear_history(&mut self) -> Result<(), JsError> { self.0.clear_history().map_err(js) }
    #[wasm_bindgen(js_name = importGuides)]
    pub fn import_guides(&mut self, bundle: &[u8], title: &str) -> Result<String, JsError> { self.0.import_guides(bundle, title).map_err(js) }
    #[wasm_bindgen(js_name = deleteVersion)]
    pub fn delete_version(&mut self, id: &str, name: &str) -> Result<(), JsError> { self.0.delete_version(id, name).map_err(js) }
    #[wasm_bindgen(js_name = convertLosses)]
    pub fn convert_losses(&mut self, id: &str, markdown: bool) -> Result<String, JsError> { self.0.convert_losses(id, markdown).map(|v| v.to_string()).map_err(js) }
    pub fn convert(&mut self, id: &str, markdown: bool) -> Result<String, JsError> { self.0.convert(id, markdown).map(|v| v.to_string()).map_err(js) }
    /// 反向引用: the pages pointing at `id` (JSON, `Library::backlinks`).
    pub fn backlinks(&mut self, id: &str) -> String { self.0.backlinks(id).to_string() }
    #[wasm_bindgen(js_name = openDoc)]
    pub fn open_doc(&mut self, id: &str) -> Result<String, JsError> { self.0.open_doc(id).map(|v| v.to_string()).map_err(js) }
    #[wasm_bindgen(js_name = saveDoc)]
    pub fn save_doc(&mut self, id: &str, docxml: &str) -> Result<String, JsError> { self.0.save_doc(id, docxml).map(|v| v.to_string()).map_err(js) }
    #[wasm_bindgen(js_name = closeDoc)]
    pub fn close_doc(&mut self, id: &str) { self.0.close_doc(id) }
    /// 导入思源笔记: a `.sy.zip` export under `parent` (JSON: where to look, and the report).
    #[wasm_bindgen(js_name = importSiyuan)]
    pub fn import_siyuan(&mut self, zip: &[u8], name: &str, parent: &str, labels: &str, wrap: &str) -> Result<String, JsError> {
        let labels: serde_json::Value = serde_json::from_str(labels).map_err(|e| js(e.to_string()))?;
        self.0.import_siyuan(zip, name, opt(parent), &labels, wrap).map(|v| v.to_string()).map_err(js)
    }
    pub fn create(&mut self, kind_: &str, title: &str, parent: &str) -> Result<String, JsError> { self.0.create(kind_, title, opt(parent)).map_err(js) }
    pub fn rename(&mut self, id: &str, title: &str) -> Result<(), JsError> { self.0.rename(id, title).map_err(js) }
    #[wasm_bindgen(js_name = setParent)]
    pub fn set_parent(&mut self, id: &str, parent: &str) -> Result<(), JsError> { self.0.set_parent(id, opt(parent)).map_err(js) }
    #[wasm_bindgen(js_name = moveTo)]
    pub fn move_to(&mut self, id: &str, parent: &str, before: &str) -> Result<(), JsError> { self.0.move_to(id, opt(parent), opt(before)).map_err(js) }
    #[wasm_bindgen(js_name = moveAcross)]
    pub fn move_across(&mut self, to: &mut WasmLibrary, id: &str, parent: &str, before: &str) -> Result<(), JsError> { self.0.move_across(&mut to.0, id, opt(parent), opt(before)).map_err(js) }
    #[wasm_bindgen(js_name = saveVersion)]
    pub fn save_version(&mut self, id: &str) -> Result<bool, JsError> { self.0.save_version(id).map_err(js) }
    /// A new page's name when it has no title, in the interface's language (every library in this Worker).
    #[wasm_bindgen(js_name = setUntitled)]
    pub fn set_untitled(name: &str) { Library::set_untitled(name) }
    /// 瀑布流's pictures: JSON `[{ path, name, w, h, modified, created }]`; `folder` "" for the top.
    pub fn pictures(&mut self, folder: &str, deep: bool) -> Result<String, JsError> { self.0.pictures(opt(folder), deep).map(|v| v.to_string()).map_err(js) }
    #[wasm_bindgen(js_name = setFolderPinned)]
    pub fn set_folder_pinned(&mut self, id: &str, on: bool) -> Result<(), JsError> { self.0.set_folder_pinned(id, on).map_err(js) }
    #[wasm_bindgen(js_name = setPinned)]
    pub fn set_pinned(&mut self, id: &str, on: bool) -> Result<(), JsError> { self.0.set_pinned(id, on).map_err(js) }
    #[wasm_bindgen(js_name = setPinKey)]
    pub fn set_pin_key(&mut self, id: &str, key: &str) -> Result<(), JsError> { self.0.set_pin_key(id, key).map_err(js) }
    /// `order`: JSON `[[id, key | null], …]`; JSON `[[id, key], …]` back.
    #[wasm_bindgen(js_name = pinKeysFor)]
    pub fn pin_keys_for(order: &str) -> Result<String, JsError> {
        let v: serde_json::Value = serde_json::from_str(order).map_err(|e| js(e.to_string()))?;
        Library::pin_keys_for(&v).map(|v| v.to_string()).map_err(js)
    }
    /// `keys`: JSON `[key | null, …]`, the pins' in 置顶's order.
    #[wasm_bindgen(js_name = pinTopKey)]
    pub fn pin_top_key(keys: &str) -> Result<String, JsError> {
        let v: Vec<Option<String>> = serde_json::from_str(keys).map_err(|e| js(e.to_string()))?;
        Ok(Library::pin_top_key(&v))
    }
    #[wasm_bindgen(js_name = newTableAsset)]
    pub fn new_table_asset(&mut self, name: &str, column: &str) -> Result<String, JsError> { self.0.new_table_asset(name, column).map_err(js) }
    #[wasm_bindgen(js_name = keepReplaced)]
    pub fn keep_replaced(&mut self, path: &str, previous: &str) -> bool { self.0.keep_replaced_at(path, previous) }
    #[wasm_bindgen(js_name = docInfo)]
    pub fn doc_info(&mut self, id: &str) -> Result<String, JsError> { self.0.doc_info(id).map(|v| v.to_string()).map_err(js) }
    #[wasm_bindgen(js_name = setInfoRow)]
    pub fn set_info_row(&mut self, id: &str, hidden: bool, created: bool, modified: bool) -> Result<(), JsError> { self.0.set_info_row(id, hidden, created, modified).map_err(js) }
    #[wasm_bindgen(js_name = setReading)]
    pub fn set_reading(&mut self, id: &str, on: bool) -> Result<(), JsError> { self.0.set_reading(id, on).map_err(js) }
    #[wasm_bindgen(js_name = setRefsHidden)]
    pub fn set_refs_hidden(&mut self, id: &str, hidden: bool) -> Result<(), JsError> { self.0.set_refs_hidden(id, hidden).map_err(js) }
    pub fn trash(&mut self, id: &str) -> Result<(), JsError> { self.0.trash(id).map_err(js) }
    pub fn restore(&mut self, id: &str) -> Result<bool, JsError> { self.0.restore(id).map_err(js) }
    pub fn purge(&mut self, id: &str) -> Result<(), JsError> { self.0.purge(id).map_err(js) }
    #[wasm_bindgen(js_name = listTrash)]
    pub fn list_trash(&mut self) -> String { self.0.list_trash().to_string() }
    pub fn versions(&self, id: &str) -> String { self.0.versions(id).to_string() }
    pub fn version(&self, id: &str, name: &str) -> Result<String, JsError> { self.0.version(id, name).map_err(js) }
    #[wasm_bindgen(js_name = restoreVersion)]
    pub fn restore_version(&mut self, id: &str, name: &str) -> Result<String, JsError> { self.0.restore_version(id, name).map_err(js) }
    pub fn duplicate(&mut self, id: &str, title: &str) -> Result<String, JsError> { self.0.duplicate(id, title).map(|v| v.to_string()).map_err(js) }
    #[wasm_bindgen(js_name = saveAsTemplate)]
    pub fn save_as_template(&mut self, id: &str, folder_name: &str) -> Result<String, JsError> { self.0.save_as_template(id, folder_name).map(|v| v.to_string()).map_err(js) }
    /// `now`: unix seconds (a JS number: whole seconds stay exact far past any date a page has).
    #[wasm_bindgen(js_name = fromTemplate)]
    pub fn from_template(&mut self, id: &str, parent: &str, now: f64, zh: bool) -> Result<String, JsError> { self.0.from_template(id, opt(parent), now.max(0.) as u64, zh).map(|v| v.to_string()).map_err(js) }
    /// "" when there is none (and `make` is "").
    #[wasm_bindgen(js_name = templatesFolder)]
    pub fn templates_folder(&mut self, make: &str) -> Result<String, JsError> { self.0.templates_folder(opt(make)).map(Option::unwrap_or_default).map_err(js) }
    pub fn templates(&mut self) -> Vec<String> { self.0.templates() }
    pub fn warnings(&mut self) -> Vec<String> { self.0.warnings() }
}

// ---- the in-memory file system the library runs on

#[wasm_bindgen(js_name = conflicts)]
pub fn conflicts(key: &str, root: &str) -> String { crate::extras::conflicts(key, root).to_string() }
#[wasm_bindgen(js_name = conflictsOf)]
pub fn conflicts_of(key: &str, path: &str) -> String { crate::extras::conflicts_of(key, path).to_string() }
#[wasm_bindgen(js_name = settleConflict)]
pub fn settle_conflict(root: &str, record: &str, pick: &str) -> Result<(), JsError> { crate::extras::settle(root, record, pick).map_err(js) }
#[wasm_bindgen(js_name = vfsWrite)]
pub fn vfs_write(path: &str, bytes: &[u8]) -> Result<(), JsError> {
    let p = Path::new(path);
    if let Some(d) = p.parent() { fdl_core::api::util::vfs::create_dir_all(d).map_err(|e| JsError::new(&e.to_string()))?; }
    fdl_core::api::util::vfs::write(p, bytes).map_err(|e| JsError::new(&e.to_string()))
}
/// A file put in as it already is on disk (OPFS): not journaled as a change.
#[wasm_bindgen(js_name = vfsSeed)]
pub fn vfs_seed(path: &str, bytes: &[u8]) { fdl_core::api::util::vfs::unjournaled(|| fdl_core::api::util::vfs::seed(Path::new(path), bytes.to_vec())) }
#[wasm_bindgen(js_name = vfsRead)]
pub fn vfs_read(path: &str) -> Option<Uint8Array> { fdl_core::api::util::vfs::read(path).ok().map(|b| Uint8Array::from(&b[..])) }
#[wasm_bindgen(js_name = vfsRemove)]
pub fn vfs_remove(path: &str) -> bool { fdl_core::api::util::vfs::remove_file(path).is_ok() || fdl_core::api::util::vfs::remove_dir_all(path).is_ok() }
/// Names in folder `path`, a folder's ending in `/`.
#[wasm_bindgen(js_name = vfsList)]
pub fn vfs_list(path: &str) -> Vec<String> {
    use fdl_core::api::util::vfs::PathExt;
    fdl_core::api::util::vfs::read_dir(path).into_iter().flatten().flatten().map(|e| {
        let p = e.path();
        let n = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if p.fs_is_dir() { n + "/" } else { n }
    }).collect()
}
/// A file left in OPFS (`len` bytes, changed at `modified_ms`): read through the loader when used.
#[wasm_bindgen(js_name = vfsSeedBacked)]
pub fn vfs_seed_backed(path: &str, len: f64, modified_ms: f64) { fdl_core::api::util::vfs::seed_backed(Path::new(path), Path::new(path), len as u64, modified_ms as u64) }
/// Files left in OPFS are read by the script's global `quietRead(key)` (synchronous, Uint8Array or null).
#[wasm_bindgen(js_name = vfsSetLoader)]
pub fn vfs_set_loader() { fdl_core::api::util::vfs::set_loader(load); fdl_core::api::util::vfs::set_head_loader(load_head) }
/// A backed file's first `n` bytes (a picture's header): `self.quietReadHead(key, n)`, the worker's.
fn load_head(key: &Path, n: usize) -> Option<Vec<u8>> {
    use wasm_bindgen::JsCast;
    let f = js_sys::Reflect::get(&js_sys::global(), &"quietReadHead".into()).ok()?.dyn_into::<js_sys::Function>().ok()?;
    let v = f.call2(&JsValue::NULL, &key.to_string_lossy().as_ref().into(), &(n as f64).into()).ok()?;
    if v.is_null() || v.is_undefined() { return None }
    Some(Uint8Array::new(&v).to_vec())
}
fn load(key: &Path) -> Option<Vec<u8>> {
    use wasm_bindgen::JsCast;
    let f = js_sys::Reflect::get(&js_sys::global(), &"quietRead".into()).ok()?.dyn_into::<js_sys::Function>().ok()?;
    let v = f.call1(&JsValue::NULL, &key.to_string_lossy().as_ref().into()).ok()?;
    if v.is_null() || v.is_undefined() { return None }
    Some(Uint8Array::new(&v).to_vec())
}
/// Let go of a file's bytes now kept in OPFS as `path` (not if it changed length or is open).
#[wasm_bindgen(js_name = vfsEvict)]
pub fn vfs_evict(path: &str, len: f64) -> bool { fdl_core::api::util::vfs::evict(Path::new(path), len as u64) }
/// The OPFS key of a file not read into memory yet (after a rename or move: where it was).
#[wasm_bindgen(js_name = vfsBackingKey)]
pub fn vfs_backing_key(path: &str) -> Option<String> { fdl_core::api::util::vfs::backing_key(Path::new(path)).map(|p| p.to_string_lossy().into_owned()) }
/// Record the files written from now on, for the backend to put back in OPFS (`takeJournal`).
#[wasm_bindgen(js_name = vfsJournal)]
pub fn vfs_journal(on: bool) { fdl_core::api::util::vfs::journal(on) }
#[wasm_bindgen(js_name = takeJournal)]
pub fn take_journal() -> Vec<String> { fdl_core::api::util::vfs::take_journal().into_iter().map(|p| p.to_string_lossy().into_owned()).collect() }

}

// ---- the page's build only (the Worker's has the library, the vfs and tableCall, none of these)
#[cfg(not(feature = "library"))]
mod page {
use super::*;
use crate::extras;
use crate::session::{Kind, Session};

fn kind(k: &str) -> Result<Kind, JsError> { Kind::of(k).map_err(js) }
fn ids(v: Vec<u64>) -> Vec<f64> { v.into_iter().map(|x| x as f64).collect() }

/// `Engine.highlight`: a code block's tokens (UTF-16 ranges and classes) as JSON.
#[wasm_bindgen]
pub fn highlight(code: &str, lang: &str) -> String { crate::render::highlight(code, lang).to_string() }

#[wasm_bindgen]
pub struct DocSession(Session);

/// `Engine.open`.
#[wasm_bindgen(js_name = openDoc)]
pub fn open_doc(bytes: &[u8], kind_: &str, name: &str) -> Result<DocSession, JsError> {
    Ok(DocSession(Session::open(bytes, kind(kind_)?, name).map_err(js)?))
}

#[wasm_bindgen]
impl DocSession {
    pub fn title(&self) -> String { self.0.title().to_string() }
    pub fn icon(&self) -> Option<String> { self.0.icon() }
    pub fn cover(&self) -> String { self.0.cover().to_string() }
    pub fn props(&self) -> Option<String> { self.0.props() }
    pub fn roots(&self) -> Vec<f64> { ids(self.0.roots()) }
    pub fn units(&self) -> Vec<f64> { ids(self.0.units()) }
    pub fn block(&self, id: f64) -> String { self.0.block(id as u64).to_string() }
    pub fn selection(&self) -> String { self.0.selection().to_string() }
    pub fn extra(&self) -> String { self.0.extra().to_string() }
    pub fn generation(&self) -> f64 { self.0.generation() as f64 }
    pub fn exec(&mut self, op: &str) -> Result<String, JsError> {
        let op: serde_json::Value = serde_json::from_str(op).map_err(|e| JsError::new(&e.to_string()))?;
        self.0.exec(&op).map(|c| c.to_string()).map_err(js)
    }
    pub fn copy(&self) -> String { self.0.copy().to_string() }
    pub fn threads(&self) -> String { self.0.threads().to_string() }
    pub fn serialize(&mut self) -> Vec<u8> { self.0.serialize().into_bytes() }
    pub fn docxml(&self) -> String { self.0.docxml() }
    pub fn saved(&mut self, xml: &str) -> Result<(), JsError> { self.0.saved(xml).map_err(js) }
    pub fn stats(&self) -> String { self.0.stats().to_string() }
    /// A 搜索 hit's place: `line` "" for the first hit of `term`.
    #[wasm_bindgen(js_name = bodyHit)]
    pub fn body_hit(&self, term: &str, line: &str, nth: u32) -> String { self.0.body_hit(term, (!line.is_empty()).then_some(line), nth as usize).to_string() }
    pub fn receive(&mut self, bytes: &[u8]) -> Result<String, JsError> { self.0.receive(bytes).map(|c| c.to_string()).map_err(js) }
    #[wasm_bindgen(js_name = setTyping)]
    pub fn set_typing(&mut self, json: &str) { if let Ok(v) = serde_json::from_str(json) { self.0.set_typing(&v) } }
    #[wasm_bindgen(js_name = wordAt)]
    pub fn word_at(&self, id: f64, offset: u32) -> String { self.0.word_at(id as u64, offset as usize).to_string() }
    #[wasm_bindgen(js_name = vimVisualRange)]
    pub fn vim_visual_range(&self, id: f64) -> String { self.0.vim_visual_range(id as u64).to_string() }
}

// ---- boards, exports, 数据表

#[wasm_bindgen(js_name = boardScene)]
pub fn board_scene(file: &str) -> Result<String, JsError> { extras::board_scene(file).map_err(js) }
#[wasm_bindgen(js_name = boardFile)]
pub fn board_file(scene: &str) -> Result<String, JsError> { extras::board_file(scene).map_err(js) }
#[wasm_bindgen(js_name = boardFromClipboard)]
pub fn board_from_clipboard(text: &str) -> Option<String> { extras::board_from_clipboard(text) }
/// `measure(text, size, family)` → width in px: the page's canvas with the board fonts.
#[wasm_bindgen(js_name = boardSvg)]
pub fn board_svg(scene: &str, dark: bool, hrefs: &str, measure: &js_sys::Function) -> Option<String> {
    struct Client<'a>(&'a js_sys::Function);
    impl fdl_core::api::board::text_measure::Measure for Client<'_> {
        fn line_width(&self, text: &str, font: fdl_core::api::board::text_measure::Font) -> f64 {
            self.0.call3(&JsValue::NULL, &text.into(), &font.size.into(), &font.family.into()).ok().and_then(|v| v.as_f64()).unwrap_or(0.)
        }
    }
    let hrefs = serde_json::from_str(hrefs).unwrap_or_default();
    extras::board_svg(scene, dark, &hrefs, &Client(measure))
}
#[wasm_bindgen(js_name = boardFiles)]
pub fn board_files(scene: &str) -> String { extras::board_files(scene) }
#[wasm_bindgen(js_name = exportMarkdown)]
pub fn export_markdown(bytes: &[u8], kind_: &str, name: &str, assets: Option<String>, library: Option<String>) -> Result<String, JsError> { extras::export_markdown(bytes, kind(kind_)?, name, assets.as_deref(), library.as_deref()).map(|v| v.to_string()).map_err(js) }
#[wasm_bindgen(js_name = toMarkdown)]
pub fn to_markdown(bytes: &[u8], kind_: &str, name: &str) -> Result<String, JsError> { extras::to_markdown(bytes, kind(kind_)?, name).map_err(js) }
#[wasm_bindgen(js_name = toHtml)]
pub fn to_html(bytes: &[u8], kind_: &str, name: &str) -> Result<String, JsError> { extras::to_html(bytes, kind(kind_)?, name).map_err(js) }
#[wasm_bindgen(js_name = plainText)]
pub fn plain_text(bytes: &[u8], kind_: &str, name: &str) -> Result<String, JsError> { extras::plain_text(bytes, kind(kind_)?, name).map_err(js) }
#[wasm_bindgen(js_name = markdownToDocxml)]
pub fn markdown_to_docxml(md: &str) -> String { extras::markdown_to_docxml(md) }
#[wasm_bindgen(js_name = htmlToDocxml)]
pub fn html_to_docxml(html: &str) -> String { extras::html_to_docxml(html) }
#[wasm_bindgen(js_name = colorPalette)]
pub fn color_palette() -> String { extras::palette().to_string() }
#[wasm_bindgen(js_name = customColor)]
pub fn custom_color(input: &str) -> Option<String> { extras::custom_color(input) }
#[wasm_bindgen(js_name = propsParse)]
pub fn props_parse(yaml: &str) -> String { extras::props_parse(yaml).to_string() }
#[wasm_bindgen(js_name = propsSet)]
pub fn props_set(yaml: &str, key: &str, value: &str) -> Result<String, JsError> { extras::props_set(yaml, key, value).map_err(js) }
#[wasm_bindgen(js_name = propsRemove)]
pub fn props_remove(yaml: &str, key: &str) -> String { extras::props_remove(yaml, key) }
#[wasm_bindgen(js_name = propsRename)]
pub fn props_rename(yaml: &str, from: &str, to: &str) -> String { extras::props_rename(yaml, from, to) }
#[wasm_bindgen(js_name = propsMove)]
pub fn props_move(yaml: &str, key: &str, to: usize) -> String { extras::props_move(yaml, key, to) }
#[wasm_bindgen(js_name = propsFreeKey)]
pub fn props_free_key(yaml: &str, base: &str) -> String { extras::props_free_key(yaml, base) }
#[wasm_bindgen(js_name = tableBlank)]
pub fn table_blank(name: &str, column: &str) -> Vec<u8> { extras::table_blank(name, column) }
#[wasm_bindgen(js_name = tableQuery)]
pub fn table_query(wire: &[u8], table: &str, view: &str) -> Result<String, JsError> { extras::table_query(wire, opt(table), opt(view)).map(|v| v.to_string()).map_err(js) }

// ---- 数据表 (L7, webapp/packages/table): the page's session over a base; the Worker's file calls

#[wasm_bindgen(js_name = TableSession)]
pub struct WasmTable(crate::table::TableSession);

fn ids64(v: &[f64]) -> Vec<u64> { v.iter().map(|x| *x as u64).collect() }

#[wasm_bindgen(js_class = TableSession)]
impl WasmTable {
    /// A base as `Backend.table("load")` answers it (`table::wire`).
    pub fn open(wire: &[u8]) -> Result<WasmTable, JsError> { crate::table::TableSession::open(wire).map(WasmTable).map_err(js) }
    pub fn blank(name: &str, column: &str) -> WasmTable { WasmTable(crate::table::TableSession::blank(name, column)) }
    pub fn base(&self) -> String { self.0.base().to_string() }
    pub fn view(&mut self, table: f64, view: f64) -> Result<String, JsError> { self.0.view(table as u64, view as u64).map(|v| v.to_string()).map_err(js) }
    pub fn records(&self, table: f64, ids: &[f64], fields: &[f64]) -> Result<String, JsError> { self.0.records(table as u64, &ids64(ids), &ids64(fields)).map(|v| v.to_string()).map_err(js) }
    #[wasm_bindgen(js_name = formulaCheck)]
    pub fn formula_check(&self, table: f64, src: &str) -> String { self.0.formula_check(table as u64, src).to_string() }
    pub fn pick(&self, table: f64, q: &str, limit: u32) -> Result<String, JsError> { self.0.pick(table as u64, q, limit as usize).map(|v| v.to_string()).map_err(js) }
    /// Every 笔记 cell holding a note: `[[record, field, href], …]`.
    #[wasm_bindgen(js_name = noteCells)]
    pub fn note_cells(&self, table: f64) -> Result<String, JsError> { self.0.note_cells(table as u64).map(|v| v.to_string()).map_err(js) }
    pub fn find(&mut self, table: f64, view: f64, needle: &str) -> Result<String, JsError> { self.0.find(table as u64, view as u64, needle).map(|v| v.to_string()).map_err(js) }
    /// `sep` "," or "\t"; `ids` / `fields` empty: the whole view.
    pub fn csv(&mut self, table: f64, view: f64, sep: &str, ids: &[f64], fields: &[f64]) -> Result<String, JsError> {
        let (ids, fields) = (ids64(ids), ids64(fields));
        self.0.csv(table as u64, view as u64, sep.chars().next().unwrap_or(','), (!ids.is_empty()).then_some(&ids[..]), (!fields.is_empty()).then_some(&fields[..])).map_err(js)
    }
    pub fn exec(&mut self, action: &str) -> Result<String, JsError> {
        let a: serde_json::Value = serde_json::from_str(action).map_err(|e| JsError::new(&e.to_string()))?;
        self.0.exec(&a).map(|v| v.to_string()).map_err(js)
    }
    #[wasm_bindgen(js_name = takeSave)]
    pub fn take_save(&mut self) -> Option<Vec<u8>> { self.0.take_save() }
    pub fn replace(&mut self, wire: &[u8]) -> Result<(), JsError> { self.0.replace(wire).map_err(js) }
    /// `takeSave`'s bytes are in the file now.
    pub fn saved(&mut self) { self.0.saved() }
    /// A save refused (409): the file as it is now, our changes merged into it cell by cell.
    pub fn rebase(&mut self, theirs: &[u8]) -> Result<(), JsError> { self.0.rebase(theirs).map_err(js) }
}

/// A CSV or TSV file as a new 数据库's base (`Backend.table("create")`'s body), as the desktop imports
/// one (src/transfer.rs `import_csv`): the first row names the columns, each column's type guessed.
#[wasm_bindgen(js_name = tableFromCsv)]
pub fn table_from_csv(name: &str, text: &str) -> Vec<u8> {
    let mut base = fdl_core::api::table::Base::default();
    let t = fdl_core::api::table::csv::import(&mut base, name, text.trim_start_matches('\u{feff}'));
    base.tables.push(t);
    fdl_core::api::table::wire::encode(&base, &Default::default())
}
#[wasm_bindgen(js_name = tableMeta)]
pub fn table_meta() -> String { crate::table::meta().to_string() }
#[wasm_bindgen(js_name = tableParseCell)]
pub fn table_parse_cell(field: &str, text: &str) -> Result<String, JsError> { crate::table::parse_cell(field, text).map(|v| v.to_string()).map_err(js) }
#[wasm_bindgen(js_name = tableFormatDate)]
pub fn table_format_date(ms: f64, fmt: &str, time: bool) -> String { crate::table::format_date(ms as i64, fmt, time) }
}

/// The Worker's answer to `Backend.table(op, {path, …})`: `{status, body?: Uint8Array, count?, stamp?, error?}`.
#[cfg(feature = "table-sqlite")]
#[wasm_bindgen(js_name = tableCall)]
pub fn table_call(op: &str, path: &str, query: &str, body: &[u8]) -> JsValue {
    let q: serde_json::Value = serde_json::from_str(query).unwrap_or_default();
    let pairs: Vec<(String, String)> = q.as_object().map(|o| o.iter().map(|(k, v)| (k.clone(), v.as_str().map_or_else(|| v.to_string(), str::to_string))).collect()).unwrap_or_default();
    let q: Vec<(&str, &str)> = pairs.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
    let o = js_sys::Object::new();
    let set = |k: &str, v: JsValue| { let _ = js_sys::Reflect::set(&o, &k.into(), &v); };
    match fdl_core::api::table::serve::call(op, std::path::Path::new(path), &q, body) {
        Ok(r) => {
            set("status", JsValue::from_f64(200.));
            set("body", js_sys::Uint8Array::from(&r.body[..]).into());
            if let Some(n) = r.count { set("count", JsValue::from_f64(n as f64)); }
            if let Some(s) = r.stamp { set("stamp", s.into()); }
        }
        Err((status, said)) => { set("status", JsValue::from_f64(status as f64)); set("error", said.into()); }
    }
    o.into()
}
