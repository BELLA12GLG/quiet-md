//! 数据表 for the web client (L7, webapp/packages/table): the page holds the file's base in a
//! `TableSession` (`table::Doc`: the data, its undo, the computed columns) and every edit, query and
//! count runs here as on the desktop (`src/table` over `fdl_core::api::table::table`); only reading and writing
//! the file goes to the library Worker, where SQLite is (`call`, `table::serve`, the panel's protocol).
//! JSON in and out; ids are numbers (below 2^53, `ID_LIMIT`).
use fdl_core::api::table::{self, Dirty, Doc, FieldType, Value as Cell, ViewKind, field, query, wire};
use fdl_core::api::doc::table_model::*;
use serde_json::{Value, json};

fn err(e: impl std::fmt::Display) -> String { e.to_string() }
fn id(v: &Value, k: &str) -> Result<u64, String> { v.get(k).and_then(Value::as_u64).ok_or_else(|| format!("{k}: missing")) }
fn ids(v: &Value, k: &str) -> Vec<u64> { v.get(k).and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_u64).collect()).unwrap_or_default() }
fn text<'a>(v: &'a Value, k: &str) -> &'a str { v.get(k).and_then(Value::as_str).unwrap_or("") }
fn de<T: serde::de::DeserializeOwned>(v: &Value, k: &str) -> Result<T, String> { serde_json::from_value(v.get(k).cloned().unwrap_or(Value::Null)).map_err(|e| format!("{k}: {e}")) }

/// What a view lists, kept until the base changes (a scroll asks for its rows' cells again and again).
struct Shown { rev: u64, table: TableId, view: ViewId, result: query::ViewResult }

/// `read`: the base as the file last had it from us (read or written), what a 409's merge starts from;
/// `sending`: what `take_save` handed out and the base it was taken from, until `saved` or `rebase`.
pub struct TableSession { pub doc: Doc, shown: Option<Shown>, read: Option<Base>, sending: Option<(Dirty, Base)> }

impl TableSession {
    /// A base as `Backend.table("load")` gives it (`table::wire`): what the file still has to be told
    /// (rows of a format 1 file, rows added elsewhere) stays dirty, for the first save.
    pub fn open(wire_bytes: &[u8]) -> Result<TableSession, String> {
        let (base, dirty) = wire::decode(wire_bytes).map_err(err)?;
        let mut doc = Doc::new(base);
        doc.dirty = dirty;
        let read = Some(doc.base.clone());
        Ok(TableSession { doc, shown: None, read, sending: None })
    }

    /// A new file's base: one table of one text column, named in the interface's language.
    pub fn blank(name: &str, column: &str) -> TableSession {
        TableSession { doc: Doc::new(Base::blank_named(field::now(), name, column)), shown: None, read: None, sending: None }
    }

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

