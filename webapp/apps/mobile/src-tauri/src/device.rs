//! 打开手机上的文件夹 (#740): a folder elsewhere on the phone, picked with the system's folder
//! picker and edited where it is (Android's Storage Access Framework: another app's folder, a
//! Syncthing share, a USB drive). Its files stay there; Quiet never takes them in.
//!
//! The library (fdl_core's Store) works on real files, so each such folder has a working copy at
//! `<Documents>/.device/<hash of its address>/` (hidden: not a folder of its own in the list, nor in
//! the Files app; inside Documents: the pictures load as the others do), brought level with the
//! folder both ways by `sync`: on opening, on coming forward and when the views list the folders
//! (what other apps changed comes in), and `push` after every change made here (what Quiet wrote
//! goes out at once, without listing the folder). Each side's state at the last sync is kept beside
//! the copy (`<hash>.json`): a file changed on one side only is copied over, removed on one side
//! only is removed on the other; changed on both, the folder's version wins and Quiet's is kept
//! next to it as `<name> (冲突).<ext>` (inside `.quiet/`, the library's own data, the folder's wins).
//! The views see it as `/Device/<name>`, as the browser's folders on this computer.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

pub type R<T> = Result<T, String>;
fn err(e: impl std::fmt::Display) -> String { e.to_string() }

/// A file in the folder as the system reports it.
#[derive(Clone, Debug, Deserialize)]
pub struct Remote { pub path: String, pub size: u64, pub mtime: u64 }

/// The system's side of a picked folder (the Storage Access Framework on Android; a plain
/// directory in the tests). `uri` is the folder's address; paths are `/`-separated inside it.
pub trait Place: Send + Sync {
    fn list(&self, uri: &str) -> R<Vec<Remote>>;
    fn read(&self, uri: &str, path: &str) -> R<Option<Vec<u8>>>;
    /// Writes the file (its folders made as needed); its modification time after, in ms.
    fn write(&self, uri: &str, path: &str, bytes: &[u8]) -> R<u64>;
    fn remove(&self, uri: &str, path: &str) -> R<()>;
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Kept { pub uri: String, pub name: String }

/// Both sides of a file at the last sync: the folder's (size, mtime ms), the copy's (size, mtime ns).
#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq)]
struct Seen { r: (u64, u64), l: (u64, u128) }

/// FNV-1a: a name for the working copy that stays the same from one version of Quiet to the next.
fn hash(s: &str) -> String { format!("{:016x}", s.bytes().fold(0xcbf29ce484222325u64, |h, b| (h ^ b as u64).wrapping_mul(0x100000001b3))) }

pub fn copy_dir(docs: &Path, uri: &str) -> PathBuf { docs.join(".device").join(hash(uri)) }
fn seen_file(docs: &Path, uri: &str) -> PathBuf { docs.join(".device").join(format!("{}.json", hash(uri))) }

fn load(docs: &Path, uri: &str) -> BTreeMap<String, Seen> {
    std::fs::read(seen_file(docs, uri)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}
fn store(docs: &Path, uri: &str, s: &BTreeMap<String, Seen>) -> R<()> {
    let f = seen_file(docs, uri);
    let tmp = f.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec(s).map_err(err)?).map_err(err)?;
    std::fs::rename(tmp, f).map_err(err)
}

/// Every file of the working copy, `/`-separated, with (size, mtime ns).
fn local(dir: &Path) -> BTreeMap<String, (u64, u128)> {
    fn walk(d: &Path, pre: &str, out: &mut BTreeMap<String, (u64, u128)>) {
        let Ok(rd) = std::fs::read_dir(d) else { return };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            let p = if pre.is_empty() { name } else { format!("{pre}/{name}") };
            let Ok(m) = e.metadata() else { continue };
            if m.is_dir() { walk(&e.path(), &p, out) } else if m.is_file() { out.insert(p, (m.len(), stamp(&m))); }
        }
    }
    let mut out = BTreeMap::new();
    walk(dir, "", &mut out);
    out
}
fn stamp(m: &std::fs::Metadata) -> u128 { m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos()) }
fn local_of(dir: &Path, p: &str) -> Option<(u64, u128)> { std::fs::metadata(dir.join(p)).ok().filter(|m| m.is_file()).map(|m| (m.len(), stamp(&m))) }

