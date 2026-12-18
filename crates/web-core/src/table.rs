//! 数据表 for the web client (L7, webapp/packages/table): the page holds the file's base in a
//! `TableSession` (`table::Doc`: the data, its undo, the computed columns) and every edit, query and
//! count runs here as on the desktop (`src/table` over `fdl_core::api::table::table`); only reading and writing
//! the file goes to the library Worker, where SQLite is (`call`, `table::serve`, the panel's protocol).
//! JSON in and out; ids are numbers (below 2^53, `ID_LIMIT`).
use fdl_core::api::table::{self, FieldType, Value as Cell, ViewKind, field, query};
#[cfg(test)]
use fdl_core::api::table::{SortBy, Stat, wire};
use fdl_core::api::table::{DEFAULT_WIDTH, DateFmt, DateRef, Field, FieldId, FieldOpts, MIN_WIDTH, PRIMARY_WIDTH, RecId, Rollup, RowHeight, Table, TableId, ViewId};
use serde_json::{Value, json};

fn err(e: impl std::fmt::Display) -> String { e.to_string() }
fn id(v: &Value, k: &str) -> Result<u64, String> { v.get(k).and_then(Value::as_u64).ok_or_else(|| format!("{k}: missing")) }
fn ids(v: &Value, k: &str) -> Vec<u64> { v.get(k).and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_u64).collect()).unwrap_or_default() }
fn text<'a>(v: &'a Value, k: &str) -> &'a str { v.get(k).and_then(Value::as_str).unwrap_or("") }
fn de<T: serde::de::DeserializeOwned>(v: &Value, k: &str) -> Result<T, String> { serde_json::from_value(v.get(k).cloned().unwrap_or(Value::Null)).map_err(|e| format!("{k}: {e}")) }

/// An open 数据表 (fdl_core::api::table::TableSession) as JSON.
pub struct TableSession(pub table::TableSession);

impl std::ops::Deref for TableSession { type Target = table::TableSession; fn deref(&self) -> &table::TableSession { &self.0 } }
impl std::ops::DerefMut for TableSession { fn deref_mut(&mut self) -> &mut table::TableSession { &mut self.0 } }

impl TableSession {
    /// A base as `Backend.table("load")` gives it (`table::wire`).
    pub fn open(wire_bytes: &[u8]) -> Result<TableSession, String> { table::TableSession::open(wire_bytes).map(TableSession).map_err(err) }

    /// A new file's base: one table of one text column, named in the interface's language.
    pub fn blank(name: &str, column: &str) -> TableSession { TableSession(table::TableSession::blank(name, column)) }

    /// The tables, their fields and views (all the shape, none of the records), and the undo state.
    pub fn base(&self) -> Value {
        let b = &self.doc.base;
        json!({
            "rev": self.doc.rev, "canUndo": self.doc.can_undo(), "canRedo": self.doc.can_redo(), "dirty": !self.doc.dirty.is_clean(),
            "tables": b.tables.iter().map(|t| json!({
                "id": t.id, "name": t.name, "count": t.records.len(), "fields": t.fields, "views": t.views,
            })).collect::<Vec<_>>(),
        })
    }

    /// A view's rows (筛选, 排序, 分组 applied): records as `{r: id, n: number in the view, c: 填色}`,
    /// group headers as `{g: {...}}`; `records` the ids in order whatever is folded; `stats` each
    /// 统计 the view asks for, as shown.
    pub fn view(&mut self, t: TableId, v: ViewId) -> Result<Value, String> {
        let shown = self.0.view(t, v).map_err(err)?;
        let rows: Vec<Value> = shown.rows.iter().map(|row| match row {
            table::ViewRow::Record { id, n, color } => json!({ "r": id, "n": n, "c": color }),
            table::ViewRow::Group(g) => json!({ "g": {
                "level": g.level, "field": g.field, "label": g.label, "value": g.value, "key": g.key, "count": g.count, "folded": g.folded,
            } }),
        }).collect();
        let stats: serde_json::Map<String, Value> = shown.stats.iter().map(|(f, s)| (f.to_string(), Value::String(s.clone()))).collect();
        let kanban = shown.kanban.as_ref().map(|k| k.iter().map(|(o, rs)| json!({ "option": o, "records": rs })).collect::<Vec<_>>());
        Ok(json!({ "table": shown.table, "view": shown.view, "rows": rows, "stats": stats, "kanban": kanban, "records": shown.records }))
    }

