//! One open document (the contract's `DocSession`) as JSON: fdl_core::api::session::DocSession does the
//! editing and finds what each edit changed; this maps the contract's `Op`s onto it, its byte offsets to
//! UTF-16, and its answers to the contract's JSON (`render`). Plain Rust over JSON values, so it is tested
//! natively; src/wasm.rs only passes strings.
use crate::render;
use crate::utf16::{to8, to16};
use fdl_core::api::doc::model::{BlockId, ColorName, Document, FileView};
use fdl_core::api::session::editor::core::{Pos, Selection, TITLE};
use fdl_core::api::session::editor::table_ops::{CellSel, CellSelKind};
use fdl_core::api::session::{self, Delete, DocSession, FileKind, JsonOutcome, Mark, MovePlace, Paste, Typing, VimKeyResult};
use serde_json::{Value, json};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind { Xml, Md }

impl Kind {
    pub fn of(s: &str) -> Result<Kind, String> {
        match s { "xml" => Ok(Kind::Xml), "md" => Ok(Kind::Md), k => Err(format!("unknown document kind {k:?}")) }
    }
    fn file(self) -> FileKind { match self { Kind::Xml => FileKind::Xml, Kind::Md => FileKind::Markdown } }
}

pub struct Session {
    /// The page itself (fdl_core::api::session::DocSession); this is its JSON.
    pub doc: DocSession,
    kind: Kind,
    /// A vim op's outcome, for the next Change (`vim`).
    vim_out: Option<Value>,
    /// 全文首行缩进's counts, for the next Change (`indented`, `paraIndents`).
    indent_out: Option<(usize, usize)>,
    /// formatJson's outcome, for the next Change (`json`).
    json: Option<Value>,
}

pub fn parse(bytes: &[u8], kind: Kind, name: &str) -> Result<Document, String> { session::parse(bytes, kind.file(), name).map_err(|e| e.to_string()) }

fn err(e: impl std::fmt::Display) -> String { e.to_string() }

impl Session {
    pub fn open(bytes: &[u8], kind: Kind, name: &str) -> Result<Session, String> {
        Ok(Session { doc: DocSession::open(bytes, kind.file(), name).map_err(err)?, kind, vim_out: None, indent_out: None, json: None })
    }

    pub fn kind(&self) -> Kind { self.kind }

    // ---- reading

    pub fn title(&self) -> Value { render::spans(&self.doc.core.doc.title) }
    pub fn icon(&self) -> Option<String> { self.doc.core.doc.icon.clone() }
    pub fn cover(&self) -> Value { self.doc.core.doc.cover.as_ref().map_or(Value::Null, |c| json!({ "src": c.src, "x": c.x, "y": c.y })) }
    pub fn props(&self) -> Option<String> { self.doc.core.doc.props.clone() }
    pub fn roots(&self) -> Vec<u64> { self.doc.core.doc.blocks.iter().map(|b| b.id.0).collect() }
    pub fn units(&self) -> Vec<u64> { self.doc.core.units().iter().map(|u| u.id.0).collect() }
    pub fn generation(&self) -> u64 { self.doc.core.generation }

    pub fn block(&self, id: u64) -> Value {
        if id == TITLE.0 {
            return json!({ "id": 0, "kind": { "t": "text" }, "spans": self.title(), "align": "left", "bg": null, "folded": false, "comments": [], "children": [] });
        }
        self.doc.core.block(BlockId(id)).map_or(Value::Null, render::block)
    }

    fn text(&self, id: BlockId) -> Option<&str> { self.doc.core.text_of(id).map(|t| t.text.as_str()) }

    fn pos_out(&self, p: Pos) -> Value {
        let off = self.text(p.block).map_or(p.offset, |t| to16(t, p.offset));
        json!({ "block": p.block.0, "offset": off })
    }

