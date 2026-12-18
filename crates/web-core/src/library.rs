//! The document library (`fdl_core::api::library::store::Store`) for the web: in a Worker over fdl_core's
//! in-memory file system (`vfs`), which the browser backend fills from OPFS and empties back
//! (`vfs_*`, `take_journal`). JSON in and out; the TypeScript side is
//! webapp/packages/core/src/library.ts. A page opened for editing goes to the main thread as
//! DocxXML whatever its file is (`open_doc`), and comes back the same way (`save_doc`), so
//! Markdown files keep what only the library knows of them (column widths, folds, comments).
use fdl_core::api::library::store::{DocKind, Entry, Place, Store};
use serde_json::{Value, json};
use std::path::PathBuf;

pub struct Library {
    pub store: Store,
    /// 搜索's index (`fdl_core::api::library::search::Index`): the pages' text folded once, the last query's hits.
    index: fdl_core::api::library::search::Index,
}

fn err(e: impl std::fmt::Display) -> String { e.to_string() }

fn kind_name(k: DocKind) -> &'static str {
    match k { DocKind::Doc => "doc", DocKind::Board => "board", DocKind::Table => "table" }
}

/// Byte ranges of `s` as UTF-16 `[start, end]` pairs, for the page to mark.
fn ranges16(s: &str, rs: &[std::ops::Range<usize>]) -> Value {
    Value::Array(rs.iter().map(|r| json!([crate::utf16::to16(s, r.start), crate::utf16::to16(s, r.end)])).collect())
}

/// Where the editor finds a body hit (`search::hit_anchor`): for `DocSession.bodyHit`.
fn anchor(a: Option<(String, String, usize)>) -> Value { a.map_or(Value::Null, |(term, line, nth)| json!({ "term": term, "line": line, "nth": nth })) }

/// 搜索's toggles from the page: `{ case, word, titleOnly }`, each left out for off.
pub fn search_options(o: &Value) -> fdl_core::api::library::search::SearchOptions {
    let on = |k: &str| o[k].as_bool().unwrap_or(false);
    fdl_core::api::library::search::SearchOptions { case: on("case"), word: on("word"), title_only: on("titleOnly"), here: false }
}

