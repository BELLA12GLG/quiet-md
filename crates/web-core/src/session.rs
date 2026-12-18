//! One open document (the contract's `DocSession`): an `editor::Core`, the contract's `Op`s mapped
//! onto it as the desktop's src/editor/view.rs calls it, and each op's `Change` found by comparing
//! the tree with what the view was last told about (`Shadow`). Plain Rust over JSON values, so it
//! is tested natively; src/wasm.rs only passes strings.
use crate::render;
use crate::utf16::{to8, to16};
use fdl_core::api::session::editor::core::{Core, DropPlace, EditKind, Pos, Selection, TITLE};
use fdl_core::api::session::editor::table_ops::{CellSel, CellSelKind};
use fdl_core::api::doc::model::{Align, Block, BlockId, BlockKind, ColorName, Document, FileView, InlineKind, Marks, RichText, Table};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind { Xml, Md }

impl Kind {
    pub fn of(s: &str) -> Result<Kind, String> {
        match s { "xml" => Ok(Kind::Xml), "md" => Ok(Kind::Md), k => Err(format!("unknown document kind {k:?}")) }
    }
}

/// A block as the view last drew it, without its children's contents: what tells a changed
/// block from one left alone.
struct Shallow {
    kind: BlockKind,
    text: RichText,
    align: Align,
    bg: Option<ColorName>,
    folded: bool,
    comments: Vec<String>,
    children: Vec<BlockId>,
    /// A table's cells' blocks, row by row (`kind` keeps its cells empty).
    cells: Vec<Vec<Vec<BlockId>>>,
}

fn ids(bs: &[Block]) -> impl Iterator<Item = BlockId> + '_ { bs.iter().map(|b| b.id) }

fn cell_ids(t: &Table) -> Vec<Vec<Vec<BlockId>>> {
    t.rows.iter().map(|r| r.iter().map(|c| ids(&c.blocks).collect()).collect()).collect()
}

fn hollow(k: &BlockKind) -> BlockKind {
    match k {
        BlockKind::Table(t) => {
            let mut t2 = Table { rows: vec![], ..t.clone() };
            t2.rows = t.rows.iter().map(|r| r.iter().map(|c| fdl_core::api::doc::model::TableCell { blocks: vec![], bg: c.bg.clone(), valign: c.valign.clone(), colspan: c.colspan, rowspan: c.rowspan }).collect()).collect();
            BlockKind::Table(t2)
        }
        k => k.clone(),
    }
}

impl Shallow {
    fn of(b: &Block) -> Shallow {
        Shallow {
            kind: hollow(&b.kind), text: b.text.clone(), align: b.align, bg: b.bg.clone(), folded: b.folded, comments: b.comments.clone(),
            children: ids(&b.children).collect(),
            cells: match &b.kind { BlockKind::Table(t) => cell_ids(t), _ => vec![] },
        }
    }

    /// Whether `b` draws as this did; `layout`: whether its children (or cells) are the same ones.
    fn same(&self, b: &Block) -> (bool, bool) {
        let layout = self.children.iter().copied().eq(ids(&b.children)) && match &b.kind {
            BlockKind::Table(t) => self.cells.len() == t.rows.len() && self.cells.iter().zip(&t.rows).all(|(a, r)| a.len() == r.len() && a.iter().zip(r).all(|(a, c)| a.iter().copied().eq(ids(&c.blocks)))),
            _ => self.cells.is_empty(),
        };
        let kind = match (&self.kind, &b.kind) {
            (BlockKind::Table(a), BlockKind::Table(t)) => a.col_widths == t.col_widths && a.header_rows == t.header_rows && a.header_col == t.header_col
                && a.caption == t.caption && a.nowrap == t.nowrap && a.rows.len() == t.rows.len()
                && a.rows.iter().zip(&t.rows).all(|(x, y)| x.len() == y.len() && x.iter().zip(y).all(|(p, q)| p.bg == q.bg && p.valign == q.valign && p.colspan == q.colspan && p.rowspan == q.rowspan)),
            (BlockKind::Board(a), BlockKind::Board(z)) => std::sync::Arc::ptr_eq(a, z) || a == z,
            (a, z) => a == z,
        };
        (layout && kind && self.text == b.text && self.align == b.align && self.bg == b.bg && self.folded == b.folded && self.comments == b.comments, layout)
    }
}

#[derive(Default)]
struct Shadow {
    blocks: HashMap<BlockId, Shallow>,
    roots: Vec<BlockId>,
    title: RichText,
    icon: Option<String>,
    cover: Option<String>,
    props: Option<String>,
}

pub struct Session {
    pub core: Core,
    kind: Kind,
    name: String,
    /// A Markdown file's text as last read or written: its front matter and link definitions.
    original: String,
    /// The version `receive` merges against: as last opened, saved or received.
    base: Document,
    shadow: Shadow,
    /// 设置 › 编辑 › 中英文之间自动加空格.
    pub cjk_spacing: bool,
    /// Vim 编辑模式 (设置 › 编辑, `setTyping`'s `vim`; the desktop's src/editor/vim.rs): its state machine,
    /// one per page, and whether it is on.
    vim: fdl_core::api::session::editor::vim::VimState,
    vim_on: bool,
    /// A vim op's outcome, for the next Change (`vim`).
    vim_out: Option<Value>,
    /// 全文首行缩进's counts, for the next Change (`indented`, `paraIndents`).
    indent_out: Option<(usize, usize)>,
    /// formatJson's outcome, for the next Change (`json`).
    json: Option<Value>,
}

