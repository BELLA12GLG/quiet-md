//! 评论 from the CLI (docs/design/comments.md 6): list a page's or a folder's
//! threads, start one on a block or a phrase in it (or the whole page), reply,
//! edit a reply, solve, reopen, delete. Each goes through `editor::Core`, as
//! the app's buttons do; a Markdown page's go to its sidecar at commit.

use fdl_core::api::doc::model::Thread;
use fdl_core::api::doc::comments;
use fdl_core::api::session::editor::core::{Pos, Selection};
use fdl_core::api::session::editor::table_ops::{CellSel, CellSelKind};
use fdl_core::api::doc::model::{Block, BlockKind, Document, RichText};
use serde_json::{Value, json};

use crate::blocks;
use crate::fail::{R, fail};
use crate::session::{Session, arg, flag, need};

/// Who writes: `author`, else `QUIET_AUTHOR`, else the account's name.
pub(crate) fn author(a: &Value) -> String {
    arg(a, "author").map(str::to_string).filter(|s| !s.trim().is_empty())
        .or_else(|| std::env::var("QUIET_AUTHOR").ok().filter(|s| !s.trim().is_empty()))
        .unwrap_or_else(comments::system_author)
}

fn md(t: &RichText) -> String {
    let b = Block::new(fdl_core::api::doc::model::BlockKind::Text, t.clone());
    fdl_core::api::convert::markdown::clipboard(None, &[b], std::path::Path::new(""), None).trim_end().to_string()
}

/// One thread as JSON: where it is, what it says, every reply.
pub(crate) fn thread_json(doc: &Document, t: &Thread, anchored: &std::collections::HashSet<String>) -> Value {
    let spans: Vec<comments::Span> = comments::spans(doc).into_iter().filter(|s| s.id == t.id).collect();
    let mut refs: Vec<String> = vec![];
    for s in &spans { if let Some(p) = blocks::pin_of(doc, s.block) && !refs.contains(&p) { refs.push(p) } }
    let anchor = if t.whole { "page" } else if !anchored.contains(&t.id) { "deleted" } else if spans.iter().all(|s| s.cell.is_some()) { "cell" } else if spans.iter().all(|s| s.element.is_some()) { "element" } else if spans.iter().all(|s| s.range.is_none()) { "block" } else { "text" };
    // each anchor: its block's ref, what it is on, and a cell's row and column (from 1)
    let anchors: Vec<Value> = spans.iter().map(|s| {
        let mut x = json!({ "ref": blocks::pin_of(doc, s.block), "kind": if s.cell.is_some() { "cell" } else if s.element.is_some() { "element" } else if s.range.is_some() { "text" } else { "block" } });
        if let Some((r, c)) = s.cell { x["cell"] = json!([r + 1, c + 1]); }
        if let Some(e) = &s.element { x["element"] = json!(e); }
        x
    }).collect();
    let mut v = json!({
        "id": t.id, "status": if t.solved.is_some() { "solved" } else { "open" }, "anchor": anchor,
        "quote": t.quote, "refs": refs, "anchors": anchors, "author": t.author(), "at": comments::iso(t.at()),
        "replies": replies_json(t),
    });
    if let Some(s) = &t.solved { v["solved_by"] = json!(s.by); v["solved_at"] = json!(comments::iso(s.at)); }
    v
}

/// A thread's replies as JSON.
fn replies_json(t: &Thread) -> Vec<Value> {
    t.replies.iter().map(|r| {
        let mut x = json!({ "id": r.id, "author": r.author, "at": comments::iso(r.at), "text": md(&r.text) });
        if let Some(e) = r.edited { x["edited"] = json!(comments::iso(e)); }
        let re = comments::reactions_of(r);
        if !re.is_empty() { x["reactions"] = json!(re.into_iter().map(|(e, who)| json!({ "emoji": e, "by": who })).collect::<Vec<_>>()); }
        x
    }).collect()
}

/// A 数据库 record's thread as JSON: its row (`r12`), the cell's field when on one, and `deleted`
/// when the record is gone.
pub(crate) fn row_thread_json(t: &fdl_core::api::table::Table, c: &fdl_core::api::table::row_comments::RowThread) -> Value {
    let th = &c.thread;
    let gone = t.record(c.rec).is_none();
    let mut v = json!({
        "id": th.id, "status": if th.solved.is_some() { "solved" } else { "open" }, "anchor": if gone { "deleted" } else if c.field_in(t).is_some() { "cell" } else { "row" },
        "table": t.name, "row": format!("r{}", c.rec), "quote": th.quote, "author": th.author(), "at": comments::iso(th.at()), "replies": replies_json(th),
    });
    if let Some(f) = c.field_in(t).and_then(|f| t.field(f)) { v["field"] = json!(f.name); }
    if let Some(s) = &th.solved { v["solved_by"] = json!(s.by); v["solved_at"] = json!(comments::iso(s.at)); }
    v
}

