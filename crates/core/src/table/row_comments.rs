//! 评论 on a 数据库's records: threads kept in the file itself (`_comments`), so a database embedded in
//! several documents has one set of them. A thread is on a record, or on one of its cells (`field`);
//! a cell's whose field is gone counts as the record's (its quote still names the field). A record
//! deleted keeps its threads (`quiet comments` shows them as 原文已删除); undone, they come back with
//! it, as it keeps its id. A copied record has a new id: its threads don't follow, as in 飞书.
//!
//! Old versions keep `_comments` untouched: they read only their own four `_` tables and write
//! only those and the data (`sqlite::save`), so no FORMAT bump.
use crate::comments;
use crate::model::Thread;
use crate::table_model::{Base, FieldId, FieldType, RecId, Table, TableId};

/// One thread and where it is.
#[derive(Clone, Debug, PartialEq)]
pub struct RowThread {
    pub table: TableId,
    pub rec: RecId,
    /// A cell's thread: its field. None: the whole record's.
    pub field: Option<FieldId>,
    /// Order among the record's threads (as they were started).
    pub position: i64,
    pub thread: Thread,
}

impl RowThread {
    /// A new thread on record `rec` (or its cell in `field`): `quote` the record's title, or
    /// 「title · field」 for a cell.
    pub fn start(table: TableId, rec: RecId, field: Option<FieldId>, quote: String, author: &str, text: crate::model::RichText, position: i64) -> RowThread {
        RowThread { table, rec, field, position, thread: Thread::new(quote, true, author, text) }
    }
    /// Its field when the table still has it; a gone field's thread is the record's.
    pub fn field_in(&self, t: &Table) -> Option<FieldId> { self.field.filter(|f| t.fields.iter().any(|x| x.id == *f)) }
}

/// The quote a new thread on `rec` takes: its title (the primary field as shown, `#n` when empty),
/// and the field's name for a cell.
pub fn quote(base: &Base, t: &Table, rec: RecId, field: Option<FieldId>) -> String {
    let n = t.records.iter().position(|r| r.id == rec).map_or(0, |i| i + 1);
    let title = t.records.iter().find(|r| r.id == rec)
        .and_then(|r| t.primary().filter(|p| p.ty != FieldType::Note).map(|p| crate::table_model::field::display_in(base, p, r.get(p.id)).replace('\n', " ")))
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("#{n}"));
    match field.and_then(|f| t.fields.iter().find(|x| x.id == f)) {
        Some(f) => format!("{title} · {}", f.name),
        None => title,
    }
}

/// The threads on record `rec` of table `t` (its cells' too), in order; unsolved ones first when
/// `open_first`.
pub fn of_record(all: &[RowThread], t: TableId, rec: RecId) -> Vec<&RowThread> {
    let mut v: Vec<&RowThread> = all.iter().filter(|c| c.table == t && c.rec == rec).collect();
    v.sort_by_key(|c| c.position);
    v
}

/// Open (unsolved) threads per record of table `t`, for the row's mark.
pub fn open_counts(all: &[RowThread], t: TableId) -> std::collections::HashMap<RecId, usize> {
    let mut m = std::collections::HashMap::new();
    for c in all.iter().filter(|c| c.table == t && c.thread.solved.is_none()) { *m.entry(c.rec).or_insert(0) += 1; }
    m
}

/// The next position for a thread on a record.
pub fn next_position(all: &[RowThread]) -> i64 { all.iter().map(|c| c.position).max().map_or(0, |p| p + 1) }

/// Two devices' `_comments` and the one they both had: thread by thread (`comments::merge3`); a
/// thread's place (table, record, cell) is ours, else theirs (it never moves).
pub fn merge3(base: &[RowThread], ours: &[RowThread], theirs: &[RowThread]) -> Vec<RowThread> {
    let threads = |v: &[RowThread]| v.iter().map(|c| c.thread.clone()).collect::<Vec<_>>();
    let merged = comments::merge3(&threads(base), &threads(ours), &threads(theirs));
    merged.into_iter().filter_map(|thread| {
        let at = ours.iter().chain(theirs).chain(base).find(|c| c.thread.id == thread.id)?;
        Some(RowThread { thread, ..at.clone() })
    }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::RichText;

    fn rt(id: &str, rec: RecId, text: &str) -> RowThread {
        let mut r = RowThread::start(1, rec, None, "q".into(), "韩梅梅", RichText::plain(text), 0);
        r.thread.id = id.into();
        r
    }

    #[test]
    fn merging_keeps_both_sides_threads_and_their_records() {
        let base = vec![rt("c1", 10, "a")];
        let mut ours = base.clone();
        ours.push(rt("c2", 11, "ours"));
        let mut theirs = base.clone();
        theirs.push(rt("c3", 12, "theirs"));
        let m = merge3(&base, &ours, &theirs);
        let mut got: Vec<(String, RecId)> = m.iter().map(|c| (c.thread.id.clone(), c.rec)).collect();
        got.sort();
        assert_eq!(got, [("c1".into(), 10), ("c2".into(), 11), ("c3".into(), 12)]);
    }

    #[test]
    fn counts_only_open_threads_per_record() {
        let mut a = rt("c1", 10, "a");
        let b = rt("c2", 10, "b");
        let c = rt("c3", 11, "c");
        a.thread.solve(Some("李雷"));
        let n = open_counts(&[a, b, c], 1);
        assert_eq!(n.get(&10), Some(&1));
        assert_eq!(n.get(&11), Some(&1));
    }
}