    fn pos_in(&self, v: &Value) -> Option<Pos> {
        let id = BlockId(v["block"].as_u64()?);
        let off = v["offset"].as_u64().unwrap_or(0) as usize;
        let off = match self.text(id) { Some(t) => to8(t, off), None => off.min(1) };
        Some(Pos::new(id, off))
    }

    fn range16(&self, id: BlockId, r: std::ops::Range<usize>) -> (usize, usize) {
        let t = self.text(id).unwrap_or_default();
        (to16(t, r.start), to16(t, r.end))
    }

    pub fn selection(&self) -> Value {
        json!({ "anchor": self.pos_out(self.doc.core.sel.anchor), "head": self.pos_out(self.doc.core.sel.head) })
    }

    pub fn extra(&self) -> Value {
        if let Some((table, rows, cols, kind)) = self.doc.cells() {
            let kind = match kind { CellSelKind::Rows => "rows", CellSelKind::Cols => "cols", _ => "range" };
            return json!({ "cells": { "table": table.0, "rows": [rows.0, rows.1], "cols": [cols.0, cols.1], "kind": kind } });
        }
        if self.doc.core.block_sel.is_some() {
            return json!({ "blocks": self.doc.core.block_sel_ids().iter().map(|b| b.0).collect::<Vec<_>>() });
        }
        Value::Null
    }

    // ---- what changed

    /// What the last edit changed (`DocSession::change`), as the contract's `Change`.
    fn diff(&mut self) -> Value { let c = self.doc.change(); self.told(c) }

    fn told(&mut self, c: session::Change) -> Value {
        let mut out = json!({
            "blocks": c.blocks.iter().map(|b| b.0).collect::<Vec<_>>(),
            "removed": c.removed.iter().map(|b| b.0).collect::<Vec<_>>(),
            "structure": c.structure, "title": c.title, "props": c.props,
            "selection": self.selection(), "extra": self.extra(), "generation": self.doc.core.generation,
        });
        if let Some(n) = c.notice { out["notice"] = n.into(); }
        if let Some(j) = self.json.take() { out["json"] = j; }
        if let Some(v) = self.vim_out.take() { out["vim"] = v; }
        if let Some((n, all)) = self.indent_out.take() { out["indented"] = n.into(); out["paraIndents"] = all.into(); }
        out
    }

    // ---- editing

    fn select(&mut self, op: &Value) -> Result<(), String> {
        let sel = &op["selection"];
        let (a, h) = (self.pos_in(&sel["anchor"]).ok_or("bad anchor")?, self.pos_in(&sel["head"]).ok_or("bad head")?);
        let extra = &op["extra"];
        let blocks = extra["blocks"].as_array().and_then(|bs| {
            let ids: Vec<BlockId> = bs.iter().filter_map(|x| x.as_u64()).map(BlockId).collect();
            Some((*ids.first()?, *ids.last()?))
        });
        let cells = extra.get("cells").filter(|x| x.is_object()).map(|cs| {
            let n = |k: &str, i: usize| cs[k][i].as_u64().unwrap_or(0) as usize;
            let kind = match cs["kind"].as_str() { Some("rows") => CellSelKind::Rows, Some("cols") => CellSelKind::Cols, _ => CellSelKind::Range };
            CellSel { table: BlockId(cs["table"].as_u64().unwrap_or(0)), anchor: (n("rows", 0), n("cols", 0)), head: (n("rows", 1), n("cols", 1)), kind }
        });
        self.doc.select(Selection { anchor: a, head: h }, blocks, cells);
        Ok(())
    }

