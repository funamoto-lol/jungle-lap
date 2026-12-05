//! Where the app keeps its data, and carrying data over from where earlier
//! versions kept it, so the user's routes, references, trials and recordings
//! stay.
//!
//! Up to 0.2.0 the data folder was named after the app's identifier:
//! `dev.kumewata.jungleclear` as Jungle Clear, then `dev.kumewata.junglelap`.
//! From 0.3.0 it is named after the app, so a new identifier does not move it.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// Name of the data folder under the OS data directory (`%APPDATA%` on
/// Windows, `~/Library/Application Support` on macOS).
pub const DATA_DIR_NAME: &str = "Jungle Lap";

/// Data folders of earlier versions, newest first: the first one with a
/// store is carried over.
pub const OLD_DATA_DIR_NAMES: [&str; 2] = ["dev.kumewata.junglelap", "dev.kumewata.jungleclear"];

/// Recordings folder name under the video directory before the rename.
pub const OLD_RECORDINGS_DIR_NAME: &str = "Jungle Clear";

const STORE_FILE: &str = "store.json";

/// Where the store is copied to before it is renamed into place, as
/// `Store::save` writes it.
const STORE_TMP: &str = "store.json.tmp";

/// WebView data some platforms keep in the data folder: the browser's own,
/// tied to the identifier, and not the app's to copy.
const WEBVIEW_DIR: &str = "EBWebView";

/// What happened to the data of an earlier version on this start.
#[derive(Debug)]
pub enum CarryOver {
    /// Nothing to carry over: the folder has a store, or no old one has.
    Nothing,
    /// Copied from this old folder.
    Copied(PathBuf),
    /// Copying from this old folder failed. The old folder is used as it is
    /// for this run, so nothing is lost and the next start tries again.
    Failed(PathBuf, io::Error),
}

/// The folder to keep the data in for this run, under `base` (the OS data
/// directory): `DATA_DIR_NAME`, after copying into it the newest old folder
/// that has a store when it has none. When that copy fails, the old folder
/// itself: a store first saved in the new folder would stop every later try.
pub fn data_dir(base: &Path) -> (PathBuf, CarryOver) {
    let new = base.join(DATA_DIR_NAME);
    if new.join(STORE_FILE).exists() {
        return (new, CarryOver::Nothing);
    }
    let Some(old) = OLD_DATA_DIR_NAMES
        .iter()
        .map(|name| base.join(name))
        .find(|old| old.join(STORE_FILE).is_file())
    else {
        return (new, CarryOver::Nothing);
    };
    match copy_app_data(&old, &new) {
        Ok(true) => (new, CarryOver::Copied(old)),
        Ok(false) => (new, CarryOver::Nothing),
        Err(err) => (old.clone(), CarryOver::Failed(old, err)),
    }
}

/// Copies everything in `old` to `new`, folders too, when `new` has no store
/// and `old` has one. `old` is left as it was. The store is copied last,
/// through a temporary file renamed into place, so a store in `new` is
/// always whole and a copy cut short is retried on the next start. Returns
/// whether it copied.
pub fn copy_app_data(old: &Path, new: &Path) -> io::Result<bool> {
    if new.join(STORE_FILE).exists() || !old.join(STORE_FILE).is_file() {
        return Ok(false);
    }
    fs::create_dir_all(new)?;
    for entry in fs::read_dir(old)? {
        let entry = entry?;
        let name = entry.file_name();
        if name == STORE_FILE || name == STORE_TMP || name == WEBVIEW_DIR {
            continue;
        }
        copy_entry(&entry.path(), &new.join(name))?;
    }
    let tmp = new.join(STORE_TMP);
    fs::copy(old.join(STORE_FILE), &tmp)?;
    fs::rename(&tmp, new.join(STORE_FILE))?;
    Ok(true)
}

fn copy_entry(from: &Path, to: &Path) -> io::Result<()> {
    let kind = fs::symlink_metadata(from)?.file_type();
    if kind.is_dir() {
        fs::create_dir_all(to)?;
        for entry in fs::read_dir(from)? {
            let entry = entry?;
            copy_entry(&entry.path(), &to.join(entry.file_name()))?;
        }
    } else if kind.is_file() {
        fs::copy(from, to)?;
    }
    Ok(())
}