fn put_local(dir: &Path, p: &str, bytes: &[u8]) -> R<(u64, u128)> {
    let f = dir.join(p);
    if let Some(d) = f.parent() { std::fs::create_dir_all(d).map_err(err)?; }
    let tmp = f.with_file_name(format!(".{}.device-tmp", f.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()));
    std::fs::write(&tmp, bytes).map_err(err)?;
    std::fs::rename(&tmp, &f).map_err(err)?;
    local_of(dir, p).ok_or_else(|| format!("{p}: not written"))
}
fn drop_local(dir: &Path, p: &str) {
    let _ = std::fs::remove_file(dir.join(p));
    // folders it leaves empty go too, up to the copy's top
    let mut at = dir.join(p);
    while at.pop() && at != dir { if std::fs::remove_dir(&at).is_err() { break } }
}

/// `a/b.xml` → `a/b (冲突).xml`, numbered when that is taken on either side.
fn conflict_name(p: &str, taken: impl Fn(&str) -> bool) -> String {
    let (dir, file) = p.rsplit_once('/').map_or(("", p), |(d, f)| (d, f));
    let (stem, ext) = file.rsplit_once('.').filter(|(s, _)| !s.is_empty()).map_or((file, ""), |(s, e)| (s, e));
    for n in 1.. {
        let name = if n == 1 { format!("{stem} (冲突)") } else { format!("{stem} (冲突 {n})") };
        let name = if ext.is_empty() { name } else { format!("{name}.{ext}") };
        let full = if dir.is_empty() { name } else { format!("{dir}/{name}") };
        if !taken(&full) { return full }
    }
    unreachable!()
}

/// What `sync` did, for the views: the working copy's files it changed.
#[derive(Debug, Default)]
pub struct Done { pub copied_in: Vec<String>, pub sent: Vec<String>, pub conflicts: Vec<String> }

/// The folder and its working copy level with each other, both ways (see the module's comment).
pub fn sync(place: &dyn Place, docs: &Path, k: &Kept) -> R<Done> {
    let dir = copy_dir(docs, &k.uri);
    std::fs::create_dir_all(&dir).map_err(err)?;
    let mut seen = load(docs, &k.uri);
    let remote: BTreeMap<String, (u64, u64)> = place.list(&k.uri)?.into_iter().map(|r| (r.path, (r.size, r.mtime))).collect();
    let here = local(&dir);
    let all: BTreeSet<String> = remote.keys().chain(here.keys()).chain(seen.keys()).cloned().collect();
    let mut done = Done::default();
    for p in all {
        if p.ends_with(".device-tmp") { continue }
        let s = seen.get(&p).copied();
        let (r, l) = (remote.get(&p).copied(), here.get(&p).copied());
        // changed since the last sync on each side (made or removed included)
        let rc = match (r, s) { (Some(v), Some(s)) => v != s.r, (None, None) => false, _ => true };
        let lc = match (l, s) { (Some(v), Some(s)) => v != s.l, (None, None) => false, _ => true };
        let copy_in = |seen: &mut BTreeMap<String, Seen>, done: &mut Done, rv: (u64, u64)| -> R<()> {
            let Some(bytes) = place.read(&k.uri, &p)? else { return Ok(()) };
            let lv = put_local(&dir, &p, &bytes)?;
            seen.insert(p.clone(), Seen { r: rv, l: lv });
            done.copied_in.push(p.clone());
            Ok(())
        };
        let send = |seen: &mut BTreeMap<String, Seen>, done: &mut Done, lv: (u64, u128)| -> R<()> {
            let bytes = std::fs::read(dir.join(&p)).map_err(err)?;
            let rt = place.write(&k.uri, &p, &bytes)?;
            seen.insert(p.clone(), Seen { r: (bytes.len() as u64, rt), l: lv });
            done.sent.push(p.clone());
            Ok(())
        };
        match (rc, lc, r, l) {
            (false, false, ..) => {}
            (true, false, Some(rv), _) | (true, true, Some(rv), None) => copy_in(&mut seen, &mut done, rv)?,
            (true, false, None, _) => { drop_local(&dir, &p); seen.remove(&p); done.copied_in.push(p.clone()); }
            (false, true, _, Some(lv)) | (true, true, None, Some(lv)) => send(&mut seen, &mut done, lv)?,
            (false, true, _, None) => { place.remove(&k.uri, &p)?; seen.remove(&p); done.sent.push(p.clone()); }
            (true, true, None, None) => { seen.remove(&p); }
            // changed on both sides
            (true, true, Some(rv), Some(lv)) => {
                let theirs = place.read(&k.uri, &p)?.unwrap_or_default();
                let ours = std::fs::read(dir.join(&p)).map_err(err)?;
                if theirs == ours { seen.insert(p.clone(), Seen { r: rv, l: lv }); continue }
                if !p.starts_with(".quiet/") {
                    let c = conflict_name(&p, |q| remote.contains_key(q) || dir.join(q).exists());
                    let rt = place.write(&k.uri, &c, &ours)?;
                    let cl = put_local(&dir, &c, &ours)?;
                    seen.insert(c.clone(), Seen { r: (ours.len() as u64, rt), l: cl });
                    done.conflicts.push(c);
                }
                copy_in(&mut seen, &mut done, rv)?;
            }
        }
    }
    store(docs, &k.uri, &seen)?;
    Ok(done)
}

