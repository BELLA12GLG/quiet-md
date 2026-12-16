//! The document library (`fdl_core::store::Store`) for the web: in a Worker over fdl_core's
//! in-memory file system (`vfs`), which the browser backend fills from OPFS and empties back
//! (`vfs_*`, `take_journal`). JSON in and out; the TypeScript side is
//! webapp/packages/core/src/library.ts. A page opened for editing goes to the main thread as
//! DocxXML whatever its file is (`open_doc`), and comes back the same way (`save_doc`), so
//! Markdown files keep what only the library knows of them (column widths, folds, comments).
use fdl_core::store::{DocKind, Entry, Place, Store};
use serde_json::{Value, json};
use std::path::PathBuf;

pub struct Library { pub store: Store }

fn err(e: impl std::fmt::Display) -> String { e.to_string() }

fn kind_name(k: DocKind) -> &'static str {
    match k { DocKind::Doc => "doc", DocKind::Board => "board", DocKind::Table => "table" }
}

/// Up to `n` characters round the first place `q` is in `body`.
fn snippet(body: &str, at: usize, n: usize) -> String {
    let start = body[..at].char_indices().rev().nth(n / 3).map_or(0, |(i, _)| i);
    body[start..].chars().take(n).collect::<String>().replace('\n', " ")
}

impl Library {
    pub fn open(root: &str) -> Result<Library, String> {
        Ok(Library { store: Store::open_at(PathBuf::from(root)).map_err(err)? })
    }

    fn entry(&self, e: &Entry) -> Value {
        json!({
            "id": e.id, "title": e.title, "icon": e.icon, "kind": kind_name(self.store.kind(&e.id)), "markdown": self.store.is_markdown(&e.id),
            "folder": e.meta.folder.is_some(), "parent": e.meta.parent, "pinned": e.meta.pinned, "created": e.meta.created * 1000, "modified": e.meta.modified * 1000,
            // Its place among its siblings as the sidebar sorts them (`Meta::place`): 0 never placed by hand.
            "order": e.meta.place().1, "note": e.note, "tags": e.tags, "path": e.meta.rel,
            // 显示引用列表 off for this page (its meta, synced: app.rs `set_refs_hidden`)
            "refsHidden": e.meta.refs_hidden,
            // 阅读模式 kept for this page (its meta, synced: the desktop's `Meta::reading`)
            "reading": e.meta.reading,
            // 置顶's own order (`pins::cmp`): its fractional key (`Meta::pin_order`; null: placed by when), and
            // when it was pinned (ms, as `Meta::pinned_at` already is), for the pins without a key
            "pinOrder": e.meta.pin_order, "pinnedAt": e.meta.pinned_at,
            // 文档信息 row under the title (`store::InfoRow`, its meta, synced): hidden, or which times it shows
            "infoRow": info_row(&e.meta.info),
        })
    }

    /// Every page and folder, in the order the library keeps them.
    pub fn list(&mut self) -> Value {
        let es = self.store.list();
        Value::Array(es.iter().map(|e| self.entry(e)).collect())
    }

    /// 反向引用 (app.rs `sync_links`, editor/links.rs): the pages whose @文档 mentions, or whose 数据表
    /// 笔记 cells, point at `id`, in the library's order, each with its lines (one per block, `block` its
    /// place in `for_each_block` order, for opening it there). Mentions are by id, so a renamed page is
    /// still found, and the titles inside a line are the pages' titles now (what the mention saved when
    /// a page is gone). `snippet` is the first line.
    pub fn backlinks(&mut self, id: &str) -> Value {
        let es = self.store.list();
        let titles: std::collections::HashMap<&str, &str> = es.iter().map(|e| (e.id.as_str(), e.title.as_str())).collect();
        Value::Array(es.iter().filter(|e| e.id != id).filter_map(|e| {
            let lines: Vec<Value> = e.links.iter().filter(|l| l.target == id).map(|l| {
                let parts: Vec<Value> = l.line.iter().map(|(seg, link)| {
                    let text = link.as_deref().and_then(|t| titles.get(t)).map_or_else(|| seg.clone(), |t| t.to_string());
                    json!({ "text": text, "link": link })
                }).collect();
                let text: String = parts.iter().filter_map(|p| p["text"].as_str()).collect();
                json!({ "block": l.block, "text": text, "parts": parts })
            }).collect();
            if lines.is_empty() { return None }
            Some(json!({ "id": e.id, "title": e.title, "icon": e.icon, "kind": kind_name(self.store.kind(&e.id)), "snippet": lines[0]["text"], "lines": lines }))
        }).collect())
    }

