//! The diagnostics log: what the app read from the game and what it decided,
//! so a bug report can show why a trial began, ended or was not saved.
//!
//! One JSON object per line, appended to `diagnostics/<UTC date>.jsonl` in
//! the app's data folder. It stays on this PC; the user exports it
//! (`export`) and attaches the zip to an issue. Entries hold numbers, ids and
//! enum names only: nothing read from the game is written as text, so a
//! Riot ID or summoner name never reaches the log, nor do the names typed
//! for routes and references.
//!
//! Writing never stops the timing: a failed write is dropped.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::capture::format_utc_ms;
use crate::live::Failure;
use crate::tracker::Event;

/// The folder in the app's data folder.
pub const DIR: &str = "diagnostics";
/// The log files together stay within this; the oldest days go first.
pub const MAX_BYTES: u64 = 20 * 1024 * 1024;
/// Days, today included, an export takes.
pub const EXPORT_DAYS: u64 = 7;
const DAY_MS: u64 = 86_400_000;

/// Why the app waits for the next reset before saving (`App::skip`), or
/// stopped waiting.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SkipCause {
    /// The first poll of a game was past its start.
    LaunchMidGame,
    /// Trials were turned on in the middle of a practice game.
    RecordOn,
    /// A route change closed a trial with a kill.
    Route,
    /// Polls failed long enough for the game to count as gone.
    Dropout,
    Reset,
    NewGame,
    OtherMode,
    RecordOff,
}

/// Why a trial the tracker closed was not saved.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DiscardCause {
    /// It began before trials were being saved (`App::skip`).
    Waiting,
    /// Trials are off.
    RecordOff,
}

/// One line of the log, under `"kind"`.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Entry {
    /// The app started.
    Start {
        version: &'static str,
    },
    /// A practice-tool poll: the values the tracker read. `tick` is the
    /// recording clock (`capture::ticks_now`), as in a recording's timeline.
    Poll {
        tick: i64,
        game_time: f64,
        gold: f64,
        level: u32,
        cs: u32,
        hp: Option<f64>,
        hp_max: Option<f64>,
    },
    /// A game in another mode, written when the mode changes.
    OtherMode {
        mode: String,
    },
    /// A failed poll, written for the first of a run, when the kind changes,
    /// and when the run makes the game count as gone (`streak` 8).
    PollFailed {
        failure: Failure,
        streak: u32,
    },
    /// A tracker decision (`tracker::Event`), under `"event"`.
    Tracker(Event),
    Skip {
        on: bool,
        cause: SkipCause,
    },
    TrialDiscarded {
        trial: u64,
        cause: DiscardCause,
    },
    /// The selected route changed (ids only; a user's route is `custom-<ms>`).
    Route {
        from: String,
        to: String,
    },
    RecordTrials {
        on: bool,
    },
    Recording {
        on: bool,
    },
    /// `None` follows the OS.
    Language {
        to: Option<String>,
    },
}

#[derive(Serialize)]
struct Line<'a> {
    ms: u64,
    #[serde(flatten)]
    entry: &'a Entry,
}

/// Today's file, open for appending.
struct DayFile {
    day: String,
    file: File,
    /// What today's file may still grow by within `MAX_BYTES`.
    room: u64,
}

pub struct Log {
    /// `None` writes nothing (no data folder).
    dir: Option<PathBuf>,
    today: Option<DayFile>,
    /// The day a file could not be opened, so it is not tried on every poll.
    failed: Option<String>,
}

/// `2026-12-05` for a time in ms since the Unix epoch (UTC).
fn day_of(ms: u64) -> String {
    format_utc_ms(ms)[..10].to_string()
}

/// The log files under `dir` as (day, path, bytes), oldest first.
fn day_files(dir: &Path) -> Vec<(String, PathBuf, u64)> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut files: Vec<(String, PathBuf, u64)> = entries
        .flatten()
        .filter_map(|e| {
            let path = e.path();
            let day = path
                .file_name()?
                .to_str()?
                .strip_suffix(".jsonl")?
                .to_string();
            let is_day = day.len() == 10
                && day.bytes().enumerate().all(|(i, b)| {
                    if i == 4 || i == 7 {
                        b == b'-'
                    } else {
                        b.is_ascii_digit()
                    }
                });
            let bytes = e.metadata().ok().filter(|m| m.is_file())?.len();
            is_day.then_some((day, path, bytes))
        })
        .collect();
    files.sort();
    files
}

