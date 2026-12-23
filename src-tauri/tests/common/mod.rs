//! Shared helpers for integration tests.
//!
//! Scratch space lives under the package's `target/scratch`. The OS temp
//! directory is not writable for these tests on every machine, so nothing here
//! uses `std::env::temp_dir()` or the `tempfile` crate.
#![allow(dead_code)]

use std::path::{Path, PathBuf};

/// A fresh, unique directory under `target/scratch`, created on disk and kept.
pub fn scratch_dir(label: &str) -> PathBuf {
    let dir = std::env::current_dir()
        .expect("current dir")
        .join("target")
        .join("scratch")
        .join(format!("{label}-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir)
        .unwrap_or_else(|e| panic!("failed to create scratch dir {dir:?}: {e}"));
    dunce::canonicalize(&dir).unwrap_or(dir)
}

/// Stand-in for `tempfile::TempDir`: a scratch directory removed on drop.
pub struct TempDir(PathBuf);

impl TempDir {
    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// Same call shape as `tempfile::tempdir()`.
pub fn tempdir() -> std::io::Result<TempDir> {
    Ok(TempDir(scratch_dir("tempdir")))
}