/// What Quiet changed in the working copy since the last sync, sent to the folder (no listing of
/// the folder: right after each change made here).
pub fn push(place: &dyn Place, docs: &Path, k: &Kept) -> R<Vec<String>> {
    let dir = copy_dir(docs, &k.uri);
    let mut seen = load(docs, &k.uri);
    let here = local(&dir);
    let mut sent = vec![];
    for (p, lv) in &here {
        if p.ends_with(".device-tmp") || seen.get(p).is_some_and(|s| s.l == *lv) { continue }
        let bytes = std::fs::read(dir.join(p)).map_err(err)?;
        let rt = place.write(&k.uri, p, &bytes)?;
        seen.insert(p.clone(), Seen { r: (bytes.len() as u64, rt), l: *lv });
        sent.push(p.clone());
    }
    let gone: Vec<String> = seen.keys().filter(|p| !here.contains_key(*p)).cloned().collect();
    for p in gone { place.remove(&k.uri, &p)?; seen.remove(&p); sent.push(p); }
    if !sent.is_empty() { store(docs, &k.uri, &seen)?; }
    Ok(sent)
}

/// Forgets a folder: its working copy and what was seen of it go (the folder itself is untouched).
pub fn forget(docs: &Path, uri: &str) {
    let _ = std::fs::remove_dir_all(copy_dir(docs, uri));
    let _ = std::fs::remove_file(seen_file(docs, uri));
}

/// The folders opened in place on this phone, and the system's side of them (none but on Android).
pub struct Devices { docs: PathBuf, place: Option<Box<dyn Place>>, kept: std::sync::Mutex<Vec<Kept>> }

impl Devices {
    pub fn new(docs: PathBuf) -> Devices {
        #[cfg(target_os = "android")]
        return Devices { docs, place: Some(Box::new(android::Saf)), kept: std::sync::Mutex::new(android::kept()) };
        #[cfg(not(target_os = "android"))]
        Devices { docs, place: None, kept: Default::default() }
    }
    pub fn available(&self) -> bool { self.place.is_some() }
    fn kept(&self) -> Vec<Kept> { self.kept.lock().unwrap_or_else(|e| e.into_inner()).clone() }
    /// Name and working copy of each, for the library's list.
    pub fn dirs(&self) -> Vec<(String, PathBuf)> { self.kept().into_iter().map(|k| (k.name.clone(), copy_dir(&self.docs, &k.uri))).collect() }
    /// Every folder level with its copy (on opening and coming forward); errors are the folder's, kept for the log.
    pub fn sync_all(&self) -> Vec<String> {
        let Some(place) = &self.place else { return vec![] };
        let mut out = vec![];
        for k in self.kept() {
            match sync(place.as_ref(), &self.docs, &k) { Ok(d) => out.extend(d.copied_in), Err(e) => log::warn!("device folder {}: {e}", k.name) }
        }
        out
    }
    /// What Quiet changed in the copy at `dir`, sent to its folder.
    pub fn push_dir(&self, dir: &Path) {
        let Some(place) = &self.place else { return };
        if let Some(k) = self.kept().into_iter().find(|k| copy_dir(&self.docs, &k.uri) == dir)
            && let Err(e) = push(place.as_ref(), &self.docs, &k) { log::warn!("device folder {}: {e}", k.name) }
    }
    /// The system's folder picker; the folder kept and brought in. None: cancelled.
    pub fn add(&self) -> R<Option<Kept>> {
        #[cfg(target_os = "android")]
        {
            let Some(k) = android::pick()? else { return Ok(None) };
            sync(self.place.as_deref().ok_or("unavailable")?, &self.docs, &k)?;
            let mut kept = self.kept.lock().unwrap_or_else(|e| e.into_inner());
            if !kept.iter().any(|x| x.uri == k.uri) { kept.push(k.clone()) }
            return Ok(Some(k))
        }
        #[cfg(not(target_os = "android"))]
        Err("opening a folder in place is Android's (iOS: the Files app's folders come later)".into())
    }
    /// No longer opened here (its files stay where they are).
    pub fn forget_dir(&self, dir: &Path) {
        let mut kept = self.kept.lock().unwrap_or_else(|e| e.into_inner());
        let Some(i) = kept.iter().position(|k| copy_dir(&self.docs, &k.uri) == dir) else { return };
        let k = kept.remove(i);
        forget(&self.docs, &k.uri);
        #[cfg(target_os = "android")]
        android::forget(&k.uri);
    }
}