    fn table(&self, t: TableId) -> Result<&Table, String> { self.doc.base.table(t).ok_or_else(|| format!("no table {t}")) }
    fn view_of<'a>(&self, t: &'a Table, v: ViewId) -> Result<&'a View, String> { t.view(v).or(t.views.first()).ok_or_else(|| "no view".into()) }

    fn run(&mut self, t: TableId, v: ViewId) -> Result<&query::ViewResult, String> {
        let fresh = self.shown.as_ref().is_some_and(|s| s.rev == self.doc.rev && s.table == t && s.view == v);
        if !fresh {
            let tb = self.table(t)?;
            let vw = self.view_of(tb, v)?;
            let result = query::run(&self.doc.base, tb, vw);
            self.shown = Some(Shown { rev: self.doc.rev, table: t, view: v, result });
        }
        Ok(&self.shown.as_ref().unwrap().result)
    }

    /// A view's rows (筛选, 排序, 分组 applied): records as `{r: id, n: number in the view, c: 填色}`,
    /// group headers as `{g: {...}}`; `records` the ids in order whatever is folded; `stats` each
    /// 统计 the view asks for, as shown.
    pub fn view(&mut self, t: TableId, v: ViewId) -> Result<Value, String> {
        self.run(t, v)?;
        let res = &self.shown.as_ref().unwrap().result;
        let tb = self.table(t)?;
        let vw = self.view_of(tb, v)?;
        let base = &self.doc.base;
        let today = field::today();
        let place: std::collections::HashMap<usize, usize> = res.records.iter().enumerate().map(|(p, i)| (*i, p + 1)).collect();
        let rows: Vec<Value> = res.rows.iter().map(|row| match row {
            query::Row::Record(i) => {
                let r = &tb.records[*i];
                json!({ "r": r.id, "n": place.get(i).copied().unwrap_or(0), "c": query::row_color(base, tb, r, vw, today) })
            }
            query::Row::Group(g) => json!({ "g": {
                "level": g.level, "field": g.field, "label": g.label, "value": g.value, "key": g.key, "count": g.count, "folded": g.folded,
            } }),
        }).collect();
        let stats: serde_json::Map<String, Value> = vw.opts.stats.iter().filter_map(|(fid, s)| {
            let f = tb.field(*fid)?;
            Some((fid.to_string(), Value::String(query::stat(base, tb, f, &res.records, *s))))
        }).collect();
        let kanban = (vw.kind == ViewKind::Kanban).then(|| query::kanban(base, tb, vw).into_iter().map(|(o, rs)| json!({ "option": o, "records": rs.iter().map(|i| tb.records[*i].id).collect::<Vec<_>>() })).collect::<Vec<_>>());
        Ok(json!({
            "table": tb.id, "view": vw.id, "rows": rows, "stats": stats, "kanban": kanban,
            "records": res.records.iter().map(|i| tb.records[*i].id).collect::<Vec<_>>(),
        }))
    }

    /// Records' cells, each `{v: the value, d: as shown}` (关联 also `l: [[id, title]…]`), with the
    /// record's times, writers and 自动编号. Fields: `fields` (empty: all).
    pub fn records(&self, t: TableId, rec_ids: &[u64], fields: &[u64]) -> Result<Value, String> {
        let tb = self.table(t)?;
        let base = &self.doc.base;
        let fs: Vec<&Field> = if fields.is_empty() { tb.fields.iter().collect() } else { fields.iter().filter_map(|f| tb.field(*f)).collect() };
        let out: Vec<Value> = rec_ids.iter().filter_map(|rid| tb.record(*rid)).map(|r| {
            let cells: serde_json::Map<String, Value> = fs.iter().map(|f| {
                let v = r.get(f.id);
                let mut c = json!({ "v": v, "d": field::display_in(base, f, v) });
                if let (Cell::Links(l), Some(other)) = (v, f.opts.link_table.and_then(|o| base.table(o))) {
                    c["l"] = Value::Array(l.iter().map(|id| json!([id, other.record(*id).map(|x| other.title(x)).unwrap_or_default()])).collect());
                }
                if f.ty == FieldType::Note && let Cell::Text(h) = v { c["note"] = Value::String(field::note_title(h).to_string()); }
                (f.id.to_string(), c)
            }).collect();
            json!({ "id": r.id, "created": r.created, "modified": r.modified, "createdBy": r.created_by, "updatedBy": r.updated_by, "auto": r.auto, "cells": cells })
        }).collect();
        Ok(Value::Array(out))
    }

    /// A linked table's records to pick from (关联's picker): id and title, those whose title holds `q`.
    /// A formula as typed in 修改字段's 公式内容: what is wrong with it (`{start, end, msg}` in chars), or null.
    pub fn formula_check(&self, t: TableId, src: &str) -> Value {
        let Some(tb) = self.doc.base.table(t) else { return Value::Null };
        if src.trim().is_empty() { return json!({ "start": 0, "end": 0, "msg": "请输入公式" }) }
        match table::formula::check(src, tb) { Some((start, end, msg)) => json!({ "start": start, "end": end, "msg": msg }), None => Value::Null }
    }

    pub fn pick(&self, t: TableId, q: &str, limit: usize) -> Result<Value, String> {
        let tb = self.table(t)?;
        let q = q.to_lowercase();
        Ok(Value::Array(tb.records.iter().map(|r| (r.id, tb.title(r))).filter(|(_, s)| q.is_empty() || s.to_lowercase().contains(&q)).take(limit).map(|(id, s)| json!([id, s])).collect()))
    }

    /// 查找: the cells whose text holds `needle`, `[record, field]` in the view's order.
    /// Every 笔记 cell of table `t` that holds a note, in no view's order or filter: `[[record, field, href], …]`
    /// (where a note moved, its cells follow it, filtered out or not).
    pub fn note_cells(&self, t: TableId) -> Result<Value, String> {
        let tb = self.doc.base.table(t).ok_or("no such table")?;
        let mut out = vec![];
        for f in tb.fields.iter().filter(|f| f.ty == FieldType::Note) {
            for r in &tb.records { if let Cell::Text(h) = r.get(f.id) { out.push(json!([r.id, f.id, h])) } }
        }
        Ok(Value::Array(out))
    }

    pub fn find(&mut self, t: TableId, v: ViewId, needle: &str) -> Result<Value, String> {
        self.run(t, v)?;
        let res = &self.shown.as_ref().unwrap().result;
        let tb = self.table(t)?;
        let vw = self.view_of(tb, v)?;
        let fields: Vec<FieldId> = tb.visible_fields(vw).iter().map(|f| f.id).collect();
        Ok(Value::Array(query::find(&self.doc.base, tb, &res.records, &fields, needle).into_iter().map(|(i, f)| json!([tb.records[i].id, f])).collect()))
    }

    /// The view as CSV (导出 / 复制): the visible columns, the rows it lists.
    pub fn csv(&mut self, t: TableId, v: ViewId, sep: char, rec_ids: Option<&[u64]>, fields: Option<&[u64]>) -> Result<String, String> {
        self.run(t, v)?;
        let res = &self.shown.as_ref().unwrap().result;
        let tb = self.table(t)?;
        let mut vw = self.view_of(tb, v)?.clone();
        if let Some(fs) = fields { vw.opts.hidden = tb.fields.iter().map(|f| f.id).filter(|f| !fs.contains(f)).collect(); }
        let recs: Vec<usize> = match rec_ids { Some(ids) => res.records.iter().copied().filter(|i| ids.contains(&tb.records[*i].id)).collect(), None => res.records.clone() };
        let mut grid = table::csv::export(&self.doc.base, tb, &vw, &recs);
        if rec_ids.is_some() && sep == '\t' { grid.remove(0); }
        Ok(table::csv::write(&grid, sep))
    }

    /// The base's file contents to write, if anything changed: `table::wire` with what changed
    /// (`Backend.table("save")`'s body). Taken: the next is only what changes after.
    pub fn take_save(&mut self) -> Option<Vec<u8>> {
        if self.doc.dirty.is_clean() { return None }
        let out = wire::encode(&self.doc.base, &self.doc.dirty);
        self.sending = Some((std::mem::take(&mut self.doc.dirty), self.doc.base.clone()));
        Some(out)
    }

    /// The file took what `take_save` gave: that base is what it has now.
    pub fn saved(&mut self) { if let Some((_, b)) = self.sending.take() { self.read = Some(b) } }

    /// The save was refused (409: written elsewhere since): `theirs` is the file now. Our changes
    /// (those sent and those made since) go into it cell by cell (`table::merge`), this session shows
    /// the result, and what is left to write is dirty for the next `take_save`. Undo stays.
    pub fn rebase(&mut self, theirs: &[u8]) -> Result<(), String> {
        let (theirs, _) = wire::decode(theirs).map_err(err)?;
        let mut dirty = self.sending.take().map(|(d, _)| d).unwrap_or_default();
        table::merge::union(&mut dirty, std::mem::take(&mut self.doc.dirty));
        let empty = Base::default();
        let (mut base, mut left) = table::merge::three_way(self.read.as_ref().unwrap_or(&empty), &self.doc.base, &theirs, &dirty);
        table::calc::recalc(&mut base, &mut left);
        self.doc.base = base;
        self.doc.dirty = left;
        self.doc.rev += 1;
        self.read = Some(theirs);
        Ok(())
    }

    /// The file was read again (changed elsewhere): its base, nothing to undo into.
    pub fn replace(&mut self, wire_bytes: &[u8]) -> Result<(), String> {
        let (base, dirty) = wire::decode(wire_bytes).map_err(err)?;
        self.doc.replace(base);
        self.doc.dirty = dirty;
        self.read = Some(self.doc.base.clone());
        self.sending = None;
        Ok(())
    }

    /// One edit (one undo step unless `joined`). Answers `{changed}` and what it made (`ids`, `id`).
    pub fn exec(&mut self, a: &Value) -> Result<Value, String> {
        let op = text(a, "op");
        let joined = a.get("joined").and_then(Value::as_bool).unwrap_or(false);
        let d = &mut self.doc;
        let t = a.get("t").and_then(Value::as_u64).unwrap_or(0);
        let changed = |b: bool| Ok(json!({ "changed": b }));
        match op {
            "undo" => changed(d.undo()),
            "redo" => changed(d.redo()),
            // as typed: options a select lacks are added first (one undo step with the cell)
            "setText" => {
                let (r, f) = (id(a, "r")?, id(a, "f")?);
                let s = text(a, "text").to_string();
                let Some(mut fl) = d.base.table(t).and_then(|x| x.field(f)).cloned() else { return Err("no field".into()) };
                let mut idg = d.base.take_ids();
                let v = field::parse_new(&mut fl, &s, &mut idg);
                d.base.ids = idg;
                let grew = d.base.table(t).and_then(|x| x.field(f)).is_some_and(|old| old.opts.options.len() != fl.opts.options.len());
                if grew { let c = d.change_field(t, fl); let s2 = d.set_cells_joined(t, vec![(r, f, v)]); return changed(c || s2) }
                changed(if joined { d.set_cells_joined(t, vec![(r, f, v)]) } else { d.set_cells(t, vec![(r, f, v)]) })
            }
            "setCells" => {
                let cells: Vec<(RecId, FieldId, Cell)> = de(a, "cells")?;
                changed(if joined { d.set_cells_joined(t, cells) } else { d.set_cells(t, cells) })
            }
            "addRecords" => {
                let n = a.get("n").and_then(Value::as_u64).unwrap_or(1) as usize;
                let at = a.get("at").and_then(Value::as_u64).map(|x| x as usize);
                let mut with: Vec<(FieldId, Cell)> = de::<Option<Vec<(FieldId, Cell)>>>(a, "with")?.unwrap_or_default();
                // made in a view: what its filter asks and the group it was added under
                if let Some(v) = a.get("v").and_then(Value::as_u64) {
                    let key = a.get("group").and_then(Value::as_str).map(str::to_string);
                    let g = key.and_then(|k| { let tb = d.base.table(t)?; let vw = tb.view(v)?; query::run(&d.base, tb, vw).rows.into_iter().find_map(|r| match r { query::Row::Group(g) if g.key == k => Some(g), _ => None }) });
                    if let Some(vw) = d.base.table(t).and_then(|tb| tb.view(v)) {
                        let mut pre = query::defaults_for(d.base.table(t).unwrap(), vw, g.as_ref());
                        pre.retain(|(f, _)| !with.iter().any(|(w, _)| w == f));
                        with.extend(pre);
                    }
                }
                let made = d.add_records(t, at, n, &with);
                Ok(json!({ "changed": !made.is_empty(), "ids": made }))
            }
            "duplicateRecords" => { let made = d.duplicate_records(t, &ids(a, "ids")); Ok(json!({ "changed": !made.is_empty(), "ids": made })) }
            "removeRecords" => changed(d.remove_records(t, &ids(a, "ids"))),
            "moveRecords" => { let to = a.get("to").and_then(Value::as_u64).unwrap_or(0) as usize; changed(if joined { d.move_records_joined(t, &ids(a, "ids"), to) } else { d.move_records(t, &ids(a, "ids"), to) }) }
            "addField" => {
                let ty: FieldType = de(a, "ty")?;
                let mut opts: FieldOpts = de::<Option<FieldOpts>>(a, "opts")?.unwrap_or_else(|| field::default_opts(ty));
                fresh_options(d, &mut opts);
                let at = a.get("at").and_then(Value::as_u64).map(|x| x as usize);
                let made = d.add_field(t, at, text(a, "name"), ty, opts);
                Ok(json!({ "changed": made.is_some(), "id": made }))
            }
            "duplicateField" => { let made = d.duplicate_field(t, id(a, "f")?); Ok(json!({ "changed": made.is_some(), "id": made })) }
            "changeField" => { let mut f: table::Field = de(a, "field")?; fresh_options(d, &mut f.opts); changed(d.change_field(t, f)) }
            "removeFields" => changed(d.remove_fields(t, &ids(a, "ids"))),
            "setUnique" => changed(d.set_unique(t, id(a, "f")?, a.get("on").and_then(Value::as_bool).unwrap_or(false))),
            "setView" => changed(d.set_view(t, de(a, "view")?)),
            "addView" => {
                let kind: ViewKind = de::<Option<ViewKind>>(a, "kind")?.unwrap_or_default();
                let made = d.add_view(t, kind, text(a, "name"));
                Ok(json!({ "changed": made.is_some(), "id": made }))
            }
            "duplicateView" => { let made = d.duplicate_view(t, id(a, "v")?); Ok(json!({ "changed": made.is_some(), "id": made })) }
            "renameView" => changed(d.rename_view(t, id(a, "v")?, text(a, "name"))),
            "removeView" => {
                let v = id(a, "v")?;
                if d.base.table(t).is_none_or(|x| x.views.len() <= 1) { return changed(false) }
                changed(d.run_in(t, vec![table::Op::RemoveView(v)]))
            }
            "moveView" => changed(d.run_in(t, vec![table::Op::MoveView { id: id(a, "v")?, to: a.get("to").and_then(Value::as_u64).unwrap_or(0) as usize }])),
            "addTable" => { let made = d.add_table(text(a, "name")); Ok(json!({ "changed": true, "id": made })) }
            "removeTable" => changed(d.remove_table(t)),
            "renameTable" => changed(d.rename_table(t, text(a, "name"))),
            "moveTable" => changed(d.run(vec![table::BaseOp::MoveTable { id: t, to: a.get("to").and_then(Value::as_u64).unwrap_or(0) as usize }])),
            // a grid of text at the anchor (rows from it down in the view's order, fields from it right)
            "paste" => {
                let grid: Vec<Vec<String>> = match a.get("text") { Some(Value::String(s)) => table::csv::parse_clipboard(s), _ => de(a, "grid")? };
                changed(d.paste(t, &ids(a, "rows"), &ids(a, "fields"), &grid))
            }
            "fill" => changed(d.fill(t, &ids(a, "src"), &ids(a, "dst"), &ids(a, "fields"))),
            // the fill handle: the source rows carried on into dst (a series where a column has one; `copy`: repeated), `up` when dragged up
            "fillSeries" => {
                let mode = if a.get("copy").and_then(Value::as_bool).unwrap_or(false) { table::fill::Fill::Copy } else { table::fill::Fill::Series };
                changed(d.fill_series(t, &ids(a, "src"), &ids(a, "dst"), &ids(a, "fields"), a.get("up").and_then(Value::as_bool).unwrap_or(false), mode))
            }
            "importCsv" => {
                let mut tb = table::csv::import(&mut d.base, text(a, "name"), text(a, "text").trim_start_matches('\u{feff}'));
                tb.name = d.base.free_table_name(&tb.name, None);
                let (made, at) = (tb.id, d.base.tables.len());
                let ok = d.run(vec![table::BaseOp::InsertTable { at, table: Box::new(tb) }]);
                Ok(json!({ "changed": ok, "id": made }))
            }
            _ => Err(format!("{op}: no such edit")),
        }
    }
}

/// Options added in 修改字段 come with id 0: they get theirs here.
fn fresh_options(d: &mut Doc, o: &mut FieldOpts) {
    if !o.options.iter().any(|x| x.id == 0) { return }
    let mut idg = d.base.take_ids();
    for x in o.options.iter_mut().filter(|x| x.id == 0) { x.id = idg.fresh(); }
    d.base.ids = idg;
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