    /// Titles first (also by their pinyin), then bodies; at most `limit`.
    pub fn search(&mut self, q: &str, limit: usize) -> Value {
        let q = q.trim();
        if q.is_empty() { return json!([]) }
        let lower = q.to_lowercase();
        let es = self.store.list();
        let mut titles = vec![];
        let mut bodies = vec![];
        for e in &es {
            if e.title.to_lowercase().contains(&lower) || fdl_core::spell::matches(&e.title, q) {
                titles.push(json!({ "id": e.id, "title": e.title, "icon": e.icon, "snippet": snippet(&e.body, 0, 80), "in": "title" }));
            } else if let Some(at) = e.body.to_lowercase().find(&lower) {
                // `to_lowercase` can move offsets in a few scripts: find the place again in the original if it moved.
                let at = if e.body.is_char_boundary(at) { at } else { 0 };
                bodies.push(json!({ "id": e.id, "title": e.title, "icon": e.icon, "snippet": snippet(&e.body, at, 80), "in": "body" }));
            }
        }
        titles.extend(bodies);
        titles.truncate(limit);
        Value::Array(titles)
    }

    /// A page for the editor: DocxXML, whether its file is Markdown, its title and kind.
    pub fn open_doc(&mut self, id: &str) -> Result<Value, String> {
        let doc = self.store.load_for_edit(id, false).map_err(err)?;
        Ok(json!({ "id": id, "docxml": fdl_core::docxml::serialize(&doc), "markdown": self.store.is_markdown(id), "kind": kind_name(self.store.kind(id)), "title": doc.title.text }))
    }

    /// The editor's page back (DocxXML), saved as the desktop's editor saves: merged with a change
    /// made outside since it was opened.
    pub fn save_doc(&mut self, id: &str, docxml: &str) -> Result<Value, String> {
        let doc = fdl_core::docxml::parse(docxml).map_err(err)?;
        let m = self.store.save_editor(id, &doc).map_err(err)?;
        let merged = self.store.take_outside_merge(id).map(|o| fdl_core::docxml::serialize(&o.doc));
        Ok(json!({ "modified": m.modified, "merged": merged }))
    }

    /// The editor closed the page.
    pub fn close_doc(&mut self, id: &str) { self.store.forget_loaded(id) }

    /// A new page in folder `parent`: `kind` doc (DocxXML), md, board, table or folder.
    /// 导入思源笔记 (the app's `siyuan::import`): the `.sy.zip` export `zip`, named `name`, under `parent`;
    /// one notebook a folder, several in one `wrap` folder (思源笔记). `labels`: the words it writes, in
    /// the interface's language. What to show (that folder) and the report, for the page to say and list.
    pub fn import_siyuan(&mut self, zip: &[u8], name: &str, parent: Option<&str>, labels: &Value, wrap: &str) -> Result<Value, String> {
        use fdl_core::siyuan;
        let l = |k: &str| labels.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
        let labels = siyuan::Labels { attributes: l("attributes"), block: l("block"), name: l("name"), value: l("value"), document: l("document"), query: l("query"), note: l("note"), end: l("end"), links: l("links") };
        // the export as a file where `siyuan::open` reads it, gone again after
        let dir = PathBuf::from("/tmp/quiet-siyuan");
        let _ = fdl_core::vfs::remove_dir_all(&dir);
        fdl_core::vfs::create_dir_all(&dir).map_err(err)?;
        let file = dir.join(if name.ends_with(".zip") { name.to_string() } else { format!("{name}.sy.zip") });
        fdl_core::vfs::write(&file, zip).map_err(err)?;
        let out = (|| -> Result<Value, String> {
            let src = siyuan::open(&file).map_err(err)?;
            let wrapped = src.notebooks.len() > 1;
            let parent = if wrapped {
                let id = self.store.create_folder(wrap, parent).map_err(err)?;
                if parent.is_some() { let _ = self.store.set_parent(&id, parent); }
                Some(id)
            } else { parent.map(str::to_string) };
            let r = self.store.batch(|s| siyuan::import(s, &src, parent.as_deref(), &labels, &mut siyuan::DataTables)).map_err(err)?.map_err(err)?;
            let top = if wrapped { parent } else { r.folders.first().cloned() };
            let refs = |v: &[siyuan::Ref]| v.iter().map(|x| json!({ "doc": x.doc, "page": x.page, "text": x.text })).collect::<Vec<_>>();
            Ok(json!({ "top": top, "docs": r.docs, "failed": r.failed, "degraded": r.degraded, "block_refs": refs(&r.block_refs), "broken_refs": refs(&r.broken_refs),
                "embeds": r.embeds, "queries": r.queries, "databases": r.databases, "tables": r.tables, "table_losses": r.table_losses,
                "missing_assets": r.missing_assets, "attributes": r.attributes, "flashcards": r.flashcards }))
        })();
        let _ = fdl_core::vfs::remove_dir_all(&dir);
        out
    }
    pub fn create(&mut self, kind: &str, title: &str, parent: Option<&str>) -> Result<String, String> {
        let mut doc = fdl_core::model::Document { title: fdl_core::model::RichText::plain(title), ..Default::default() };
        match kind {
            "md" => { doc.props = Some(String::new()); self.store.create_markdown_in(&doc, "", parent).map_err(err) }
            "folder" => self.store.create_folder(title, parent).map_err(err),
            "board" => self.store.create_board_in(title, &Default::default(), parent).map_err(err),
            "table" => {
                // the desktop's blank table (table::blank_base): five 「文本 n」 columns, named in the interface's
                // language, which the title the page gives is in (「未命名数据库」, "Untitled database")
                let column = if title.is_ascii() { "Text" } else { "文本" };
                let base = fdl_core::table::model::Base::blank_named(fdl_core::time::now_ms() as i64, title, column);
                self.store.create_table_in(title, &base, parent).map_err(err)
            }
            _ => self.store.create_from_in(&doc, parent).map_err(err),
        }
    }

