mod capture;
mod changes;
mod compare;
mod diag;
mod live;
mod migrate;
mod model;
#[cfg(test)]
mod modeltest;
mod msg;
mod placement;
mod recording;
mod review;
mod stats;
mod store;
mod tracker;
mod trend;

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};
use tauri_plugin_opener::OpenerExt;

use capture::{RecordStatus, Recorder, TimelineSample};
use compare::{Breakdown, Loss, SplitRow, biggest_loss, breakdown, trial_rows};
use diag::{DiscardCause, Entry, SkipCause};
use model::{
    Camp, Field, FormError, Reference, Route, Trial, manual_sources, parse_champion,
    parse_reference_times, parse_reference_video, youtube_url_at, youtube_video_id,
};
use msg::Msg;
use stats::{ChampionFilter, Stats, StatsFilter, local_day_start, route_stats};
use store::{RouteUse, Store};
use tracker::{EndCause, Tracker};
use trend::{Trend, TrendFilter, route_trend};

const POLL_INTERVAL: Duration = Duration::from_millis(250);
/// Consecutive failed polls before the game counts as gone: 2 s when the
/// connection is refused, about 10 s when each request times out (`live`).
const DISCONNECT_AFTER: u32 = 8;
/// Trials the history shows at first, and how many more each "もっと見る" adds
/// (the window's to ask: `set_history_len`). Ten collapsed lines fit a
/// 960×720 window with the section's heading, so the review below stays near.
const HISTORY_PAGE: usize = 10;
/// `gameTime` the first poll of a game may have and still be its start. A
/// practice-tool reset does not move `gameTime` back, so a later first poll
/// (the app opened mid-game) cannot tell whether a reset just happened.
const GAME_START_WITHIN: f64 = 5.0;

struct App {
    store: Store,
    path: PathBuf,
    tracker: Tracker,
    connected: bool,
    game_time: Option<f64>,
    /// The mode of a connected game that is not the practice tool, which
    /// the app does not record.
    other_mode: Option<String>,
    /// Consecutive failed polls.
    failures: u32,
    /// Minutes the window's clock is ahead of UTC, for where "today" begins.
    utc_offset_min: i32,
    recorder: Recorder,
    /// Nothing is saved or recorded until the tracker sees a reset or another
    /// game starts: the next trial would not start at a reset. Set when
    /// trials are turned on in the middle of a practice game, when the first
    /// poll of a game is past its start (`GAME_START_WITHIN`: the app opened
    /// mid-game), and when a route change or a dropout closes the running
    /// trial in the middle of one (the next poll would start a trial
    /// mid-clear). A route change or
    /// a dropout closes the running trial without a reset, so this outlives it.
    skip: bool,
    /// `gameTime` of the latest practice poll, kept through a dropout but
    /// not through another mode: a lower one is another game.
    last_game_time: Option<f64>,
    /// The kind of the latest failed poll in the current run of failures.
    last_failure: Option<live::Failure>,
    log: diag::Log,
    /// Which practice polls the log takes (`diag::PollFilter`).
    polls: diag::PollFilter,
    /// The diagnostics zip written last, for showing it in its folder.
    last_export: Option<PathBuf>,
    /// The UTC offset the log was last told (`Entry::Clock`).
    clock_noted: Option<i32>,
    /// How many trials the history shows, asked by the window
    /// (`set_history_len`). Not saved: every run starts at `HISTORY_PAGE`.
    history_len: HistoryLen,
    /// Why the data of an earlier version could not be carried over on this
    /// start (`carried`), for the window to say.
    carry_over_error: Option<Msg>,
    /// How often trials, the route and the references changed (the
    /// recordings' count is the recorder's), and what the window was last
    /// told of it (`notify`).
    revisions: changes::Revisions,
    told: changes::Told,
    /// Sends `notify`'s event to the window; `None` in tests. A closure
    /// over the `AppHandle` made in `run`, so the tests' binary links no
    /// window code (holding the handle here kept it from starting on
    /// Windows: STATUS_ENTRYPOINT_NOT_FOUND).
    events: Option<changes::Tell>,
}

/// The history's length for one route: another route starts at
/// `HISTORY_PAGE`, however it comes to be selected.
#[derive(Default)]
struct HistoryLen {
    route_id: String,
    /// `None` shows them all.
    len: Option<usize>,
}

impl HistoryLen {
    fn on(&self, route_id: &str) -> Option<usize> {
        if self.route_id == route_id {
            self.len
        } else {
            Some(HISTORY_PAGE)
        }
    }
}

#[derive(Serialize, PartialEq)]
struct TrialView {
    #[serde(flatten)]
    trial: Trial,
    rows: Vec<SplitRow>,
    /// Kills left out of `rows`: one recorded before its camp spawned (see
    /// `Trial::spawned_kills`) and every kill after it.
    ignored_kills: usize,
    /// Where the most time was lost to the reference, if anywhere.
    loss: Option<Loss>,
    /// The overall delta split into travel and fight.
    breakdown: Option<Breakdown>,
    /// Ids of the other routes the trial can be moved to (`Store::routes_for`).
    movable_to: Vec<String>,
}

/// A reference the trend can compare with.
#[derive(Serialize, PartialEq)]
struct ReferenceChoice {
    id: String,
    name: String,
    champion: Option<String>,
}

/// The trend of one route (`TrendFilter::route`, else the selected route).
#[derive(Serialize, PartialEq)]
struct TrendView {
    route_id: String,
    /// The references on the route.
    references: Vec<ReferenceChoice>,
    /// The one compared with (see `TrendFilter::reference`).
    reference_id: Option<String>,
    #[serde(flatten)]
    trend: Trend,
}

/// Everything the window shows. Every command returns it and the poll loop emits it.
#[derive(Serialize, PartialEq)]
struct Snapshot {
    connected: bool,
    /// Set while the connected game is not the practice tool: nothing is
    /// recorded. "" when the game gave no mode.
    other_mode: Option<String>,
    game_time: Option<f64>,
    /// In-game clock: seconds since the running trial began (a reset restarts it).
    trial_time: Option<f64>,
    routes: Vec<Route>,
    /// What uses each user-made route, in `Store::routes` order.
    route_uses: Vec<RouteUse>,
    route: Route,
    references: Vec<Reference>,
    reference_id: Option<String>,
    current: Option<TrialView>,
    /// The latest of `history_ids`, as many as the window asked for.
    history: Vec<TrialView>,
    /// Every trial of the route but the running one, newest first: how many
    /// there are, and where one picked on the trend sits.
    history_ids: Vec<u64>,
    stats_filter: StatsFilter,
    /// The route's stats under `stats_filter`, against the selected reference.
    stats: Stats,
    trend_filter: TrendFilter,
    /// The trend under `trend_filter`.
    trend: TrendView,
    /// Whether practice-tool games make trials (`Settings::record_trials`).
    record_trials: bool,
    /// In a practice game, the running trial did not start at a reset
    /// (`App::skip`), so it is not recorded: the next reset starts the next
    /// one that is. False out of a game: the next game starts at its start.
    awaiting_reset: bool,
    recording: RecordStatus,
    /// The language chosen for the window (`Settings::language`), `None`
    /// to follow the OS.
    language: Option<String>,
    /// Set when the data of an earlier version could not be carried over on
    /// this start: the run uses the old folder, and the next start tries again.
    carry_over_error: Option<Msg>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

impl App {
    /// `recordings`: where recordings go (`None` without a video folder).
    fn new(path: PathBuf, recordings: Option<PathBuf>) -> Self {
        let mut store = Store::load(&path);
        // The trend opens on what was played last, not where it was left.
        let latest = trend::latest_trial(&store.trials).cloned();
        store.settings.trend.open_at(latest.as_ref());
        let route = store.active_route();
        // Ids go up from the launch time, but never onto a saved trial's:
        // one started soon after the last run (that run gave an id a
        // millisecond each) or after the clock was set back would replace it.
        let first_id = store
            .trials
            .iter()
            .map(|t| t.id + 1)
            .fold(now_ms(), u64::max);
        let tracker = Tracker::new(
            store.settings.detect,
            route.id.clone(),
            route.spawns(),
            first_id,
        );
        let mut log = diag::Log::new(path.parent().map(|d| d.join(diag::DIR)));
        log.write(
            now_ms(),
            &Entry::Start {
                version: env!("CARGO_PKG_VERSION"),
            },
        );
        Self {
            store,
            path,
            tracker,
            connected: false,
            game_time: None,
            other_mode: None,
            failures: 0,
            utc_offset_min: 0,
            recorder: Recorder::new(recordings),
            skip: false,
            last_game_time: None,
            last_failure: None,
            log,
            polls: diag::PollFilter::new(),
            last_export: None,
            clock_noted: None,
            history_len: HistoryLen::default(),
            carry_over_error: None,
            revisions: changes::Revisions::default(),
            told: changes::Told::default(),
            events: None,
        }
    }

    /// What changed since the window was last told, taken as told.
    fn take_changes(&mut self) -> Option<changes::StateChanged> {
        let now = changes::Revisions {
            recordings: self.recorder.revision(),
            ..self.revisions
        };
        self.told.take(now, self.recorder.making())
    }

    /// Tells the window what changed (`changes::EVENT`), so it reads that
    /// again. Called after every poll and every command.
    fn notify(&mut self) {
        if let Some(change) = self.take_changes()
            && let Some(send) = &self.events
        {
            send(&change);
        }
    }

    /// Logs what became of an earlier version's data on this start, and
    /// keeps a failure for the window.
    fn carried(&mut self, carry: &migrate::CarryOver, ms: u64) {
        let name = |p: &Path| p.file_name().map(|n| n.to_string_lossy().into_owned());
        let entry = match carry {
            migrate::CarryOver::Nothing => return,
            migrate::CarryOver::Copied(from) => Entry::CarryOver {
                from: name(from).unwrap_or_default(),
                copied: true,
                error: None,
            },
            migrate::CarryOver::Failed(from, err) => {
                self.carry_over_error =
                    Some(Msg::new("error.carryOver").with("detail", err.to_string()));
                Entry::CarryOver {
                    from: name(from).unwrap_or_default(),
                    copied: false,
                    error: Some(format!("{:?}", err.kind())),
                }
            }
        };
        self.note(ms, entry);
    }

    fn note(&mut self, ms: u64, entry: Entry) {
        self.log.write(ms, &entry);
    }

    /// Logs what the tracker decided since the last call. Called right after
    /// each call into the tracker, so the log keeps the order things happened.
    fn note_tracker(&mut self, ms: u64) {
        for event in self.tracker.take_events() {
            self.log.write(ms, &Entry::Tracker(event));
        }
    }

    /// Sets `skip`, logging a change with its cause.
    fn set_skip(&mut self, on: bool, cause: SkipCause, ms: u64) {
        if self.skip != on {
            self.skip = on;
            self.note(ms, Entry::Skip { on, cause });
        }
    }

    /// Whether trials are saved now: they are on and not waiting (`skip`).
    fn recorded(&self) -> bool {
        self.store.settings.record_trials && !self.skip
    }

    /// The running trial, if it is being recorded. The tracker runs even
    /// while trials are off, to see the reset that starts the next one.
    fn tracked(&self) -> Option<&Trial> {
        self.tracker.current().filter(|_| self.recorded())
    }