    /// Records' cells, each `{v: the value, d: as shown}` (关联 also `l: [[id, title]…]`), with the
    /// record's times, writers and 自动编号. Fields: `fields` (empty: all).
    pub fn records(&self, t: TableId, rec_ids: &[u64], fields: &[u64]) -> Result<Value, String> {
        Ok(Value::Array(self.0.records(t, rec_ids, fields).map_err(err)?.into_iter().map(|(r, cs)| {
            let cells: serde_json::Map<String, Value> = cs.into_iter().map(|c| {
                let mut o = json!({ "v": c.value, "d": c.shown });
                if let Some(l) = c.links { o["l"] = Value::Array(l.into_iter().map(|(id, t)| json!([id, t])).collect()); }
                if let Some(n) = c.note { o["note"] = Value::String(n); }
                (c.field.to_string(), o)
            }).collect();
            json!({ "id": r.id, "created": r.created, "modified": r.modified, "createdBy": r.created_by, "updatedBy": r.updated_by, "auto": r.auto, "cells": cells })
        }).collect()))
    }

    /// A formula as typed in 修改字段's 公式内容: what is wrong with it (`{start, end, msg}` in chars), or null.
    pub fn formula_check(&self, t: TableId, src: &str) -> Value {
        self.0.formula_check(t, src).map_or(Value::Null, |(start, end, msg)| json!({ "start": start, "end": end, "msg": msg }))
    }

    /// A linked table's records to pick from (关联's picker): `[id, title]`, those whose title holds `q`.
    pub fn pick(&self, t: TableId, q: &str, limit: usize) -> Result<Value, String> {
        Ok(Value::Array(self.0.pick(t, q, limit).map_err(err)?.into_iter().map(|(id, s)| json!([id, s])).collect()))
    }

    /// Every 笔记 cell of table `t` that holds a note, in no view's order or filter: `[[record, field, href], …]`.
    pub fn note_cells(&self, t: TableId) -> Result<Value, String> {
        Ok(Value::Array(self.0.note_cells(t).map_err(err)?.into_iter().map(|(r, f, h)| json!([r, f, h])).collect()))
    }

    /// 查找: the cells whose text holds `needle`, `[record, field]` in the view's order.
    pub fn find(&mut self, t: TableId, v: ViewId, needle: &str) -> Result<Value, String> {
        Ok(Value::Array(self.0.find(t, v, needle).map_err(err)?.into_iter().map(|(r, f)| json!([r, f])).collect()))
    }

    /// The view as CSV (导出 / 复制): the visible columns, the rows it lists.
    pub fn csv(&mut self, t: TableId, v: ViewId, sep: char, rec_ids: Option<&[u64]>, fields: Option<&[u64]>) -> Result<String, String> { self.0.csv(t, v, sep, rec_ids, fields).map_err(err) }

    /// The save was refused (409): `theirs` is the file now, merged into cell by cell.
    pub fn rebase(&mut self, theirs: &[u8]) -> Result<(), String> { self.0.rebase(theirs).map_err(err) }

    /// The file was read again (changed elsewhere): its base, nothing to undo into.
    pub fn replace(&mut self, wire_bytes: &[u8]) -> Result<(), String> { self.0.replace(wire_bytes).map_err(err) }