    /// 斜杠菜单 › 数据库 (the desktop's editor/view.rs `new_table_file`): a blank table (`table::blank_base`:
    /// `name`, five `column n` columns) as `<uuid>.sqlite` in this library's assets, the src a 数据表 block
    /// names it by (`paths::portable_in` from the library's top, as the desktop's, `.assets/<uuid>.sqlite`).
    pub fn new_table_asset(&mut self, name: &str, column: &str) -> Result<String, String> {
        let dir = fdl_core::store::Store::assets_in(self.store.top_dir());
        fdl_core::vfs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join(format!("{}.sqlite", uuid::Uuid::new_v4()));
        let base = fdl_core::table::model::Base::blank_named(fdl_core::time::now_ms() as i64, name, column);
        fdl_core::table::sqlite::create(&path, &base).map_err(err)?;
        fdl_core::paths::portable_in(&path, self.store.top_dir()).ok_or_else(|| "the assets are outside the library".to_string())
    }

    /// A new page's name when it has no title (`model::untitled`), in the interface's language:
    /// the desktop sets it from its settings, the web from its strings.
    pub fn set_untitled(name: &str) {
        let name = name.trim();
        if !name.is_empty() && name != fdl_core::model::untitled() { fdl_core::model::set_untitled(Box::leak(name.to_string().into_boxed_str())) }
    }

    /// A drop in the sidebar or a folder page: `id` into folder `parent` (None: the top), before
    /// `before` (one of its children; None: last), its siblings numbered by hand (`move_in_tree`).
    pub fn move_to(&mut self, id: &str, parent: Option<&str>, before: Option<&str>) -> Result<(), String> {
        self.store.move_in_tree(id, parent, before).map_err(err)
    }

    /// The same into another top-level folder (`Store::move_across`): the page or the folder with
    /// all it holds, its pictures and attachments too.
    pub fn move_across(&mut self, to: &mut Library, id: &str, parent: Option<&str>, before: Option<&str>) -> Result<(), String> {
        self.store.move_across(&mut to.store, id, parent, Place::Before(before.map(str::to_string))).map_err(err)
    }

    /// 保存当前版本: false when the newest version already has this text.
    pub fn save_version(&mut self, id: &str) -> Result<bool, String> { self.store.save_version_now(id).map_err(err) }

    pub fn rename(&mut self, id: &str, title: &str) -> Result<(), String> { self.store.rename(id, title).map(|_| ()).map_err(err) }
    pub fn set_parent(&mut self, id: &str, parent: Option<&str>) -> Result<(), String> { self.store.set_parent(id, parent).map(|_| ()).map_err(err) }
    pub fn set_pinned(&mut self, id: &str, on: bool) -> Result<(), String> { self.store.set_pinned(id, on).map_err(err) }
    /// A pin's place in 置顶 (pin_drag.rs: `Store::set_pin(id, Some(Some(key)))`), pinning it if it was not.
    pub fn set_pin_key(&mut self, id: &str, key: &str) -> Result<(), String> { self.store.set_pin(id, Some(Some(key.to_string()))).map_err(err) }

