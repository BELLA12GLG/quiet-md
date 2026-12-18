//! Sync and history: cloud and GitHub sync (`remote`), a library's history and its undo, git export
//! and push, a file's diff between versions, mirrors, and the running app (`control`, desktop only).

pub use crate::{file_diff, merge_file, objects, remote};
#[cfg(not(target_family = "wasm"))]
pub use crate::{git_export, git_push, history_ops, mirror};
#[cfg(any(target_os = "macos", target_os = "linux", windows))]
pub use crate::control;
pub use crate::merge;

use crate::remote::cloud::conflict::{self, Conflict, Pending, Pick};
use std::path::{Path, PathBuf};

/// 待确认的改动 of a top-level folder at `root` (`key` its cloud library's id): the conflict records sync
/// left in this process's app data, each on its file as it is now.
pub fn conflicts(key: &str, root: &Path) -> Vec<Pending> { conflict::pending(&crate::store::local_data_dir(), key, root) }

/// A document's conflict records (`path` in the folder), each with what it kept and the other side's
/// blocks: the bars over it.
pub fn conflicts_of(key: &str, path: &str) -> Vec<(PathBuf, Conflict)> { conflict::load(&crate::store::local_data_dir(), key, path) }

/// A pick on record `record` of the folder at `root` (mine, theirs, both): applied to the file, the record gone.
pub fn settle(root: &Path, record: &Path, pick: Pick) -> crate::remote::Result<()> { conflict::settle(root, record, pick) }