    /// Runs one `Op` (JSON) and says what it changed.
    pub fn exec(&mut self, op: &Value) -> Result<Value, String> {
        let name = op["op"].as_str().ok_or("an op needs `op`")?;
        let s = |k: &str| op[k].as_str().map(str::to_string);
        let id = |k: &str| op[k].as_u64().map(BlockId);
        let need = |k: &str| id(k).ok_or(format!("{name} needs `{k}`"));
        match name {
            "select" => self.select(op)?,
            "insertText" => self.doc.type_text(&s("text").unwrap_or_default()),
            "replaceInBlock" => {
                let b = need("block")?;
                let t = self.text(b).ok_or("not a text block")?.to_string();
                let (f, e) = (to8(&t, op["from"].as_u64().unwrap_or(0) as usize), to8(&t, op["to"].as_u64().unwrap_or(0) as usize));
                self.doc.core.replace_in_block(b, f.min(e)..e.max(f), &s("text").unwrap_or_default());
            }
            "enter" => self.doc.enter(),
            "softBreak" => self.doc.soft_break(),
            "backspace" => self.doc.delete(Delete::Backspace),
            "deleteForward" => self.doc.delete(Delete::Forward),
            "deleteWordBack" => self.doc.delete(Delete::WordBack),
            "deleteToStart" => self.doc.delete(Delete::ToStart),
            "indent" => self.doc.indent(false),
            "outdent" => self.doc.indent(true),
            "toggleMark" => self.doc.toggle_mark(match op["mark"].as_str() {
                Some("bold") => Mark::Bold, Some("italic") => Mark::Italic, Some("underline") => Mark::Underline, Some("strike") => Mark::Strike, Some("code") => Mark::Code,
                m => return Err(format!("unknown mark {m:?}")),
            }),
            "setLink" => { let href = s("href").filter(|h| !h.is_empty()); self.doc.core.apply_marks(|m| m.link = href.clone()) }
            // A key left out keeps that colour; `null` takes it off.
            "setColor" => self.doc.set_color(op.get("color").map(|v| v.as_str().map(|c| ColorName(c.into()))), op.get("bg").map(|v| v.as_str().map(|c| ColorName(c.into())))),
            "setBlockBg" => self.doc.set_block_bg(s("bg").map(ColorName)),
            "turnInto" => {
                let t = s("kind").unwrap_or_default();
                self.doc.turn_into(render::new_kind(&t, op["level"].as_u64().map(|l| l as u8)).ok_or_else(|| format!("can't turn into {t:?}"))?)
            }
            "setAlign" => self.doc.set_align(render::align_of(&s("align").unwrap_or_default())),
            "toggleTodo" => self.doc.core.toggle_todo(need("block")?),
            "toggleFold" => self.doc.core.toggle_fold(need("block")?),
            "moveBlocks" => {
                let ids: Vec<BlockId> = op["ids"].as_array().into_iter().flatten().filter_map(|x| x.as_u64()).map(BlockId).collect();
                let place = match op["place"].as_str() { Some("left") => MovePlace::Left, Some("right") => MovePlace::Right, Some("inside") => MovePlace::Inside, Some("before") => MovePlace::Before, _ => MovePlace::After };
                self.doc.move_blocks(&ids, need("target")?, place);
            }
            "paste" => self.doc.paste(Paste { plain: op["plain"].as_bool() == Some(true), text: op["text"].as_str(), docxml: op["docxml"].as_str(), markdown: op["markdown"].as_str(), html: op["html"].as_str() }),
            "insertBlocks" => self.doc.insert_blocks(&s("docxml").unwrap_or_default()).map_err(err)?,
            "insertInline" => self.doc.insert_inline(render::inline_of(&op["object"]).ok_or("unknown inline object")?).map_err(err)?,
            "setBlock" => {
                let b = need("block")?;
                let old = self.doc.core.kind_of(b).ok_or("no such block")?.clone();
                self.doc.set_block(b, render::kind_of(&op["kind"], &old).ok_or("can't make that kind here")?);
            }
            "deleteBlock" => self.doc.core.delete_block(need("block")?),
            "setTitle" => self.doc.set_title(&s("text").unwrap_or_default()),
            "setIcon" => self.doc.set_icon(s("icon")),
            "setProps" => self.doc.set_props(s("yaml").ok_or("setProps needs `yaml`")?),
            "setCover" => {
                let c = &op["cover"];
                self.doc.set_cover(if c.is_null() { None } else {
                    let src = c["src"].as_str().filter(|x| !x.is_empty()).ok_or("setCover needs `cover.src` or null")?;
                    Some(fdl_core::api::doc::model::Cover { src: src.into(), x: c["x"].as_f64().unwrap_or(0.) as f32, y: c["y"].as_f64().unwrap_or(0.) as f32 })
                })
            }
            "formatJson" => {
                self.json = Some(match self.doc.format_json(s("format").as_deref() == Some("compact")) {
                    JsonOutcome::Done { changed } => json!({ "ok": true, "changed": changed }),
                    JsonOutcome::NoSelection => json!({ "ok": false, "error": "selection" }),
                    JsonOutcome::Syntax { line, column, whole } => json!({ "ok": false, "error": "syntax", "line": line, "column": column, "whole": whole }),
                    JsonOutcome::TooLarge => json!({ "ok": false, "error": "tooLarge" }),
                });
            }
            "selectAll" => self.doc.core.select_all(),
            "undo" => self.doc.undo(),
            "redo" => self.doc.redo(),
            "vim" | "vimMode" | "vimNote" | "vimFlash" => self.vim_op(name, op)?,
            "indentAll" => self.indent_out = Some(self.doc.indent_all()),
            "beginGroup" => self.doc.core.begin_group(),
            "endGroup" => self.doc.core.end_group(),
            "breakCoalescing" => self.doc.core.break_coalescing(),
            name if name.starts_with("table") => self.table_op(name, op)?,
            "fileToInline" => self.doc.core.file_to_inline(need("block")?),
            "inlineToFile" => {
                let p = self.pos_in(&op["at"]).ok_or("inlineToFile needs `at`")?;
                self.doc.core.inline_to_file(p, if op["view"] == "preview" { FileView::Preview } else { FileView::Card });
            }
            "setInline" => {
                let p = self.pos_in(&json!({ "block": op["block"], "offset": op["offset"] })).ok_or("setInline needs `block` and `offset`")?;
                self.doc.set_inline(p, render::inline_of(&op["object"]).ok_or("unknown inline object")?).map_err(err)?;
            }
            "addComment" | "addPageComment" | "replyComment" | "editReply" | "deleteReply" | "reactComment" | "solveComment" | "deleteComment" => {
                let made = self.comment_op(name, op)?;
                let mut out = self.diff();
                if let Some(id) = made { out["comment"] = id.into(); }
                return Ok(out);
            }
            o => return Err(format!("unknown op {o:?}")),
        }
        Ok(self.diff())
    }