    /// The keys to write for 置顶 in the order wanted (`pins::keys_for`): `order`, `[[id, key | null], …]`,
    /// every top-level folder's pins together (the ids opaque); `[[id, key], …]` for each that changes.
    pub fn pin_keys_for(order: &Value) -> Result<Value, String> {
        let v: Vec<(String, Option<String>)> = serde_json::from_value(order.clone()).map_err(|e| e.to_string())?;
        let order: Vec<(&str, Option<&str>)> = v.iter().map(|(i, k)| (i.as_str(), k.as_deref())).collect();
        Ok(json!(fdl_core::pins::keys_for(&order)))
    }

    /// The key that puts a new pin on top of 置顶 (`pins::top_key`, app.rs `toggle_pin`): `keys`, the pins'
    /// `pinOrder` in 置顶's order (nulls too), the first valid one the key goes before.
    pub fn pin_top_key(keys: &[Option<String>]) -> String {
        use fdl_core::board::fractional_index::{generate_key_between, validate_order_key};
        let first = keys.iter().flatten().find(|k| validate_order_key(k).is_ok()).map(String::as_str);
        generate_key_between(None, first).or_else(|_| generate_key_between(None, None)).unwrap_or_else(|_| "a0".into())
    }

    /// 显示引用列表 / its ×: the page's `refs_hidden`, in its meta as the desktop's app.rs `set_refs_hidden` keeps it.
    pub fn set_refs_hidden(&mut self, id: &str, hidden: bool) -> Result<(), String> { self.store.update_meta(id, |m| m.refs_hidden = hidden).map_err(err) }
    /// 文档信息 (docinfo.rs `open_doc_info`): when it was made (its front matter's date first, as the row under
    /// the title says it), last changed, 字数 and 字符数 (`doc_stats`, as `quiet info` counts), its size with
    /// the pictures and attachments it shows (`Store::size_of`), and its row's settings. Times in ms.
    pub fn doc_info(&mut self, id: &str) -> Result<Value, String> {
        let meta = self.store.list().into_iter().find(|e| e.id == id).map(|e| e.meta).ok_or_else(|| format!("no page {id}"))?;
        let doc = self.store.load(id).map_err(err)?;
        let text = fdl_core::doc_stats::doc_text(&doc);
        let top = self.store.top_dir().to_path_buf();
        let len = |p: &std::path::Path| fdl_core::vfs::metadata(p).map(|m| m.len()).unwrap_or(0);
        let size = self.store.file_path(id).map_or(0, |p| len(&p))
            + doc.asset_sources().iter().filter_map(|s| fdl_core::store::image_path_in(&top, s)).map(|p| len(&p)).sum::<u64>();
        Ok(json!({
            "created": fdl_core::doc_stats::created(meta.created, doc.props.as_deref()) * 1000, "modified": meta.modified * 1000,
            "words": fdl_core::doc_stats::word_count(&text), "chars": fdl_core::doc_stats::char_count(&text), "size": size,
            "row": info_row(&meta.info),
        }))
    }
    /// 选择要展示的文档信息 / 隐藏文档信息 / 展示文档信息: the page's row, kept in its meta as the desktop's
    /// `set_info_row` keeps it (synced).
    pub fn set_info_row(&mut self, id: &str, hidden: bool, created: bool, modified: bool) -> Result<(), String> {
        self.store.update_meta(id, |m| m.info = fdl_core::store::InfoRow { hidden, created, modified }).map_err(err)
    }
    /// The file at `path` is about to be written over by sync (another device's change, or a clash the
    /// other side kept): its text now, `previous`, kept as a version first, as the desktop's sync does
    /// (`objects::before_sync`, `Store::keep_replaced`): with 本机版本历史 on and within its 保留份数. A file
    /// that isn't one of this folder's pages (a 数据表, a picture, the library's own) is let be. True when
    /// `path` is a page's.
    pub fn keep_replaced_at(&mut self, path: &str, previous: &str) -> bool {
        let at = std::path::Path::new(path);
        let Some(id) = self.store.list().into_iter().map(|e| e.id).find(|id| self.store.file_path(id).as_deref() == Some(at)) else { return false };
        self.store.keep_replaced(&id, previous);
        true
    }
    /// 阅读模式 on or off for the page, kept in its meta as the desktop keeps `Meta::reading`.
    pub fn set_reading(&mut self, id: &str, on: bool) -> Result<(), String> { self.store.update_meta(id, |m| m.reading = on).map_err(err) }
    pub fn trash(&mut self, id: &str) -> Result<(), String> { self.store.delete(id, None).map_err(err) }
    pub fn restore(&mut self, id: &str) -> Result<bool, String> { self.store.restore(id).map_err(err) }
    pub fn purge(&mut self, id: &str) -> Result<(), String> { self.store.purge(id).map_err(err) }