/// `--cell R,C` or `--cells R1,C1:R2,C2`: rows and columns from 1.
fn cell_span(s: &str) -> R<((usize, usize), (usize, usize))> {
    let one = |p: &str| -> Option<(usize, usize)> {
        let (r, c) = p.trim().split_once(',')?;
        let (r, c) = (r.trim().parse::<usize>().ok()?, c.trim().parse::<usize>().ok()?);
        (r >= 1 && c >= 1).then_some((r, c))
    };
    let bad = || fail("bad_args", format!("--cell {s:?}: ROW,COL or ROW,COL:ROW,COL, counting from 1"));
    match s.split_once(':') {
        Some((a, b)) => Ok((one(a).ok_or_else(bad)?, one(b).ok_or_else(bad)?)),
        None => { let x = one(s).ok_or_else(bad)?; Ok((x, x)) }
    }
}

fn wanted(t: &Thread, status: &str) -> bool {
    match status { "solved" => t.solved.is_some(), "all" => true, _ => t.solved.is_none() }
}

impl Session {
    /// `comments [DOC] [--in FOLDER] [--status open|solved|all]`: a page's threads, or every page's
    /// with any in a folder (the whole library without one), oldest first.
    pub(crate) fn comments_list(&mut self, a: &Value) -> R<Value> {
        let status = arg(a, "status").unwrap_or("open");
        if !matches!(status, "open" | "solved" | "all") { return Err(fail("bad_args", format!("status {status:?}: open, solved or all"))); }
        if arg(a, "doc").is_some() {
            let i = self.doc_arg(a)?;
            let d = &self.docs[i];
            let anchored = comments::anchored(&d.doc);
            let list: Vec<Value> = d.doc.comments.iter().filter(|t| wanted(t, status)).map(|t| thread_json(&d.doc, t, &anchored)).collect();
            return Ok(json!({ "path": d.path, "rev": d.rev, "comments": list }));
        }
        let paths = self.doc_paths_in(arg(a, "folder"))?;
        let mut out = vec![];
        for p in paths {
            let Ok(i) = self.doc_index(&p) else { continue };
            let d = &self.docs[i];
            if d.doc.comments.is_empty() { continue }
            let anchored = comments::anchored(&d.doc);
            let list: Vec<Value> = d.doc.comments.iter().filter(|t| wanted(t, status)).map(|t| thread_json(&d.doc, t, &anchored)).collect();
            if !list.is_empty() { out.push(json!({ "path": d.path, "rev": d.rev, "comments": list })); }
        }
        Ok(json!({ "documents": out }))
    }

    /// `comment DOC[#REF] TEXT [--quote PHRASE] [--page]`: a new thread on a block (its words, or
    /// the block itself when it has none), on `quote` within it, or on the whole page.
    pub(crate) fn comment_add(&mut self, a: &Value) -> R<Value> {
        let i = self.doc_arg(a)?;
        let text = blocks::inline_text(need(a, "text")?, false);
        if text.is_empty() { return Err(fail("bad_args", "an empty comment")); }
        let who = author(a);
        let page = flag(a, "page");
        let at = match arg(a, "at") { Some(r) => Some(blocks::resolve(&self.docs[i].doc, r)?), None => None };
        if !page && at.is_none() { return Err(fail("usage", "a comment needs a block (DOC#REF) or --page").hint("refs come from `quiet outline DOC` or `quiet blocks DOC`")); }
        let quote = arg(a, "quote").map(str::to_string);
        let cells = match arg(a, "cells").or_else(|| arg(a, "cell")) { Some(c) => Some(cell_span(c)?), None => None };
        if cells.is_some() && (quote.is_some() || page) { return Err(fail("usage", "--cell is a comment on cells: leave out --quote and --page")); }
        let elements: Vec<String> = arg(a, "element").map(|e| e.split(',').map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect()).unwrap_or_default();
        if !elements.is_empty() && (quote.is_some() || page || cells.is_some()) { return Err(fail("usage", "--element is a comment on board elements: leave out --quote, --cell and --page")); }
        let id = self.edit_comments(i, |core| {
            if page { return Ok(core.add_page_comment(&who, text)) }
            let b = at.unwrap();
            let block = core.block(b).ok_or_else(|| fail("not_found", "no such block"))?.clone();
            if !elements.is_empty() {
                let BlockKind::Board(bd) = &block.kind else { return Err(fail("bad_args", format!("--element needs a board; that is a {} block", blocks::kind_name(&block.kind)))) };
                if let Some(x) = elements.iter().find(|x| !bd.elements.iter().any(|e| e.id == **x)) { return Err(fail("not_found", format!("the board has no element {x}")).hint("`quiet board DOC` lists its elements")); }
                return core.add_element_comment(b, &elements, &who, text).ok_or_else(|| fail("bad_args", "nothing there to comment on"));
            }
            if let Some(((r1, c1), (r2, c2))) = cells {
                let fdl_core::api::doc::model::BlockKind::Table(t) = &block.kind else { return Err(fail("bad_args", format!("--cell needs a table; that is a {} block", blocks::kind_name(&block.kind)))) };
                let (nr, nc) = (t.rows.len(), t.ncols());
                if r1.max(r2) > nr || c1.max(c2) > nc { return Err(fail("not_found", format!("that table has {nr} rows and {nc} columns"))); }
                core.select_cells(CellSel { table: b, anchor: (r1 - 1, c1 - 1), head: (r2 - 1, c2 - 1), kind: CellSelKind::Range });
                return core.add_comment(&who, text).ok_or_else(|| fail("bad_args", "nothing there to comment on"));
            }
            match &quote {
                Some(q) => {
                    if !comments::marks_text(&block.kind) { return Err(fail("bad_args", format!("a {} block takes comments as a whole: leave out --quote", blocks::kind_name(&block.kind)))); }
                    let hits: Vec<usize> = block.text.text.match_indices(q.as_str()).map(|(k, _)| k).collect();
                    let k = match (hits.len(), arg(a, "occurrence").and_then(|n| n.parse::<usize>().ok())) {
                        (0, _) => return Err(fail("not_found", format!("{q:?} is not in that block"))),
                        (_, Some(n)) if n >= 1 && n <= hits.len() => hits[n - 1],
                        (1, _) => hits[0],
                        (n, _) => return Err(fail("ambiguous", format!("{q:?} is in that block {n} times")).hint("pick one with --occurrence N (from 1)")),
                    };
                    core.block_sel = None;
                    core.sel = Selection { anchor: Pos::new(b, k), head: Pos::new(b, k + q.len()) };
                }
                None if comments::marks_text(&block.kind) && !comments::whole_block(&block.kind) && !block.text.is_empty() => {
                    core.block_sel = None;
                    core.sel = Selection { anchor: Pos::new(b, 0), head: Pos::new(b, block.text.len()) };
                }
                None => core.select_block(b),
            }
            core.add_comment(&who, text).ok_or_else(|| fail("bad_args", "nothing there to comment on"))
        })?;
        let d = &self.docs[i];
        let t = d.doc.comments.iter().find(|t| t.id == id).unwrap();
        Ok(json!({ "path": d.path, "added": thread_json(&d.doc, t, &comments::anchored(&d.doc)) }))
    }