    /// Takes one poll's result, read at tick `read_at` (see `capture`). Only
    /// a practice tool game reaches the tracker and the recorder; any other
    /// mode closes the running trial, finishes the recording and records
    /// nothing. The screen is recorded only while a trial is (`tracked`).
    fn observe(&mut self, result: Result<live::Reading, live::Failure>, now_ms: u64, read_at: i64) {
        match result {
            Ok(live::Reading::Practice { sample, champion }) => {
                let poll = Entry::Poll {
                    tick: read_at,
                    game_time: sample.game_time,
                    gold: sample.gold,
                    level: sample.level,
                    cs: sample.creep_score,
                    hp: sample.health.map(|h| h.current),
                    hp_max: sample.health.map(|h| h.max),
                };
                self.failures = 0;
                self.last_failure = None;
                self.connected = true;
                self.other_mode = None;
                self.game_time = Some(sample.game_time);
                let timeline = TimelineSample {
                    tick: read_at,
                    game_time: sample.game_time,
                    gold: sample.gold,
                    level: sample.level,
                };
                let tolerance = self.store.settings.detect.reset_tolerance;
                let new_game = self
                    .last_game_time
                    .is_some_and(|t| sample.game_time < t - tolerance);
                let launched_mid_game =
                    self.last_game_time.is_none() && sample.game_time > GAME_START_WITHIN;
                self.last_game_time = Some(sample.game_time);
                let before = self.tracker.current().map(|t| t.id);
                let mut closed = self.tracker.feed(sample);
                // The poll goes to the log before what was decided on it.
                let events = self.tracker.take_events();
                let detect = self.store.settings.detect;
                for (ms, line) in self
                    .polls
                    .pass(now_ms, poll, sample, !events.is_empty(), &detect)
                {
                    self.note(ms, line);
                }
                for event in events {
                    self.note(now_ms, Entry::Tracker(event));
                }
                // `feed` does not read `skip`, so setting it after is the same.
                if launched_mid_game {
                    self.set_skip(true, SkipCause::LaunchMidGame, now_ms);
                }
                if self.skip {
                    // Whatever closes now began before trials were on.
                    if let Some(trial) = closed.take() {
                        self.note(
                            now_ms,
                            Entry::TrialDiscarded {
                                trial: trial.id,
                                cause: DiscardCause::Waiting,
                            },
                        );
                    }
                    let reset = before.is_some() && self.tracker.current().map(|t| t.id) != before;
                    if new_game {
                        self.set_skip(false, SkipCause::NewGame, now_ms);
                    } else if reset {
                        self.set_skip(false, SkipCause::Reset, now_ms);
                    }
                }
                let recording = if self.tracked().is_some() {
                    let settings = self.store.settings.recording.clone();
                    self.recorder.sample(&settings, timeline, now_ms)
                } else {
                    self.recorder.stop();
                    None
                };
                self.tracker.stamp_start(now_ms);
                self.tracker.stamp_champion(champion.as_deref());
                self.tracker.stamp_recording(recording.as_deref());
                self.record(closed);
            }
            Ok(live::Reading::OtherMode(mode)) => {
                if self.other_mode.as_ref() != Some(&mode) {
                    self.note(now_ms, Entry::OtherMode { mode: mode.clone() });
                }
                self.failures = 0;
                self.last_failure = None;
                self.polls.forget();
                self.connected = true;
                self.other_mode = Some(mode);
                self.game_time = None;
                let closed = self.tracker.disconnect(EndCause::OtherMode);
                self.note_tracker(now_ms);
                self.record(closed);
                self.recorder.stop();
                // The next practice game is another game.
                self.last_game_time = None;
                self.set_skip(false, SkipCause::OtherMode, now_ms);
            }
            Err(failure) => {
                self.failures += 1;
                self.polls.forget();
                if self.failures == 1
                    || self.failures == DISCONNECT_AFTER
                    || self.last_failure != Some(failure)
                {
                    self.note(
                        now_ms,
                        Entry::PollFailed {
                            failure,
                            streak: self.failures,
                        },
                    );
                }
                self.last_failure = Some(failure);
                if self.failures == DISCONNECT_AFTER {
                    self.connected = false;
                    self.other_mode = None;
                    self.game_time = None;
                    let closed = self.tracker.disconnect(EndCause::Dropout);
                    self.note_tracker(now_ms);
                    self.record(closed);
                    self.recorder.stop();
                    // Back in the same game, the next poll would start a
                    // trial mid-clear; another game ends the wait (`new_game`).
                    if self.last_game_time.is_some() {
                        self.set_skip(true, SkipCause::Dropout, now_ms);
                    }
                }
            }
        }
    }

    /// Persists a trial the tracker closed plus the running one, if they are
    /// recorded.
    fn record(&mut self, closed: Option<Trial>) {
        if let Some(trial) = closed.as_ref().filter(|_| !self.recorded()) {
            let cause = match self.skip {
                true => DiscardCause::Waiting,
                false => DiscardCause::RecordOff,
            };
            let trial = trial.id;
            self.note(now_ms(), Entry::TrialDiscarded { trial, cause });
        }
        let closed = closed.filter(|_| self.recorded());
        let running = self.tracked().filter(|t| !t.kills.is_empty()).cloned();
        let mut changed = false;
        // The running trial's kills were all taken back (`undo_split`): a
        // trial with no kill is not kept, so the copy saved with one goes.
        if let Some(id) = self.tracked().filter(|t| t.kills.is_empty()).map(|t| t.id)
            && let Some(i) = self.store.trials.iter().position(|t| t.id == id)
        {
            self.store.trials.remove(i);
            changed = true;
            self.revisions.trials += 1;
        }
        for trial in closed.into_iter().chain(running) {
            // A finished trial (also the running one once completed, until
            // the reset) is in the review's list; one in progress is not,
            // but the first time it is saved it ends the span of the trial
            // before it (`review::next_start`). Its later kills are not told.
            let finished = |t: &Trial| t.status != model::TrialStatus::InProgress;
            let saved = self.store.trials.iter().find(|t| t.id == trial.id);
            let told = saved.is_none_or(finished) || finished(&trial);
            if self.store.upsert_trial(trial) {
                changed = true;
                if told {
                    self.revisions.trials += 1;
                }
            }
        }
        if changed {
            self.save();
        }
    }

    /// Turns trials on or off and keeps it for the next run. Off, the running
    /// trial ends there as aborted and the recording finishes; on in the
    /// middle of a practice game (seen since the last other mode, also
    /// across a dropout), recording waits for the next reset or game.
    fn set_record_trials(&mut self, enabled: bool) {
        if enabled == self.store.settings.record_trials {
            return;
        }
        let ms = now_ms();
        self.note(ms, Entry::RecordTrials { on: enabled });
        if enabled {
            self.set_skip(self.last_game_time.is_some(), SkipCause::RecordOn, ms);
        } else {
            let closed = self.tracker.disconnect(EndCause::RecordOff);
            self.note_tracker(ms);
            self.record(closed);
            self.recorder.stop();
            self.set_skip(false, SkipCause::RecordOff, ms);
        }
        self.store.settings.record_trials = enabled;
        self.save();
    }

    fn save(&self) {
        if let Err(err) = self.store.save(&self.path) {
            eprintln!("failed to save {}: {err}", self.path.display());
        }
    }

    fn view(&self, trial: &Trial) -> TrialView {
        let camps = self
            .store
            .route(&trial.route_id)
            .map(|r| r.camps)
            .unwrap_or_default();
        let rows = trial_rows(&camps, trial, self.store.active_reference(&trial.route_id));
        TrialView {
            // Without its route there is nothing to check against.
            ignored_kills: match camps.is_empty() {
                true => 0,
                false => trial.kills.len() - trial.spawned_kills(&camps),
            },
            trial: trial.clone(),
            loss: biggest_loss(&rows),
            breakdown: breakdown(&rows),
            rows,
            movable_to: self.store.routes_for(trial),
        }
    }

    /// The running trial belongs to the tracker, which saves it again on
    /// every poll: deleting or moving it would not stick.
    fn not_running(&self, trial_id: u64) -> Result<(), Msg> {
        if self.tracker.current().is_some_and(|t| t.id == trial_id) {
            return Err("error.currentTrialEdit".into());
        }
        Ok(())
    }

    fn delete_trial(&mut self, trial_id: u64) -> Result<(), Msg> {
        self.not_running(trial_id)?;
        self.store.delete_trial(trial_id)?;
        self.revisions.trials += 1;
        self.save();
        Ok(())
    }

    /// Leaves a finished trial out of the stats and the trend, or counts it
    /// again. The running trial is saved again on every poll from the
    /// tracker's copy, so the flag would not stick.
    fn set_excluded(&mut self, trial_id: u64, excluded: bool) -> Result<(), Msg> {
        if self.tracker.current().is_some_and(|t| t.id == trial_id) {
            return Err("error.currentTrialExclude".into());
        }
        self.store.set_excluded(trial_id, excluded)?;
        self.revisions.trials += 1;
        self.save();
        Ok(())
    }

    fn trend(&self) -> TrendView {
        let filter = &self.store.settings.trend;
        let route = filter
            .route
            .as_deref()
            .and_then(|id| self.store.route(id))
            .unwrap_or_else(|| self.store.active_route());
        let on_route: Vec<&Reference> = self
            .store
            .references
            .iter()
            .filter(|r| r.route_id == route.id)
            .collect();
        let reference = filter
            .reference
            .as_deref()
            .and_then(|id| on_route.iter().find(|r| r.id == id).copied())
            .or_else(|| self.store.active_reference(&route.id))
            .or_else(|| on_route.first().copied());
        TrendView {
            trend: route_trend(
                &route.id,
                &route.camps,
                &self.store.trials,
                reference,
                filter,
            ),
            route_id: route.id,
            references: on_route
                .iter()
                .map(|r| ReferenceChoice {
                    id: r.id.clone(),
                    name: r.name.clone(),
                    champion: r.champion.clone(),
                })
                .collect(),
            reference_id: reference.map(|r| r.id.clone()),
        }
    }

    fn reroute_trial(&mut self, trial_id: u64, route_id: &str) -> Result<(), Msg> {
        self.not_running(trial_id)?;
        self.store.reroute_trial(trial_id, route_id)?;
        self.revisions.trials += 1;
        self.save();
        Ok(())
    }

    /// The route the tracker is timing a trial on, if one is running.
    fn running_route(&self) -> Option<&str> {
        self.tracker.current().map(|t| t.route_id.as_str())
    }

    /// Camps of a route the running trial is on cannot change: its kills
    /// are counted against them.
    fn reorder_route(&mut self, route_id: &str, camps: Vec<Camp>) -> Result<(), Msg> {
        if self.running_route() == Some(route_id) {
            return Err("error.reorderRunningRoute".into());
        }
        self.store.reorder_route(route_id, camps)?;
        if self.store.selected_route.as_deref() == Some(route_id) {
            // No trial runs on it, so this closes nothing.
            let route = self.store.active_route();
            self.select_route(route);
        }
        self.save();
        Ok(())
    }