/// The recordings folder under `videos`: `new_name`, after moving the old
/// folder there when only the old one exists. If the move fails the old
/// folder is used as it is, so its recordings stay readable. Recording ids
/// are folder names relative to this folder, so trials still find them.
pub fn recordings_root(videos: &Path, new_name: &str) -> PathBuf {
    let new = videos.join(new_name);
    let old = videos.join(OLD_RECORDINGS_DIR_NAME);
    if new.exists() || !old.is_dir() {
        return new;
    }
    match fs::rename(&old, &new) {
        Ok(()) => new,
        Err(err) => {
            eprintln!(
                "could not move recordings from {} to {} ({err}); reading the old folder",
                old.display(),
                new.display()
            );
            old
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("jungle-lap-migrate-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn copies_every_file_and_folder_and_keeps_the_old_ones() {
        let root = dir("copy");
        let old = root.join("old");
        let new = root.join("new");
        fs::create_dir_all(old.join("EBWebView")).unwrap();
        fs::create_dir_all(old.join("diagnostics")).unwrap();
        fs::write(old.join("store.json"), r#"{"trials":[]}"#).unwrap();
        fs::write(old.join("reviews.json"), "[1]").unwrap();
        fs::write(old.join(".window-state.json"), "{}").unwrap();
        fs::write(old.join("diagnostics/2026-12-05.jsonl"), "{}\n").unwrap();

        assert!(copy_app_data(&old, &new).unwrap());

        assert_eq!(
            fs::read_to_string(new.join("store.json")).unwrap(),
            r#"{"trials":[]}"#
        );
        assert_eq!(fs::read_to_string(new.join("reviews.json")).unwrap(), "[1]");
        assert_eq!(
            fs::read_to_string(new.join(".window-state.json")).unwrap(),
            "{}"
        );
        assert_eq!(
            fs::read_to_string(new.join("diagnostics/2026-12-05.jsonl")).unwrap(),
            "{}\n"
        );
        assert!(!new.join("EBWebView").exists());
        assert!(old.join("store.json").exists());
        assert!(old.join("reviews.json").exists());
        assert!(old.join("diagnostics/2026-12-05.jsonl").exists());
    }

    #[test]
    fn leaves_an_existing_new_store_alone() {
        let root = dir("keep");
        let old = root.join("old");
        let new = root.join("new");
        fs::create_dir_all(&old).unwrap();
        fs::create_dir_all(&new).unwrap();
        fs::write(old.join("store.json"), "old").unwrap();
        fs::write(old.join("reviews.json"), "old").unwrap();
        fs::write(new.join("store.json"), "new").unwrap();

        assert!(!copy_app_data(&old, &new).unwrap());

        assert_eq!(fs::read_to_string(new.join("store.json")).unwrap(), "new");
        assert!(!new.join("reviews.json").exists());
    }

    #[test]
    fn does_nothing_without_an_old_store() {
        let root = dir("none");
        let old = root.join("old");
        let new = root.join("new");
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("reviews.json"), "[]").unwrap();

        assert!(!copy_app_data(&old, &new).unwrap());
        assert!(!copy_app_data(&root.join("missing"), &new).unwrap());
        assert!(!new.exists());
    }

    #[test]
    fn retries_a_copy_cut_short_before_the_store() {
        let root = dir("retry");
        let old = root.join("old");
        let new = root.join("new");
        fs::create_dir_all(old.join("diagnostics")).unwrap();
        fs::create_dir_all(new.join("diagnostics")).unwrap();
        fs::write(old.join("store.json"), "old").unwrap();
        fs::write(old.join("reviews.json"), "old").unwrap();
        fs::write(old.join("diagnostics/a.jsonl"), "old").unwrap();
        // Only part of it made it last time.
        fs::write(new.join("reviews.json"), "half").unwrap();
        fs::write(new.join("diagnostics/a.jsonl"), "half").unwrap();

        assert!(copy_app_data(&old, &new).unwrap());

        assert_eq!(fs::read_to_string(new.join("store.json")).unwrap(), "old");
        assert_eq!(fs::read_to_string(new.join("reviews.json")).unwrap(), "old");
        assert_eq!(
            fs::read_to_string(new.join("diagnostics/a.jsonl")).unwrap(),
            "old"
        );
    }

    #[test]
    fn a_store_copy_cut_short_is_never_taken_for_a_whole_one() {
        let root = dir("tmp");
        let old = root.join("old");
        let new = root.join("new");
        fs::create_dir_all(&old).unwrap();
        fs::create_dir_all(&new).unwrap();
        fs::write(old.join("store.json"), "old").unwrap();
        fs::write(old.join("store.json.tmp"), "stale").unwrap();
        // The store's copy stopped half way last time.
        fs::write(new.join("store.json.tmp"), "ha").unwrap();

        assert!(copy_app_data(&old, &new).unwrap());

        assert_eq!(fs::read_to_string(new.join("store.json")).unwrap(), "old");
        assert!(!new.join("store.json.tmp").exists());
    }

    #[test]
    fn a_failed_copy_keeps_using_the_old_folder_and_tries_again() {
        let base = dir("fail");
        let lap = base.join("dev.kumewata.junglelap");
        fs::create_dir_all(&lap).unwrap();
        fs::write(lap.join("store.json"), "lap").unwrap();
        // A file where the new folder should be: creating it fails.
        fs::write(base.join("Jungle Lap"), "").unwrap();

        let (dir, carry) = data_dir(&base);

        assert_eq!(dir, lap);
        assert!(matches!(carry, CarryOver::Failed(ref from, _) if *from == lap));
        assert_eq!(fs::read_to_string(lap.join("store.json")).unwrap(), "lap");

        // Once the way is clear, the next start copies.
        fs::remove_file(base.join("Jungle Lap")).unwrap();
        let (dir, carry) = data_dir(&base);
        assert_eq!(dir, base.join("Jungle Lap"));
        assert!(matches!(carry, CarryOver::Copied(_)));
        assert_eq!(fs::read_to_string(dir.join("store.json")).unwrap(), "lap");
    }

    #[test]
    fn carries_over_the_newest_old_folder_with_a_store() {
        let base = dir("newest");
        let lap = base.join("dev.kumewata.junglelap");
        let clear = base.join("dev.kumewata.jungleclear");
        fs::create_dir_all(&lap).unwrap();
        fs::create_dir_all(&clear).unwrap();
        fs::write(lap.join("store.json"), "lap").unwrap();
        fs::write(clear.join("store.json"), "clear").unwrap();

        let (new, copied) = data_dir(&base);

        assert_eq!(new, base.join("Jungle Lap"));
        assert!(matches!(copied, CarryOver::Copied(ref from) if *from == lap));
        assert_eq!(fs::read_to_string(new.join("store.json")).unwrap(), "lap");
        assert!(lap.join("store.json").exists());
    }

    #[test]
    fn falls_back_to_jungle_clear() {
        let base = dir("clear");
        let clear = base.join("dev.kumewata.jungleclear");
        // A folder without a store, as a WebView-only leftover would be.
        fs::create_dir_all(base.join("dev.kumewata.junglelap")).unwrap();
        fs::create_dir_all(&clear).unwrap();
        fs::write(clear.join("store.json"), "clear").unwrap();

        let (new, copied) = data_dir(&base);

        assert!(matches!(copied, CarryOver::Copied(ref from) if *from == clear));
        assert_eq!(fs::read_to_string(new.join("store.json")).unwrap(), "clear");
    }

    #[test]
    fn keeps_its_own_data_and_copies_nothing_more() {
        let base = dir("own");
        let lap = base.join("dev.kumewata.junglelap");
        fs::create_dir_all(&lap).unwrap();
        fs::create_dir_all(base.join("Jungle Lap")).unwrap();
        fs::write(lap.join("store.json"), "lap").unwrap();
        fs::write(lap.join("reviews.json"), "lap").unwrap();
        fs::write(base.join("Jungle Lap/store.json"), "own").unwrap();

        let (new, copied) = data_dir(&base);

        assert!(matches!(copied, CarryOver::Nothing));
        assert_eq!(fs::read_to_string(new.join("store.json")).unwrap(), "own");
        assert!(!new.join("reviews.json").exists());
    }

    #[test]
    fn starts_empty_without_any_old_data() {
        let base = dir("fresh");

        let (new, copied) = data_dir(&base);

        assert_eq!(new, base.join("Jungle Lap"));
        assert!(matches!(copied, CarryOver::Nothing));
        assert!(!new.exists());
    }

    #[test]
    fn moves_the_old_recordings_folder() {
        let videos = dir("move");
        let old = videos.join("Jungle Clear").join("20261130-123456-789");
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join("recording.json"), "{}").unwrap();

        let root = recordings_root(&videos, "Jungle Lap");

        assert_eq!(root, videos.join("Jungle Lap"));
        assert!(root.join("20261130-123456-789/recording.json").exists());
        assert!(!videos.join("Jungle Clear").exists());
    }

    #[test]
    fn keeps_an_existing_new_recordings_folder() {
        let videos = dir("both");
        fs::create_dir_all(videos.join("Jungle Clear").join("a")).unwrap();
        fs::create_dir_all(videos.join("Jungle Lap").join("b")).unwrap();

        let root = recordings_root(&videos, "Jungle Lap");

        assert_eq!(root, videos.join("Jungle Lap"));
        assert!(videos.join("Jungle Clear").join("a").exists());
    }

    #[test]
    fn names_the_new_folder_when_there_is_nothing_to_move() {
        let videos = dir("empty");

        let root = recordings_root(&videos, "Jungle Lap");

        assert_eq!(root, videos.join("Jungle Lap"));
        assert!(!root.exists());
    }
}