    /// One edit (one undo step unless `joined`). Answers `{changed}` and what it made (`ids`, `id`).
    pub fn exec(&mut self, a: &Value) -> Result<Value, String> {
        let op = text(a, "op");
        let joined = a.get("joined").and_then(Value::as_bool).unwrap_or(false);
        let t = a.get("t").and_then(Value::as_u64).unwrap_or(0);
        let changed = |b: bool| Ok(json!({ "changed": b }));
        let s = &mut self.0;
        match op {
            "undo" => changed(s.doc.undo()),
            "redo" => changed(s.doc.redo()),
            "setText" => changed(s.set_text(t, id(a, "r")?, id(a, "f")?, text(a, "text"), joined).map_err(err)?),
            "setCells" => {
                let cells: Vec<(RecId, FieldId, Cell)> = de(a, "cells")?;
                changed(if joined { s.doc.set_cells_joined(t, cells) } else { s.doc.set_cells(t, cells) })
            }
            "addRecords" => {
                let n = a.get("n").and_then(Value::as_u64).unwrap_or(1) as usize;
                let at = a.get("at").and_then(Value::as_u64).map(|x| x as usize);
                let with: Vec<(FieldId, Cell)> = de::<Option<Vec<(FieldId, Cell)>>>(a, "with")?.unwrap_or_default();
                let view = a.get("v").and_then(Value::as_u64).map(|v| (v, a.get("group").and_then(Value::as_str)));
                let made = s.add_records(t, at, n, with, view);
                Ok(json!({ "changed": !made.is_empty(), "ids": made }))
            }
            "duplicateRecords" => { let made = s.doc.duplicate_records(t, &ids(a, "ids")); Ok(json!({ "changed": !made.is_empty(), "ids": made })) }
            "removeRecords" => changed(s.doc.remove_records(t, &ids(a, "ids"))),
            "moveRecords" => { let to = a.get("to").and_then(Value::as_u64).unwrap_or(0) as usize; changed(if joined { s.doc.move_records_joined(t, &ids(a, "ids"), to) } else { s.doc.move_records(t, &ids(a, "ids"), to) }) }
            "addField" => {
                let at = a.get("at").and_then(Value::as_u64).map(|x| x as usize);
                let made = s.add_field(t, at, text(a, "name"), de(a, "ty")?, de::<Option<FieldOpts>>(a, "opts")?);
                Ok(json!({ "changed": made.is_some(), "id": made }))
            }
            "duplicateField" => { let made = s.doc.duplicate_field(t, id(a, "f")?); Ok(json!({ "changed": made.is_some(), "id": made })) }
            "changeField" => changed(s.change_field(t, de(a, "field")?)),
            "removeFields" => changed(s.doc.remove_fields(t, &ids(a, "ids"))),
            "setUnique" => changed(s.doc.set_unique(t, id(a, "f")?, a.get("on").and_then(Value::as_bool).unwrap_or(false))),
            "setView" => changed(s.doc.set_view(t, de(a, "view")?)),
            "addView" => {
                let kind: ViewKind = de::<Option<ViewKind>>(a, "kind")?.unwrap_or_default();
                let made = s.doc.add_view(t, kind, text(a, "name"));
                Ok(json!({ "changed": made.is_some(), "id": made }))
            }
            "duplicateView" => { let made = s.doc.duplicate_view(t, id(a, "v")?); Ok(json!({ "changed": made.is_some(), "id": made })) }
            "renameView" => changed(s.doc.rename_view(t, id(a, "v")?, text(a, "name"))),
            "removeView" => changed(s.remove_view(t, id(a, "v")?)),
            "moveView" => changed(s.doc.run_in(t, vec![table::Op::MoveView { id: id(a, "v")?, to: a.get("to").and_then(Value::as_u64).unwrap_or(0) as usize }])),
            "addTable" => { let made = s.doc.add_table(text(a, "name")); Ok(json!({ "changed": true, "id": made })) }
            "removeTable" => changed(s.doc.remove_table(t)),
            "renameTable" => changed(s.doc.rename_table(t, text(a, "name"))),
            "moveTable" => changed(s.doc.run(vec![table::BaseOp::MoveTable { id: t, to: a.get("to").and_then(Value::as_u64).unwrap_or(0) as usize }])),
            // a grid of text at the anchor (rows from it down in the view's order, fields from it right)
            "paste" => {
                let grid: Vec<Vec<String>> = match a.get("text") { Some(Value::String(x)) => table::csv::parse_clipboard(x), _ => de(a, "grid")? };
                changed(s.doc.paste(t, &ids(a, "rows"), &ids(a, "fields"), &grid))
            }
            "fill" => changed(s.doc.fill(t, &ids(a, "src"), &ids(a, "dst"), &ids(a, "fields"))),
            // the fill handle: the source rows carried on into dst (a series where a column has one; `copy`: repeated), `up` when dragged up
            "fillSeries" => {
                let mode = if a.get("copy").and_then(Value::as_bool).unwrap_or(false) { table::fill::Fill::Copy } else { table::fill::Fill::Series };
                changed(s.doc.fill_series(t, &ids(a, "src"), &ids(a, "dst"), &ids(a, "fields"), a.get("up").and_then(Value::as_bool).unwrap_or(false), mode))
            }
            "importCsv" => { let (ok, made) = s.import_csv(text(a, "name"), text(a, "text")); Ok(json!({ "changed": ok, "id": made })) }
            _ => Err(format!("{op}: no such edit")),
        }
    }
}