    /// The selected route and the running trial's route stay.
    fn delete_route(&mut self, route_id: &str, with_trials: bool) -> Result<(), Msg> {
        if self.store.active_route().id == route_id || self.running_route() == Some(route_id) {
            return Err("error.deleteSelectedRoute".into());
        }
        self.store.delete_route(route_id, with_trials)?;
        // Its trials may have gone with it.
        self.revisions.trials += 1;
        self.save();
        Ok(())
    }

    fn snapshot(&self) -> Snapshot {
        let route = self.store.active_route();
        let current = self.tracked();
        let past: Vec<&Trial> = self
            .store
            .trials
            .iter()
            .rev()
            .filter(|t| t.route_id == route.id && Some(t.id) != current.map(|c| c.id))
            .collect();
        let len = self.history_len.on(&route.id).unwrap_or(past.len());
        let history = past.iter().take(len).map(|t| self.view(t)).collect();
        let history_ids = past.iter().map(|t| t.id).collect();
        let reference = self.store.active_reference(&route.id);
        let stats = route_stats(
            &route.id,
            &route.camps,
            &self.store.trials,
            reference,
            &self.store.settings.stats,
            local_day_start(now_ms(), self.utc_offset_min),
        );
        Snapshot {
            connected: self.connected,
            other_mode: self.other_mode.clone(),
            game_time: self.game_time,
            trial_time: self.game_time.zip(current).map(|(g, t)| g - t.started_at),
            routes: self.store.all_routes(),
            route_uses: self
                .store
                .routes
                .iter()
                .map(|r| self.store.route_use(&r.id))
                .collect(),
            references: self
                .store
                .references
                .iter()
                .filter(|r| r.route_id == route.id)
                .cloned()
                .collect(),
            reference_id: reference.map(|r| r.id.clone()),
            current: current.map(|t| self.view(t)),
            history,
            history_ids,
            stats_filter: self.store.settings.stats.clone(),
            stats,
            trend_filter: self.store.settings.trend.clone(),
            trend: self.trend(),
            route,
            record_trials: self.store.settings.record_trials,
            awaiting_reset: self.store.settings.record_trials
                && self.skip
                && self.connected
                && self.other_mode.is_none(),
            recording: self.recorder.status(&self.store.settings.recording),
            language: self.store.settings.language.clone(),
            carry_over_error: self.carry_over_error.clone(),
        }
    }

    /// Shows the latest `len` trials of the selected route in the history
    /// (`None`: all of them), at least `HISTORY_PAGE`, until another route is
    /// selected. Kept for this run only.
    fn set_history_len(&mut self, len: Option<usize>) {
        self.history_len = HistoryLen {
            route_id: self.store.active_route().id,
            len: len.map(|n| n.max(HISTORY_PAGE)),
        };
    }

    /// `<prefix>-<ms>` for a new route or reference: the time now, moved on
    /// while a route or reference has it (two saved in one millisecond, or
    /// the clock set back, gave two the same id).
    fn new_id(&self, prefix: &str) -> String {
        let taken = |id: &str| {
            self.store.routes.iter().any(|r| r.id == id)
                || self.store.references.iter().any(|r| r.id == id)
        };
        let mut ms = now_ms();
        loop {
            let id = format!("{prefix}-{ms}");
            if !taken(&id) {
                return id;
            }
            ms += 1;
        }
    }

    fn add_reference(&mut self, reference: Reference) {
        self.store.selected_reference = Some(reference.id.clone());
        self.store.references.push(reference);
        self.revisions.references += 1;
        self.save();
    }

    /// Makes a reference from a completed trial and selects it: one of the
    /// history, or the running one once completed (it is saved by then).
    fn reference_from_trial(&mut self, trial_id: u64, name: &str) -> Result<(), Msg> {
        let trial = self
            .store
            .trials
            .iter()
            .find(|t| t.id == trial_id)
            .ok_or("error.trialNotFound")?;
        let camps = self.store.route(&trial.route_id).map(|r| r.camps);
        if camps.is_some_and(|c| trial.spawned_kills(&c) < trial.kills.len()) {
            return Err("error.referenceEarlyKill".into());
        }
        let reference = trial
            .to_reference(self.new_id("ref"), reference_name(name))
            .ok_or("error.referenceNotCompleted")?;
        self.add_reference(reference);
        Ok(())
    }

    /// Saves a typed-in reference for the active route and selects it.
    fn save_reference(&mut self, form: &ReferenceForm) -> Result<(), FormError> {
        let route = self.store.active_route();
        if form.times.len() != route.camps.len() {
            return Err("error.timesPerCamp".into());
        }
        let (kills, fight_starts) = parse_reference_times(&form.times, &form.starts)?;
        let (video_url, video_anchor) = parse_reference_video(&form.video_url, &form.video_anchor)?;
        self.add_reference(Reference {
            id: self.new_id("ref"),
            route_id: route.id,
            name: reference_name(&form.name),
            kills,
            fight_start_sources: manual_sources(&fight_starts),
            fight_starts,
            video_url,
            video_anchor,
            video_offset: None,
            champion: parse_champion(&form.champion),
        });
        Ok(())
    }

    /// Overwrites a saved reference with the form and selects it; its id
    /// and route stay.
    fn update_reference(&mut self, id: String, form: &ReferenceForm) -> Result<(), FormError> {
        self.store.update_reference(
            &id,
            reference_name(&form.name),
            &form.champion,
            &form.times,
            &form.starts,
            (&form.video_url, &form.video_anchor),
        )?;
        self.store.selected_reference = Some(id);
        self.revisions.references += 1;
        self.save();
        Ok(())
    }

    fn delete_reference(&mut self, reference_id: &str) {
        self.store.references.retain(|r| r.id != reference_id);
        if self.store.selected_reference.as_deref() == Some(reference_id) {
            self.store.selected_reference = None;
        }
        self.revisions.references += 1;
        self.save();
    }

    fn select_reference(&mut self, reference_id: Option<String>) {
        self.store.selected_reference = reference_id;
        self.revisions.references += 1;
        self.save();
    }

    /// Turns recording on or off and keeps it for the next run. Turning it
    /// off finishes the recording being made.
    fn set_recording(&mut self, enabled: bool) {
        if self.store.settings.recording.enabled != enabled {
            self.note(now_ms(), Entry::Recording { on: enabled });
        }
        self.store.settings.recording.enabled = enabled;
        if !enabled {
            self.recorder.stop();
        }
        self.save();
    }

    /// Saves a new route from the form and selects it.
    fn save_route(&mut self, name: &str, camps: Vec<Camp>) -> Result<(), FormError> {
        let name = name.trim().to_string();
        if camps.is_empty() {
            return Err(FormError::at(Field::RouteCamps, "error.routeCampsPress"));
        }
        if name.is_empty() {
            return Err(FormError::at(Field::RouteName, "error.routeNameRequired"));
        }
        let route = Route {
            id: self.new_id("custom"),
            name,
            camps,
            builtin: false,
        };
        self.store.routes.push(route.clone());
        self.select_route(route);
        Ok(())
    }

    /// Marks the current camp as cleared now. A trial that is not recorded
    /// has no splits to change.
    fn manual_split(&mut self) {
        if self.tracked().is_some() {
            self.tracker.manual_split();
            self.record(None);
        }
    }

    /// Takes back the last kill of the recorded trial.
    fn undo_split(&mut self) {
        if self.tracked().is_some() {
            self.tracker.undo();
            self.record(None);
        }
    }

    /// Renames a user-made route; always allowed.
    fn rename_route(&mut self, route_id: &str, name: &str) -> Result<(), Msg> {
        self.store.rename_route(route_id, name)?;
        // The review names another route's trial by its route.
        self.revisions.route += 1;
        self.save();
        Ok(())
    }

    fn select_route(&mut self, route: Route) {
        let ms = now_ms();
        let from = self.store.active_route().id;
        self.note(
            ms,
            Entry::Route {
                from,
                to: route.id.clone(),
            },
        );
        let running = self.tracker.current().is_some();
        let closed = self.tracker.set_route(route.id.clone(), route.spawns());
        self.note_tracker(ms);
        self.store.selected_route = Some(route.id);
        self.revisions.route += 1;
        // The history starts short again, on this route and on coming back.
        self.history_len = HistoryLen::default();
        self.record(closed);
        // The trial had a kill (or gold gathered), so it was closed on the old
        // route: the next poll would start a trial mid-clear.
        if running && self.tracker.current().is_none() {
            self.set_skip(true, SkipCause::Route, ms);
        }
        self.save();
    }
}

/// What the window knows about where it runs, for the diagnostics export:
/// the WebView's user agent and, on Windows, the UA-CH platform version
/// (13 or more is Windows 11).
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowInfo {
    user_agent: String,
    platform_version: Option<String>,
    /// How far the window's clock is ahead of UTC: the log is in UTC, a bug
    /// report in local time.
    utc_offset_minutes: i32,
}

/// What a filter by champion keeps, without the champion's name.
fn champion_kind(filter: &ChampionFilter) -> &'static str {
    match filter {
        ChampionFilter::All => "all",
        ChampionFilter::Unknown => "unknown",
        ChampionFilter::Is(_) => "one",
    }
}

/// How many days and bytes of the log an export takes now.
#[derive(Serialize)]
struct DiagnosticsSummary {
    days: usize,
    bytes: u64,
}

/// Trials the export lists by their times, newest first.
const EXPORT_TRIALS: usize = 20;

impl App {
    /// `about.json` of the diagnostics export: versions, settings, counts of
    /// what is saved, and the times of the latest trials to match the log
    /// against. Ids and numbers only: no route, reference or champion
    /// names, no recordings.
    fn about(&self, window: &WindowInfo, now: u64) -> serde_json::Value {
        let trials = &self.store.trials;
        let count = |status| trials.iter().filter(|t| t.status == status).count();
        let mut by_route = std::collections::BTreeMap::<&str, usize>::new();
        for trial in trials {
            *by_route.entry(&trial.route_id).or_default() += 1;
        }
        let recent: Vec<serde_json::Value> = trials
            .iter()
            .rev()
            .take(EXPORT_TRIALS)
            .map(|t| {
                serde_json::json!({
                    "id": t.id,
                    "route_id": t.route_id,
                    "status": t.status,
                    "started_at": t.started_at,
                    "started_at_ms": t.started_at_ms,
                    "kills": t.kills,
                    "hits": t.hits,
                    "excluded": t.excluded,
                    "recorded": t.recording.is_some(),
                })
            })
            .collect();
        // Field by field, not the whole `Settings`: a filter may hold a
        // champion's name, and a string added later must not slip in.
        let settings = &self.store.settings;
        serde_json::json!({
            "format": 1,
            "exported_at": capture::format_utc_ms(now),
            "utc_offset_minutes": window.utc_offset_minutes,
            "app_version": env!("CARGO_PKG_VERSION"),
            "os": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
            "webview": tauri::webview_version().ok(),
            "window": {
                "user_agent": window.user_agent,
                "platform_version": window.platform_version,
            },
            "settings": {
                "detect": settings.detect,
                "record_trials": settings.record_trials,
                "recording": settings.recording,
                "language": settings.language,
                "stats": {
                    "champion": champion_kind(&settings.stats.champion),
                    "period": settings.stats.period,
                    "include_aborted": settings.stats.include_aborted,
                },
                "trend": {
                    "route": settings.trend.route,
                    "champion": champion_kind(&settings.trend.champion),
                    "n": settings.trend.n,
                    "reference": settings.trend.reference,
                },
            },
            "state": {
                "connected": self.connected,
                "other_mode": self.other_mode,
                "skip": self.skip,
                "running_trial": self.tracker.current().map(|t| t.id),
            },
            "store": {
                "user_routes": self.store.routes.len(),
                "references": self.store.references.len(),
                "selected_route": self.store.selected_route,
                "selected_reference": self.store.selected_reference,
                "trials": trials.len(),
                "completed": count(model::TrialStatus::Completed),
                "aborted": count(model::TrialStatus::Aborted),
                "excluded": trials.iter().filter(|t| t.excluded).count(),
                "trials_by_route": by_route,
                "recent_trials": recent,
            },
        })
    }
}