fn each(blocks: &[Block], f: &mut impl FnMut(&Block)) {
    for b in blocks {
        f(b);
        each(&b.children, f);
        if let BlockKind::Table(t) = &b.kind { t.rows.iter().flatten().for_each(|c| each(&c.blocks, f)) }
    }
}

pub fn parse(bytes: &[u8], kind: Kind, name: &str) -> Result<Document, String> {
    let text = std::str::from_utf8(bytes).map_err(|e| e.to_string())?;
    match kind {
        Kind::Xml => fdl_core::api::convert::docxml::parse(text).map_err(|e| e.to_string()),
        Kind::Md => Ok(fdl_core::api::convert::markdown::parse_file(text, name, None)),
    }
}

impl Session {
    pub fn open(bytes: &[u8], kind: Kind, name: &str) -> Result<Session, String> {
        let doc = parse(bytes, kind, name)?;
        let mut core = Core::new(doc.clone());
        core.markdown = kind == Kind::Md;
        let mut s = Session { core, kind, name: name.into(), original: String::from_utf8_lossy(bytes).into(), base: doc, shadow: Shadow::default(), cjk_spacing: false, vim: Default::default(), vim_on: false, vim_out: None, indent_out: None, json: None };
        s.diff();
        Ok(s)
    }

    pub fn kind(&self) -> Kind { self.kind }

    // ---- reading

    pub fn title(&self) -> Value { render::spans(&self.core.doc.title) }
    pub fn icon(&self) -> Option<String> { self.core.doc.icon.clone() }
    pub fn cover(&self) -> Value { self.core.doc.cover.as_ref().map_or(Value::Null, |c| json!({ "src": c.src, "x": c.x, "y": c.y })) }
    pub fn props(&self) -> Option<String> { self.core.doc.props.clone() }
    pub fn roots(&self) -> Vec<u64> { self.core.doc.blocks.iter().map(|b| b.id.0).collect() }
    pub fn units(&self) -> Vec<u64> { self.core.units().iter().map(|u| u.id.0).collect() }
    pub fn generation(&self) -> u64 { self.core.generation }

    pub fn block(&self, id: u64) -> Value {
        if id == TITLE.0 {
            return json!({ "id": 0, "kind": { "t": "text" }, "spans": self.title(), "align": "left", "bg": null, "folded": false, "comments": [], "children": [] });
        }
        self.core.block(BlockId(id)).map_or(Value::Null, render::block)
    }

    fn text(&self, id: BlockId) -> Option<&str> { self.core.text_of(id).map(|t| t.text.as_str()) }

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

    pub fn selection(&self) -> Value {
        json!({ "anchor": self.pos_out(self.core.sel.anchor), "head": self.pos_out(self.core.sel.head) })
    }

    pub fn extra(&self) -> Value {
        if let Some(c) = &self.core.cell_sel && let Some(BlockKind::Table(t)) = self.core.kind_of(c.table) {
            let r = c.raw(t);
            let kind = match c.kind { CellSelKind::Rows => "rows", CellSelKind::Cols => "cols", _ => "range" };
            return json!({ "cells": { "table": c.table.0, "rows": [r.top, r.bottom], "cols": [r.left, r.right], "kind": kind } });
        }
        if self.core.block_sel.is_some() {
            return json!({ "blocks": self.core.block_sel_ids().iter().map(|b| b.0).collect::<Vec<_>>() });
        }
        Value::Null
    }

    // ---- what changed

    /// The blocks that differ from what the view was last told, which it is now told.
    fn diff(&mut self) -> Value {
        let doc = &self.core.doc;
        let mut changed = vec![];
        let mut seen = HashSet::new();
        let mut structure = false;
        let old = &mut self.shadow.blocks;
        each(&doc.blocks, &mut |b| {
            seen.insert(b.id);
            match old.get(&b.id) {
                Some(s) => {
                    let (same, layout) = s.same(b);
                    if !same { changed.push(b.id); old.insert(b.id, Shallow::of(b)); }
                    structure |= !layout;
                }
                None => { changed.push(b.id); old.insert(b.id, Shallow::of(b)); structure = true; }
            }
        });
        let removed: Vec<BlockId> = old.keys().filter(|id| !seen.contains(id)).copied().collect();
        for id in &removed { old.remove(id); }
        structure |= !removed.is_empty() || !self.shadow.roots.iter().copied().eq(ids(&doc.blocks));
        if structure { self.shadow.roots = ids(&doc.blocks).collect(); }
        let cover = doc.cover.as_ref().map(|c| format!("{}|{}|{}", c.src, c.x, c.y));
        let title = self.shadow.title != doc.title || self.shadow.icon != doc.icon || self.shadow.cover != cover;
        if title { self.shadow.title = doc.title.clone(); self.shadow.icon = doc.icon.clone(); self.shadow.cover = cover; }
        let props = self.shadow.props != doc.props;
        if props { self.shadow.props = doc.props.clone(); }
        let mut out = json!({
            "blocks": changed.iter().map(|b| b.0).collect::<Vec<_>>(),
            "removed": removed.iter().map(|b| b.0).collect::<Vec<_>>(),
            "structure": structure,
            "title": title,
            "props": props,
            "selection": self.selection(),
            "extra": self.extra(),
            "generation": self.core.generation,
        });
        if let Some(n) = self.core.notice.take() { out["notice"] = n.into(); }
        if let Some(j) = self.json.take() { out["json"] = j; }
        if let Some(v) = self.vim_out.take() { out["vim"] = v; }
        if let Some((n, all)) = self.indent_out.take() { out["indented"] = n.into(); out["paraIndents"] = all.into(); }
        out
    }