    pub fn list_trash(&mut self) -> Value {
        Value::Array(self.store.list_trash().iter().map(|t| json!({ "id": t.id, "title": t.title, "icon": t.icon, "deleted": t.deleted * 1000, "parent": t.parent })).collect())
    }

    pub fn versions(&self, id: &str) -> Value {
        Value::Array(self.store.versions(id).iter().map(|v| json!({ "name": v.name, "ms": v.ms, "size": v.size, "label": v.label })).collect())
    }

    /// A version as DocxXML, to show or to put back with `save_doc`.
    pub fn version(&self, id: &str, name: &str) -> Result<String, String> {
        self.store.version_document(id, name).map(|d| fdl_core::docxml::serialize(&d)).map_err(err)
    }

    /// 恢复 a version: the present kept as a version first; the page as it is now, as DocxXML.
    pub fn restore_version(&mut self, id: &str, name: &str) -> Result<String, String> {
        let doc = self.store.restore_version(id, name).map_err(err)?;
        self.store.save(id, &doc).map_err(err)?;
        Ok(fdl_core::docxml::serialize(&doc))
    }

    // ---- 设置 › 编辑 › 版本历史 (settings.rs `history_rows`): this top-level folder's settings, as the desktop's

    /// 保存本机历史版本: on unless turned off.
    pub fn keeps_history(&self) -> bool { self.store.settings().keeps_history() }
    /// Off keeps what is there (「已经保存的版本会留着，可以在这里手动清除」): only new ones stop.
    pub fn set_keeps_history(&mut self, on: bool) -> Result<(), String> {
        let mut s = self.store.settings();
        s.set_keeps_history(on);
        self.store.save_settings(&s).map_err(err)
    }
    /// 保留份数, 1–30 (20 unless set).
    pub fn history_limit(&self) -> u32 { self.store.settings().history_limit() }
    /// Clamped to 1–30. Fewer: each page's versions past it go now (`Store::trim_history`; the desktop's
    /// 空间回收 does it in the background, which a browser has not), the newest kept.
    pub fn set_history_limit(&mut self, n: u32) -> Result<u32, String> {
        let mut s = self.store.settings();
        let fewer = fdl_core::versions::clamp_limit(n) < s.history_limit();
        s.set_history_limit(n);
        self.store.save_settings(&s).map_err(err)?;
        if fewer { self.store.trim_history().map_err(err)?; }
        Ok(s.history_limit())
    }
    /// What 清除本机历史版本 would delete (its dialog's 「{n} 个版本（{size}）将被删除」).
    pub fn history_usage(&self) -> Value { let (n, bytes) = self.store.history_usage(); json!({ "count": n, "bytes": bytes }) }
    /// 清除本机历史版本: every snapshot, named ones too; the pages and the cloud's history stay.
    pub fn clear_history(&mut self) -> Result<(), String> { self.store.clear_history().map_err(err) }