    /// `comment reply|edit|react|solve|reopen|delete DOC ID …`. `react` gives (or takes back) the
    /// author's emoji on a reply, the first one without `--reply`.
    pub(crate) fn comment_act(&mut self, op: &str, a: &Value) -> R<Value> {
        let i = self.doc_arg(a)?;
        let id = need(a, "id")?.to_string();
        if !self.docs[i].doc.comments.iter().any(|t| t.id == id) {
            return Err(fail("not_found", format!("no comment {id} in {}", self.docs[i].path)).hint("`quiet comments DOC --status all` lists them"));
        }
        let who = author(a);
        let reply = arg(a, "reply").map(str::to_string);
        let text = arg(a, "text").map(|t| blocks::inline_text(t, false));
        let done = self.edit_comments(i, |core| Ok(match op {
            "comment_reply" => { let t = text.clone().filter(|t| !t.is_empty()).ok_or_else(|| fail("bad_args", "a reply needs text"))?; core.reply_comment(&id, &who, t).map(|r| json!(r)) }
            "comment_edit" => {
                let r = reply.clone().ok_or_else(|| fail("usage", "which reply: --reply ID"))?;
                let t = text.clone().filter(|t| !t.is_empty()).ok_or_else(|| fail("bad_args", "edit needs the new text"))?;
                core.edit_reply(&id, &r, t).then(|| json!(r))
            }
            "comment_react" => {
                let e = arg(a, "text").map(str::trim).filter(|e| comments::valid_reaction(e)).ok_or_else(|| fail("bad_args", "react needs one emoji"))?.to_string();
                let r = match &reply { Some(r) => r.clone(), None => core.doc.comments.iter().find(|t| t.id == id).and_then(|t| t.replies.first()).map(|r| r.id.clone()).unwrap_or_default() };
                core.react_comment(&id, &r, &who, &e).then_some(json!(r))
            }
            "comment_solve" => core.solve_comment(&id, Some(&who)).then_some(json!(true)),
            "comment_reopen" => core.solve_comment(&id, None).then_some(json!(true)),
            "comment_delete" => match &reply { Some(r) => core.delete_reply(&id, r).then_some(json!(r)), None => core.delete_comment(&id).then_some(json!(true)) },
            _ => None,
        }))?;
        let done = done.ok_or_else(|| fail("not_found", "no such reply"))?;
        let d = &self.docs[i];
        let mut v = json!({ "path": d.path, "id": id, "done": done });
        if let Some(t) = d.doc.comments.iter().find(|t| t.id == id) { v["comment"] = thread_json(&d.doc, t, &comments::anchored(&d.doc)); } else { v["deleted"] = json!(true); }
        Ok(v)
    }
}
