//! Local picture search's index (docs/design/image-search.md §4): for one top-level folder, each
//! picture's vector (from the model in `quiet_vision`, which this module never calls: it is handed
//! the vectors) and the text read from it, by the SHA-256 of its content, and where in the folder
//! each picture is. Kept on this computer only, in the application data folder, never synced and
//! never in the folder itself: another device works out its own. Changing the model throws it away.
//!
//! A search is a dot product against every vector (they are kept in memory: 10,000 pictures are 30 MB
//! and 2 ms), and a plain substring match on the text read from them.

use rusqlite::{Connection, OptionalExtension, params};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

/// Below this cosine a picture is not shown as an answer. Measured on the test pictures of
/// docs/design/image-search.md §12 with SigLIP 2 B/16: the right picture scores 0.10–0.15, the best of
/// the unrelated ones for queries with no answer ("a submarine", "火锅", "a laptop on a desk") 0.064–0.082.
pub const MIN_SCORE: f32 = 0.085;

/// With pictures found by their text, the score another needs to be shown beside them (the right
/// pictures of §12 score 0.11–0.15).
pub const STRONG_SCORE: f32 = 0.11;

/// Where the index of the top-level folder `key` made with `model` is kept.
pub fn index_path(key: &str, model: &str) -> PathBuf {
    crate::store::local_data_dir().join("vision").join(format!("{key}-{model}.sqlite"))
}

/// Where the model `model` is kept once downloaded (the application's, the CLI's alike).
pub fn model_dir(model: &str) -> PathBuf { crate::store::local_data_dir().join("models").join(model) }

/// The folder holding the whole model, if it is here: downloaded and checked (a `.ok` file says so),
/// or `QUIET_MD_MODEL_DIR` (a model unpacked by hand, for testing).
pub fn model_ready(model: &str) -> Option<PathBuf> {
    if let Some(d) = std::env::var_os("QUIET_MD_MODEL_DIR").filter(|d| !d.is_empty()) { return Some(PathBuf::from(d)) }
    let d = model_dir(model);
    d.join(".ok").is_file().then_some(d)
}

/// A picture in the folder: where it is (from the folder, with `/`), its size and when it last changed.
#[derive(Clone, Debug, PartialEq)]
pub struct Picture { pub rel: String, pub path: PathBuf, pub bytes: u64, pub modified: u64 }

/// Every picture in the folder at `root`: the documents' pictures and attachments (its asset folder,
/// hidden or not) and pictures kept among the documents; not the 回收站, the history or other hidden folders.
pub fn pictures(root: &Path) -> Vec<Picture> {
    let mut out = vec![];
    walk(root, "", &mut out);
    out.sort_by(|a, b| a.rel.cmp(&b.rel));
    out
}

fn walk(dir: &Path, rel: &str, out: &mut Vec<Picture>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let Some(name) = e.file_name().to_str().map(str::to_string) else { continue };
        let Ok(t) = e.file_type() else { continue };
        let r = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        if t.is_dir() {
            if name.starts_with('.') && name != crate::store::ASSETS { continue }
            walk(&e.path(), &r, out);
        } else if t.is_file() && !name.starts_with('.') && crate::shown::is_picture(&name) {
            let Ok(m) = e.metadata() else { continue };
            let modified = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
            out.push(Picture { rel: r, path: e.path(), bytes: m.len(), modified });
        }
    }
}

/// A picture to work out: its content's hash and one place it is.
#[derive(Clone, Debug, PartialEq)]
pub struct Todo { pub hash: String, pub path: PathBuf }

/// An answer: the places of one picture, the best first, and how well it answers.
#[derive(Clone, Debug, PartialEq)]
pub struct Hit { pub rels: Vec<String>, pub score: f32, pub by_text: bool }

pub struct Index {
    db: Connection,
    /// Every picture's vector, as stored: loaded once, kept up to date by `put`.
    vecs: Vec<(String, Vec<f32>)>,
    dim: usize,
}