impl Library {
    pub fn open(root: &str) -> Result<Library, String> {
        Ok(Library { store: Store::open_at(PathBuf::from(root)).map_err(err)?, index: Default::default() })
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
            // 在文件夹内置顶 (#735, `Meta::folder_pinned`): first among its siblings whatever the order
            "folderPinned": e.meta.folder_pinned,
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

    /// 搜索 as the desktop's dialog (src/search.rs over `fdl_core::api::library::search`): `raw` as typed, its terms each
    /// found in the title (its 拼音, an alias) or the body, `tag:读书` / `#读书` and `key:value` (属性)
    /// narrowing; titles first, then bodies, in list order; at most `limit`. `o`: the toggles
    /// (`{ case, word, titleOnly }`) and `propKeys`, every searched library's `propKeys()` when several
    /// are searched as one (a `key:value` word is a filter where some page has that 属性).
    /// Each hit: `in` ("title", or "body": it opens at `anchor`, its first body hit), `snippet` (the
    /// summary, "" for none) and its `hits` (UTF-16 ranges to mark), `lines` (up to three further hits
    /// on later lines, #467: `text`, `hits`, `anchor`), and the page's `tags`.
    pub fn search(&mut self, raw: &str, limit: usize, o: &Value) -> Value {
        use fdl_core::api::library::search::{body_hit, hit_anchor, hit_line, snippet_folded};
        let opts = search_options(o);
        let q = if opts.case { raw.trim().to_string() } else { raw.trim().to_lowercase() };
        if q.is_empty() { return json!([]) }
        let keys = o["propKeys"].as_array().map(|a| {
            let mut k: Vec<String> = a.iter().filter_map(|v| v.as_str().map(str::to_lowercase)).collect();
            k.sort_unstable();
            k.dedup();
            std::rc::Rc::new(k)
        });
        let es = self.store.list();
        let hits = self.index.rows(&es, &q, opts, vec![], keys);
        let (rows, items) = (hits.rows.clone(), hits.items.clone());
        let mut out = vec![];
        for &i in rows.iter().take(limit) {
            let (e, d) = (&es[i], &self.index.docs[i]);
            let in_body = body_hit(e, &q, opts);
            let (text, marks) = snippet_folded(&d.body, d.body_l(), &q, opts).unwrap_or_default();
            let lines: Vec<Value> = items.iter().filter_map(|&(j, at)| at.filter(|_| j == i)).map(|at| {
                let (text, hits) = hit_line(&e.body, at, &q, opts);
                json!({ "text": text, "hits": ranges16(&text, &hits), "anchor": anchor(hit_anchor(&e.body, at, &q, opts)) })
            }).collect();
            out.push(json!({ "id": e.id, "title": e.title, "icon": e.icon, "in": if in_body { "body" } else { "title" },
                "snippet": text, "hits": ranges16(&text, &marks), "lines": lines,
                "anchor": if in_body { anchor(hit_anchor(&e.body, 0, &q, opts)) } else { Value::Null }, "tags": e.tags }));
        }
        Value::Array(out)
    }

    /// The 属性 names this library's pages use (lowercase, sorted): `search`'s `propKeys` when several
    /// libraries are searched as one.
    pub fn prop_keys(&mut self) -> Vec<String> {
        let es = self.store.list();
        self.index.sync(&es);
        self.index.prop_keys.as_ref().clone()
    }

    /// Each page's tags (`#读书`, nested `读书/科幻`; a folder's 正文 is its folder's page), for the 标签
    /// line and `#…` completion over every top-level folder at once (`tag_counts`, `tag_line`).
    pub fn page_tags(&mut self) -> Vec<Vec<String>> {
        self.store.list().into_iter().filter(|e| e.note.is_none() && !e.tags.is_empty()).map(|e| e.tags).collect()
    }

    /// The library's tags with how many pages carry each (`search::tag_counts`): most used first, a
    /// tag differing only in case one. `pages`: every searched library's `page_tags`.
    pub fn tag_counts(pages: &[Vec<String>]) -> Value {
        Value::Array(fdl_core::api::library::search::tag_counts(pages.iter().map(Vec::as_slice)).into_iter().map(|(tag, count)| json!({ "tag": tag, "count": count })).collect())
    }

    /// The 标签 line over the results for the field's text `raw` (`search::tag_line`): `under`, the tag
    /// they are nested under (the path over the chips, `标签 › 读书`), and the chips (`tag` searched for,
    /// `label` shown, `count`, `nested`: tags under it). null: no line.
    pub fn tag_line(pages: &[Vec<String>], raw: &str) -> Value {
        fdl_core::api::library::search::tag_line(pages.iter().map(Vec::as_slice), raw).map_or(Value::Null, |(under, chips)| json!({ "under": under,
            "chips": chips.into_iter().map(|c| json!({ "tag": c.tag, "label": c.label, "count": c.n, "nested": c.nested })).collect::<Vec<_>>() }))
    }

    /// A page for the editor: DocxXML, whether its file is Markdown, its title and kind.
    pub fn open_doc(&mut self, id: &str) -> Result<Value, String> {
        let doc = self.store.load_for_edit(id, false).map_err(err)?;
        Ok(json!({ "id": id, "docxml": fdl_core::api::convert::docxml::serialize(&doc), "markdown": self.store.is_markdown(id), "kind": kind_name(self.store.kind(id)), "title": doc.title.text }))
    }

    /// The editor's page back (DocxXML), saved as the desktop's editor saves: merged with a change
    /// made outside since it was opened.
    pub fn save_doc(&mut self, id: &str, docxml: &str) -> Result<Value, String> {
        let doc = fdl_core::api::convert::docxml::parse(docxml).map_err(err)?;
        let m = self.store.save_editor(id, &doc).map_err(err)?;
        let merged = self.store.take_outside_merge(id).map(|o| fdl_core::api::convert::docxml::serialize(&o.doc));
        Ok(json!({ "modified": m.modified, "merged": merged }))
    }

    /// The editor closed the page.
    pub fn close_doc(&mut self, id: &str) { self.store.forget_loaded(id) }

    /// A new page in folder `parent`: `kind` doc (DocxXML), md, board, table or folder.
    /// 导入思源笔记 (the app's `siyuan::import`): the `.sy.zip` export `zip`, named `name`, under `parent`;
    /// one notebook a folder, several in one `wrap` folder (思源笔记). `labels`: the words it writes, in
    /// the interface's language. What to show (that folder) and the report, for the page to say and list.
    pub fn import_siyuan(&mut self, zip: &[u8], name: &str, parent: Option<&str>, labels: &Value, wrap: &str) -> Result<Value, String> {
        use fdl_core::api::convert::siyuan;
        let l = |k: &str| labels.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
        let labels = siyuan::Labels { attributes: l("attributes"), block: l("block"), name: l("name"), value: l("value"), document: l("document"), query: l("query"), note: l("note"), end: l("end"), links: l("links") };
        // the export as a file where `siyuan::open` reads it, gone again after
        let dir = PathBuf::from("/tmp/quiet-siyuan");
        let _ = fdl_core::api::util::vfs::remove_dir_all(&dir);
        fdl_core::api::util::vfs::create_dir_all(&dir).map_err(err)?;
        let file = dir.join(if name.ends_with(".zip") { name.to_string() } else { format!("{name}.sy.zip") });
        fdl_core::api::util::vfs::write(&file, zip).map_err(err)?;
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
        let _ = fdl_core::api::util::vfs::remove_dir_all(&dir);
        out
    }
    pub fn create(&mut self, kind: &str, title: &str, parent: Option<&str>) -> Result<String, String> {
        let mut doc = fdl_core::api::doc::model::Document { title: fdl_core::api::doc::model::RichText::plain(title), ..Default::default() };
        match kind {
            "md" => { doc.props = Some(String::new()); self.store.create_markdown_in(&doc, "", parent).map_err(err) }
            "folder" => self.store.create_folder(title, parent).map_err(err),
            "board" => self.store.create_board_in(title, &Default::default(), parent).map_err(err),
            "table" => {
                // the desktop's blank table (table::blank_base): five 「文本 n」 columns, named in the interface's
                // language, which the title the page gives is in (「未命名数据库」, "Untitled database")
                let column = if title.is_ascii() { "Text" } else { "文本" };
                let base = fdl_core::api::doc::table_model::Base::blank_named(fdl_core::api::util::time::now_ms() as i64, title, column);
                self.store.create_table_in(title, &base, parent).map_err(err)
            }
            _ => self.store.create_from_in(&doc, parent).map_err(err),
        }
    }

    /// 斜杠菜单 › 数据库 (the desktop's editor/view.rs `new_table_file`): a blank table (`table::blank_base`:
    /// `name`, five `column n` columns) as `<uuid>.sqlite` in this library's assets, the src a 数据表 block
    /// names it by (`paths::portable_in` from the library's top, as the desktop's, `.assets/<uuid>.sqlite`).
    pub fn new_table_asset(&mut self, name: &str, column: &str) -> Result<String, String> {
        let dir = fdl_core::api::library::library_paths::assets_in(self.store.top_dir());
        fdl_core::api::util::vfs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join(format!("{}.sqlite", uuid::Uuid::new_v4()));
        let base = fdl_core::api::doc::table_model::Base::blank_named(fdl_core::api::util::time::now_ms() as i64, name, column);
        fdl_core::api::table::sqlite::create(&path, &base).map_err(err)?;
        fdl_core::api::util::paths::portable_in(&path, self.store.top_dir()).ok_or_else(|| "the assets are outside the library".to_string())
    }

    /// A new page's name when it has no title (`model::untitled`), in the interface's language:
    /// the desktop sets it from its settings, the web from its strings.
    pub fn set_untitled(name: &str) {
        let name = name.trim();
        if !name.is_empty() && name != fdl_core::api::doc::model::untitled() { fdl_core::api::doc::model::set_untitled(Box::leak(name.to_string().into_boxed_str())) }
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
    /// 瀑布流's pictures (src/masonry: `scan` and the page's `pictures`): those in folder `folder` (None:
    /// the top-level folder) and, `deep` (显示子文件夹里的图片), in the folders under it a library scan goes
    /// into (`shown::skips_dir`, 12 deep, none starting with `.`), at most 20,000; less those a page
    /// shows (its own, `Store::pictures_used`). Each: its `path` from the top-level folder, `name`, its
    /// size in pixels from its header (`w`, `h`; 0 when unread, shown square), `modified` and `created`
    /// in seconds as `Meta`'s. In no order (the page sorts as its 排序 says).
    pub fn pictures(&mut self, folder: Option<&str>, deep: bool) -> Result<Value, String> {
        let dir = self.store.folder_dir(folder).ok_or("not a folder")?;
        let top = self.store.top_dir().to_path_buf();
        // a page's pictures are its own, not the folder's (the list read first: what the pages show)
        self.store.list();
        let used: std::collections::HashSet<PathBuf> = self.store.pictures_used().into_iter().map(|r| top.join(r)).collect();
        let mut out = vec![];
        walk_pictures(&dir, deep, 0, &mut out);
        Ok(Value::Array(out.into_iter().filter(|p| !used.contains(&p.0)).map(|(path, name, (w, h), modified, created)| {
            let rel = path.strip_prefix(&top).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or_default();
            json!({ "path": rel, "name": name, "w": w, "h": h, "modified": modified, "created": created })
        }).collect()))
    }

    /// 在文件夹内置顶 on or off (#735, app.rs `toggle_folder_pin`): `Meta::folder_pinned`, synced.
    pub fn set_folder_pinned(&mut self, id: &str, on: bool) -> Result<(), String> { self.store.set_folder_pinned(id, on).map_err(err) }

    /// A pin's place in 置顶 (pin_drag.rs: `Store::set_pin(id, Some(Some(key)))`), pinning it if it was not.
    pub fn set_pin_key(&mut self, id: &str, key: &str) -> Result<(), String> { self.store.set_pin(id, Some(Some(key.to_string()))).map_err(err) }

    /// The keys to write for 置顶 in the order wanted (`pins::keys_for`): `order`, `[[id, key | null], …]`,
    /// every top-level folder's pins together (the ids opaque); `[[id, key], …]` for each that changes.
    pub fn pin_keys_for(order: &Value) -> Result<Value, String> {
        let v: Vec<(String, Option<String>)> = serde_json::from_value(order.clone()).map_err(|e| e.to_string())?;
        let order: Vec<(&str, Option<&str>)> = v.iter().map(|(i, k)| (i.as_str(), k.as_deref())).collect();
        Ok(json!(fdl_core::api::library::pins::keys_for(&order)))
    }

    /// The key that puts a new pin on top of 置顶 (`pins::top_key`, app.rs `toggle_pin`): `keys`, the pins'
    /// `pinOrder` in 置顶's order (nulls too), the first valid one the key goes before.
    pub fn pin_top_key(keys: &[Option<String>]) -> String {
        use fdl_core::api::library::order_key::{generate_key_between, validate_order_key};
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
        let text = fdl_core::api::library::doc_stats::doc_text(&doc);
        let top = self.store.top_dir().to_path_buf();
        let len = |p: &std::path::Path| fdl_core::api::util::vfs::metadata(p).map(|m| m.len()).unwrap_or(0);
        let size = self.store.file_path(id).map_or(0, |p| len(&p))
            + doc.asset_sources().iter().filter_map(|s| fdl_core::api::library::library_paths::image_path_in(&top, s)).map(|p| len(&p)).sum::<u64>();
        Ok(json!({
            "created": fdl_core::api::library::doc_stats::created(meta.created, doc.props.as_deref()) * 1000, "modified": meta.modified * 1000,
            "words": fdl_core::api::library::doc_stats::word_count(&text), "chars": fdl_core::api::library::doc_stats::char_count(&text), "size": size,
            "row": info_row(&meta.info),
        }))
    }
    /// 选择要展示的文档信息 / 隐藏文档信息 / 展示文档信息: the page's row, kept in its meta as the desktop's
    /// `set_info_row` keeps it (synced).
    pub fn set_info_row(&mut self, id: &str, hidden: bool, created: bool, modified: bool) -> Result<(), String> {
        self.store.update_meta(id, |m| m.info = fdl_core::api::library::store::InfoRow { hidden, created, modified }).map_err(err)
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
        self.store.version_document(id, name).map(|d| fdl_core::api::convert::docxml::serialize(&d)).map_err(err)
    }

    /// 恢复 a version: the present kept as a version first; the page as it is now, as DocxXML.
    pub fn restore_version(&mut self, id: &str, name: &str) -> Result<String, String> {
        let doc = self.store.restore_version(id, name).map_err(err)?;
        self.store.save(id, &doc).map_err(err)?;
        Ok(fdl_core::api::convert::docxml::serialize(&doc))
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
        let fewer = fdl_core::api::library::versions::clamp_limit(n) < s.history_limit();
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
        Ok(Value::Array(fdl_core::api::convert::markdown::losses(&doc).iter().map(|l| {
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

/// More pictures than this in one listing stop the walk (src/masonry/scan.rs `LIMIT`).
const PICTURES_AT_MOST: usize = 20_000;

/// Sizes read before, by file, with the length and time they were read at (scan.rs `SIZES`).
static SIZES: std::sync::Mutex<Option<std::collections::HashMap<PathBuf, (u64, u64, (u32, u32))>>> = std::sync::Mutex::new(None);

/// A picture's pixel size from its header (`picture::pixel_size`), more of it read for a JPEG whose frame
/// comes later; (0, 0) when unread. Remembered by its length and time.
fn picture_size(path: &std::path::Path, len: u64, modified: u64) -> (u32, u32) {
    let seen = |s: &mut Option<std::collections::HashMap<PathBuf, (u64, u64, (u32, u32))>>| s.get_or_insert_with(Default::default).get(path).filter(|(l, t, _)| (*l, *t) == (len, modified)).map(|e| e.2);
    if let Some(size) = SIZES.lock().ok().and_then(|mut s| seen(&mut s)) { return size }
    let mut n = fdl_core::api::library::picture::HEAD;
    let size = loop {
        let Ok(head) = fdl_core::api::util::vfs::read_head(path, n) else { break (0, 0) };
        match fdl_core::api::library::picture::pixel_size(&head) {
            Some(size) => break size,
            None if head.len() == n && head.starts_with(&[0xff, 0xd8]) && n < 16 << 20 => n *= 8,
            None => break (0, 0),
        }
    };
    if let Ok(mut s) = SIZES.lock() { s.get_or_insert_with(Default::default).insert(path.to_path_buf(), (len, modified, size)); }
    size
}

/// scan.rs `walk`: (path, name, size, modified, created) of each picture in `dir`, then under it.
fn walk_pictures(dir: &std::path::Path, deep: bool, depth: usize, out: &mut Vec<(PathBuf, String, (u32, u32), u64, u64)>) {
    let Ok(rd) = fdl_core::api::util::vfs::read_dir(dir) else { return };
    let items: Vec<(String, fdl_core::api::util::vfs::DirEntry)> = rd.flatten().filter_map(|e| Some((e.file_name().into_string().ok()?, e))).collect();
    let names: Vec<String> = items.iter().map(|(n, _)| n.clone()).collect();
    let parent = dir.file_name().and_then(|n| n.to_str()).unwrap_or("");
    let mut subdirs = vec![];
    for (name, e) in &items {
        if name.starts_with('.') || out.len() >= PICTURES_AT_MOST { continue }
        let Ok(kind) = e.file_type() else { continue };
        if kind.is_dir() {
            if deep && depth < 12 && !fdl_core::api::library::shown::skips_dir(name, parent, &names) { subdirs.push(e.path()); }
        } else if fdl_core::api::library::shown::is_picture(name) && let Ok(meta) = e.metadata() {
            let path = e.path();
            let modified = fdl_core::api::util::vfs::modified_secs(&meta);
            // made where the system keeps it (none in the browser: its change), never after its change
            let created = fdl_core::api::util::vfs::file_times(&path).map_or(modified, |(made, _)| made).min(modified.max(1));
            let size = picture_size(&path, meta.len(), modified);
            out.push((path, name.clone(), size, modified, created));
        }
    }
    for d in subdirs { walk_pictures(&d, deep, depth + 1, out); }
}

fn info_row(i: &fdl_core::api::library::store::InfoRow) -> Value { json!({ "hidden": i.hidden, "created": i.created, "modified": i.modified }) }
