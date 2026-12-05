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
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::capture::format_utc_ms;
use crate::live::Failure;
use crate::tracker::{DetectConfig, Event, Sample};

/// The folder in the app's data folder.
pub const DIR: &str = "diagnostics";
/// The log files together stay within this (20 MB as the window writes
/// sizes); the oldest days go first, today last.
pub const MAX_BYTES: u64 = 20_000_000;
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
    /// The data of an earlier version was copied into the data folder, or
    /// copying it failed and the run uses the old folder (`migrate.rs`).
    /// `from` is the old folder's name only, never its path (the user's
    /// name is in it); `error` is the kind of the OS's error.
    CarryOver {
        from: String,
        copied: bool,
        error: Option<String>,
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
    /// How far the window's clock is ahead of UTC, written when the window
    /// first tells it and when it changes: `ms` and the file names are UTC,
    /// a bug report says local time.
    Clock {
        utc_offset_minutes: i32,
    },
}

/// Polls written while nothing changes: one every 5 s at 250 ms a poll.
const HEARTBEAT: u32 = 20;
/// Gold off passive income by this much is a change (passive comes in
/// steps of 1.02 every 0.5 s, so a poll can be 0.51 off).
const GOLD_CHANGE: f64 = 2.0;

/// Which practice polls go to the log. A poll is written when it says
/// something the poll before did not (gold off passive income, level, CS,
/// health down or its max changed, `gameTime` going back or jumping), when
/// the tracker decided something on it, and once every `HEARTBEAT` polls.
/// The poll before a change is written ahead of it, so every change shows
/// both sides. A pause, or walking between camps at full health,
/// writes only the heartbeat.
pub struct PollFilter {
    prev: Option<Sample>,
    /// The latest poll not written.
    held: Option<(u64, Entry)>,
    /// Polls since the last one written.
    quiet: u32,
}

impl PollFilter {
    pub fn new() -> Self {
        Self {
            prev: None,
            held: None,
            quiet: 0,
        }
    }

    /// After a failed poll or another mode: the next poll is written.
    pub fn forget(&mut self) {
        *self = Self::new();
    }

    /// The lines to write, oldest first, for the poll `entry` of `s` read at
    /// `ms`. `decided`: the tracker decided something on this poll.
    pub fn pass(
        &mut self,
        ms: u64,
        entry: Entry,
        s: Sample,
        decided: bool,
        cfg: &DetectConfig,
    ) -> Vec<(u64, Entry)> {
        let changed = self.prev.is_none_or(|p| changed(&p, &s, cfg));
        self.prev = Some(s);
        self.quiet += 1;
        let news = changed || decided;
        if !(news || self.quiet >= HEARTBEAT) {
            self.held = Some((ms, entry));
            return Vec::new();
        }
        self.quiet = 0;
        // A heartbeat needs no poll before it: nothing changed.
        let before = self.held.take().filter(|_| news);
        before.into_iter().chain([(ms, entry)]).collect()
    }
}

fn changed(p: &Sample, s: &Sample, cfg: &DetectConfig) -> bool {
    let dt = s.game_time - p.game_time;
    let off_passive = s.gold - p.gold - cfg.passive_gold_per_sec * dt.max(0.0);
    let health = match (p.health, s.health) {
        (Some(a), Some(b)) => b.max != a.max || a.current - b.current >= cfg.min_health_drop,
        (a, b) => a.is_some() != b.is_some(),
    };
    !(0.0..=1.0).contains(&dt)
        || s.level != p.level
        || s.creep_score != p.creep_score
        || off_passive.abs() >= GOLD_CHANGE
        || health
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
    /// What today's file may still grow by within `MAX_BYTES` without
    /// deleting another day; below zero when the files are over it.
    room: i64,
    /// The other days' files, oldest first: deleted one by one when today
    /// needs their room.
    others: Vec<(String, PathBuf, u64)>,
}

impl DayFile {
    /// Deletes the oldest other days until `len` more bytes fit. False when
    /// they do not fit even with today alone.
    fn make_room(&mut self, len: i64) -> bool {
        while self.room < len && !self.others.is_empty() {
            let (_, path, bytes) = self.others.remove(0);
            if fs::remove_file(&path).is_ok() || !path.exists() {
                self.room += bytes as i64;
            }
        }
        self.room >= len
    }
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