    // ---- editing

    fn targets(&self) -> Vec<BlockId> {
        self.whole().unwrap_or_else(|| self.core.selected_blocks())
    }

    /// Blocks formatted as a whole (src/editor/view.rs `whole_blocks`): the text in the selected
    /// table cells, or the selected blocks in block mode; None for a text selection.
    fn whole(&self) -> Option<Vec<BlockId>> {
        if self.core.cell_sel.is_some() { Some(self.core.cell_text_blocks()) } else if self.core.in_block_mode() { Some(self.core.block_sel_ids()) } else { None }
    }

    fn type_text(&mut self, s: &str) {
        let c = &mut self.core;
        c.cell_sel = None;
        if s.is_empty() { return c.delete_selection() }
        let s = s.replace("\r\n", "\n").replace('\r', "\n");
        if s == "\n" { return }
        // A dead key's mark (` and ~ on AZERTY keyboards) goes in on its own first (#666).
        if let Some(first) = s.chars().next().filter(|c| matches!(c, '`' | '~')) && s.len() > first.len_utf8() && !s.contains('\n') {
            let (mark, rest) = s.split_at(first.len_utf8());
            let rest = rest.to_string();
            self.type_text(mark);
            return self.type_text(&rest);
        }
        if c.pair_before(&s) { c.markdown_inline_shortcut(); return }
        c.insert_text(&s);
        if self.cjk_spacing { c.space_typed(s.len()); }
        c.smart_typed(&s);
        c.calc_typed(&s);
        c.pair_typed(&s);
        if s == " " { let _ = c.markdown_block_shortcut() || c.markdown_divider() || c.autolink(); } else if s == "-" { c.markdown_divider(); }
        c.markdown_inline_shortcut();
    }

    fn enter(&mut self) {
        let c = &mut self.core;
        if c.in_block_mode() { return c.enter_from_block_sel() }
        let h = c.sel.head;
        if c.is_code(h.block) && c.sel.is_collapsed() {
            // The new line keeps the current one's indentation.
            let text = c.text_of(h.block).map(|t| t.text.clone()).unwrap_or_default();
            let line = text[..h.offset].rfind('\n').map_or(0, |i| i + 1);
            let indent: String = text[line..h.offset].chars().take_while(|c| *c == ' ' || *c == '\t').collect();
            c.break_coalescing();
            c.insert_text(&format!("\n{indent}"));
            c.break_coalescing();
        } else if !c.markdown_enter_shortcut() {
            c.enter();
        }
    }

    fn indent(&mut self, out: bool) {
        let c = &mut self.core;
        if !c.in_block_mode() && c.is_code(c.sel.head.block) {
            let h = c.sel.head;
            if !out { let unit = c.typing.indent(); return c.insert_text(unit) }
            let w = if c.typing.code_indent == 2 { 2 } else { 4 };
            let text = c.text_of(h.block).map(|t| t.text.clone()).unwrap_or_default();
            let ls = text[..h.offset].rfind('\n').map_or(0, |i| i + 1);
            let n = if text[ls..].starts_with('\t') { 1 } else { text[ls..].chars().take(w).take_while(|c| *c == ' ').count() };
            if n > 0 {
                c.checkpoint(EditKind::Other);
                if let Some(t) = c.text_mut(h.block) { t.replace(ls..ls + n, &RichText::default()); }
                c.sel = Selection::caret(Pos::new(h.block, h.offset.saturating_sub(n).max(ls)));
            }
        } else if c.in_block_mode() || !c.cell_step(!out) {
            if out { c.outdent() } else { c.indent() }
        }
    }

    fn delete(&mut self, how: &str) {
        let c = &mut self.core;
        if c.cell_sel.is_some() { return c.table_clear_cells() }
        if c.in_block_mode() { return c.delete_selected_blocks() }
        match how {
            "backspace" => if !c.unpair_backspace() { c.backspace() },
            "deleteForward" => c.delete_forward(),
            "deleteWordBack" => c.delete_word_back(),
            _ => c.delete_to_start(),
        }
    }

    fn turn_into(&mut self, t: &str, level: Option<u8>) -> Result<(), String> {
        let kind = render::new_kind(t, level).ok_or_else(|| format!("can't turn into {t:?}"))?;
        let targets = self.targets();
        let Some(&first) = targets.first() else { return Ok(()) };
        let c = &mut self.core;
        // A callout's own menu acts on its content; 高亮块 again unwraps it.
        let children: Option<Vec<BlockId>> = (targets.len() == 1).then(|| c.block(first).filter(|b| matches!(b.kind, BlockKind::Callout { .. })).map(|b| ids(&b.children).collect())).flatten();
        match children {
            Some(kids) if matches!(kind, BlockKind::Callout { .. }) => c.unwrap_container(&kids),
            Some(kids) => c.turn_into(&kids, kind),
            None => c.turn_into(&targets, kind),
        }
        Ok(())
    }