    /// 导入最新的开始指南 (transfer.rs `import_guides`, `Store::import_guides`): `bundle` (the web's
    /// /guides/{lang}.bin: a u32 LE length, a JSON list of [path, size], the bytes) as a new folder
    /// `title` (「Quiet 指南」/「Quiet Guide」, numbered when taken) first at this library's top; what is
    /// here stays as it was. The folder's id.
    pub fn import_guides(&mut self, bundle: &[u8], title: &str) -> Result<String, String> {
        let bad = || "not a guides bundle".to_string();
        let n = u32::from_le_bytes(bundle.get(..4).ok_or_else(bad)?.try_into().map_err(|_| bad())?) as usize;
        let list: Vec<(String, usize)> = serde_json::from_slice(bundle.get(4..4 + n).ok_or_else(bad)?).map_err(|_| bad())?;
        let mut at = 4 + n;
        let mut files: Vec<(&str, std::borrow::Cow<'_, [u8]>)> = vec![];
        for (p, size) in &list {
            files.push((p.as_str(), std::borrow::Cow::Borrowed(bundle.get(at..at + size).ok_or_else(bad)?)));
            at += size;
        }
        self.store.import_guides(&files, title).map_err(err)
    }

    /// 删除 a version (history.rs `delete_selected_version`): gone from the list; the present is not touched.
    pub fn delete_version(&mut self, id: &str, name: &str) -> Result<(), String> { self.store.delete_version(id, name).map_err(err) }

    /// What 转换为 Markdown would drop (docmenu.rs `ask_convert`, `markdown::losses`), as keys (`iconCover`,
    /// `colors`, … `frontMatter`; the labels in @quiet/core's `CONVERT_LOSSES`): none, convert straight
    /// away; some, ask first. To a Quiet document nothing is lost (front matter becomes its 属性).
    pub fn convert_losses(&mut self, id: &str, markdown: bool) -> Result<Value, String> {
        if !markdown { return Ok(json!([])) }
        let doc = self.store.load(id).map_err(err)?;
        Ok(Value::Array(fdl_core::markdown::losses(&doc).iter().map(|l| {
            let n = format!("{l:?}");
            Value::String(n[..1].to_lowercase() + &n[1..])
        }).collect()))
    }

    /// 转换为 Markdown / 转换为 Quiet 文档 (`Store::convert`, as docmenu.rs `convert_doc`): the page written in
    /// the other format beside it, keeping its id (its place, settings and history); its text before kept as
    /// a version, the old file in the 回收站. `warnings`: what the desktop toasts instead of 「已转换为 …」.
    pub fn convert(&mut self, id: &str, markdown: bool) -> Result<Value, String> {
        self.store.convert(id, markdown).map_err(err)?;
        Ok(json!({ "warnings": std::mem::take(&mut self.store.warnings) }))
    }

    /// 创建副本 (`Store::duplicate`, docmenu.rs `copy_docs`): a copy of `id` named `title` (the desktop's
    /// 「<标题> 副本」) beside it; a folder with all it holds, the links between the pages copied pointing at
    /// the copies. `{ id, warnings }`: a link left at the original is a warning, not a failure.
    pub fn duplicate(&mut self, id: &str, title: &str) -> Result<Value, String> {
        let new = self.store.duplicate(id, title).map_err(err)?;
        Ok(json!({ "id": new, "warnings": std::mem::take(&mut self.store.warnings) }))
    }

    /// 存为模板 (`Store::save_as_template`, templates.rs `save_as_template`): a copy of `id` (a page or a folder
    /// with what is in it) under its own name in this folder's templates folder, made as `folder_name` (模板 /
    /// Templates) when there is none. `{ id, warnings }`.
    pub fn save_as_template(&mut self, id: &str, folder_name: &str) -> Result<Value, String> {
        let new = self.store.save_as_template(id, folder_name).map_err(err)?;
        Ok(json!({ "id": new, "warnings": std::mem::take(&mut self.store.warnings) }))
    }

    /// 从模板新建 (`Store::from_template`, templates.rs `new_from_template`): a copy of template `id` in `parent`,
    /// its names and pages with their placeholders filled at `now` (unix seconds; `zh`: weekdays in Chinese),
    /// the links between the pages copied pointing at the copies. `{ id, warnings }`.
    pub fn from_template(&mut self, id: &str, parent: Option<&str>, now: u64, zh: bool) -> Result<Value, String> {
        let new = self.store.from_template(id, parent, now, zh).map_err(err)?;
        Ok(json!({ "id": new, "warnings": std::mem::take(&mut self.store.warnings) }))
    }

    /// The templates folder (`Store::templates_folder`: 模板 / Templates … at this folder's top, the oldest),
    /// made as `make` when there is none and `make` is given (打开模板文件夹).
    pub fn templates_folder(&mut self, make: Option<&str>) -> Result<Option<String>, String> { self.store.templates_folder(make).map_err(err) }

    /// 从模板新建's list (`Store::templates`): the templates folder's pages and folders, in its order.
    pub fn templates(&mut self) -> Vec<String> { self.store.templates() }

    pub fn warnings(&mut self) -> Vec<String> { std::mem::take(&mut self.store.warnings) }
}

fn info_row(i: &fdl_core::store::InfoRow) -> Value { json!({ "hidden": i.hidden, "created": i.created, "modified": i.modified }) }