#[cfg(target_os = "android")]
pub mod android {
    //! The Storage Access Framework through MainActivity (DeviceFolders.kt).
    use super::{R, Remote};
    use jni::objects::{JByteArray, JObject, JValue};

    pub struct Saf;

    fn with<T>(f: impl FnOnce(&mut jni::JNIEnv, &JObject) -> jni::errors::Result<T>) -> R<T> { crate::platform::android::with_main_activity(f) }

    impl super::Place for Saf {
        fn list(&self, uri: &str) -> R<Vec<Remote>> {
            let text: String = with(|env, a| { let u = env.new_string(uri)?; let r = env.call_method(a, "listFolder", "(Ljava/lang/String;)Ljava/lang/String;", &[JValue::Object(&u)])?.l()?; Ok(env.get_string(&r.into())?.into()) })?;
            text.lines().filter(|l| !l.is_empty()).map(|l| serde_json::from_str(l).map_err(|e| e.to_string())).collect()
        }
        fn read(&self, uri: &str, path: &str) -> R<Option<Vec<u8>>> {
            with(|env, a| {
                let (u, p) = (env.new_string(uri)?, env.new_string(path)?);
                let r = env.call_method(a, "readInFolder", "(Ljava/lang/String;Ljava/lang/String;)[B", &[JValue::Object(&u), JValue::Object(&p)])?.l()?;
                if r.is_null() { return Ok(None) }
                Ok(Some(env.convert_byte_array(JByteArray::from(r))?))
            })
        }
        fn write(&self, uri: &str, path: &str, bytes: &[u8]) -> R<u64> {
            with(|env, a| {
                let (u, p) = (env.new_string(uri)?, env.new_string(path)?);
                let b: JObject = env.byte_array_from_slice(bytes)?.into();
                Ok(env.call_method(a, "writeInFolder", "(Ljava/lang/String;Ljava/lang/String;[B)J", &[JValue::Object(&u), JValue::Object(&p), JValue::Object(&b)])?.j()? as u64)
            })
        }
        fn remove(&self, uri: &str, path: &str) -> R<()> {
            with(|env, a| { let (u, p) = (env.new_string(uri)?, env.new_string(path)?); env.call_method(a, "removeInFolder", "(Ljava/lang/String;Ljava/lang/String;)V", &[JValue::Object(&u), JValue::Object(&p)])?; Ok(()) })
        }
    }

    /// The folders kept (with their permission still held).
    pub fn kept() -> Vec<super::Kept> {
        with(|env, a| { let r = env.call_method(a, "keptFolders", "()Ljava/lang/String;", &[])?.l()?; Ok(String::from(env.get_string(&r.into())?)) })
            .ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
    }
    pub fn forget(uri: &str) { let _ = with(|env, a| { let u = env.new_string(uri)?; env.call_method(a, "forgetFolder", "(Ljava/lang/String;)V", &[JValue::Object(&u)])?; Ok(()) }); }