    fn paste(&mut self, op: &Value) {
        let c = &mut self.core;
        let over = c.in_block_mode();
        if over { c.begin_group(); c.paste_over_block_sel(); }
        let head = c.sel.head.block;
        let rich = head != TITLE && !c.is_code(head);
        let md = self.kind == Kind::Md;
        let keep = |b: Vec<Block>| if md { fdl_core::api::convert::markdown::keepable(b) } else { b };
        let text = op["text"].as_str().filter(|s| !s.is_empty());
        let internal = op["docxml"].as_str().and_then(|x| fdl_core::api::convert::docxml::parse(x).ok()).map(|d| keep(d.blocks)).filter(|b| !b.is_empty() && rich);
        if op["plain"].as_bool() == Some(true) {
            if let Some(s) = text { c.paste_text(s) }
        } else if let Some(b) = internal {
            c.paste_blocks(b);
        } else if let Some(bd) = text.filter(|_| rich && !md).and_then(fdl_core::api::board::whiteboard::Board::from_clipboard) {
            c.paste_blocks(vec![Block::new(BlockKind::Board(std::sync::Arc::new(bd)), RichText::default()), Block::text("")]);
        } else if let Some(md_text) = op["markdown"].as_str().filter(|s| !s.is_empty()) {
            if rich { c.paste_markdown(md_text) } else { c.paste_text(md_text) }
        } else {
            let html = op["html"].as_str().filter(|_| rich).map(|h| keep(fdl_core::api::convert::paste::html_to_blocks(h)));
            let html = fdl_core::api::convert::paste::rich_paste(html, text, false).map(keep).filter(|b| !b.is_empty());
            // HTML that only restates the text pastes as the text, so Markdown in it still converts.
            let restates = |b: &Vec<Block>| match (b.as_slice(), text) {
                ([one], Some(t)) => matches!(one.kind, BlockKind::Text) && one.children.is_empty() && one.text.text == t.trim()
                    && one.text.spans().all(|(_, m)| m.link.as_deref().is_none_or(|l| l == t.trim()) && Marks { link: None, ..m.clone() } == Marks::default()),
                _ => false,
            };
            match (html.filter(|b| !restates(b)), text) {
                (Some(b), _) => c.paste_blocks(b),
                (None, Some(s)) => if rich { c.paste_markdown(s) } else { c.paste_text(s) },
                (None, None) => {}
            }
        }
        if over { c.end_group(); }
    }

    fn insert_inline(&mut self, v: &Value) -> Result<(), String> {
        let k = render::inline_of(v).ok_or("unknown inline object")?;
        let c = &mut self.core;
        match k {
            InlineKind::Equation(src) => { c.insert_equation(&src); }
            InlineKind::Button(b) => { c.insert_button(&b); }
            InlineKind::Reminder(r) => { c.insert_reminder(&r); }
            InlineKind::DocLink(l) => { c.insert_doc_link(&l); }
            InlineKind::File(f) => {
                // As a card first, then into the line: one undo step.
                c.begin_group();
                if let Some(id) = c.insert_blocks(vec![Block::new(BlockKind::File(fdl_core::api::doc::model::FileBlock { view: FileView::Card, ..f }), RichText::default())]) { c.file_to_inline(id); }
                c.end_group();
            }
            _ => return Err("this inline object can't be inserted".into()),
        }
        Ok(())
    }

    fn set_block(&mut self, id: BlockId, v: &Value) -> Result<(), String> {
        let old = self.core.kind_of(id).ok_or("no such block")?.clone();
        let kind = render::kind_of(v, &old).ok_or("can't make that kind here")?;
        if kind == old { return Ok(()) }
        // A board's own edits join one step while drawing goes on, as on the desktop.
        if let BlockKind::Board(bd) = kind { self.core.set_board(id, (*bd).clone(), false); return Ok(()) }
        if let BlockKind::DataTable(t) = kind { self.core.set_table_ref(id, t); return Ok(()) }
        self.core.checkpoint(EditKind::Other);
        if let Some(b) = self.core.block_mut(id) { b.kind = kind; }
        Ok(())
    }

    fn select(&mut self, op: &Value) -> Result<(), String> {
        let sel = &op["selection"];
        let (a, h) = (self.pos_in(&sel["anchor"]).ok_or("bad anchor")?, self.pos_in(&sel["head"]).ok_or("bad head")?);
        let c = &mut self.core;
        c.sel = Selection { anchor: a, head: h };
        c.block_sel = None;
        c.cell_sel = None;
        c.fix_selection();
        let extra = &op["extra"];
        if let Some(bs) = extra["blocks"].as_array() {
            let ids: Vec<BlockId> = bs.iter().filter_map(|x| x.as_u64()).map(BlockId).collect();
            if let (Some(&f), Some(&l)) = (ids.first(), ids.last()) { c.select_blocks(f, l) }
        } else if let Some(cs) = extra.get("cells").filter(|x| x.is_object()) {
            let n = |k: &str, i: usize| cs[k][i].as_u64().unwrap_or(0) as usize;
            let kind = match cs["kind"].as_str() { Some("rows") => CellSelKind::Rows, Some("cols") => CellSelKind::Cols, _ => CellSelKind::Range };
            c.select_cells(CellSel { table: BlockId(cs["table"].as_u64().unwrap_or(0)), anchor: (n("rows", 0), n("cols", 0)), head: (n("rows", 1), n("cols", 1)), kind });
        }
        c.break_coalescing();
        Ok(())
    }