    /// 表格 (L3, docs/design/web-stack.md): fdl_core::api::session::editor::table_ops on the cell selection that
    /// `select`'s `extra.cells` (or the caret's cell) made, as src/editor/table.rs calls them.
    fn table_op(&mut self, name: &str, op: &Value) -> Result<(), String> {
        let id = |k: &str| op[k].as_u64().map(BlockId).ok_or(format!("{name} needs `{k}`"));
        let n = |k: &str| op[k].as_u64().unwrap_or(0) as usize;
        let c = &mut self.doc.core;
        match name {
            "tableInsert" => c.table_insert(id("table")?, op["cols"].as_bool().unwrap_or(false), n("at")),
            "tableDelete" => c.table_delete_selected(),
            "tableMerge" => c.table_merge(),
            "tableUnmerge" => c.table_unmerge(),
            "tableClear" => c.table_clear_cells(),
            "tableToEquations" => { c.cells_to_equations(); }
            "tableCellBg" => c.table_set_bg(op["bg"].as_str().filter(|s| !s.is_empty()).map(|s| ColorName(s.into()))),
            "tableValign" => c.table_set_valign(op["valign"].as_str().filter(|v| *v != "top")),
            "tableAlignColumns" => c.table_align_columns(render::align_of(op["align"].as_str().unwrap_or_default())),
            "tableWidth" => { c.table_set_width(id("table")?, n("col"), op["width"].as_f64().unwrap_or(0.) as f32, op["avail"].as_f64().unwrap_or(0.) as f32); }
            "tableNowrap" => { let r = &op["cols"]; c.table_set_nowrap(id("table")?, r[0].as_u64().unwrap_or(0) as usize..r[1].as_u64().unwrap_or(0) as usize, op["nowrap"].as_bool().unwrap_or(true)); }
            "tableDistribute" => c.table_distribute(id("table")?),
            "tableHeaderRow" => c.table_toggle_header_row(id("table")?),
            "tableHeaderCol" => c.table_toggle_header_col(id("table")?),
            "tableMove" => { c.table_move_selected(n("to")); }
            "tableFill" => {
                let to = (op["to"][0].as_u64().unwrap_or(0) as usize, op["to"][1].as_u64().unwrap_or(0) as usize);
                let mode = if op["copy"].as_bool() == Some(true) { fdl_core::api::table::fill::Fill::Copy } else { fdl_core::api::table::fill::Fill::Series };
                c.table_fill(to, mode);
            }
            o => return Err(format!("unknown op {o:?}")),
        }
        Ok(())
    }