    /// The system's folder picker; waits for the answer (None: cancelled).
    pub fn pick() -> R<Option<super::Kept>> {
        crate::platform::android::on_activity(|env, a| { env.call_method(a, "pickFolder", "()V", &[])?; Ok(()) })?;
        let started = std::time::Instant::now();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(300));
            let got: String = with(|env, a| { let r = env.call_method(a, "pickedFolder", "()Ljava/lang/String;", &[])?.l()?; Ok(env.get_string(&r.into())?.into()) })?;
            match got.as_str() {
                "" if started.elapsed().as_secs() < 1800 => continue,
                "" | "cancel" => return Ok(None),
                j => return serde_json::from_str(j).map(Some).map_err(|e| e.to_string()),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A folder elsewhere, as a plain directory (what the SAF gives, by path).
    struct Dir(PathBuf);
    impl Place for Dir {
        fn list(&self, _: &str) -> R<Vec<Remote>> {
            Ok(local(&self.0).into_iter().map(|(p, (size, t))| Remote { path: p, size, mtime: (t / 1_000_000) as u64 }).collect())
        }
        fn read(&self, _: &str, p: &str) -> R<Option<Vec<u8>>> { Ok(std::fs::read(self.0.join(p)).ok()) }
        fn write(&self, _: &str, p: &str, b: &[u8]) -> R<u64> {
            let f = self.0.join(p); std::fs::create_dir_all(f.parent().unwrap()).unwrap(); std::fs::write(&f, b).unwrap();
            Ok((local_of(&self.0, p).unwrap().1 / 1_000_000) as u64)
        }
        fn remove(&self, _: &str, p: &str) -> R<()> { drop_local(&self.0, p); Ok(()) }
    }
    fn tick() { std::thread::sleep(std::time::Duration::from_millis(15)) }

    #[test]
    fn a_folder_and_its_copy_kept_level() {
        let t = std::env::temp_dir().join(format!("quiet-device-{}", uuid::Uuid::new_v4()));
        let (there, docs) = (t.join("there"), t.join("Documents"));
        std::fs::create_dir_all(there.join("sub")).unwrap();
        std::fs::write(there.join("a.md"), "one").unwrap();
        std::fs::write(there.join("sub/b.md"), "two").unwrap();
        let place = Dir(there.clone());
        let k = Kept { uri: "content://x/tree/1".into(), name: "Notes".into() };
        let here = copy_dir(&docs, &k.uri);

        // opened: everything comes in
        let d = sync(&place, &docs, &k).unwrap();
        assert_eq!(d.copied_in.len(), 2);
        assert_eq!(std::fs::read_to_string(here.join("sub/b.md")).unwrap(), "two");
        assert!(sync(&place, &docs, &k).unwrap().copied_in.is_empty(), "nothing changed: nothing copied");

        // Quiet writes and adds: pushed out
        tick(); std::fs::write(here.join("a.md"), "one, edited here").unwrap();
        std::fs::write(here.join("c.md"), "new here").unwrap();
        let sent = push(&place, &docs, &k).unwrap();
        assert_eq!(sent.len(), 2);
        assert_eq!(std::fs::read_to_string(there.join("a.md")).unwrap(), "one, edited here");
        assert_eq!(std::fs::read_to_string(there.join("c.md")).unwrap(), "new here");
        assert!(push(&place, &docs, &k).unwrap().is_empty());

        // another app edits and removes: comes in
        tick(); std::fs::write(there.join("sub/b.md"), "two, edited there").unwrap();
        std::fs::remove_file(there.join("c.md")).unwrap();
        sync(&place, &docs, &k).unwrap();
        assert_eq!(std::fs::read_to_string(here.join("sub/b.md")).unwrap(), "two, edited there");
        assert!(!here.join("c.md").exists());

        // Quiet removes: removed there (its emptied folder too)
        std::fs::remove_file(here.join("sub/b.md")).unwrap();
        push(&place, &docs, &k).unwrap();
        assert!(!there.join("sub").exists());

        // both edit the same file: theirs at its name, ours beside it, on both sides
        tick(); std::fs::write(there.join("a.md"), "theirs").unwrap();
        std::fs::write(here.join("a.md"), "ours").unwrap();
        let d = sync(&place, &docs, &k).unwrap();
        assert_eq!(d.conflicts, vec!["a (冲突).md".to_string()]);
        assert_eq!(std::fs::read_to_string(here.join("a.md")).unwrap(), "theirs");
        assert_eq!(std::fs::read_to_string(there.join("a (冲突).md")).unwrap(), "ours");
        assert_eq!(std::fs::read_to_string(here.join("a (冲突).md")).unwrap(), "ours");
        assert!(sync(&place, &docs, &k).unwrap().copied_in.is_empty() && push(&place, &docs, &k).unwrap().is_empty(), "level again");

        forget(&docs, &k.uri);
        assert!(!here.exists() && there.join("a.md").exists(), "forgetting keeps the folder's files");
        let _ = std::fs::remove_dir_all(t);
    }
}