impl Log {
    pub fn new(dir: Option<PathBuf>) -> Self {
        Self {
            dir,
            today: None,
            failed: None,
        }
    }

    /// Appends `entry` as read at `ms`. A line that does not fit within
    /// `MAX_BYTES` with today's file, or that cannot be written, is dropped.
    pub fn write(&mut self, ms: u64, entry: &Entry) {
        let Ok(mut line) = serde_json::to_vec(&Line { ms, entry }) else {
            return;
        };
        line.push(b'\n');
        let day = day_of(ms);
        if self.today.as_ref().is_none_or(|t| t.day != day) {
            self.today = self.open(&day);
        }
        let Some(today) = self.today.as_mut() else {
            return;
        };
        let len = line.len() as u64;
        if len <= today.room && today.file.write_all(&line).is_ok() {
            today.room -= len;
        }
    }

    /// Opens `day`'s file after deleting the oldest days beyond `MAX_BYTES`.
    fn open(&mut self, day: &str) -> Option<DayFile> {
        let dir = self.dir.as_ref()?;
        if self.failed.as_deref() == Some(day) {
            return None;
        }
        let opened = fs::create_dir_all(dir).and_then(|()| {
            OpenOptions::new()
                .create(true)
                .append(true)
                .open(dir.join(format!("{day}.jsonl")))
        });
        let file = match opened {
            Ok(file) => file,
            Err(err) => {
                eprintln!("diagnostics log off for {day}: {err}");
                self.failed = Some(day.to_string());
                return None;
            }
        };
        let files = day_files(dir);
        let mut total: u64 = files.iter().map(|f| f.2).sum();
        for (old, path, bytes) in &files {
            if total <= MAX_BYTES {
                break;
            }
            if old.as_str() != day && fs::remove_file(path).is_ok() {
                total -= bytes;
            }
        }
        Some(DayFile {
            day: day.to_string(),
            file,
            room: MAX_BYTES.saturating_sub(total),
        })
    }

    /// The files an export at `now_ms` takes: the last `EXPORT_DAYS` days.
    pub fn recent(&self, now_ms: u64) -> Vec<(String, PathBuf, u64)> {
        let Some(dir) = &self.dir else {
            return Vec::new();
        };
        let first = day_of(now_ms.saturating_sub((EXPORT_DAYS - 1) * DAY_MS));
        day_files(dir)
            .into_iter()
            .filter(|(day, ..)| *day >= first)
            .collect()
    }
}

/// Writes a zip at `out` with `about` as `about.json` and `files` under
/// `diagnostics/`. A zip left half written is removed.
pub fn export(
    about: &serde_json::Value,
    files: &[(String, PathBuf, u64)],
    out: &Path,
) -> io::Result<()> {
    let written = write_zip(about, files, out);
    if written.is_err() {
        let _ = fs::remove_file(out);
    }
    written
}