/// What an export would take now, for the dialog that asks first.
#[tauri::command]
fn diagnostics_summary(app: Shared) -> Result<DiagnosticsSummary, Msg> {
    let app = app.lock().map_err(Msg::internal)?;
    let files = app.log.recent(now_ms());
    Ok(DiagnosticsSummary {
        days: files.len(),
        bytes: files.iter().map(|f| f.2).sum(),
    })
}

/// The diagnostics zip's suggested name, stamped in the window's local time
/// like the clock the user reads (the day files inside stay in UTC).
fn diagnostics_file_name(now_ms: u64, utc_offset_minutes: i32) -> String {
    let local = now_ms as i64 + i64::from(utc_offset_minutes) * 60_000;
    format!(
        "jungle-lap-diagnostics-{}.zip",
        capture::recording_id(local.max(0) as u64)
    )
}

/// Asks where to save, then writes the diagnostics zip there
/// (`diag::export`). Returns the file's name (not the folder, which holds
/// the Windows user name and ends up in screenshots), or `None` when the
/// user cancelled. Nothing is sent anywhere.
#[tauri::command]
async fn export_diagnostics(handle: AppHandle, window: WindowInfo) -> Result<Option<String>, Msg> {
    use tauri_plugin_dialog::DialogExt;
    let now = now_ms();
    let name = diagnostics_file_name(now, window.utc_offset_minutes);
    let (about, files) = {
        let state = handle.state::<Mutex<App>>();
        let app = state.lock().map_err(Msg::internal)?;
        (app.about(&window, now), app.log.recent(now))
    };
    // Downloads, not the dialog's default Documents: on many Windows PCs
    // Documents is synced to OneDrive, which would upload the zip.
    let downloads = handle.path().download_dir().ok();
    let dialog = handle.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let file = dialog.dialog().file();
        let file = match downloads {
            Some(dir) => file.set_directory(dir),
            None => file,
        };
        file.set_file_name(name)
            .add_filter("ZIP", &["zip"])
            .blocking_save_file()
    })
    .await
    .map_err(Msg::internal)?;
    let Some(picked) = picked else {
        return Ok(None);
    };
    let out = picked.into_path().map_err(Msg::internal)?;
    let name = out
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let written = out.clone();
    tauri::async_runtime::spawn_blocking(move || diag::export(about, &files, &written))
        .await
        .map_err(Msg::internal)?
        .map_err(|e| Msg::new("error.exportDiagnostics").with("detail", e.to_string()))?;
    let state = handle.state::<Mutex<App>>();
    state.lock().map_err(Msg::internal)?.last_export = Some(out);
    Ok(Some(name))
}

/// Shows the zip written last in the file manager, selected.
#[tauri::command]
fn reveal_diagnostics(handle: AppHandle, app: Shared) -> Result<(), Msg> {
    let path = app
        .lock()
        .map_err(Msg::internal)?
        .last_export
        .clone()
        .ok_or_else(|| Msg::new("error.revealDiagnostics").with("detail", "no zip written yet"))?;
    handle
        .opener()
        .reveal_item_in_dir(path)
        .map_err(|e| Msg::new("error.revealDiagnostics").with("detail", e.to_string()))
}

type Shared<'a> = State<'a, Mutex<App>>;

/// Runs `f` on the app and returns the snapshot after it. The error is a
/// `Msg`, or a `FormError` for the commands of a form (it names the field).
fn with_app<T, E: From<Msg>>(
    app: &Shared,
    f: impl FnOnce(&mut App) -> Result<T, E>,
) -> Result<Snapshot, E> {
    let mut app = app.lock().map_err(|e| E::from(Msg::internal(e)))?;
    let done = f(&mut app);
    // The split buttons' decisions; the other commands log theirs as they go.
    app.note_tracker(now_ms());
    // Also after a refused command: it may have changed something first.
    app.notify();
    done?;
    Ok(app.snapshot())
}

/// `utc_offset_minutes`: how far the window's clock is ahead of UTC, for
/// the stats' "today".
#[tauri::command]
fn get_snapshot(app: Shared, utc_offset_minutes: Option<i32>) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        if let Some(offset) = utc_offset_minutes {
            a.utc_offset_min = offset;
            if a.clock_noted != Some(offset) {
                a.clock_noted = Some(offset);
                let clock = Entry::Clock {
                    utc_offset_minutes: offset,
                };
                a.note(now_ms(), clock);
            }
        }
        Ok::<_, Msg>(())
    })
}

/// Sets the window's language ("ja", "en", ...; `None` follows the OS) and
/// keeps it for the next run. Which codes exist is the window's to know.
#[tauri::command]
fn set_language(app: Shared, language: Option<String>) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        a.note(
            now_ms(),
            Entry::Language {
                to: language.clone(),
            },
        );
        a.store.settings.language = language;
        a.save();
        Ok::<_, Msg>(())
    })
}

/// Sets what the stats count and keeps it for the next run.
#[tauri::command]
fn set_stats_filter(app: Shared, filter: StatsFilter) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        a.store.settings.stats = filter;
        a.save();
        Ok(())
    })
}

/// Sets what the trend shows and keeps it for the next run.
#[tauri::command]
fn set_trend_filter(app: Shared, filter: TrendFilter) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        if filter.n == 0 {
            return Err("error.trendCount".into());
        }
        a.store.settings.trend = filter;
        a.save();
        Ok(())
    })
}

/// Shows the latest `len` trials of the selected route in the history
/// (see `App::set_history_len`).
#[tauri::command]
fn set_history_len(app: Shared, len: Option<usize>) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        a.set_history_len(len);
        Ok::<_, Msg>(())
    })
}

/// Leaves a finished trial out of the stats and the trend, or counts it
/// again (see `App::set_excluded`). It stays in the history.
#[tauri::command]
fn set_trial_excluded(app: Shared, trial_id: u64, excluded: bool) -> Result<Snapshot, Msg> {
    with_app(&app, |a| a.set_excluded(trial_id, excluded))
}

/// Turns trials on or off (see `App::set_record_trials`).
#[tauri::command]
fn set_record_trials(app: Shared, enabled: bool) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        a.set_record_trials(enabled);
        Ok(())
    })
}

/// Turns recording on or off and keeps it for the next run. Turning it off
/// finishes the recording being made.
#[tauri::command]
fn set_recording(app: Shared, enabled: bool) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        a.set_recording(enabled);
        Ok(())
    })
}

#[tauri::command]
fn select_route(app: Shared, route_id: String) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        let route = a.store.route(&route_id).ok_or("error.routeNotFound")?;
        a.select_route(route);
        Ok(())
    })
}

#[tauri::command]
fn save_route(app: Shared, name: String, camps: Vec<Camp>) -> Result<Snapshot, FormError> {
    with_app(&app, |a| a.save_route(&name, camps))
}

/// Renames a user-made route; always allowed.
#[tauri::command]
fn rename_route(app: Shared, route_id: String, name: String) -> Result<Snapshot, Msg> {
    with_app(&app, |a| a.rename_route(&route_id, &name))
}

/// Replaces a user-made route's camps while nothing uses it.
#[tauri::command]
fn reorder_route(app: Shared, route_id: String, camps: Vec<Camp>) -> Result<Snapshot, Msg> {
    with_app(&app, |a| a.reorder_route(&route_id, camps))
}

/// Deletes a user-made route, with its trials when `with_trials`. A route
/// with a reference stays. Recordings are never touched.
#[tauri::command]
fn delete_route(app: Shared, route_id: String, with_trials: bool) -> Result<Snapshot, Msg> {
    with_app(&app, |a| a.delete_route(&route_id, with_trials))
}

#[tauri::command]
fn select_reference(app: Shared, reference_id: Option<String>) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        a.select_reference(reference_id);
        Ok(())
    })
}

fn reference_name(name: &str) -> String {
    match name.trim() {
        "" => "お手本".to_string(),
        n => n.to_string(),
    }
}

/// What the reference form sends: a kill and an optional fight start (blank
/// when unknown) per camp as typed ("1:42.3"), an optional champion, and an
/// optional YouTube video with the video time where the first camp's fight
/// starts (see `Reference::video_anchor`).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReferenceForm {
    name: String,
    champion: String,
    times: Vec<String>,
    starts: Vec<String>,
    video_url: String,
    video_anchor: String,
}

/// Saves a typed-in reference for the active route and selects it.
#[tauri::command]
fn save_reference(app: Shared, form: ReferenceForm) -> Result<Snapshot, FormError> {
    with_app(&app, |a| a.save_reference(&form))
}

/// Turns a completed trial into a reference for its route and selects it.
#[tauri::command]
fn reference_from_trial(app: Shared, trial_id: u64, name: String) -> Result<Snapshot, Msg> {
    with_app(&app, |a| a.reference_from_trial(trial_id, &name))
}

/// Overwrites a saved reference with the form and selects it; its id and
/// route stay.
#[tauri::command]
fn update_reference(app: Shared, id: String, form: ReferenceForm) -> Result<Snapshot, FormError> {
    with_app(&app, |a| a.update_reference(id, &form))
}

#[tauri::command]
fn delete_reference(app: Shared, reference_id: String) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        a.delete_reference(&reference_id);
        Ok(())
    })
}

/// Opens a reference's video at video second `at` in the default browser.
/// Only a YouTube watch URL built from the stored video id is ever opened.
#[tauri::command]
fn open_reference_video(
    handle: AppHandle,
    app: Shared,
    reference_id: String,
    at: f64,
) -> Result<(), Msg> {
    let url = {
        let app = app.lock().map_err(Msg::internal)?;
        let reference = app
            .store
            .references
            .iter()
            .find(|r| r.id == reference_id)
            .ok_or("error.referenceNotFound")?;
        let id = youtube_video_id(
            reference
                .video_url
                .as_deref()
                .ok_or("error.referenceNoVideo")?,
        )?;
        youtube_url_at(&id, at)
    };
    handle
        .opener()
        .open_url(url, None::<&str>)
        .map_err(|e| Msg::new("error.openBrowser").with("detail", e.to_string()))
}

/// Deletes a finished trial from the history and the stats. Its recording
/// and any reference made from it stay.
#[tauri::command]
fn delete_trial(app: Shared, trial_id: u64) -> Result<Snapshot, Msg> {
    with_app(&app, |a| a.delete_trial(trial_id))
}

