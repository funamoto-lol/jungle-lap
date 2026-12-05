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

/// WebView data some platforms keep in the data folder: the browser's own,
/// tied to the identifier, and not the app's to copy.
const WEBVIEW_DIR: &str = "EBWebView";

/// The data folder under `base` (the OS data directory), after copying the
/// newest old folder that has a store into it when it has none. Returns the
/// folder and the old folder copied from, if any.
pub fn data_dir(base: &Path) -> (PathBuf, io::Result<Option<PathBuf>>) {
    let new = base.join(DATA_DIR_NAME);
    let copied = OLD_DATA_DIR_NAMES
        .iter()
        .map(|name| base.join(name))
        .find(|old| old.join(STORE_FILE).is_file())
        .map_or(Ok(None), |old| {
            copy_app_data(&old, &new).map(|done| done.then_some(old))
        });
    (new, copied)
}

/// Copies everything in `old` to `new`, folders too, when `new` has no store
/// and `old` has one. `old` is left as it was. The store is copied last, so a
/// copy cut short is retried on the next start. Returns whether it copied.
pub fn copy_app_data(old: &Path, new: &Path) -> io::Result<bool> {
    if new.join(STORE_FILE).exists() || !old.join(STORE_FILE).is_file() {
        return Ok(false);
    }
    fs::create_dir_all(new)?;
    for entry in fs::read_dir(old)? {
        let entry = entry?;
        let name = entry.file_name();
        if name == STORE_FILE || name == WEBVIEW_DIR {
            continue;
        }
        copy_entry(&entry.path(), &new.join(name))?;
    }
    fs::copy(old.join(STORE_FILE), new.join(STORE_FILE))?;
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
        assert_eq!(copied.unwrap(), Some(lap.clone()));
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

        assert_eq!(copied.unwrap(), Some(clear));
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

        assert_eq!(copied.unwrap(), None);
        assert_eq!(fs::read_to_string(new.join("store.json")).unwrap(), "own");
        assert!(!new.join("reviews.json").exists());
    }

    #[test]
    fn starts_empty_without_any_old_data() {
        let base = dir("fresh");

        let (new, copied) = data_dir(&base);

        assert_eq!(new, base.join("Jungle Lap"));
        assert_eq!(copied.unwrap(), None);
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