impl Index {
    /// The index at `path` for vectors of `model` and `dim`, made if missing, emptied if another model made it.
    pub fn open(path: &Path, model: &str, dim: usize) -> rusqlite::Result<Index> {
        if let Some(dir) = path.parent() { let _ = std::fs::create_dir_all(dir); }
        let db = Connection::open(path)?;
        db.execute_batch("PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS images (hash TEXT PRIMARY KEY, vec BLOB, text TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS places (rel TEXT PRIMARY KEY, hash TEXT NOT NULL, bytes INTEGER NOT NULL, modified INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS places_hash ON places(hash);")?;
        let made: Option<String> = db.query_row("SELECT v FROM meta WHERE k = 'model'", [], |r| r.get(0)).optional()?;
        if made.as_deref() != Some(model) {
            db.execute_batch("DELETE FROM images; DELETE FROM places;")?;
            db.execute("INSERT OR REPLACE INTO meta (k, v) VALUES ('model', ?1)", [model])?;
        }
        let mut ix = Index { db, vecs: vec![], dim };
        ix.load()?;
        Ok(ix)
    }

    fn load(&mut self) -> rusqlite::Result<()> {
        let mut st = self.db.prepare("SELECT hash, vec FROM images WHERE vec IS NOT NULL")?;
        let dim = self.dim;
        self.vecs = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Vec<u8>>(1)?)))?.flatten()
            .filter(|(_, b)| b.len() == dim * 4)
            .map(|(h, b)| (h, b.chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect()))
            .collect();
        Ok(())
    }

    /// Brings the places up to date with `found` (`pictures`), hashing what is new or changed, and gives
    /// the pictures not yet worked out, one place each. `hash` reads a file's hash (`sha256_file`).
    pub fn refresh(&mut self, found: &[Picture], hash: &mut dyn FnMut(&Path) -> Option<String>) -> rusqlite::Result<Vec<Todo>> {
        let known: HashMap<String, (String, u64, u64)> = {
            let mut st = self.db.prepare("SELECT rel, hash, bytes, modified FROM places")?;
            st.query_map([], |r| Ok((r.get::<_, String>(0)?, (r.get::<_, String>(1)?, r.get::<_, i64>(2)? as u64, r.get::<_, i64>(3)? as u64))))?.flatten().collect()
        };
        let tx = self.db.transaction()?;
        let mut seen = std::collections::HashSet::new();
        for p in found {
            seen.insert(p.rel.as_str());
            if known.get(&p.rel).is_some_and(|(_, b, m)| *b == p.bytes && *m == p.modified) { continue }
            let Some(h) = hash(&p.path) else { continue };
            tx.execute("INSERT OR REPLACE INTO places (rel, hash, bytes, modified) VALUES (?1, ?2, ?3, ?4)", params![p.rel, h, p.bytes as i64, p.modified as i64])?;
        }
        for rel in known.keys().filter(|r| !seen.contains(r.as_str())) { tx.execute("DELETE FROM places WHERE rel = ?1", [rel])?; }
        // a picture no place holds any more goes too
        tx.execute("DELETE FROM images WHERE hash NOT IN (SELECT hash FROM places)", [])?;
        tx.commit()?;
        self.load()?;
        let mut st = self.db.prepare("SELECT hash, MIN(rel) FROM places WHERE hash NOT IN (SELECT hash FROM images) GROUP BY hash ORDER BY MIN(rel)")?;
        let at: HashMap<&str, &Path> = found.iter().map(|p| (p.rel.as_str(), p.path.as_path())).collect();
        let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?.flatten()
            .filter_map(|(hash, rel)| Some(Todo { path: at.get(rel.as_str())?.to_path_buf(), hash })).collect();
        Ok(rows)
    }

    /// What the model made of picture `hash`: its vector (none when it couldn't be read: it isn't tried
    /// again until it changes) and the text read from it.
    pub fn put(&mut self, hash: &str, vec: Option<&[f32]>, text: &str) -> rusqlite::Result<()> {
        let blob: Option<Vec<u8>> = vec.filter(|v| v.len() == self.dim).map(|v| v.iter().flat_map(|x| x.to_le_bytes()).collect());
        let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs()) as i64;
        self.db.execute("INSERT OR REPLACE INTO images (hash, vec, text, at) VALUES (?1, ?2, ?3, ?4)", params![hash, blob, text, at])?;
        self.vecs.retain(|(h, _)| h != hash);
        if let Some(v) = vec.filter(|v| v.len() == self.dim) { self.vecs.push((hash.to_string(), v.to_vec())) }
        Ok(())
    }

    /// How many pictures are worked out, of how many.
    pub fn counts(&self) -> (usize, usize) {
        let n = |sql: &str| self.db.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap_or(0) as usize;
        (n("SELECT COUNT(*) FROM images WHERE hash IN (SELECT hash FROM places)"), n("SELECT COUNT(DISTINCT hash) FROM places"))
    }

    /// The pictures answering a query, the best first, at most `limit`: those whose text holds every
    /// word of `words` (case aside), then those whose vector is nearest `query` (the query's, from the
    /// same model) and at least `MIN_SCORE`.
    pub fn search(&self, query: Option<&[f32]>, words: &str, limit: usize) -> Vec<Hit> {
        let mut score: HashMap<&str, (f32, bool)> = HashMap::new();
        if let Some(q) = query.filter(|q| q.len() == self.dim) {
            for (h, v) in &self.vecs {
                let s: f32 = q.iter().zip(v).map(|(a, b)| a * b).sum();
                if s >= MIN_SCORE { score.insert(h, (s, false)); }
            }
        }
        let terms: Vec<String> = words.split_whitespace().map(str::to_lowercase).collect();
        let mut texts = vec![];
        if !terms.is_empty() && let Ok(mut st) = self.db.prepare("SELECT hash, text FROM images WHERE text != ''") {
            texts = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))).map(|r| r.flatten().collect()).unwrap_or_default();
        }
        for (h, t) in &texts {
            let lower = t.to_lowercase();
            if terms.iter().all(|w| lower.contains(w.as_str())) {
                let e = score.entry(h.as_str()).or_insert((0., true));
                e.0 += 1.;
                e.1 = true;
            }
        }
        // when the words are in some pictures, others need to look very like them to be shown too
        let any_text = score.values().any(|(_, t)| *t);
        let mut best: Vec<(&str, f32, bool)> = score.into_iter().filter(|(_, (s, t))| *t || !any_text || *s >= STRONG_SCORE).map(|(h, (s, t))| (h, s, t)).collect();
        best.sort_by(|a, b| b.1.total_cmp(&a.1).then_with(|| a.0.cmp(b.0)));
        best.truncate(limit);
        let Ok(mut st) = self.db.prepare("SELECT rel FROM places WHERE hash = ?1 ORDER BY rel") else { return vec![] };
        best.into_iter().filter_map(|(h, s, t)| {
            let rels: Vec<String> = st.query_map([h], |r| r.get(0)).ok()?.flatten().collect();
            (!rels.is_empty()).then(|| Hit { rels, score: s, by_text: t })
        }).collect()
    }
}