/// What the interface lists that the engine decides: the field types (their groups and what they
/// can do), the 筛选 operators and 统计 each type takes, row heights, the date formats.
pub fn meta() -> Value {
    let types: Vec<Value> = FieldType::ALL.iter().map(|t| json!({
        "ty": t, "label": t.label(), "group": t.group().label(), "computed": t.computed(), "select": t.select(), "numeric": t.numeric(),
        "textual": t.textual(), "date": t.is_date(), "keyable": t.keyable(), "copies": t.copies(),
        "filters": query::ops_for(*t).iter().map(|o| json!({ "op": o, "label": o.label(), "value": o.needs_value() })).collect::<Vec<_>>(),
        "stats": query::stats_for(*t).iter().map(|s| json!({ "stat": s, "label": s.label() })).collect::<Vec<_>>(),
        "defaults": field::default_opts(*t),
    })).collect();
    json!({
        "types": types,
        "rowHeights": RowHeight::ALL.iter().map(|h| json!({ "h": h, "label": h.label(), "px": h.px() })).collect::<Vec<_>>(),
        "dates": DateFmt::ALL.iter().map(|d| json!({ "fmt": d, "sample": d.sample() })).collect::<Vec<_>>(),
        "dateRefs": DateRef::ALL.iter().map(|d| json!({ "ref": d, "label": d.label() })).collect::<Vec<_>>(),
        "rollups": Rollup::ALL.iter().map(|r| json!({ "rollup": r, "label": r.label() })).collect::<Vec<_>>(),
        "views": ViewKind::ALL.iter().map(|k| json!({ "kind": k, "label": k.label(), "short": k.short() })).collect::<Vec<_>>(),
        "widths": { "default": DEFAULT_WIDTH, "primary": PRIMARY_WIDTH, "min": MIN_WIDTH },
        "functions": table::formula::functions().iter().map(|d| json!({ "name": d.name, "group": d.group, "sig": d.sig, "desc": d.desc })).collect::<Vec<_>>(),
    })
}

/// Text as a cell of a field would read it (the editor's preview of what typing gives).
pub fn parse_cell(field_json: &str, text: &str) -> Result<Value, String> {
    let f: Field = serde_json::from_str(field_json).map_err(err)?;
    Ok(json!({ "v": field::parse(&f, text), "d": field::display(&Table::default(), &f, &field::parse(&f, text)) }))
}

/// A wall-clock day or time as the field shows it, and back (the date picker).
pub fn format_date(ms: i64, fmt: &str, time: bool) -> String {
    let fmt: DateFmt = serde_json::from_value(Value::String(fmt.into())).unwrap_or_default();
    field::format_date(ms, fmt, time)
}