    /// Runs one `Op` (JSON) and says what it changed.
    pub fn exec(&mut self, op: &Value) -> Result<Value, String> {
        let name = op["op"].as_str().ok_or("an op needs `op`")?;
        let s = |k: &str| op[k].as_str().map(str::to_string);
        let id = |k: &str| op[k].as_u64().map(BlockId);
        match name {
            "select" => self.select(op)?,
            "insertText" => self.type_text(&s("text").unwrap_or_default()),
            "replaceInBlock" => {
                let b = id("block").ok_or("replaceInBlock needs `block`")?;
                let t = self.text(b).ok_or("not a text block")?.to_string();
                let (f, e) = (to8(&t, op["from"].as_u64().unwrap_or(0) as usize), to8(&t, op["to"].as_u64().unwrap_or(0) as usize));
                self.core.replace_in_block(b, f.min(e)..e.max(f), &s("text").unwrap_or_default());
            }
            "enter" => self.enter(),
            "softBreak" => {
                let c = &mut self.core;
                if !c.in_block_mode() && c.sel.head.block != TITLE { c.break_coalescing(); c.insert_text("\n"); c.break_coalescing(); }
            }
            "backspace" | "deleteForward" | "deleteWordBack" | "deleteToStart" => self.delete(name),
            "indent" => self.indent(false),
            "outdent" => self.indent(true),
            "toggleMark" => {
                let (get, set): (fn(&Marks) -> bool, fn(&mut Marks, bool)) = match op["mark"].as_str() {
                    Some("bold") => (|m| m.bold, |m, v| m.bold = v),
                    Some("italic") => (|m| m.italic, |m, v| m.italic = v),
                    Some("underline") => (|m| m.underline, |m, v| m.underline = v),
                    Some("strike") => (|m| m.strike, |m, v| m.strike = v),
                    Some("code") => (|m| m.code, |m, v| m.code = v),
                    m => return Err(format!("unknown mark {m:?}")),
                };
                match self.whole() {
                    // As view.rs: on when any is off; code takes no marks, so it has no say.
                    Some(ids) => {
                        let c = &mut self.core;
                        let all = ids.iter().filter(|id| !c.is_code(**id)).all(|id| c.text_of(*id).is_none_or(|t| t.all_marks(0..t.len(), get)));
                        c.apply_marks_to_blocks(&ids, move |m| set(m, !all));
                    }
                    None => self.core.toggle_mark(get, set),
                }
            }
            "setLink" => { let href = s("href").filter(|h| !h.is_empty()); let href = &href; self.core.apply_marks(|m| m.link = href.clone()) }
            "setColor" => {
                // A key left out keeps that colour; `null` takes it off.
                let fg = op.get("color").map(|v| v.as_str().map(|c| ColorName(c.into())));
                let bg = op.get("bg").map(|v| v.as_str().map(|c| ColorName(c.into())));
                let (fg, bg) = (&fg, &bg);
                let f = |m: &mut Marks| {
                    if let Some(c) = fg { m.text_color = c.clone() }
                    if let Some(c) = bg { m.bg_color = c.clone() }
                };
                match self.whole() { Some(ids) => self.core.apply_marks_to_blocks(&ids, f), None => self.core.apply_marks(f) }
            }
            "setBlockBg" => { let ids = self.targets(); self.core.set_block_bg(&ids, s("bg").map(ColorName)) }
            "turnInto" => self.turn_into(&s("kind").unwrap_or_default(), op["level"].as_u64().map(|l| l as u8))?,
            "setAlign" => { let ids = self.targets(); self.core.set_align(&ids, render::align_of(&s("align").unwrap_or_default())) }
            "toggleTodo" => self.core.toggle_todo(id("block").ok_or("toggleTodo needs `block`")?),
            "toggleFold" => self.core.toggle_fold(id("block").ok_or("toggleFold needs `block`")?),
            "moveBlocks" => {
                let ids: Vec<BlockId> = op["ids"].as_array().into_iter().flatten().filter_map(|x| x.as_u64()).map(BlockId).collect();
                let target = id("target").ok_or("moveBlocks needs `target`")?;
                let c = &mut self.core;
                match op["place"].as_str() {
                    Some("left") => { c.move_beside(&ids, target, true); }
                    Some("right") => { c.move_beside(&ids, target, false); }
                    Some("inside") => { c.move_blocks(&ids, target, DropPlace::FirstChild); }
                    Some("before") => { c.move_blocks(&ids, target, DropPlace::Before); }
                    _ => { c.move_blocks(&ids, target, DropPlace::After); }
                }
            }
            "paste" => self.paste(op),
            "insertBlocks" => {
                let doc = fdl_core::api::convert::docxml::parse(&s("docxml").unwrap_or_default()).map_err(|e| e.to_string())?;
                let blocks = if self.kind == Kind::Md { fdl_core::api::convert::markdown::keepable(doc.blocks) } else { doc.blocks };
                self.core.paste_blocks(blocks);
            }
            "insertInline" => self.insert_inline(&op["object"])?,
            "setBlock" => self.set_block(id("block").ok_or("setBlock needs `block`")?, &op["kind"])?,
            "deleteBlock" => self.core.delete_block(id("block").ok_or("deleteBlock needs `block`")?),
            "setTitle" => {
                let t = s("text").unwrap_or_default();
                if self.core.doc.title.text != t {
                    self.core.checkpoint(EditKind::Other);
                    self.core.doc.title = RichText::plain(&t);
                    self.core.fix_selection();
                }
            }
            // the icon is outside the edit history, as the desktop's (core.rs `keep_outside_history`)
            "setIcon" => { self.core.doc.icon = s("icon").filter(|i| !i.is_empty()); self.core.generation += 1; self.core.dirty = true; }
            // 文档属性: the front matter becomes `yaml` (written with `propsSet` and kin), one undo step
            // (editor/props.rs through `Core::set_props`)
            "setProps" => {
                let yaml = s("yaml").ok_or("setProps needs `yaml`")?;
                let was = self.core.doc.props.clone();
                self.core.set_props(yaml);
                if self.core.doc.props != was { self.core.generation += 1; self.core.dirty = true; }
            }
            // 封面: set, changed (another picture, or moved: x, y) or removed (null), one undo step (editor/cover.rs `set_cover`)
            "setCover" => {
                let c = &op["cover"];
                let cover = if c.is_null() { None } else {
                    let src = c["src"].as_str().filter(|x| !x.is_empty()).ok_or("setCover needs `cover.src` or null")?;
                    Some(fdl_core::api::doc::model::Cover { src: src.into(), x: c["x"].as_f64().unwrap_or(0.) as f32, y: c["y"].as_f64().unwrap_or(0.) as f32 })
                };
                if self.core.doc.cover != cover { self.core.checkpoint(EditKind::Other); self.core.doc.cover = cover; self.core.generation += 1; self.core.dirty = true; }
            }
            // 格式化 / 压缩 JSON: the selection (across paragraphs, in one code block, in a table's cells), or with
            // only the caret in a code block the whole block (editor/view.rs `format_json`); the outcome in `json`
            "formatJson" => {
                use fdl_core::api::session::editor::json::{JsonFormat, JsonFormatError as E};
                let whole = self.core.sel.is_collapsed();
                let f = if s("format").as_deref() == Some("compact") { JsonFormat::Compact } else { JsonFormat::Pretty };
                self.json = Some(match self.core.format_json_selection(f) {
                    Ok(changed) => {
                        // a whole block isn't left selected (that would raise the text toolbar): the caret at its start
                        if changed && whole { self.core.sel = Selection::caret(self.core.ordered().0); }
                        json!({ "ok": true, "changed": changed })
                    }
                    Err(E::Selection) => json!({ "ok": false, "error": "selection" }),
                    Err(E::Syntax(e)) => json!({ "ok": false, "error": "syntax", "line": e.line(), "column": e.column().max(1), "whole": whole }),
                    Err(E::OutputTooLarge) => json!({ "ok": false, "error": "tooLarge" }),
                });
            }
            "selectAll" => self.core.select_all(),
            "undo" => { self.core.undo(); if self.vim_on { self.vim.after_undo(&mut self.core) } }
            "redo" => { self.core.redo(); if self.vim_on { self.vim.after_undo(&mut self.core) } }
            "vim" | "vimMode" | "vimNote" | "vimFlash" => self.vim_op(name, op)?,
            // 页面设置 › 全文首行缩进 (docmenu.rs IndentAll, view.rs `indent_all_paragraphs`): every plain
            // paragraph, one undo step; the counts for its toast (indented now; how many are indented)
            "indentAll" => { let n = self.core.indent_all_paragraphs(); self.indent_out = Some((n, self.core.para_indent_count())); }
            "beginGroup" => self.core.begin_group(),
            "endGroup" => self.core.end_group(),
            "breakCoalescing" => self.core.break_coalescing(),
            name if name.starts_with("table") => self.table_op(name, op)?,
            "fileToInline" => self.core.file_to_inline(id("block").ok_or("fileToInline needs `block`")?),
            "inlineToFile" => {
                let p = self.pos_in(&op["at"]).ok_or("inlineToFile needs `at`")?;
                self.core.inline_to_file(p, if op["view"] == "preview" { FileView::Preview } else { FileView::Card });
            }
            "setInline" => {
                // An inline object edited in place (formula, button, reminder): its marks kept, one undo step.
                let p = self.pos_in(&json!({ "block": op["block"], "offset": op["offset"] })).ok_or("setInline needs `block` and `offset`")?;
                match render::inline_of(&op["object"]).ok_or("unknown inline object")? {
                    InlineKind::Equation(src) => self.core.set_equation_source(p, &src),
                    InlineKind::Button(b) => self.core.set_button(p, &b),
                    InlineKind::Reminder(r) => self.core.set_reminder(p, &r),
                    _ => return Err("setInline takes an equation, a button or a reminder".into()),
                }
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
        let c = &mut self.core;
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
        let c = &mut self.core;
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
        let on = fdl_core::api::doc::comments::anchored(&self.core.doc);
        Value::Array(self.core.doc.comments.iter().map(|t| json!({
            "id": t.id, "quote": t.quote, "whole": t.whole, "anchored": t.whole || on.contains(&t.id),
            "solved": t.solved.as_ref().map(|s| json!({ "by": s.by, "at": s.at })),
            "replies": t.replies.iter().map(|r| json!({ "id": r.id, "author": r.author, "at": r.at, "edited": r.edited, "spans": render::spans(&r.text), "reactions": r.reactions })).collect::<Vec<_>>(),
        })).collect())
    }

    /// The selection for the clipboard: plain text, HTML for other programs, DocxXML for Quiet.
    pub fn copy(&self) -> Value {
        let Some((text, blocks)) = self.core.copied() else { return Value::Null };
        let html = fdl_core::api::convert::clip_html::blocks_to_html(&blocks, std::path::Path::new(""));
        let doc = Document { blocks, ..Default::default() };
        json!({ "text": text, "html": html, "docxml": fdl_core::api::convert::docxml::serialize(&doc) })
    }

    /// The document as its file holds it. Becomes the base a later `receive` merges against.
    pub fn serialize(&mut self) -> String {
        let doc = &self.core.doc;
        let out = match self.kind {
            Kind::Xml => fdl_core::api::convert::docxml::serialize(doc),
            Kind::Md => {
                let disk = fdl_core::api::convert::markdown::front_matter(self.original.trim_start_matches('\u{feff}')).0;
                let front = match &doc.props { Some(yaml) => fdl_core::api::convert::markdown::framed_front(yaml, disk), None => disk.to_string() };
                fdl_core::api::convert::markdown::write_file_with(doc, &front, &fdl_core::api::convert::markdown::Options { original: Some(&self.original), ..Default::default() }).text
            }
        };
        self.base = self.core.doc.clone();
        if self.kind == Kind::Md { self.original = out.clone(); }
        out
    }

    /// 文档信息 as the page stands, unsaved edits too (docinfo.rs counts the open editor's): 字数 and 字符数
    /// (`doc_stats`), and the creation time its front matter gives (seconds; null: the library's record).
    pub fn stats(&self) -> Value {
        let text = fdl_core::api::library::doc_stats::doc_text(&self.core.doc);
        let made = fdl_core::api::library::doc_stats::created(0, self.core.doc.props.as_deref());
        json!({ "words": fdl_core::api::library::doc_stats::word_count(&text), "chars": fdl_core::api::library::doc_stats::char_count(&text), "created": (made > 0).then_some(made) })
    }

    /// A 搜索 hit opened (search.rs `pick_search`, the editor's `reveal_body_hit`): where `term` is in the
    /// body, the `nth` on the lines reading `line` when given (a hit's `anchor`), else the first; a
    /// block and its UTF-16 range to select and scroll to. null: not in the text (a 画板, a 数据库).
    pub fn body_hit(&self, term: &str, line: Option<&str>, nth: usize) -> Value {
        let hit = match line { Some(l) => fdl_core::api::library::search::body_hit_on(&self.core, term, l, nth), None => fdl_core::api::library::search::first_body_hit(&self.core, term) };
        hit.map_or(Value::Null, |(id, r)| {
            let t = self.text(id).unwrap_or_default();
            json!({ "block": id.0, "start": to16(t, r.start), "end": to16(t, r.end) })
        })
    }

    /// The document as DocxXML whatever its file is (the library's save path takes it so).
    pub fn docxml(&self) -> String { fdl_core::api::convert::docxml::serialize(&self.core.doc) }

    /// `xml` (a `docxml` of this session) is now the file: the base a later `receive` merges against, as
    /// `serialize` makes it. Without it a page saved through `docxml` kept the base it was opened with, and
    /// another device's change to a paragraph saved here since merged as a clash, the page keeping its own.
    pub fn saved(&mut self, xml: &str) -> Result<(), String> {
        self.base = fdl_core::api::convert::docxml::parse(xml).map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Another version of the file arrived: merged with the edits made since the base, as one
    /// undo step.
    pub fn receive(&mut self, bytes: &[u8]) -> Result<Value, String> {
        let theirs = parse(bytes, self.kind, &self.name)?;
        let merged = fdl_core::api::sync::merge::merge3(&self.base, &self.core.doc, &theirs).document().clone();
        self.core.take_revision(merged);
        self.base = theirs;
        if self.kind == Kind::Md { self.original = String::from_utf8_lossy(bytes).into(); }
        Ok(self.diff())
    }

    /// 设置 › 编辑's typing options.
    pub fn set_typing(&mut self, v: &Value) {
        let t = &mut self.core.typing;
        let b = |k: &str, d: bool| v[k].as_bool().unwrap_or(d);
        t.md_shortcuts = b("mdShortcuts", t.md_shortcuts);
        t.auto_pair = b("autoPair", t.auto_pair);
        t.smart_punct = b("smartPunct", t.smart_punct);
        t.calc = b("calc", t.calc);
        if let Some(n) = v["codeIndent"].as_u64() { t.code_indent = n as u8 }
        self.core.backspace_to_title = b("backspaceToTitle", self.core.backspace_to_title);
        self.cjk_spacing = b("cjkSpacing", self.cjk_spacing);
        // Vim 编辑模式 on or off: start in Normal, or drop what was pending (vim.rs `vim_pref_changed`)
        if let Some(on) = v["vim"].as_bool() && on != self.vim_on { self.vim_on = on; self.vim_reset(); }
        // 设置 › 编辑 › 代码块 › 自动换行: new and pasted code blocks wrap (model.rs `code_wrap`, read
        // process-wide, as the desktop's settings set it)
        if let Some(w) = v["codeWrap"].as_bool() { fdl_core::api::doc::model::set_code_wrap(w) }
    }

    /// The word round UTF-16 offset `off` of block `id`, as UTF-16 offsets (double-click).
    pub fn word_at(&self, id: u64, off: usize) -> Value {
        let Some(t) = self.text(BlockId(id)) else { return Value::Null };
        let r = fdl_core::api::session::editor::core::word_at(t, to8(t, off));
        json!([to16(t, r.start), to16(t, r.end)])
    }
}

// ---- Vim 编辑模式 (the desktop's src/editor/vim.rs over fdl_core::api::session::editor::vim): the page hands it its keys
// outside Insert; what it edits goes through `Core` as every op's, so undo, the other pane and the
// selection follow as for any op. The view does what only it can (`view`: rows, half pages, find, Flash).

impl Session {
    /// An Insert left open ends as one undo step; the state starts again, in Normal when on.
    fn vim_reset(&mut self) {
        self.core.end_group();
        self.vim = Default::default();
        if self.vim_on { self.vim.enter_normal(&mut self.core); }
    }

    fn vim_state(&self) -> Value {
        use fdl_core::api::session::editor::vim::VimMode;
        let mode = match self.vim.mode { VimMode::Normal => "normal", VimMode::Insert => "insert", VimMode::VisualChar => "visual", VimMode::VisualLine => "visualLine" };
        json!({ "mode": mode, "badge": self.vim.mode_badge_text(), "pending": self.vim.pending_display(), "flashActive": self.vim.flash.active })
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
                if !self.vim_on {
                    json!({ "consumed": false, "view": null })
                } else if self.vim.flash.active {
                    let r = self.vim.handle_flash_key(&mut self.core, &key);
                    let (flash, changed) = match r {
                        FlashKeyResult::Ignored => ("ignored", false),
                        FlashKeyResult::Stay => ("stay", false),
                        FlashKeyResult::Cancelled => ("cancelled", false),
                        FlashKeyResult::Refresh => ("refresh", false),
                        FlashKeyResult::Jumped { changed } => ("jumped", changed),
                    };
                    json!({ "consumed": r != FlashKeyResult::Ignored, "view": null, "flash": flash, "changed": changed })
                } else {
                    let o = self.vim.handle_key(&mut self.core, key);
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
            "vimMode" => {
                match op["to"].as_str().unwrap_or_default() {
                    "normal" => self.vim.enter_normal(&mut self.core),
                    "reset" => self.vim_reset(),
                    "insertMoved" => self.vim.insert_moved(&mut self.core),
                    "postVertical" => self.vim.post_vertical_move(&mut self.core),
                    "afterUndo" => self.vim.after_undo(&mut self.core),
                    "clamp" => self.vim.clamp_normal_caret(&mut self.core),
                    t => return Err(format!("vimMode: no such `to` {t:?}")),
                }
                json!({ "consumed": true, "view": null })
            }
            // What Insert typed, for `.` and a count (`3ia<Esc>`): the page's own typing and Enter / Backspace
            "vimNote" => {
                if let Some(t) = op["text"].as_str() { self.vim.note_inserted_text(t) }
                match op["key"].as_str() {
                    Some("enter") => self.vim.note_inserted_key(InsertKey::Enter),
                    Some("backspace") => self.vim.note_inserted_key(InsertKey::Backspace),
                    Some(k) => return Err(format!("vimNote: no such key {k:?}")),
                    None => {}
                }
                json!({ "consumed": true, "view": null })
            }
            // Flash: the text in view, `[{block, from, to}]` in UTF-16; its targets back, each with its label
            "vimFlash" => {
                let mut visible: Vec<(BlockId, &RichText, std::ops::Range<usize>)> = vec![];
                for v in op["visible"].as_array().ok_or("vimFlash needs `visible`")? {
                    let b = BlockId(v["block"].as_u64().ok_or("vimFlash: a range needs `block`")?);
                    let Some(rt) = self.core.text_of(b) else { continue };
                    let (f, t) = (to8(&rt.text, v["from"].as_u64().unwrap_or(0) as usize), to8(&rt.text, v["to"].as_u64().unwrap_or(0) as usize));
                    if f <= t { visible.push((b, rt, f..t)); }
                }
                let caret = self.core.sel.head;
                let mut vim = std::mem::take(&mut self.vim);
                vim.update_flash(&visible, caret);
                self.vim = vim;
                let targets: Vec<Value> = self.vim.flash.targets.iter().map(|t| {
                    let s = self.text(t.block).unwrap_or_default();
                    json!({ "block": t.block.0, "offset": to16(s, t.range.start), "to": to16(s, t.range.end), "label": t.label })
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

    /// The Visual selection's part of block `id` (vim.rs `visual_range_in`), UTF-16; null outside Visual.
    pub fn vim_visual_range(&self, id: u64) -> Value {
        if !self.vim_on || self.vim.flash.active { return Value::Null }
        let units = self.core.units();
        let Some(r) = self.vim.visual_range_in(&self.core, BlockId(id), &units) else { return Value::Null };
        let t = self.text(BlockId(id)).unwrap_or_default();
        json!([to16(t, r.start), to16(t, r.end)])
    }
}