    /// 评论: Core's thread methods; a new thread's or reply's id back.
    fn comment_op(&mut self, name: &str, op: &Value) -> Result<Option<String>, String> {
        let s = |k: &str| op[k].as_str().unwrap_or_default().to_string();
        let text = || render::rich_of(&op["spans"]);
        let c = &mut self.doc.core;
        Ok(match name {
            "addComment" => c.add_comment(&s("author"), text()),
            "addPageComment" => Some(c.add_page_comment(&s("author"), text())),
            "replyComment" => c.reply_comment(&s("id"), &s("author"), text()),
            "editReply" => { c.edit_reply(&s("id"), &s("reply"), text()); None }
            "deleteReply" => { c.delete_reply(&s("id"), &s("reply")); None }
            "reactComment" => { c.react_comment(&s("id"), &s("reply"), &s("who"), &s("emoji")); None }
            "solveComment" => { let by = op["by"].as_str().map(str::to_string); c.solve_comment(&s("id"), by.as_deref()); None }
            _ => { c.delete_comment(&s("id")); None }
        })
    }

    /// 评论: the threads, oldest first, each with whether its anchor is still in the text.
    pub fn threads(&self) -> Value {
        let on = fdl_core::api::doc::comments::anchored(&self.doc.core.doc);
        Value::Array(self.doc.core.doc.comments.iter().map(|t| json!({
            "id": t.id, "quote": t.quote, "whole": t.whole, "anchored": t.whole || on.contains(&t.id),
            "solved": t.solved.as_ref().map(|s| json!({ "by": s.by, "at": s.at })),
            "replies": t.replies.iter().map(|r| json!({ "id": r.id, "author": r.author, "at": r.at, "edited": r.edited, "spans": render::spans(&r.text), "reactions": r.reactions })).collect::<Vec<_>>(),
        })).collect())
    }

    /// The selection for the clipboard: plain text, HTML for other programs, DocxXML for Quiet.
    pub fn copy(&self) -> Value {
        let Some(c) = self.doc.copy() else { return Value::Null };
        json!({ "text": c.text, "html": c.html, "docxml": fdl_core::api::convert::docxml::serialize(&Document { blocks: c.blocks, ..Default::default() }) })
    }

    /// The document as its file holds it. Becomes the base a later `receive` merges against.
    pub fn serialize(&mut self) -> String { self.doc.serialize() }

    /// 文档信息 as the page stands, unsaved edits too: 字数 and 字符数, and the creation time its front matter
    /// gives (seconds; null: the library's record).
    pub fn stats(&self) -> Value { let (words, chars, created) = self.doc.stats(); json!({ "words": words, "chars": chars, "created": created }) }