/// The library Worker's side (`Backend.table`): SQLite on the file (`table::serve`).
#[cfg(any(not(target_family = "wasm"), feature = "table-sqlite"))]
pub fn call(op: &str, path: &str, q: &Value, body: &[u8]) -> Value {
    let pairs: Vec<(String, String)> = q.as_object().map(|o| o.iter().map(|(k, v)| (k.clone(), v.as_str().map_or_else(|| v.to_string(), str::to_string))).collect()).unwrap_or_default();
    let q: Vec<(&str, &str)> = pairs.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
    match table::serve::call(op, std::path::Path::new(path), &q, body) {
        Ok(r) => json!({ "status": 200, "body": r.body, "count": r.count, "stamp": r.stamp }),
        Err((status, said)) => json!({ "status": status, "error": said }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn demo() -> TableSession { TableSession::open(&wire::encode(&table::sample::demo(field::now()), &Default::default())).unwrap() }

    #[test]
    fn a_refused_save_merges_cell_by_cell() {
        let file = wire::encode(&table::sample::demo(field::now()), &Default::default());
        let (mut a, mut b) = (TableSession::open(&file).unwrap(), TableSession::open(&file).unwrap());
        let t = a.doc.base.tables[0].id;
        let (f0, f1) = (a.doc.base.tables[0].fields[0].id, a.doc.base.tables[0].fields.iter().find(|f| f.ty == FieldType::Text && f.id != a.doc.base.tables[0].fields[0].id).map(|f| f.id).unwrap_or(0));
        let r = a.doc.base.tables[0].records[0].id;
        let set = |s: &mut TableSession, f: u64, v: &str| { s.exec(&json!({ "op": "setText", "t": t, "r": r, "f": f, "text": v })).unwrap(); };
        // b writes first: the record's title; a changed another cell of it, and adds a record
        set(&mut b, f0, "别处改的");
        let theirs = b.take_save().unwrap();
        b.saved();
        if f1 != 0 { set(&mut a, f1, "这里改的") }
        a.exec(&json!({ "op": "addRecords", "t": t, "n": 1 })).unwrap();
        let _refused = a.take_save().unwrap();
        // a's save is refused; the file now is b's (as the Worker's `load` gives it)
        let (now, _) = wire::decode(&theirs).unwrap();
        a.rebase(&wire::encode(&now, &Default::default())).unwrap();
        let rec = a.doc.base.tables[0].record(r).unwrap();
        assert_eq!(rec.get(f0), &Cell::Text("别处改的".into()));
        if f1 != 0 { assert_eq!(rec.get(f1), &Cell::Text("这里改的".into())) }
        assert_eq!(a.doc.base.tables[0].records.len(), now.tables[0].records.len() + 1);
        assert!(a.doc.can_undo(), "undo kept");
        // what a writes next: its two rows, over b's file
        let next = a.take_save().unwrap();
        let (_, left) = wire::decode(&next).unwrap();
        assert_eq!(left.rows[&t].len(), if f1 != 0 { 2 } else { 1 });
    }

    #[test]
    fn note_cells_whatever_the_view_shows() {
        let mut s = demo();
        let t = s.doc.base.tables[0].id;
        let v = s.doc.base.tables[0].views[0].id;
        assert_eq!(s.note_cells(t).unwrap(), json!([]));
        let f = s.exec(&json!({ "op": "addField", "t": t, "name": "笔记", "ty": "note" })).unwrap()["id"].as_u64().unwrap();
        let (r0, r1) = (s.doc.base.tables[0].records[0].id, s.doc.base.tables[0].records[1].id);
        s.exec(&json!({ "op": "setCells", "t": t, "cells": [[r0, f, { "Text": "书单 · 笔记/甲.xml" }], [r1, f, { "Text": "乙.xml" }]] })).unwrap();
        // filtered out of the view, still listed (a note renamed must be followed everywhere)
        s.exec(&json!({ "op": "setView", "t": t, "view": { "id": v, "opts": { "filter": { "all": true, "conds": [{ "field": f, "op": "contains", "value": "乙" }] } } } })).ok();
        assert_eq!(s.note_cells(t).unwrap(), json!([[r0, f, "书单 · 笔记/甲.xml"], [r1, f, "乙.xml"]]));
        assert!(s.note_cells(999_999).is_err());
    }

    #[test]
    fn a_view_its_cells_and_an_edit() {
        let mut s = demo();
        let b = s.base();
        let t = b["tables"][0]["id"].as_u64().unwrap();
        let v = b["tables"][0]["views"][0]["id"].as_u64().unwrap();
        let f = b["tables"][0]["fields"][0]["id"].as_u64().unwrap();
        let shown = s.view(t, v).unwrap();
        let first = shown["records"][0].as_u64().unwrap();
        assert_eq!(shown["records"].as_array().unwrap().len(), s.doc.base.table(t).unwrap().records.len());
        let cells = s.records(t, &[first], &[]).unwrap();
        assert!(cells[0]["cells"][f.to_string()]["d"].is_string());
        // typing a cell, undoing it; the save carries it, once
        assert_eq!(s.exec(&json!({ "op": "setText", "t": t, "r": first, "f": f, "text": "网页改的" })).unwrap()["changed"], true);
        assert_eq!(s.records(t, &[first], &[f]).unwrap()[0]["cells"][f.to_string()]["d"], "网页改的");
        let save = s.take_save().unwrap();
        let (base, dirty) = wire::decode(&save).unwrap();
        assert!(dirty.rows.get(&t).is_some_and(|r| r.contains(&first)));
        assert_eq!(base.table(t).unwrap().record(first).unwrap().get(f), &Cell::Text("网页改的".into()));
        assert!(s.take_save().is_none());
        assert_eq!(s.exec(&json!({ "op": "undo" })).unwrap()["changed"], true);
        assert_ne!(s.records(t, &[first], &[f]).unwrap()[0]["cells"][f.to_string()]["d"], "网页改的");
        // a select typed with a new option: the option is added, one undo step for both
        let sel = s.doc.base.table(t).unwrap().fields.iter().find(|x| x.ty == FieldType::SingleSelect).unwrap().clone();
        let n = sel.opts.options.len();
        s.exec(&json!({ "op": "setText", "t": t, "r": first, "f": sel.id, "text": "全新选项" })).unwrap();
        assert_eq!(s.doc.base.table(t).unwrap().field(sel.id).unwrap().opts.options.len(), n + 1);
        s.exec(&json!({ "op": "undo" })).unwrap();
        assert_eq!(s.doc.base.table(t).unwrap().field(sel.id).unwrap().opts.options.len(), n);
        // a record added in the view, a field, a view, CSV out and back in as a table
        let made = s.exec(&json!({ "op": "addRecords", "t": t, "v": v, "n": 2 })).unwrap();
        assert_eq!(made["ids"].as_array().unwrap().len(), 2);
        let nf = s.exec(&json!({ "op": "addField", "t": t, "name": "评分", "ty": "rating" })).unwrap()["id"].as_u64().unwrap();
        assert!(s.doc.base.table(t).unwrap().field(nf).is_some());
        assert!(s.exec(&json!({ "op": "addView", "t": t, "kind": "kanban" })).unwrap()["id"].is_u64());
        let csv = s.csv(t, v, ',', None, None).unwrap();
        let imported = s.exec(&json!({ "op": "importCsv", "name": "导入", "text": csv })).unwrap()["id"].as_u64().unwrap();
        let it = s.doc.base.table(imported).unwrap();
        assert_eq!(it.records.len(), s.doc.base.table(t).unwrap().records.len());
        assert!(meta()["types"].as_array().unwrap().len() == FieldType::ALL.len());
    }

    #[test]
    fn filtered_and_grouped() {
        let mut s = demo();
        let tb = s.doc.base.tables[0].clone();
        let mut v = tb.views[0].clone();
        let sel = tb.fields.iter().find(|x| x.ty == FieldType::SingleSelect).unwrap();
        v.opts.groups = vec![SortBy { field: sel.id, desc: false }];
        v.opts.stats.insert(tb.fields[0].id, Stat::Count);
        s.exec(&json!({ "op": "setView", "t": tb.id, "view": v })).unwrap();
        let shown = s.view(tb.id, v.id).unwrap();
        assert!(shown["rows"][0]["g"].is_object());
        assert!(shown["stats"][tb.fields[0].id.to_string()].is_string());
        let key = shown["rows"][0]["g"]["key"].as_str().unwrap().to_string();
        // a record added under a group takes its value
        let made = s.exec(&json!({ "op": "addRecords", "t": tb.id, "v": v.id, "group": key })).unwrap()["ids"][0].as_u64().unwrap();
        let g = &shown["rows"][0]["g"]["value"];
        let rec = s.doc.base.table(tb.id).unwrap().record(made).unwrap();
        assert_eq!(serde_json::to_value(rec.get(sel.id)).unwrap(), *g);
    }

    #[test]
    fn the_workers_calls() {
        let dir = fdl_core::api::util::vfs::TestDir::new("web-table");
        let p = dir.join("表.sqlite");
        let path = p.to_str().unwrap();
        let s = demo();
        let made = call("create", path, &json!({}), &wire::encode(&s.doc.base, &Default::default()));
        assert_eq!(made["status"], 200);
        let stamp = made["stamp"].as_str().unwrap().to_string();
        let loaded = call("load", path, &json!({}), &[]);
        let body: Vec<u8> = serde_json::from_value(loaded["body"].clone()).unwrap();
        let mut s = TableSession::open(&body).unwrap();
        let t = s.doc.base.tables[0].id;
        let (r, f) = (s.doc.base.tables[0].records[0].id, s.doc.base.tables[0].fields[0].id);
        s.exec(&json!({ "op": "setText", "t": t, "r": r, "f": f, "text": "存进文件" })).unwrap();
        let saved = call("save", path, &json!({ "base": stamp }), &s.take_save().unwrap());
        assert_eq!(saved["status"], 200);
        // over the stamp it had before: stale, nothing written
        assert_eq!(call("save", path, &json!({ "base": stamp }), &wire::encode(&s.doc.base, &s.doc.dirty))["status"], 409);
        let (back, _) = wire::decode(&serde_json::from_value::<Vec<u8>>(call("load", path, &json!({}), &[])["body"].clone()).unwrap()).unwrap();
        assert_eq!(back.table(t).unwrap().record(r).unwrap().get(f), &Cell::Text("存进文件".into()));
    }
}