fn write_zip(
    about: &serde_json::Value,
    files: &[(String, PathBuf, u64)],
    out: &Path,
) -> io::Result<()> {
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    let mut zip = zip::ZipWriter::new(File::create(out)?);
    zip.start_file("about.json", options)
        .map_err(io::Error::other)?;
    zip.write_all(&serde_json::to_vec_pretty(about).map_err(io::Error::other)?)?;
    for (day, path, _) in files {
        zip.start_file(format!("{DIR}/{day}.jsonl"), options)
            .map_err(io::Error::other)?;
        io::copy(&mut File::open(path)?, &mut zip)?;
    }
    zip.finish().map_err(io::Error::other)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::TrialStatus;
    use crate::tracker::{EndCause, Event};

    fn dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("jungle-lap-diag-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    /// 2026-12-05T00:00:00Z.
    const DEC5: u64 = 1_796_428_800_000;

    #[test]
    fn writes_one_json_object_per_line_in_a_file_per_day() {
        let dir = dir("lines");
        let mut log = Log::new(Some(dir.clone()));
        log.write(DEC5 + 1, &Entry::RecordTrials { on: false });
        log.write(
            DEC5 + 2,
            &Entry::Tracker(Event::TrialEnd {
                trial: 7,
                cause: EndCause::RecordOff,
                status: TrialStatus::Aborted,
                kills: 2,
                kept: true,
            }),
        );
        log.write(DEC5 + DAY_MS, &Entry::RecordTrials { on: true });
        let text = fs::read_to_string(dir.join("2026-12-05.jsonl")).unwrap();
        assert_eq!(
            text,
            concat!(
                r#"{"ms":1796428800001,"kind":"record_trials","on":false}"#,
                "\n",
                r#"{"ms":1796428800002,"kind":"tracker","event":"trial_end","trial":7,"cause":"record_off","status":"aborted","kills":2,"kept":true}"#,
                "\n"
            )
        );
        assert!(dir.join("2026-12-06.jsonl").exists());
    }

    #[test]
    fn oldest_days_go_past_the_limit_and_today_stops_growing() {
        let dir = dir("limit");
        fs::create_dir_all(&dir).unwrap();
        // Two of these are just over the limit.
        let half = vec![b'x'; (MAX_BYTES / 2 + 1) as usize];
        for day in ["2026-12-01", "2026-12-02", "2026-12-03"] {
            fs::write(dir.join(format!("{day}.jsonl")), &half).unwrap();
        }
        fs::write(dir.join("notes.txt"), "kept").unwrap();
        let mut log = Log::new(Some(dir.clone()));
        log.write(DEC5, &Entry::RecordTrials { on: true });
        let left: Vec<String> = day_files(&dir).into_iter().map(|f| f.0).collect();
        assert_eq!(left, ["2026-12-03", "2026-12-05"]);
        assert!(dir.join("notes.txt").exists());
        // Today has what is left of the limit and drops what does not fit.
        let today = dir.join("2026-12-05.jsonl");
        let before = fs::metadata(&today).unwrap().len();
        log.today.as_mut().unwrap().room = 10;
        log.write(DEC5 + 1, &Entry::RecordTrials { on: false });
        assert_eq!(fs::metadata(&today).unwrap().len(), before);
    }

    #[test]
    fn no_folder_writes_nothing() {
        let mut log = Log::new(None);
        log.write(DEC5, &Entry::RecordTrials { on: true });
        assert!(log.recent(DEC5).is_empty());
    }

    #[test]
    fn exports_the_last_seven_days_with_about() {
        let dir = dir("export");
        fs::create_dir_all(&dir).unwrap();
        for day in ["2026-11-28", "2026-11-29", "2026-12-05"] {
            fs::write(dir.join(format!("{day}.jsonl")), "{}\n").unwrap();
        }
        let log = Log::new(Some(dir.clone()));
        let files = log.recent(DEC5 + 1);
        let days: Vec<&str> = files.iter().map(|f| f.0.as_str()).collect();
        assert_eq!(days, ["2026-11-29", "2026-12-05"]);
        let out = dir.join("out.zip");
        export(&serde_json::json!({"app_version": "0.2.0"}), &files, &out).unwrap();
        let mut zip = zip::ZipArchive::new(File::open(&out).unwrap()).unwrap();
        let mut names: Vec<String> = (0..zip.len())
            .map(|i| zip.by_index(i).unwrap().name().unwrap().to_string())
            .collect();
        names.sort();
        assert_eq!(
            names,
            [
                "about.json",
                "diagnostics/2026-11-29.jsonl",
                "diagnostics/2026-12-05.jsonl"
            ]
        );
        let about: serde_json::Value =
            serde_json::from_reader(zip.by_name("about.json").unwrap()).unwrap();
        assert_eq!(about["app_version"], "0.2.0");
    }
}