    /// A 搜索 hit opened (the editor's `reveal_body_hit`): a block and its UTF-16 range to select and scroll
    /// to. null: not in the text (a 画板, a 数据库).
    pub fn body_hit(&self, term: &str, line: Option<&str>, nth: usize) -> Value {
        self.doc.body_hit(term, line, nth).map_or(Value::Null, |(id, r)| { let (start, end) = self.range16(id, r); json!({ "block": id.0, "start": start, "end": end }) })
    }

    /// The document as DocxXML whatever its file is (the library's save path takes it so).
    pub fn docxml(&self) -> String { fdl_core::api::convert::docxml::serialize(&self.doc.core.doc) }

    /// `xml` (a `docxml` of this session) is now the file: the base a later `receive` merges against.
    pub fn saved(&mut self, xml: &str) -> Result<(), String> { self.doc.saved(xml).map_err(err) }

    /// Another version of the file arrived: merged with the edits made since the base, as one undo step.
    pub fn receive(&mut self, bytes: &[u8]) -> Result<Value, String> {
        let c = self.doc.receive(bytes).map_err(err)?;
        Ok(self.told(c))
    }

    /// 设置 › 编辑's typing options.
    pub fn set_typing(&mut self, v: &Value) {
        let b = |k: &str| v[k].as_bool();
        self.doc.set_typing(Typing { md_shortcuts: b("mdShortcuts"), auto_pair: b("autoPair"), smart_punct: b("smartPunct"), calc: b("calc"),
            code_indent: v["codeIndent"].as_u64().map(|n| n as u8), backspace_to_title: b("backspaceToTitle"), cjk_spacing: b("cjkSpacing"), vim: b("vim"), code_wrap: b("codeWrap") });
    }

    /// The word round UTF-16 offset `off` of block `id`, as UTF-16 offsets (double-click).
    pub fn word_at(&self, id: u64, off: usize) -> Value {
        let Some(t) = self.text(BlockId(id)) else { return Value::Null };
        let r = fdl_core::api::session::editor::core::word_at(t, to8(t, off));
        json!([to16(t, r.start), to16(t, r.end)])
    }
}

// ---- Vim 编辑模式's JSON (DocSession::vim_*): what the page sends and is told.

impl Session {
    fn vim_state(&self) -> Value {
        use fdl_core::api::session::editor::vim::VimMode;
        let v = &self.doc.vim;
        let mode = match v.mode { VimMode::Normal => "normal", VimMode::Insert => "insert", VimMode::VisualChar => "visual", VimMode::VisualLine => "visualLine" };
        json!({ "mode": mode, "badge": v.mode_badge_text(), "pending": v.pending_display(), "flashActive": v.flash.active })
    }