/// A file's SHA-256, in hex.
pub fn sha256_file(path: &Path) -> Option<String> {
    use sha2::Digest as _;
    let mut f = std::fs::File::open(path).ok()?;
    let mut h = sha2::Sha256::new();
    std::io::copy(&mut f, &mut h).ok()?;
    Some(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unit(v: &[f32]) -> Vec<f32> { let n = v.iter().map(|x| x * x).sum::<f32>().sqrt(); v.iter().map(|x| x / n).collect() }

    #[test]
    fn pictures_are_found_by_vector_and_by_text_and_follow_the_folder() {
        let d = crate::vfs::TestDir::new("fdl-test-vision");
        let r = d.path();
        std::fs::create_dir_all(r.join(".assets/files/abc")).unwrap();
        std::fs::create_dir_all(r.join(".quiet/trash")).unwrap();
        std::fs::create_dir_all(r.join("相册")).unwrap();
        std::fs::write(r.join(".assets/rose.png"), b"rose").unwrap();
        std::fs::write(r.join(".assets/files/abc/scan.jpg"), b"scan").unwrap();
        std::fs::write(r.join("相册/rose copy.png"), b"rose").unwrap();
        std::fs::write(r.join(".quiet/trash/old.png"), b"old").unwrap();
        std::fs::write(r.join("notes.md"), b"# notes").unwrap();
        let found = pictures(r);
        assert_eq!(found.iter().map(|p| p.rel.as_str()).collect::<Vec<_>>(), [".assets/files/abc/scan.jpg", ".assets/rose.png", "相册/rose copy.png"]);

        let at = r.join("index.sqlite");
        let mut ix = Index::open(&at, "m1", 3).unwrap();
        let mut hashed = 0;
        let todo = ix.refresh(&found, &mut |p| { hashed += 1; sha256_file(p) }).unwrap();
        // the two roses are one picture
        assert_eq!((todo.len(), hashed), (2, 3));
        let rose = sha256_file(&r.join(".assets/rose.png")).unwrap();
        let scan = sha256_file(&r.join(".assets/files/abc/scan.jpg")).unwrap();
        ix.put(&rose, Some(&unit(&[1., 0.2, 0.])), "").unwrap();
        ix.put(&scan, Some(&unit(&[0., 1., 0.])), "Invoice 2026\n发票 No. 42").unwrap();
        assert_eq!(ix.counts(), (2, 2));

        let hits = ix.search(Some(&unit(&[1., 0., 0.])), "", 10);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].rels, [".assets/rose.png", "相册/rose copy.png"]);
        // the text read from it, any case, every word; found by text first
        let hits = ix.search(Some(&unit(&[1., 0., 0.])), "invoice 发票", 10);
        assert_eq!(hits.iter().map(|h| (h.rels[0].as_str(), h.by_text)).collect::<Vec<_>>(), [(".assets/files/abc/scan.jpg", true), (".assets/rose.png", false)]);
        assert!(ix.search(None, "invoice 2027", 10).is_empty());

        // nothing changed: nothing hashed again, nothing to do; kept when opened again
        drop(ix);
        let mut ix = Index::open(&at, "m1", 3).unwrap();
        let mut hashed = 0;
        assert!(ix.refresh(&found, &mut |p| { hashed += 1; sha256_file(p) }).unwrap().is_empty());
        assert_eq!(hashed, 0);
        assert_eq!(ix.search(Some(&unit(&[1., 0., 0.])), "", 10).len(), 1);

        // one copy gone: the other still answers; both gone: the picture goes
        std::fs::remove_file(r.join("相册/rose copy.png")).unwrap();
        ix.refresh(&pictures(r), &mut |p| sha256_file(p)).unwrap();
        assert_eq!(ix.search(Some(&unit(&[1., 0., 0.])), "", 10)[0].rels, [".assets/rose.png"]);
        std::fs::remove_file(r.join(".assets/rose.png")).unwrap();
        ix.refresh(&pictures(r), &mut |p| sha256_file(p)).unwrap();
        assert!(ix.search(Some(&unit(&[1., 0., 0.])), "", 10).is_empty());
        assert_eq!(ix.counts(), (1, 1));

        // a changed picture is worked out again
        std::fs::write(r.join(".assets/files/abc/scan.jpg"), b"another scan").unwrap();
        let mut later = pictures(r);
        later[0].modified += 1;
        assert_eq!(ix.refresh(&later, &mut |p| sha256_file(p)).unwrap().len(), 1);

        // another model: everything again
        drop(ix);
        let mut ix = Index::open(&at, "m2", 3).unwrap();
        assert_eq!(ix.refresh(&pictures(r), &mut |p| sha256_file(p)).unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(&d);
    }
}