    /// Appends `entry` as read at `ms`. Today comes first: when the line does
    /// not fit within `MAX_BYTES`, the oldest other days are deleted to make
    /// room. A line that still does not fit, or cannot be written, is dropped.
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
        let len = line.len() as i64;
        if today.make_room(len) && today.file.write_all(&line).is_ok() {
            today.room -= len;
        }
    }

    /// Opens `day`'s file for appending. A line a crash left unfinished is
    /// ended, so the next line reads on its own.
    fn open(&mut self, day: &str) -> Option<DayFile> {
        let dir = self.dir.as_ref()?;
        if self.failed.as_deref() == Some(day) {
            return None;
        }
        let path = dir.join(format!("{day}.jsonl"));
        let opened = fs::create_dir_all(dir)
            .and_then(|()| {
                OpenOptions::new()
                    .create(true)
                    .read(true)
                    .append(true)
                    .open(&path)
            })
            .and_then(|mut file| {
                let len = file.metadata()?.len();
                if len > 0 {
                    let mut last = [0u8];
                    file.seek(SeekFrom::Start(len - 1))?;
                    file.read_exact(&mut last)?;
                    if last[0] != b'\n' {
                        file.write_all(b"\n")?;
                    }
                }
                Ok(file)
            });
        let file = match opened {
            Ok(file) => file,
            Err(err) => {
                eprintln!("diagnostics log off for {day}: {err}");
                self.failed = Some(day.to_string());
                return None;
            }
        };
        let (mine, others): (Vec<_>, Vec<_>) =
            day_files(dir).into_iter().partition(|(d, ..)| d == day);
        let used: u64 = mine.iter().chain(&others).map(|f| f.2).sum();
        let mut today = DayFile {
            day: day.to_string(),
            file,
            room: MAX_BYTES as i64 - used as i64,
            others,
        };
        // Back within the limit even before today writes anything.
        today.make_room(0);
        Some(today)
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
/// `diagnostics/`. A day that cannot be read (deleted at midnight while
/// exporting, locked) is left out and named in `about.missing_days`, so the
/// only error is one writing `out`. A zip left half written is removed.
pub fn export(
    mut about: serde_json::Value,
    files: &[(String, PathBuf, u64)],
    out: &Path,
) -> io::Result<()> {
    let mut days = Vec::new();
    let mut missing = Vec::new();
    for (day, path, _) in files {
        match fs::read(path) {
            Ok(bytes) => days.push((day, bytes)),
            Err(_) => missing.push(day.clone()),
        }
    }
    about["missing_days"] = missing.into();
    let written = write_zip(&about, &days, out);
    if written.is_err() {
        let _ = fs::remove_file(out);
    }
    written
}

fn write_zip(about: &serde_json::Value, days: &[(&String, Vec<u8>)], out: &Path) -> io::Result<()> {
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    let mut zip = zip::ZipWriter::new(File::create(out)?);
    zip.start_file("about.json", options)
        .map_err(io::Error::other)?;
    zip.write_all(&serde_json::to_vec_pretty(about).map_err(io::Error::other)?)?;
    for (day, bytes) in days {
        zip.start_file(format!("{DIR}/{day}.jsonl"), options)
            .map_err(io::Error::other)?;
        zip.write_all(bytes)?;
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
                has_kills: true,
            }),
        );
        log.write(DEC5 + DAY_MS, &Entry::RecordTrials { on: true });
        let text = fs::read_to_string(dir.join("2026-12-05.jsonl")).unwrap();
        assert_eq!(
            text,
            concat!(
                r#"{"ms":1796428800001,"kind":"record_trials","on":false}"#,
                "\n",
                r#"{"ms":1796428800002,"kind":"tracker","event":"trial_end","trial":7,"cause":"record_off","status":"aborted","kills":2,"has_kills":true}"#,
                "\n"
            )
        );
        assert!(dir.join("2026-12-06.jsonl").exists());
    }

    /// Today comes first: the old days that fill the limit go, oldest
    /// first, as today needs their room.
    #[test]
    fn today_takes_the_room_of_the_oldest_days() {
        let dir = dir("limit");
        fs::create_dir_all(&dir).unwrap();
        // Three old days fill all but 100 bytes of the limit.
        let third = vec![b'x'; ((MAX_BYTES - 100) / 3) as usize];
        for day in ["2026-12-01", "2026-12-02", "2026-12-03"] {
            fs::write(dir.join(format!("{day}.jsonl")), &third).unwrap();
        }
        fs::write(dir.join("notes.txt"), "kept").unwrap();
        let days = || -> Vec<String> { day_files(&dir).into_iter().map(|f| f.0).collect() };
        let mut log = Log::new(Some(dir.clone()));
        log.write(DEC5, &Entry::RecordTrials { on: true });
        assert_eq!(
            days(),
            ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05"]
        );
        for i in 1..=4 {
            log.write(DEC5 + i, &Entry::RecordTrials { on: false });
        }
        assert_eq!(days(), ["2026-12-02", "2026-12-03", "2026-12-05"]);
        let lines = fs::read_to_string(dir.join("2026-12-05.jsonl")).unwrap();
        assert_eq!(lines.lines().count(), 5, "no line of today is dropped");
        assert!(dir.join("notes.txt").exists());
        let total: u64 = day_files(&dir).iter().map(|f| f.2).sum();
        assert!(total <= MAX_BYTES);
    }

    #[test]
    fn files_over_the_limit_shrink_when_opened() {
        let dir = dir("over");
        fs::create_dir_all(&dir).unwrap();
        let big = vec![b'x'; (MAX_BYTES / 2 + 1) as usize];
        for day in ["2026-12-01", "2026-12-02", "2026-12-03"] {
            fs::write(dir.join(format!("{day}.jsonl")), &big).unwrap();
        }
        Log::new(Some(dir.clone())).write(DEC5, &Entry::RecordTrials { on: true });
        let days: Vec<String> = day_files(&dir).into_iter().map(|f| f.0).collect();
        assert_eq!(days, ["2026-12-03", "2026-12-05"]);
    }

    /// A crash in the middle of a line leaves it unfinished; the next start
    /// ends it, so its own line reads on its own.
    #[test]
    fn a_line_left_unfinished_is_ended() {
        let dir = dir("torn");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("2026-12-05.jsonl"), "{\"ms\":1,\"kind\":\"po").unwrap();
        Log::new(Some(dir.clone())).write(DEC5, &Entry::RecordTrials { on: true });
        let text = fs::read_to_string(dir.join("2026-12-05.jsonl")).unwrap();
        let last = text.lines().last().unwrap();
        assert!(
            serde_json::from_str::<serde_json::Value>(last).is_ok(),
            "{text}"
        );
    }

    fn poll(t: f64, gold: f64, hp: f64) -> (Entry, Sample) {
        let s = Sample {
            game_time: t,
            gold,
            level: 1,
            creep_score: 0,
            health: Some(crate::tracker::Health {
                current: hp,
                max: 700.0,
            }),
        };
        let e = Entry::Poll {
            tick: 0,
            game_time: t,
            gold,
            level: 1,
            cs: 0,
            hp: Some(hp),
            hp_max: Some(700.0),
        };
        (e, s)
    }

    /// Times of the polls written, from polls every 0.25 s.
    fn written(polls: &[(f64, f64, f64)], decided_at: &[f64]) -> Vec<f64> {
        let cfg = DetectConfig::default();
        let mut filter = PollFilter::new();
        polls
            .iter()
            .flat_map(|&(t, gold, hp)| {
                let (e, s) = poll(t, gold, hp);
                filter.pass(0, e, s, decided_at.contains(&t), &cfg)
            })
            .map(|(_, e)| match e {
                Entry::Poll { game_time, .. } => game_time,
                _ => unreachable!(),
            })
            .collect()
    }

    #[test]
    fn quiet_polls_are_left_out_but_each_change_keeps_the_poll_before() {
        // Passive gold, then a camp's gold at 3.0, then damage at 4.0.
        let polls: Vec<(f64, f64, f64)> = (0..24)
            .map(|i| {
                let t = f64::from(i) * 0.25;
                let gold = 500.0 + 1.02 * (t * 2.0).floor() + if t >= 3.0 { 90.0 } else { 0.0 };
                (t, gold, if t >= 4.0 { 650.0 } else { 700.0 })
            })
            .collect();
        assert_eq!(written(&polls, &[]), [0.0, 2.75, 3.0, 3.75, 4.0]);
        // A decision on a quiet poll writes it too.
        assert_eq!(
            written(&polls, &[1.0]),
            [0.0, 0.75, 1.0, 2.75, 3.0, 3.75, 4.0]
        );
    }

    #[test]
    fn a_pause_writes_a_heartbeat() {
        let polls: Vec<(f64, f64, f64)> = (0..45).map(|_| (60.0, 500.0, 700.0)).collect();
        assert_eq!(written(&polls, &[]).len(), 3);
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
        // A day deleted while exporting is left out and named.
        fs::remove_file(dir.join("2026-11-29.jsonl")).unwrap();
        export(serde_json::json!({"app_version": "0.2.0"}), &files, &out).unwrap();
        let mut zip = zip::ZipArchive::new(File::open(&out).unwrap()).unwrap();
        let mut names: Vec<String> = (0..zip.len())
            .map(|i| zip.by_index(i).unwrap().name().unwrap().to_string())
            .collect();
        names.sort();
        assert_eq!(names, ["about.json", "diagnostics/2026-12-05.jsonl"]);
        let about: serde_json::Value =
            serde_json::from_reader(zip.by_name("about.json").unwrap()).unwrap();
        assert_eq!(about["app_version"], "0.2.0");
        assert_eq!(about["missing_days"], serde_json::json!(["2026-11-29"]));
    }

    #[test]
    fn a_place_that_cannot_be_written_is_the_error() {
        let dir = dir("unwritable");
        let out = dir.join("no-such-folder").join("out.zip");
        assert!(export(serde_json::json!({}), &[], &out).is_err());
    }
}