    fn vim_op(&mut self, name: &str, op: &Value) -> Result<(), String> {
        use fdl_core::api::session::editor::vim::{FlashKeyResult, InsertKey, VimKey, VimViewCmd};
        let mut out = match name {
            "vim" => {
                let k = &op["key"];
                let ctrl = k["ctrl"].as_bool().unwrap_or(false);
                let mut key = match (k["ch"].as_str().and_then(|c| c.chars().next()), k["named"].as_str()) {
                    (Some(c), _) => if ctrl { VimKey::ctrl_char(c) } else { VimKey::char(c) },
                    (None, Some(n)) => VimKey::named(n),
                    _ => return Err("vim needs `key.ch` or `key.named`".into()),
                };
                key.ctrl = ctrl;
                match self.doc.vim_key(key) {
                    VimKeyResult::Off => json!({ "consumed": false, "view": null }),
                    VimKeyResult::Flash(r) => {
                        let (flash, changed) = match r {
                            FlashKeyResult::Ignored => ("ignored", false),
                            FlashKeyResult::Stay => ("stay", false),
                            FlashKeyResult::Cancelled => ("cancelled", false),
                            FlashKeyResult::Refresh => ("refresh", false),
                            FlashKeyResult::Jumped { changed } => ("jumped", changed),
                        };
                        json!({ "consumed": r != FlashKeyResult::Ignored, "view": null, "flash": flash, "changed": changed })
                    }
                    VimKeyResult::Key(o) => {
                        let view = o.view_cmd.map(|c| match c {
                            VimViewCmd::MoveVertical { count, down, extend } => json!({ "t": "moveVertical", "count": count, "down": down, "extend": extend }),
                            VimViewCmd::HalfPage { down } => json!({ "t": "halfPage", "down": down }),
                            VimViewCmd::OpenFind => json!({ "t": "openFind" }),
                            VimViewCmd::FindNext(forward) => json!({ "t": "findNext", "forward": forward }),
                            VimViewCmd::StartFlash => json!({ "t": "startFlash" }),
                            VimViewCmd::JumpHistory { forward } => json!({ "t": "jumpHistory", "forward": forward }),
                            VimViewCmd::OpenBufferSwitcher => json!({ "t": "openBufferSwitcher" }),
                            VimViewCmd::ToggleCatalogue => json!({ "t": "toggleCatalogue" }),
                            VimViewCmd::ToggleSidebar => json!({ "t": "toggleSidebar" }),
                            VimViewCmd::ToggleShortcuts => json!({ "t": "toggleShortcuts" }),
                        });
                        json!({ "consumed": o.consumed, "view": view, "changed": o.changed })
                    }
                }
            }
            "vimMode" => {
                let (v, c) = (&mut self.doc.vim, &mut self.doc.core);
                match op["to"].as_str().unwrap_or_default() {
                    "normal" => v.enter_normal(c),
                    "reset" => self.doc.vim_reset(),
                    "insertMoved" => v.insert_moved(c),
                    "postVertical" => v.post_vertical_move(c),
                    "afterUndo" => v.after_undo(c),
                    "clamp" => v.clamp_normal_caret(c),
                    t => return Err(format!("vimMode: no such `to` {t:?}")),
                }
                json!({ "consumed": true, "view": null })
            }
            // What Insert typed, for `.` and a count (`3ia<Esc>`): the page's own typing and Enter / Backspace
            "vimNote" => {
                if let Some(t) = op["text"].as_str() { self.doc.vim.note_inserted_text(t) }
                match op["key"].as_str() {
                    Some("enter") => self.doc.vim.note_inserted_key(InsertKey::Enter),
                    Some("backspace") => self.doc.vim.note_inserted_key(InsertKey::Backspace),
                    Some(k) => return Err(format!("vimNote: no such key {k:?}")),
                    None => {}
                }
                json!({ "consumed": true, "view": null })
            }
            // Flash: the text in view, `[{block, from, to}]` in UTF-16; its targets back, each with its label
            "vimFlash" => {
                let mut visible = vec![];
                for v in op["visible"].as_array().ok_or("vimFlash needs `visible`")? {
                    let b = BlockId(v["block"].as_u64().ok_or("vimFlash: a range needs `block`")?);
                    let Some(t) = self.text(b) else { continue };
                    visible.push((b, to8(t, v["from"].as_u64().unwrap_or(0) as usize)..to8(t, v["to"].as_u64().unwrap_or(0) as usize)));
                }
                self.doc.vim_flash(&visible);
                let targets: Vec<Value> = self.doc.vim.flash.targets.iter().map(|t| {
                    let (offset, to) = self.range16(t.block, t.range.clone());
                    json!({ "block": t.block.0, "offset": offset, "to": to, "label": t.label })
                }).collect();
                json!({ "consumed": true, "view": null, "targets": targets })
            }
            _ => unreachable!(),
        };
        let st = self.vim_state();
        for (k, v) in st.as_object().unwrap() { out[k] = v.clone(); }
        self.vim_out = Some(out);
        Ok(())
    }

    /// The Visual selection's part of block `id`, UTF-16; null outside Visual.
    pub fn vim_visual_range(&self, id: u64) -> Value {
        self.doc.vim_visual_range(BlockId(id)).map_or(Value::Null, |r| { let (a, b) = self.range16(BlockId(id), r); json!([a, b]) })
    }
}