/// Files a finished trial under another route, keeping the order of its
/// kills: its camps are renamed in the new route's order.
#[tauri::command]
fn reroute_trial(app: Shared, trial_id: u64, route_id: String) -> Result<Snapshot, Msg> {
    with_app(&app, |a| a.reroute_trial(trial_id, &route_id))
}

/// A trial that is not recorded has no splits to change.
#[tauri::command]
fn manual_split(app: Shared) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        a.manual_split();
        Ok(())
    })
}

#[tauri::command]
fn undo_split(app: Shared) -> Result<Snapshot, Msg> {
    with_app(&app, |a| {
        a.undo_split();
        Ok(())
    })
}

async fn poll(handle: AppHandle) {
    let client = live::client();
    let mut last_emitted = None;
    loop {
        let sent = capture::ticks_now();
        let result = live::fetch(&client).await;
        // The game read its clock somewhere during the request; the middle
        // is the best guess, which takes out half the round trip.
        let read_at = sent + (capture::ticks_now() - sent) / 2;
        let snapshot = {
            let state = handle.state::<Mutex<App>>();
            let Ok(mut app) = state.lock() else { return };
            app.observe(result, now_ms(), read_at);
            app.notify();
            app.snapshot()
        };
        if last_emitted.as_ref() != Some(&snapshot) {
            let _ = handle.emit("snapshot", &snapshot);
            last_emitted = Some(snapshot);
        }
        tokio::time::sleep(POLL_INTERVAL).await;
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Before the plugins start, so the window state is read from the data
    // carried over. The data folder is named after the app, not the
    // identifier (migrate.rs); tauri.conf.json points Tauri's app config
    // and data folders at it too. When the copy fails, the run uses the
    // old folder and says so (`App::carried`).
    let base = dirs::data_dir().expect("no data directory for this user");
    let (data_dir, carry) = migrate::data_dir(&base);
    if let migrate::CarryOver::Failed(old, err) = &carry {
        eprintln!("could not copy data from {} ({err})", old.display());
    }
    // The window state plugin writes into this folder but creates only
    // Tauri's config folder, which is it only when the copy did not fail.
    if let Err(err) = std::fs::create_dir_all(&data_dir) {
        eprintln!("could not create {} ({err})", data_dir.display());
    }
    let window_state = data_dir.join(".window-state.json");
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        // Saves the window as it was on closing; it is restored (and checked
        // to fit a screen) in setup below, not as the plugin would. The
        // plugin joins the name to Tauri's config folder, which keeps an
        // absolute path as it is: the old folder when the copy failed.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_filename(window_state.to_string_lossy())
                .with_state_flags(placement::FLAGS)
                .skip_initial_state("main")
                .build(),
        )
        .setup(move |app| {
            if let Some(window) = app.get_webview_window("main") {
                placement::place(&window)?;
            }
            // appDirectoriesOverride and `dirs` name the same folder.
            debug_assert_eq!(
                app.path().app_data_dir().ok(),
                Some(base.join(migrate::DATA_DIR_NAME))
            );
            let path = data_dir.join("store.json");
            let recordings = review::recordings_dir(app.handle());
            let mut state = App::new(path, recordings);
            state.carried(&carry, now_ms());
            let handle = app.handle().clone();
            state.events = Some(Box::new(move |change| {
                let _ = handle.emit(changes::EVENT, change);
            }));
            let changes = state.recorder.changes();
            app.manage(Mutex::new(state));
            app.manage(Mutex::new(review::ReviewState::new(changes)));
            tauri::async_runtime::spawn(poll(app.handle().clone()));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            set_language,
            set_stats_filter,
            set_trend_filter,
            set_history_len,
            set_trial_excluded,
            set_record_trials,
            set_recording,
            select_route,
            save_route,
            rename_route,
            reorder_route,
            delete_route,
            select_reference,
            save_reference,
            reference_from_trial,
            update_reference,
            delete_reference,
            open_reference_video,
            delete_trial,
            reroute_trial,
            manual_split,
            undo_split,
            diagnostics_summary,
            export_diagnostics,
            reveal_diagnostics,
            review::review_trials,
            review::review_open,
            review::review_recorded,
            review::review_set_mark,
            review::review_undo_mark,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|handle, event| {
            // Finish the video and its files before the process goes.
            if let RunEvent::Exit = event
                && let Ok(mut app) = handle.state::<Mutex<App>>().lock()
            {
                app.recorder.stop();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use live::Reading;
    use tracker::Sample;

    /// Kiba's export at 00:39 in Japan was named 20261205-153959-670 (UTC).
    #[test]
    fn the_diagnostics_zip_is_named_in_local_time() {
        let now = 1_796_485_199_670; // 2026-12-05T15:39:59.670Z
        assert_eq!(
            diagnostics_file_name(now, 0),
            "jungle-lap-diagnostics-20261205-153959-670.zip"
        );
        assert_eq!(
            diagnostics_file_name(now, 9 * 60),
            "jungle-lap-diagnostics-20261206-003959-670.zip"
        );
        assert_eq!(
            diagnostics_file_name(now, -5 * 60),
            "jungle-lap-diagnostics-20261205-103959-670.zip"
        );
    }

    fn app(name: &str) -> App {
        let dir = std::env::temp_dir().join(format!("jungle-clear-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        // A recordings folder of its own: nothing may be recorded into it
        // outside the practice tool (and on this OS, at all).
        App::new(dir.join("store.json"), Some(dir.join("recordings")))
    }

    /// A trial start, then one camp's gold well after every camp spawned,
    /// and quiet long enough for it to count as a kill.
    fn one_kill() -> Vec<Sample> {
        one_kill_from(0.0)
    }

    /// `one_kill` from game time `t0`. After an earlier `one_kill`, its
    /// first sample (the starting 500 gold) is a practice-tool reset.
    fn one_kill_from(t0: f64) -> Vec<Sample> {
        let passive = tracker::DetectConfig::default().passive_gold_per_sec;
        let at = |since: f64, extra: f64| Sample {
            game_time: t0 + since,
            gold: 500.0 + passive * since + extra,
            level: 1,
            creep_score: 0,
            health: None,
        };
        vec![
            at(0.0, 0.0),
            at(69.0, 0.0),
            at(70.0, 100.0),
            at(73.0, 100.0),
        ]
    }

    #[test]
    fn trials_off_save_nothing_and_stay_off() {
        let mut app = app("trials-off");
        app.set_record_trials(false);
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        // Neither the buttons nor a reset make a trial.
        app.tracker.manual_split();
        app.record(None);
        for s in one_kill_from(80.0) {
            app.observe(practice(s), 1, 0);
        }
        assert!(app.store.trials.is_empty());
        let snapshot = app.snapshot();
        assert!(snapshot.connected);
        assert!(!snapshot.record_trials);
        assert!(!snapshot.awaiting_reset);
        assert!(snapshot.current.is_none());
        assert_eq!(snapshot.trial_time, None);
        assert_eq!(snapshot.recording.recording, None);
        assert!(!app.path.with_file_name("recordings").exists());
        // Kept for the next run, still with no trial.
        let saved = Store::load(&app.path);
        assert!(!saved.settings.record_trials);
        assert!(saved.trials.is_empty());
    }

    #[test]
    fn turning_trials_off_aborts_the_running_one() {
        let mut app = app("trials-off-mid");
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials[0].status, model::TrialStatus::InProgress);
        app.set_record_trials(false);
        assert_eq!(app.store.trials.len(), 1);
        assert_eq!(app.store.trials[0].status, model::TrialStatus::Aborted);
        assert_eq!(app.store.trials[0].kills.len(), 1);
        // The rest of the game is not recorded.
        for s in one_kill_from(80.0) {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials.len(), 1);
        assert_eq!(
            Store::load(&app.path).trials[0].status,
            model::TrialStatus::Aborted
        );
    }

    #[test]
    fn turning_trials_on_waits_for_the_next_reset() {
        let mut app = app("trials-on-mid");
        app.set_record_trials(false);
        let first = one_kill();
        app.observe(practice(first[0]), 1, 0);
        app.set_record_trials(true);
        for s in &first[1..] {
            app.observe(practice(*s), 1, 0);
        }
        // The trial that began while off is neither saved nor shown.
        assert!(app.store.trials.is_empty());
        let snapshot = app.snapshot();
        assert!(snapshot.record_trials);
        assert!(snapshot.awaiting_reset);
        assert!(snapshot.current.is_none());
        app.tracker.manual_split();
        app.record(None);
        assert!(app.store.trials.is_empty());
        // The reset starts the first recorded trial.
        for s in one_kill_from(80.0) {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials.len(), 1);
        assert_eq!(app.store.trials[0].started_at, 80.0);
        assert_eq!(app.store.trials[0].kills, [150.0]);
        let snapshot = app.snapshot();
        assert!(!snapshot.awaiting_reset);
        assert_eq!(
            snapshot.current.map(|c| c.trial.id),
            Some(app.store.trials[0].id)
        );
    }

    #[test]
    fn trials_turned_on_between_games_start_with_the_game() {
        let mut app = app("trials-on-idle");
        app.set_record_trials(false);
        app.set_record_trials(true);
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials.len(), 1);
        assert!(!app.snapshot().awaiting_reset);
    }

    /// Every line the app logged, as JSON.
    fn log_lines(app: &App) -> Vec<serde_json::Value> {
        let dir = app.path.with_file_name(diag::DIR);
        let mut files: Vec<_> = std::fs::read_dir(dir)
            .unwrap()
            .flatten()
            .map(|e| e.path())
            .collect();
        files.sort();
        files
            .iter()
            .flat_map(|f| {
                std::fs::read_to_string(f)
                    .unwrap()
                    .lines()
                    .map(|l| serde_json::from_str(l).unwrap())
                    .collect::<Vec<_>>()
            })
            .collect()
    }

    /// What the log says, as "kind" or "kind:event" per line, after the start.
    fn log_kinds(app: &App) -> Vec<String> {
        log_lines(app)
            .iter()
            .map(|l| match l["event"].as_str() {
                Some(event) => format!("{}:{event}", l["kind"].as_str().unwrap()),
                None => l["kind"].as_str().unwrap().to_string(),
            })
            .filter(|k| k != "start")
            .collect()
    }

    /// The case of PR #16 reads off the log: the route chosen after the
    /// reset, and the trial kept on it.
    #[test]
    fn the_log_shows_a_route_chosen_after_the_reset() {
        let mut app = app("log-route");
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        let reset = one_kill_from(80.0);
        app.observe(practice(reset[0]), 1, 0);
        let custom = Route {
            id: "custom-1".into(),
            name: "My secret route".into(),
            camps: vec![Camp::Blue, Camp::Gromp],
            builtin: false,
        };
        app.store.routes.push(custom.clone());
        app.select_route(custom);
        assert_eq!(
            log_kinds(&app),
            [
                "poll",
                "tracker:trial_start",
                "poll",
                "poll",
                "poll",
                "tracker:kill",
                "poll",
                "tracker:reset",
                "tracker:trial_end",
                "tracker:trial_start",
                "route",
                "tracker:trial_rerouted",
            ]
        );
        let lines = log_lines(&app);
        let find = |kind: &str| {
            lines
                .iter()
                .find(|l| l["kind"] == kind || l["event"] == kind)
        };
        assert_eq!(find("route").unwrap()["to"], "custom-1");
        assert_eq!(
            find("reset").unwrap()["causes"],
            serde_json::json!(["starting_gold"])
        );
        assert_eq!(find("poll").unwrap()["gold"], 500.0);
    }

    #[test]
    fn a_failed_carry_over_is_logged_without_its_path_and_shown() {
        let mut app = app("carry-over");
        let from = PathBuf::from("/Users/someone/AppData/dev.kumewata.junglelap");
        let err = std::io::Error::new(std::io::ErrorKind::StorageFull, "disk full");
        app.carried(&migrate::CarryOver::Failed(from, err), 1);

        assert_eq!(
            app.snapshot().carry_over_error.map(|m| m.key),
            Some("error.carryOver")
        );
        let text = std::fs::read_dir(app.path.with_file_name(diag::DIR))
            .unwrap()
            .flatten()
            .map(|e| std::fs::read_to_string(e.path()).unwrap())
            .collect::<String>();
        let line = text
            .lines()
            .find(|l| l.contains("carry_over"))
            .expect("a carry_over line");
        let line: serde_json::Value = serde_json::from_str(line).unwrap();
        assert_eq!(line["from"], "dev.kumewata.junglelap");
        assert_eq!(line["copied"], false);
        assert_eq!(line["error"], "StorageFull");
        assert!(!text.contains("someone"), "{text}");
    }

    #[test]
    fn nothing_to_carry_over_logs_nothing() {
        let mut app = app("carry-nothing");
        app.carried(&migrate::CarryOver::Nothing, 1);
        assert!(app.snapshot().carry_over_error.is_none());
    }

    #[test]
    fn the_log_holds_no_names() {
        let mut app = app("log-names");
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        let route = Route {
            id: "custom-2".into(),
            name: "Secret route".into(),
            camps: vec![Camp::Blue],
            builtin: false,
        };
        app.store.routes.push(route.clone());
        app.select_route(route);
        let text = std::fs::read_dir(app.path.with_file_name(diag::DIR))
            .unwrap()
            .flatten()
            .map(|e| std::fs::read_to_string(e.path()).unwrap())
            .collect::<String>();
        for name in ["Talon", "Secret"] {
            assert!(!text.contains(name), "{name} in {text}");
        }
        // The stats and the trend filtered by a champion (PR #20 review H1).
        app.store.settings.stats.champion = ChampionFilter::Is("Talon".into());
        app.store.settings.trend.champion = ChampionFilter::Is("Talon".into());
        let about = app.about(
            &WindowInfo {
                user_agent: "UA".into(),
                platform_version: None,
                utc_offset_minutes: 540,
            },
            1,
        );
        assert_eq!(about["settings"]["stats"]["champion"], "one");
        assert_eq!(about["utc_offset_minutes"], 540);
        let about = about.to_string();
        for name in ["Talon", "Secret"] {
            assert!(!about.contains(name), "{name} in {about}");
        }
    }

    /// How much the log takes for real play: the probe run with health
    /// (two full clears and a reset, about 10 minutes of the practice tool
    /// at 250 ms a poll), fed as the poll loop would.
    #[test]
    fn the_log_of_a_real_run_keeps_a_fraction_of_the_polls() {
        let mut app = app("log-volume");
        let fixture = include_str!("../fixtures/probe-run-hp1.csv");
        let mut polls = 0;
        for (i, line) in fixture.lines().enumerate() {
            let ms = 1_000_000 + i as u64 * 250;
            if line == "-" {
                app.observe(Err(live::Failure::Connect), ms, 0);
                continue;
            }
            let f: Vec<f64> = line.split(',').map(|v| v.parse().unwrap()).collect();
            let sample = Sample {
                game_time: f[0],
                gold: f[1],
                level: f[2] as u32,
                creep_score: f[3] as u32,
                health: (f.len() == 6).then(|| tracker::Health {
                    current: f[4],
                    max: f[5],
                }),
            };
            polls += 1;
            app.observe(practice(sample), ms, 0);
        }
        let lines = log_lines(&app);
        let written = lines.iter().filter(|l| l["kind"] == "poll").count();
        let bytes: usize = lines.iter().map(|l| l.to_string().len() + 1).sum();
        let hours = polls as f64 * 0.25 / 3600.0;
        println!(
            "polls {polls}, written {written} ({:.0}%), {bytes} bytes, {:.0} KB/hour",
            100.0 * written as f64 / polls as f64,
            bytes as f64 / hours / 1000.0
        );
        assert!(written * 2 < polls, "{written} of {polls}");
    }

    /// Hours without a game must not fill the log: a run of failures is
    /// written when it starts, changes kind, and makes the game count as gone.
    #[test]
    fn a_run_of_failed_polls_is_written_a_few_times() {
        let mut app = app("log-failures");
        for _ in 0..20 {
            app.observe(Err(live::Failure::Connect), 1, 0);
        }
        app.observe(Err(live::Failure::NotReady), 1, 0);
        app.observe(Err(live::Failure::NotReady), 1, 0);
        let streaks: Vec<(String, u64)> = log_lines(&app)
            .iter()
            .filter(|l| l["kind"] == "poll_failed")
            .map(|l| {
                (
                    l["failure"].as_str().unwrap().to_string(),
                    l["streak"].as_u64().unwrap(),
                )
            })
            .collect();
        assert_eq!(
            streaks,
            [
                ("connect".to_string(), 1),
                ("connect".to_string(), u64::from(DISCONNECT_AFTER)),
                ("not_ready".to_string(), 21),
            ]
        );
    }

    fn practice(sample: Sample) -> Result<Reading, live::Failure> {
        Ok(Reading::Practice {
            sample,
            champion: Some("Talon".to_string()),
        })
    }

    #[test]
    fn practice_tool_records_a_kill() {
        let mut app = app("practice");
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials.len(), 1);
        assert_eq!(app.store.trials[0].kills.len(), 1);
        let snapshot = app.snapshot();
        assert!(snapshot.connected);
        assert_eq!(snapshot.other_mode, None);
    }

    /// Which kinds `take_changes` reports, as (trials, recordings, route,
    /// references); `None` when it reports nothing.
    fn told(app: &mut App) -> Option<(bool, bool, bool, bool)> {
        app.take_changes()
            .map(|c| (c.trials, c.recordings, c.route, c.references))
    }

    /// The window is told when a trial joins the review's list (it ends) or
    /// is first saved, and not on every kill of a running one (DESIGN.md
    /// 「状態と読み直し」).
    #[test]
    fn the_window_is_told_what_changed_once() {
        let mut app = app("told");
        assert_eq!(told(&mut app), None);
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        // First saved with its first kill: it ends the span of the trial
        // before it (`review::next_start`).
        assert_eq!(app.store.trials.len(), 1);
        assert_eq!(told(&mut app), Some((true, false, false, false)));
        // Its next kill changes no list the window reads again.
        for s in one_kill_from(0.0)[2..].iter().map(|s| Sample {
            game_time: s.game_time + 30.0,
            gold: s.gold + 300.0,
            ..*s
        }) {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials[0].kills.len(), 2);
        assert_eq!(told(&mut app), None);
        // A reset ends it: it is saved as aborted, a finished trial.
        for s in one_kill_from(80.0) {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(told(&mut app), Some((true, false, false, false)));
        assert_eq!(told(&mut app), None);
        let finished = app.store.trials[0].id;
        app.set_excluded(finished, true).unwrap();
        assert_eq!(told(&mut app), Some((true, false, false, false)));
        app.delete_trial(finished).unwrap();
        assert_eq!(told(&mut app), Some((true, false, false, false)));
        // A refused delete changes nothing.
        assert!(app.delete_trial(finished).is_err());
        assert_eq!(told(&mut app), None);
        app.select_route(app.store.route("red-6").unwrap());
        let (_, _, route, references) = told(&mut app).unwrap();
        assert!(route && !references);
        app.add_reference(Reference {
            id: "ref-1".into(),
            route_id: "red-6".into(),
            name: "A".into(),
            kills: Vec::new(),
            fight_starts: Vec::new(),
            fight_start_sources: Vec::new(),
            video_url: None,
            video_anchor: None,
            video_offset: None,
            champion: None,
        });
        assert_eq!(told(&mut app), Some((false, false, false, true)));
    }

    /// Taking back the only kill leaves no trial: the copy saved with the
    /// kill went to the history and, after a restart, stayed as aborted.
    #[test]
    fn undoing_the_only_kill_drops_the_saved_trial() {
        let mut app = app("undo-only-kill");
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials.len(), 1);
        let _ = told(&mut app);
        app.undo_split();
        assert!(app.store.trials.is_empty());
        assert_eq!(told(&mut app), Some((true, false, false, false)));
        assert!(Store::load(&app.path).trials.is_empty());
    }

    /// A run gives trial ids from its launch time up; the next run's ids
    /// never land on them, even with the clock set back.
    #[test]
    fn trial_ids_after_a_restart_never_land_on_saved_ones() {
        let first = app("ids-restart");
        let mut store = first.store.clone();
        let far = now_ms() + 3_600_000;
        store.trials = vec![Trial {
            id: far,
            route_id: "blue-6".into(),
            started_at: 0.0,
            started_at_ms: Some(far),
            kills: vec![60.0],
            hits: vec![None],
            status: model::TrialStatus::Aborted,
            marks: Vec::new(),
            recording: None,
            champion: None,
            excluded: false,
        }];
        store.save(&first.path).unwrap();
        let mut app = App::new(first.path.clone(), None);
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        let ids: Vec<u64> = app.store.trials.iter().map(|t| t.id).collect();
        assert_eq!(ids, [far, far + 1]);
    }

    /// The running trial stays current once completed, until the reset, and
    /// the review lists it then: completing it is told.
    #[test]
    fn completing_the_running_trial_is_told() {
        let mut app = app("told-complete");
        let first = app.store.active_route().camps[0];
        let route = Route {
            id: "custom-one".into(),
            name: "one".into(),
            camps: vec![first],
            builtin: false,
        };
        app.store.routes.push(route.clone());
        app.select_route(route);
        let _ = told(&mut app);
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        let current = app.tracker.current().cloned();
        assert_eq!(
            current.map(|t| t.status),
            Some(model::TrialStatus::Completed)
        );
        assert_eq!(told(&mut app), Some((true, false, false, false)));
    }

    /// 「この試行をお手本にする」 under the current trial: the running trial,
    /// completed and not yet closed by a reset, becomes the selected reference.
    #[test]
    fn the_running_trial_once_completed_becomes_the_reference() {
        let mut app = app("current-to-reference");
        let first = app.store.active_route().camps[0];
        let route = Route {
            id: "custom-one".into(),
            name: "one".into(),
            camps: vec![first],
            builtin: false,
        };
        app.store.routes.push(route.clone());
        app.select_route(route);
        let samples = one_kill();
        let (last, before) = samples.split_last().unwrap();
        for &s in before {
            app.observe(practice(s), 1, 0);
        }
        // Still running, its camp not counted yet: not a reference.
        let id = app.tracker.current().map(|t| t.id).unwrap();
        assert!(app.reference_from_trial(id, "").is_err());
        assert!(app.store.references.is_empty());
        app.observe(practice(*last), 1, 0);
        assert_eq!(
            app.tracker.current().map(|t| (t.id, t.status)),
            Some((id, model::TrialStatus::Completed))
        );
        app.reference_from_trial(id, "").unwrap();
        let reference = app.store.references.last().unwrap();
        assert_eq!(
            app.store.selected_reference.as_deref(),
            Some(reference.id.as_str())
        );
        assert_eq!(reference.name, "お手本");
        assert_eq!(reference.route_id, "custom-one");
        assert_eq!(reference.kills.len(), 1);
    }

    #[test]
    fn other_modes_record_nothing() {
        let mut app = app("other-mode");
        for _ in one_kill() {
            app.observe(Ok(Reading::OtherMode("CLASSIC".to_string())), 1, 0);
        }
        assert!(app.store.trials.is_empty());
        assert!(app.tracker.current().is_none());
        let snapshot = app.snapshot();
        assert!(snapshot.connected);
        assert_eq!(snapshot.other_mode.as_deref(), Some("CLASSIC"));
        assert_eq!(snapshot.game_time, None);
        assert!(snapshot.current.is_none());
        // Nor is the screen recorded.
        assert_eq!(snapshot.recording.recording, None);
        assert!(!app.path.with_file_name("recordings").exists());
    }

    #[test]
    fn leaving_the_practice_tool_closes_the_trial() {
        let mut app = app("leave-practice");
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        app.observe(Ok(Reading::OtherMode("CLASSIC".to_string())), 1, 0);
        assert!(app.tracker.current().is_none());
        assert_eq!(app.store.trials.len(), 1);
        // A manual split has no trial to go to.
        app.tracker.manual_split();
        assert!(app.tracker.current().is_none());
        // Back in the practice tool, recording resumes.
        app.observe(practice(one_kill()[0]), 1, 0);
        assert_eq!(app.snapshot().other_mode, None);
        assert!(app.tracker.current().is_some());
    }

    #[test]
    fn disconnect_clears_the_mode() {
        let mut app = app("disconnect-mode");
        app.observe(Ok(Reading::OtherMode("ARAM".to_string())), 1, 0);
        for _ in 0..DISCONNECT_AFTER {
            app.observe(Err(live::Failure::Connect), 1, 0);
        }
        let snapshot = app.snapshot();
        assert!(!snapshot.connected);
        assert_eq!(snapshot.other_mode, None);
    }

    #[test]
    fn the_selected_and_running_routes_stay() {
        use model::Camp::*;
        let mut app = app("route-edit");
        let mine = Route {
            id: "mine".into(),
            name: "mine".into(),
            camps: vec![Blue, Gromp],
            builtin: false,
        };
        app.store.routes.push(mine.clone());
        app.select_route(mine.clone());
        // A trial starts running on it.
        app.observe(practice(one_kill()[0]), 1, 0);
        assert!(app.reorder_route("mine", vec![Gromp, Blue]).is_err());
        assert!(app.delete_route("mine", true).is_err());
        assert_eq!(app.store.route("mine"), Some(mine.clone()));
        assert_eq!(app.snapshot().route_uses[0].route_id, "mine");

        // Selected but with no trial running, its camps can change.
        app.observe(Err(live::Failure::Connect), 1, 0);
        for _ in 0..DISCONNECT_AFTER {
            app.observe(Err(live::Failure::Connect), 1, 0);
        }
        app.reorder_route("mine", vec![Gromp, Blue]).unwrap();
        assert_eq!(app.snapshot().route.camps, [Gromp, Blue]);
        assert!(app.delete_route("mine", true).is_err());

        app.select_route(app.store.route("blue-6").unwrap());
        app.delete_route("mine", true).unwrap();
        assert!(app.snapshot().route_uses.is_empty());
        assert!(Store::load(&app.path).routes.is_empty());
    }

    #[test]
    fn the_trend_opens_on_the_trial_played_last() {
        let first = app("trend-open");
        let mut store = first.store.clone();
        let trial = |id: u64, route: &str, champion: &str, ms: u64| Trial {
            id,
            route_id: route.into(),
            started_at: 0.0,
            started_at_ms: Some(ms),
            kills: vec![60.0],
            hits: vec![None],
            status: model::TrialStatus::Aborted,
            marks: Vec::new(),
            recording: None,
            champion: Some(champion.into()),
            excluded: false,
        };
        // The red one was played last, though saved first.
        store.trials = vec![
            trial(2, "red-6", "Talon", 2_000),
            trial(1, "blue-6", "Kayn", 1_000),
        ];
        // Left on the blue route with Kayn and 5 trials last time.
        store.settings.trend = TrendFilter {
            route: Some("blue-6".into()),
            champion: stats::ChampionFilter::Is("Kayn".into()),
            n: 5,
            reference: None,
        };
        store.save(&first.path).unwrap();
        let app = App::new(first.path.clone(), None);
        let snapshot = app.snapshot();
        assert_eq!(snapshot.trend.route_id, "red-6");
        assert_eq!(
            snapshot.trend_filter.champion,
            stats::ChampionFilter::Is("Talon".into())
        );
        assert_eq!(snapshot.trend_filter.n, 5);
    }

    #[test]
    fn the_history_starts_short_and_shows_more_on_its_route_only() {
        let mut app = app("history-len");
        let blue = app.store.active_route().id;
        let other = app
            .store
            .all_routes()
            .into_iter()
            .find(|r| r.id != blue)
            .unwrap()
            .id;
        let trial = |id: u64, route: &str| Trial {
            id,
            route_id: route.into(),
            started_at: 0.0,
            started_at_ms: Some(id),
            kills: vec![60.0],
            hits: vec![None],
            status: model::TrialStatus::Aborted,
            marks: Vec::new(),
            recording: None,
            champion: None,
            excluded: false,
        };
        // 25 on the selected route (ids 1..=25), 3 on another.
        app.store.trials = (1..=25)
            .map(|id| trial(id, &blue))
            .chain((26..=28).map(|id| trial(id, &other)))
            .collect();
        let ids = |s: &Snapshot| s.history.iter().map(|t| t.trial.id).collect::<Vec<_>>();
        let snapshot = app.snapshot();
        assert_eq!(ids(&snapshot), (16..=25).rev().collect::<Vec<_>>());
        assert_eq!(snapshot.history_ids, (1..=25).rev().collect::<Vec<_>>());

        app.set_history_len(Some(20));
        assert_eq!(app.snapshot().history.len(), 20);
        // A new trial goes on top; the length asked for stays.
        app.store.trials.push(trial(29, &blue));
        let snapshot = app.snapshot();
        assert_eq!(snapshot.history.len(), 20);
        assert_eq!(snapshot.history[0].trial.id, 29);
        app.set_history_len(None);
        assert_eq!(app.snapshot().history.len(), 26);
        // Never fewer than the first page.
        app.set_history_len(Some(3));
        assert_eq!(app.snapshot().history.len(), HISTORY_PAGE);

        // Another route starts short, and so does this one on coming back.
        app.set_history_len(None);
        app.select_route(app.store.route(&other).unwrap());
        assert_eq!(ids(&app.snapshot()), [28, 27, 26]);
        app.select_route(app.store.route(&blue).unwrap());
        assert_eq!(app.snapshot().history.len(), HISTORY_PAGE);
        // However the route comes to change, the length asked for is its own.
        app.set_history_len(None);
        app.store.selected_route = Some(other);
        assert_eq!(app.snapshot().history.len(), 3);
        app.set_history_len(Some(20));
        app.store.selected_route = Some(blue);
        assert_eq!(app.snapshot().history.len(), HISTORY_PAGE);
    }

    #[test]
    fn finished_trials_can_be_excluded_and_the_trend_follows_its_route() {
        let mut app = app("exclude");
        app.tracker.feed(Sample {
            game_time: 0.0,
            gold: 500.0,
            level: 1,
            creep_score: 0,
            health: None,
        });
        let running = app.tracker.current().unwrap().clone();
        let finished = Trial {
            id: running.id + 1,
            route_id: "red-6".into(),
            kills: vec![60.0, 80.0, 100.0, 120.0, 140.0, 160.0],
            hits: vec![None; 6],
            status: model::TrialStatus::Completed,
            ..running.clone()
        };
        app.store.trials = vec![running.clone(), finished.clone()];
        assert!(app.set_excluded(running.id, true).is_err());
        assert_eq!(app.snapshot().trend.trend.counted, 1);
        app.set_excluded(finished.id, true).unwrap();
        let snapshot = app.snapshot();
        assert_eq!(snapshot.trend.route_id, "red-6");
        assert_eq!(snapshot.trend.trend.trials.len(), 1);
        assert_eq!(snapshot.trend.trend.counted, 0);
        assert_eq!(snapshot.stats.excluded, 1);
        assert!(Store::load(&app.path).trials[1].excluded);
        // Another route's trend, by the filter.
        app.store.settings.trend.route = Some("blue-6".into());
        assert_eq!(app.snapshot().trend.route_id, "blue-6");
        assert!(app.snapshot().trend.trend.trials.is_empty());
    }

    #[test]
    fn the_running_trial_can_be_neither_deleted_nor_moved() {
        let mut app = app("delete-move");
        app.tracker.feed(Sample {
            game_time: 0.0,
            gold: 500.0,
            level: 1,
            creep_score: 0,
            health: None,
        });
        let running = app.tracker.current().unwrap().clone();
        let finished = Trial {
            id: running.id + 1,
            kills: vec![80.0],
            hits: vec![None],
            status: model::TrialStatus::Aborted,
            ..running.clone()
        };
        app.store.trials = vec![running.clone(), finished.clone()];
        assert!(app.delete_trial(running.id).is_err());
        assert!(app.reroute_trial(running.id, "blue-6").is_err());
        assert_eq!(app.store.trials, [running.clone(), finished.clone()]);

        app.reroute_trial(finished.id, "blue-6").unwrap();
        assert_eq!(app.store.trials[1].route_id, "blue-6");
        app.delete_trial(finished.id).unwrap();
        assert_eq!(app.store.trials, [running]);
        // Both changes were saved.
        assert_eq!(Store::load(&app.path).trials.len(), 1);
    }

    /// Trials turned on in the middle of a practice game (seen while off).
    fn awaiting(name: &str) -> App {
        let mut app = app(name);
        app.set_record_trials(false);
        app.observe(practice(one_kill()[0]), 1, 0);
        app.set_record_trials(true);
        assert!(app.snapshot().awaiting_reset);
        app
    }

    /// The same game goes on with a kill and no reset: nothing may be saved
    /// or recorded. Then a reset starts the first recorded trial.
    fn rest_of_the_clear_then_a_reset(app: &mut App) {
        for s in one_kill_from(1.0) {
            app.observe(practice(s), 1, 0);
        }
        assert!(app.tracked().is_none(), "would record on Windows");
        assert!(app.store.trials.is_empty(), "saved before any reset");
        assert!(app.snapshot().awaiting_reset);
        for s in one_kill_from(80.0) {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials.len(), 1);
        assert_eq!(app.store.trials[0].started_at, 80.0);
        assert!(!app.snapshot().awaiting_reset);
    }

    /// Before the first kill, the route change keeps the running trial.
    #[test]
    fn choosing_a_route_while_awaiting_the_reset_keeps_waiting() {
        let mut app = awaiting("await-route");
        app.select_route(app.store.route("red-6").unwrap());
        rest_of_the_clear_then_a_reset(&mut app);
    }

    /// After a kill, the route change closes the trial and the next poll
    /// starts one without a reset (`before` is None): still waiting (F1).
    #[test]
    fn choosing_a_route_after_a_kill_while_awaiting_the_reset_keeps_waiting() {
        let mut app = awaiting("await-route-kill");
        for s in one_kill_from(1.0) {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.tracker.current().unwrap().kills.len(), 1);
        app.select_route(app.store.route("red-6").unwrap());
        assert!(app.tracker.current().is_none(), "the kill closes the trial");
        // The same clear goes on; its first poll starts a trial, no reset.
        for s in one_kill_from(75.0) {
            app.observe(practice(s), 1, 0);
        }
        assert!(app.tracked().is_none(), "would record on Windows");
        assert!(app.store.trials.is_empty(), "saved before any reset");
        assert!(app.snapshot().awaiting_reset);
        for s in one_kill_from(160.0) {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials.len(), 1);
        assert_eq!(app.store.trials[0].started_at, 160.0);
        assert!(!app.snapshot().awaiting_reset);
    }

    #[test]
    fn a_dropout_while_awaiting_the_reset_keeps_waiting() {
        let mut app = awaiting("await-dropout");
        for _ in 0..DISCONNECT_AFTER {
            app.observe(Err(live::Failure::Connect), 1, 0);
        }
        rest_of_the_clear_then_a_reset(&mut app);
    }

    #[test]
    fn trials_off_and_on_between_polls_wait_for_the_reset() {
        let mut app = app("off-on");
        app.observe(practice(one_kill()[0]), 1, 0);
        app.set_record_trials(false);
        app.set_record_trials(true);
        assert!(app.snapshot().awaiting_reset);
        rest_of_the_clear_then_a_reset(&mut app);
    }

    #[test]
    fn trials_on_during_a_dropout_wait_for_the_reset_of_the_same_game() {
        let mut app = app("on-in-dropout");
        app.set_record_trials(false);
        app.observe(practice(one_kill()[0]), 1, 0);
        for _ in 0..DISCONNECT_AFTER {
            app.observe(Err(live::Failure::Connect), 1, 0);
        }
        app.set_record_trials(true);
        rest_of_the_clear_then_a_reset(&mut app);
    }

    #[test]
    fn another_mode_ends_the_wait_without_saving_the_skipped_trial() {
        let mut app = awaiting("await-other");
        for s in &one_kill()[1..] {
            app.observe(practice(*s), 1, 0);
        }
        assert_eq!(app.tracker.current().unwrap().kills.len(), 1);
        app.observe(Ok(Reading::OtherMode("CLASSIC".to_string())), 1, 0);
        assert!(app.store.trials.is_empty());
        assert!(!app.snapshot().awaiting_reset);
    }

    #[test]
    fn a_new_game_after_a_dropout_ends_the_wait() {
        let mut app = app("await-new-game");
        app.set_record_trials(false);
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        app.set_record_trials(true);
        for _ in 0..DISCONNECT_AFTER {
            app.observe(Err(live::Failure::Connect), 1, 0);
        }
        // gameTime starts again: another game, recorded from its start.
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials.len(), 1);
        assert_eq!(app.store.trials[0].started_at, 0.0);
        assert!(!app.snapshot().awaiting_reset);
    }

    /// Kiba, 2026-12-05 16:47 (v0.2.0), with the values of its timeline.json:
    /// a clear on a red-start route, a reset, the jungle item, and the route
    /// switched to blue-6 while still in the shop. Before the fix the switch
    /// dropped the trial the reset began and the next poll started one 17.3 s
    /// after the reset, so blue was hit 38.5 s and died 59.7 s after the
    /// start. Now the trial moves to blue-6 and is timed from the reset.
    #[test]
    fn choosing_a_route_after_the_reset_keeps_the_reset_as_the_start() {
        // The same polls without the switch start at the reset.
        let trial = kiba_1647("route-kept", None);
        assert_eq!(trial.started_at, 652.68);
        let trial = kiba_1647("route-after-reset", Some("blue-6"));
        assert_eq!(trial.route_id, "blue-6");
        assert_eq!(trial.kills, vec![729.67]);
        assert_eq!(
            trial.started_at, 652.68,
            "started at the route switch: hit {:?}, kill {:?}",
            trial.hits, trial.kills
        );
    }

    /// The polls of Kiba's 16:47 trial, with `switch_to` chosen in the shop
    /// 17.3 s after the reset. Returns the saved trial.
    fn kiba_1647(name: &str, switch_to: Option<&str>) -> Trial {
        let mut app = app(name);
        app.select_route(app.store.route("red-6").unwrap());
        let at = |game_time: f64, gold: f64, level: u32, cs: u32, health: f64| Sample {
            game_time,
            gold,
            level,
            creep_score: cs,
            health: Some(tracker::Health {
                current: health,
                max: 700.0,
            }),
        };
        let feed = |app: &mut App, from: f64, to: f64, gold, level, cs, health| {
            let mut t = from;
            while t <= to + 1e-9 {
                app.observe(practice(at(t, gold, level, cs, health)), 1, 0);
                t += 0.27;
            }
        };
        feed(&mut app, 640.0, 652.41, 815.0, 4, 24, 700.0); // after the last camp
        feed(&mut app, 652.68, 655.32, 500.0, 1, 0, 700.0); // reset
        feed(&mut app, 655.59, 669.69, 50.0, 1, 0, 700.0); // the jungle item
        if let Some(route) = switch_to {
            app.select_route(app.store.route(route).unwrap());
        }
        feed(&mut app, 669.96, 708.2, 50.0, 1, 0, 700.0);
        feed(&mut app, 708.47, 729.4, 50.0, 1, 0, 600.0); // blue hits back
        feed(&mut app, 729.67, 735.0, 150.0, 2, 4, 600.0); // blue dies
        assert_eq!(app.store.trials.len(), 1, "{:?}", app.store.trials);
        app.store.trials[0].clone()
    }

    /// The rest of the clear after the poll that follows `one_kill()[2]`:
    /// passive gold off, a camp at 131 that is up 55 s after a start at 71.
    fn rest_of_the_clear(app: &mut App) {
        for (t, gold) in [
            (71.0, 640.0),
            (130.0, 640.0),
            (131.0, 740.0),
            (134.0, 740.0),
        ] {
            let s = Sample {
                game_time: t,
                gold,
                ..one_kill()[0]
            };
            app.observe(practice(s), 1, 0);
        }
    }

    /// F2: gold came in but is not a kill yet, and the route is chosen again.
    /// The trial is closed (its gold a kill) and the next poll starts one at
    /// 71 with no reset. It must not be saved: the next reset starts the
    /// next saved trial.
    #[test]
    fn a_route_change_that_closes_the_trial_waits_for_the_reset() {
        let mut app = app("route-close-waits");
        for s in &one_kill()[..3] {
            app.observe(practice(*s), 1, 0);
        }
        app.select_route(app.store.route("red-6").unwrap());
        assert!(app.snapshot().awaiting_reset);
        rest_of_the_clear(&mut app);
        let started: Vec<f64> = app.store.trials.iter().map(|t| t.started_at).collect();
        assert_eq!(started, vec![0.0], "{:?}", app.store.trials);
        assert_eq!(app.store.trials[0].kills, vec![70.0]);
        assert!(app.tracked().is_none(), "would record on Windows");
        for s in one_kill_from(200.0) {
            app.observe(practice(s), 1, 0);
        }
        let started: Vec<f64> = app.store.trials.iter().map(|t| t.started_at).collect();
        assert_eq!(started, vec![0.0, 200.0]);
        assert!(!app.snapshot().awaiting_reset);
    }

    /// F2 through a dropout in the middle of the same game.
    #[test]
    fn a_dropout_in_the_middle_of_a_clear_waits_for_the_reset() {
        let mut app = app("dropout-waits");
        for s in &one_kill()[..3] {
            app.observe(practice(*s), 1, 0);
        }
        for _ in 0..DISCONNECT_AFTER {
            app.observe(Err(live::Failure::Connect), 1, 0);
        }
        rest_of_the_clear(&mut app);
        assert!(app.snapshot().awaiting_reset);
        assert_eq!(app.store.trials.len(), 1, "{:?}", app.store.trials);
        assert_eq!(app.store.trials[0].started_at, 0.0);
        for s in one_kill_from(200.0) {
            app.observe(practice(s), 1, 0);
        }
        assert_eq!(app.store.trials.len(), 2);
        assert_eq!(app.store.trials[1].started_at, 200.0);
    }

    /// Leaving a game is a dropout too. Out of a game the screen does not
    /// say "from the next reset": the next game is recorded from its start.
    #[test]
    fn the_wait_is_shown_only_in_the_game() {
        let mut app = app("wait-shown-in-game");
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        for _ in 0..DISCONNECT_AFTER {
            app.observe(Err(live::Failure::Connect), 1, 0);
        }
        assert!(!app.snapshot().connected);
        assert!(!app.snapshot().awaiting_reset, "shown in the lobby");
        // Back in the same game: waiting for the reset.
        app.observe(practice(one_kill_from(75.0)[0]), 1, 0);
        assert!(app.snapshot().awaiting_reset);
        // Another game: recorded from its start.
        for _ in 0..DISCONNECT_AFTER {
            app.observe(Err(live::Failure::Connect), 1, 0);
        }
        for s in one_kill() {
            app.observe(practice(s), 1, 0);
        }
        assert!(!app.snapshot().awaiting_reset);
        let started: Vec<f64> = app.store.trials.iter().map(|t| t.started_at).collect();
        assert_eq!(started, vec![0.0, 0.0]);
    }

    /// The app opened in the middle of a practice game: the first poll is
    /// not at a reset, so nothing is saved until the next one.
    #[test]
    fn opening_the_app_mid_game_waits_for_the_reset() {
        let mut app = app("opened-mid-game");
        rest_of_the_clear(&mut app);
        assert!(app.store.trials.is_empty(), "{:?}", app.store.trials);
        assert!(app.tracked().is_none(), "would record on Windows");
        assert!(app.snapshot().awaiting_reset);
        for s in one_kill_from(200.0) {
            app.observe(practice(s), 1, 0);
        }
        let started: Vec<f64> = app.store.trials.iter().map(|t| t.started_at).collect();
        assert_eq!(started, vec![200.0]);
        assert!(!app.snapshot().awaiting_reset);
    }

    /// A first poll at the start of the game is the game's start.
    #[test]
    fn opening_the_app_at_the_start_of_a_game_records_from_it() {
        let mut app = app("opened-at-start");
        for s in one_kill_from(GAME_START_WITHIN) {
            app.observe(practice(s), 1, 0);
        }
        assert!(!app.snapshot().awaiting_reset);
        assert_eq!(app.store.trials.len(), 1);
        assert_eq!(app.store.trials[0].started_at, GAME_START_WITHIN);
    }
}
