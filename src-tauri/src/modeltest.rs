//! Random sequences of operations on the app, checked after every step
//! (DESIGN.md「操作の列を試すテスト」, docs/state-matrix/recording-trial.md):
//!
//! - the app agrees with `Model`, a small model of trials, recordings,
//!   routes and references written here from what the app promises;
//! - whatever the window reads again (`src/statechanged.ts`) changes only
//!   with a `state-changed` that makes it read it again.
//!
//! Recordings are made through `capture::fake`. `PROPTEST_CASES` sets how
//! many sequences run (`CASES` by default); a failure prints the shortest
//! sequence found that still fails.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use proptest::prelude::*;
use proptest::test_runner::{Config, TestCaseError, TestRunner};
use serde_json::Value;

use crate::capture::{self, fake};
use crate::live::{self, Reading};
use crate::model::{Camp, Trial, TrialStatus, builtin_routes};
use crate::review::{self, ReviewState};
use crate::store::Store;
use crate::tracker::{DetectConfig, Sample};
use crate::{App, DISCONNECT_AFTER, ReferenceForm};

/// Sequences a `cargo test` run tries unless `PROPTEST_CASES` says.
const CASES: u32 = 64;
/// Ticks between polls: more than `capture::SEARCH_EVERY` and the flush
/// interval, so every poll may start a recording and writes the timeline.
const TICK: i64 = 3 * capture::TICKS_PER_SEC;
const POLL_S: f64 = 3.0;
/// Bytes of each fake video, so that `Limit::KeepOne` holds one recording.
const VIDEO_BYTES: usize = 100_000;
const STARTING_GOLD: f64 = 500.0;

/// The size limit on recordings (`RecordSettings::max_total_gb`).
#[derive(Clone, Copy, Debug, PartialEq)]
enum Limit {
    Large,
    /// One recording of `VIDEO_BYTES` and its files fits, two do not.
    KeepOne,
    Zero,
}

impl Limit {
    fn gb(self) -> f64 {
        match self {
            Limit::Large => 20.0,
            Limit::KeepOne => 0.000_15,
            Limit::Zero => 0.0,
        }
    }
}

/// One operation. Indices pick among what exists then, modulo its count.
#[derive(Clone, Debug)]
enum Op {
    /// The first poll of a practice game, at its start or (opened late) 100 s in.
    NewGame {
        mid: bool,
    },
    /// A poll with passive gold only.
    Idle,
    /// A camp's gold once the next camp is up: the jump, then a quiet poll.
    Kill,
    /// A practice-tool reset: a poll, then one at level 1 with 500 gold.
    Reset,
    /// The game is in another mode.
    Leave,
    /// `DISCONNECT_AFTER` failed polls.
    Dropout,
    ManualSplit,
    Undo,
    RecordTrials(bool),
    Recording(bool),
    /// The game window can be found (or not) to record.
    Window(bool),
    RefuseStart(bool),
    /// The capture running now fails.
    CaptureFails,
    /// The size limit, as edited in the data file.
    Limit(Limit),
    DeleteTrial(usize),
    Exclude(usize, bool),
    Reroute(usize, usize),
    SaveRoute(usize),
    SelectRoute(usize),
    RenameRoute(usize),
    ReorderRoute(usize),
    DeleteRoute(usize, bool),
    SaveReference,
    SelectReference(Option<usize>),
    UpdateReference(usize),
    DeleteReference(usize),
    /// The app closes (finishing the recording) and opens again.
    Restart,
}

fn op() -> impl Strategy<Value = Op> {
    let i = || 0..8usize;
    let limit = prop_oneof![Just(Limit::Large), Just(Limit::KeepOne), Just(Limit::Zero)];
    prop_oneof![
        3 => any::<bool>().prop_map(|mid| Op::NewGame { mid }),
        4 => Just(Op::Idle),
        8 => Just(Op::Kill),
        5 => Just(Op::Reset),
        2 => Just(Op::Leave),
        2 => Just(Op::Dropout),
        2 => Just(Op::ManualSplit),
        2 => Just(Op::Undo),
        2 => any::<bool>().prop_map(Op::RecordTrials),
        2 => any::<bool>().prop_map(Op::Recording),
        3 => any::<bool>().prop_map(Op::Window),
        1 => any::<bool>().prop_map(Op::RefuseStart),
        2 => Just(Op::CaptureFails),
        2 => limit.prop_map(Op::Limit),
        2 => i().prop_map(Op::DeleteTrial),
        1 => (i(), any::<bool>()).prop_map(|(t, b)| Op::Exclude(t, b)),
        2 => (i(), i()).prop_map(|(t, r)| Op::Reroute(t, r)),
        2 => i().prop_map(Op::SaveRoute),
        2 => i().prop_map(Op::SelectRoute),
        1 => i().prop_map(Op::RenameRoute),
        1 => i().prop_map(Op::ReorderRoute),
        1 => (i(), any::<bool>()).prop_map(|(r, b)| Op::DeleteRoute(r, b)),
        1 => Just(Op::SaveReference),
        1 => proptest::option::of(i()).prop_map(Op::SelectReference),
        1 => i().prop_map(Op::UpdateReference),
        1 => i().prop_map(Op::DeleteReference),
        2 => Just(Op::Restart),
    ]
}

/// The camps of the routes `SaveRoute` makes: short ones finish.
fn camps_for(k: usize) -> Vec<Camp> {
    use Camp::*;
    match k % 3 {
        0 => vec![Blue],
        1 => vec![Blue, Gromp],
        _ => vec![Red, Krugs, Raptors],
    }
}

/// A route's other order (`ReorderRoute`).
fn reordered(camps: &[Camp]) -> Vec<Camp> {
    match camps {
        [_] => vec![Camp::Gromp],
        _ => camps.iter().rev().copied().collect(),
    }
}

/// The reference form for `camps`: a kill every 30 s from 1:00.
fn reference_form(name: &str, camps: usize) -> ReferenceForm {
    ReferenceForm {
        name: name.into(),
        champion: String::new(),
        times: (0..camps)
            .map(|i| format!("{}:{:02}", 1 + i / 2, (i % 2) * 30))
            .collect(),
        starts: vec![String::new(); camps],
        video_url: String::new(),
        video_anchor: String::new(),
    }
}

// ---------------------------------------------------------------- the model

#[derive(Clone, Debug, PartialEq)]
enum RouteKey {
    Builtin(String),
    /// A user-made route, by the model's own number.
    User(u32),
}

#[derive(Clone, Debug, PartialEq)]
struct MTrial {
    serial: u32,
    route: RouteKey,
    started: f64,
    kills: Vec<f64>,
    status: TrialStatus,
    recording: Option<String>,
    excluded: bool,
}

#[derive(Clone, Debug, PartialEq)]
struct MRoute {
    serial: u32,
    name: String,
    camps: Vec<Camp>,
}

#[derive(Clone, Debug, PartialEq)]
struct MRef {
    serial: u32,
    route: RouteKey,
    name: String,
}

#[derive(Clone, Debug, PartialEq)]
struct MRec {
    id: String,
    ready: bool,
    /// Polls in its timeline: the review reads one from two on.
    points: usize,
}

#[derive(Clone, Copy, Debug)]
struct Poll {
    game_time: f64,
    gold: f64,
    level: u32,
}

/// What the app should hold, step by step.
#[derive(Debug)]
struct Model {
    record_trials: bool,
    recording_on: bool,
    limit: Limit,
    window: bool,
    refuse_start: bool,
    capture_failed: bool,
    failures: u32,
    last_game_time: Option<f64>,
    /// Waiting for a reset before trials are saved (`App::skip`).
    skip: bool,
    prev: Option<Poll>,
    running: Option<MTrial>,
    /// Game time of gold that is not a kill yet.
    pending: Option<f64>,
    tracker_route: RouteKey,
    tracker_camps: Vec<Camp>,
    making: Option<String>,
    /// The limit the recorder was last given (`Recorder::max_total_gb`).
    recorder_limit: Limit,
    recordings: Vec<MRec>,
    trials: Vec<MTrial>,
    routes: Vec<MRoute>,
    selected: Option<RouteKey>,
    refs: Vec<MRef>,
    selected_ref: Option<u32>,
    serial: u32,
}

impl Model {
    fn new() -> Self {
        let first = builtin_routes().remove(0);
        Self {
            record_trials: true,
            recording_on: true,
            limit: Limit::Large,
            window: false,
            refuse_start: false,
            capture_failed: false,
            failures: 0,
            last_game_time: None,
            skip: false,
            prev: None,
            running: None,
            pending: None,
            tracker_route: RouteKey::Builtin(first.id),
            tracker_camps: first.camps,
            making: None,
            recorder_limit: Limit::Large,
            recordings: Vec::new(),
            trials: Vec::new(),
            routes: Vec::new(),
            selected: None,
            refs: Vec::new(),
            selected_ref: None,
            serial: 0,
        }
    }

    fn next_serial(&mut self) -> u32 {
        self.serial += 1;
        self.serial
    }

    fn camps(&self, key: &RouteKey) -> Option<Vec<Camp>> {
        match key {
            RouteKey::Builtin(id) => builtin_routes()
                .into_iter()
                .find(|r| &r.id == id)
                .map(|r| r.camps),
            RouteKey::User(s) => self
                .routes
                .iter()
                .find(|r| r.serial == *s)
                .map(|r| r.camps.clone()),
        }
    }

    fn all_routes(&self) -> Vec<RouteKey> {
        builtin_routes()
            .into_iter()
            .map(|r| RouteKey::Builtin(r.id))
            .chain(self.routes.iter().map(|r| RouteKey::User(r.serial)))
            .collect()
    }

    fn active(&self) -> RouteKey {
        self.selected
            .clone()
            .filter(|k| self.camps(k).is_some())
            .unwrap_or_else(|| RouteKey::Builtin(builtin_routes().remove(0).id))
    }

    fn recorded(&self) -> bool {
        self.record_trials && !self.skip
    }

    fn tracked(&self) -> bool {
        self.running.is_some() && self.recorded()
    }

    // The tracker.

    fn spawn(&self, kills: usize) -> Option<f64> {
        self.tracker_camps.get(kills).map(|c| c.first_spawn())
    }

    fn spawned(&self, t: f64) -> bool {
        self.running.as_ref().is_some_and(|r| {
            self.spawn(r.kills.len())
                .is_some_and(|spawn| t - r.started >= spawn)
        })
    }

    fn accepting(&self) -> bool {
        self.running
            .as_ref()
            .is_some_and(|r| r.kills.len() < self.tracker_camps.len())
    }

    fn start(&mut self, game_time: f64) {
        self.pending = None;
        let serial = self.next_serial();
        self.running = Some(MTrial {
            serial,
            route: self.tracker_route.clone(),
            started: game_time,
            kills: Vec::new(),
            status: TrialStatus::InProgress,
            recording: None,
            excluded: false,
        });
    }

    fn push_kill(&mut self, t: f64) {
        self.pending = None;
        if !self.spawned(t) {
            return;
        }
        let camps = self.tracker_camps.len();
        let trial = self.running.as_mut().expect("spawned has a trial");
        trial.kills.push(t);
        if trial.kills.len() >= camps {
            trial.status = TrialStatus::Completed;
        }
    }

    /// Ends the running trial; one with no kill is dropped.
    fn close(&mut self) -> Option<MTrial> {
        if let Some(t) = self.pending
            && self.accepting()
        {
            self.push_kill(t);
        }
        self.pending = None;
        let mut trial = self.running.take()?;
        if trial.kills.is_empty() {
            return None;
        }
        if trial.status == TrialStatus::InProgress {
            trial.status = TrialStatus::Aborted;
        }
        Some(trial)
    }

    fn disconnect(&mut self) -> Option<MTrial> {
        self.prev = None;
        self.close()
    }

    fn feed(&mut self, s: Poll) -> Option<MTrial> {
        let mut closed = None;
        match self.prev {
            Some(p) => {
                let reset = s.game_time < p.game_time - 1.0
                    || s.level < p.level
                    || (s.gold == STARTING_GOLD && s.level == 1 && (s.gold - p.gold).abs() >= 5.0);
                if reset {
                    closed = self.close();
                    self.start(s.game_time);
                } else {
                    let passive = DetectConfig::default().passive_gold_per_sec
                        * (s.game_time - p.game_time).max(0.0);
                    if s.gold - p.gold - passive >= 5.0 && self.spawned(s.game_time) {
                        self.pending = Some(s.game_time);
                    }
                }
            }
            None => self.start(s.game_time),
        }
        // A camp's gold is a kill once a poll comes 3 s later (the merge window is 2 s).
        if let Some(t) = self.pending
            && s.game_time - t > 2.0
        {
            self.push_kill(t);
        }
        self.prev = Some(s);
        closed
    }

    // The recorder.

    fn clean_up(&mut self, limit: Limit, keep: Option<&str>) -> bool {
        let before = self.recordings.len();
        match limit {
            Limit::Large => {}
            Limit::Zero => self.recordings.retain(|r| Some(r.id.as_str()) == keep),
            Limit::KeepOne => {
                while self.recordings.len() > 1 {
                    // Oldest first, never the kept one.
                    let Some(i) = self
                        .recordings
                        .iter()
                        .position(|r| Some(r.id.as_str()) != keep)
                    else {
                        break;
                    };
                    self.recordings.remove(i);
                }
            }
        }
        self.recordings.len() != before
    }

    fn stop_recording(&mut self) {
        let Some(id) = self.making.take() else {
            return;
        };
        if let Some(r) = self.recordings.iter_mut().find(|r| r.id == id) {
            r.ready = true;
        }
        self.clean_up(self.recorder_limit, None);
    }

    fn sample_recording(&mut self, now_ms: u64) -> Option<String> {
        self.recorder_limit = self.limit;
        if !self.recording_on {
            self.stop_recording();
            return None;
        }
        let mut failed_now = false;
        if self.making.is_some() && self.capture_failed {
            self.stop_recording();
            // Looked for again after a pause, not on this poll.
            failed_now = true;
        }
        if self.making.is_none() && !failed_now && self.window {
            let id = capture::recording_id(now_ms);
            self.clean_up(self.limit, Some(&id));
            if !self.refuse_start {
                self.capture_failed = false;
                self.recordings.push(MRec {
                    id: id.clone(),
                    ready: false,
                    points: 0,
                });
                self.making = Some(id);
            }
        }
        let id = self.making.clone()?;
        let rec = self.recordings.iter_mut().find(|r| r.id == id)?;
        rec.points += 1;
        Some(id)
    }

    // The app.

    fn upsert(&mut self, trial: MTrial) {
        match self.trials.iter_mut().find(|t| t.serial == trial.serial) {
            Some(t) => *t = trial,
            None => self.trials.push(trial),
        }
    }

    /// Saves a closed trial and the running one while trials are recorded.
    /// A running trial whose kills were all taken back is not kept.
    fn record(&mut self, closed: Option<MTrial>) {
        if self.recorded()
            && let Some(trial) = closed
        {
            self.upsert(trial);
        }
        if self.tracked() {
            let trial = self.running.clone().expect("tracked");
            if trial.kills.is_empty() {
                self.trials.retain(|t| t.serial != trial.serial);
            } else {
                self.upsert(trial);
            }
        }
    }

    fn practice(&mut self, s: Poll, now_ms: u64) {
        self.failures = 0;
        let new_game = self.last_game_time.is_some_and(|t| s.game_time < t - 1.0);
        let launched_mid_game = self.last_game_time.is_none() && s.game_time > 5.0;
        self.last_game_time = Some(s.game_time);
        let before = self.running.as_ref().map(|t| t.serial);
        let mut closed = self.feed(s);
        if launched_mid_game {
            self.skip = true;
        }
        if self.skip {
            closed = None;
            let reset = before.is_some() && self.running.as_ref().map(|t| t.serial) != before;
            if new_game || reset {
                self.skip = false;
            }
        }
        let recording = if self.tracked() {
            self.sample_recording(now_ms)
        } else {
            self.stop_recording();
            None
        };
        if let (Some(trial), Some(id)) = (self.running.as_mut(), recording) {
            trial.recording.get_or_insert(id);
        }
        self.record(closed);
    }

    fn other_mode(&mut self) {
        self.failures = 0;
        let closed = self.disconnect();
        self.record(closed);
        self.stop_recording();
        self.last_game_time = None;
        self.skip = false;
    }

    fn failed_poll(&mut self) {
        self.failures += 1;
        if self.failures == DISCONNECT_AFTER {
            let closed = self.disconnect();
            self.record(closed);
            self.stop_recording();
            if self.last_game_time.is_some() {
                self.skip = true;
            }
        }
    }

    fn set_record_trials(&mut self, on: bool) {
        if on == self.record_trials {
            return;
        }
        if on {
            self.skip = self.last_game_time.is_some();
        } else {
            let closed = self.disconnect();
            self.record(closed);
            self.stop_recording();
            self.skip = false;
        }
        self.record_trials = on;
    }

    fn set_recording(&mut self, on: bool) {
        self.recording_on = on;
        if !on {
            self.stop_recording();
        }
    }

    fn manual_split(&mut self) {
        if !self.tracked() {
            return;
        }
        if self.accepting()
            && let Some(t) = self.pending.or(self.prev.map(|p| p.game_time))
        {
            self.push_kill(t);
        }
        self.record(None);
    }

    fn undo(&mut self) {
        if !self.tracked() {
            return;
        }
        if self.pending.take().is_none()
            && let Some(trial) = self.running.as_mut()
        {
            trial.kills.pop();
            trial.status = TrialStatus::InProgress;
        }
        self.record(None);
    }

    fn select_route(&mut self, key: RouteKey) {
        let camps = self.camps(&key).expect("an existing route");
        let running = self.running.is_some();
        let closed = match self.running.as_mut() {
            Some(trial) if self.pending.is_none() && trial.kills.is_empty() => {
                trial.route = key.clone();
                None
            }
            _ => {
                let closed = self.close();
                self.prev = None;
                closed
            }
        };
        self.tracker_route = key.clone();
        self.tracker_camps = camps;
        self.selected = Some(key);
        self.record(closed);
        if running && self.running.is_none() {
            self.skip = true;
        }
    }

    fn is_running(&self, serial: u32) -> bool {
        self.running.as_ref().is_some_and(|t| t.serial == serial)
    }

    fn running_route(&self) -> Option<&RouteKey> {
        self.running.as_ref().map(|t| &t.route)
    }

    fn delete_trial(&mut self, i: usize) -> bool {
        let serial = self.trials[i].serial;
        if self.is_running(serial) {
            return false;
        }
        self.trials.remove(i);
        true
    }

    fn exclude(&mut self, i: usize, excluded: bool) -> bool {
        if self.is_running(self.trials[i].serial) {
            return false;
        }
        self.trials[i].excluded = excluded;
        true
    }

    fn reroute(&mut self, i: usize, key: RouteKey) -> bool {
        let trial = &self.trials[i];
        let camps = self.camps(&key).expect("an existing route").len();
        let fits = !(trial.status == TrialStatus::Completed && trial.kills.len() != camps)
            && trial.kills.len() <= camps;
        if self.is_running(trial.serial) || !fits {
            return false;
        }
        self.trials[i].route = key;
        true
    }

    fn used(&self, key: &RouteKey) -> (usize, usize) {
        (
            self.trials.iter().filter(|t| &t.route == key).count(),
            self.refs.iter().filter(|r| &r.route == key).count(),
        )
    }

    fn reorder_route(&mut self, key: &RouteKey) -> bool {
        let RouteKey::User(serial) = key else {
            return false;
        };
        if self.running_route() == Some(key) || self.used(key) != (0, 0) {
            return false;
        }
        let route = self
            .routes
            .iter_mut()
            .find(|r| r.serial == *serial)
            .expect("an existing route");
        route.camps = reordered(&route.camps);
        if self.active() == *key {
            self.select_route(key.clone());
        }
        true
    }

    fn delete_route(&mut self, key: &RouteKey, with_trials: bool) -> bool {
        if self.active() == *key || self.running_route() == Some(key) {
            return false;
        }
        let RouteKey::User(serial) = key else {
            return false;
        };
        let (trials, refs) = self.used(key);
        if refs > 0 || (trials > 0 && !with_trials) {
            return false;
        }
        self.trials.retain(|t| &t.route != key);
        self.routes.retain(|r| r.serial != *serial);
        true
    }

    fn restart(&mut self) {
        self.stop_recording();
        for trial in &mut self.trials {
            if trial.status == TrialStatus::InProgress {
                trial.status = TrialStatus::Aborted;
            }
        }
        let active = self.active();
        self.tracker_camps = self.camps(&active).expect("the active route");
        self.tracker_route = active;
        self.prev = None;
        self.running = None;
        self.pending = None;
        self.failures = 0;
        self.last_game_time = None;
        self.skip = false;
        self.recorder_limit = Limit::Large;
    }

    /// Positions in `trials` the review finds a recording for.
    fn recorded_positions(&self) -> Vec<usize> {
        (0..self.trials.len())
            .filter(|&i| self.has_recording(&self.trials[i]))
            .collect()
    }

    fn has_recording(&self, t: &MTrial) -> bool {
        t.status != TrialStatus::InProgress
            && t.recording
                .as_ref()
                .is_some_and(|id| self.recordings.iter().any(|r| &r.id == id && r.points >= 2))
    }

    /// The review picker: finished trials of the selected route with a
    /// recording, newest first, and how many have none.
    fn picker(&self) -> (Vec<usize>, usize) {
        let route = self.active();
        let on: Vec<usize> = (0..self.trials.len())
            .rev()
            .filter(|&i| self.trials[i].status != TrialStatus::InProgress)
            .filter(|&i| self.trials[i].route == route)
            .collect();
        let (with, without): (Vec<usize>, Vec<usize>) = on
            .into_iter()
            .partition(|&i| self.has_recording(&self.trials[i]));
        (with.into_iter().take(50).collect(), without.len())
    }
}

// ---------------------------------------------------------- what is seen

/// What the window reads by command: the picker, which trials have a
/// recording, and each finished trial's review.
#[derive(Debug, PartialEq)]
struct Seen {
    list: Value,
    recorded: Vec<u64>,
    views: BTreeMap<u64, Value>,
    making: Option<String>,
}

fn seen(app: &App, state: &mut ReviewState, root: &Path) -> Seen {
    let making = app.recorder.making().map(String::from);
    let ids: Vec<String> = app
        .store
        .trials
        .iter()
        .filter_map(|t| t.recording.clone())
        .collect();
    let recordings = state
        .refresh(
            Some(root),
            making.as_deref(),
            ids.iter().map(String::as_str),
        )
        .to_vec();
    let has = |t: &crate::model::Trial| review::recording_of(t, &recordings).is_some();
    let list = serde_json::to_value(review::review_list(&app.store, None, has)).unwrap();
    let views = app
        .store
        .trials
        .iter()
        .filter(|t| review::finished(t))
        .map(|t| {
            let mut view =
                serde_json::to_value(review::review_view(app, &recordings, None, t)).unwrap();
            // The recording being made grows untold: the review reads it
            // again each time and plays it once it closes, which is told.
            if view["recording"]["live"] == Value::Bool(true) {
                view["rows"] = Value::Null;
                view["span"] = Value::Null;
            }
            for side in ["before", "after"] {
                if let Some(near) = view
                    .get_mut("nearby")
                    .and_then(|n| n.get_mut(side))
                    .and_then(Value::as_object_mut)
                    && near.get("id").and_then(Value::as_str) == making.as_deref()
                {
                    near.remove("ended_at_ms");
                }
            }
            (t.id, view)
        })
        .collect();
    Seen {
        list,
        recorded: review::recorded_ids(&app.store, &recordings),
        views,
        making,
    }
}

/// The window reads again what `change` tells it to (src/statechanged.ts).
fn check_told(
    before: &Seen,
    after: &Seen,
    change: Option<&crate::changes::StateChanged>,
) -> Result<(), String> {
    let told = |f: fn(&crate::changes::StateChanged) -> bool| change.is_some_and(f);
    if before.making != after.making && !told(|c| c.recordings) {
        return Err(format!(
            "the recording being made changed untold: {:?} -> {:?}",
            before.making, after.making
        ));
    }
    if before.recorded != after.recorded && !told(|c| c.trials || c.recordings) {
        return Err(format!(
            "the trials with a recording changed untold: {:?} -> {:?}",
            before.recorded, after.recorded
        ));
    }
    if before.list != after.list && !told(|c| c.trials || c.recordings || c.route) {
        return Err(format!(
            "the review's list changed untold: {}",
            differences(&before.list, &after.list)
        ));
    }
    for (id, view) in &before.views {
        let now = after.views.get(id).unwrap_or(&Value::Null);
        if now != view && !told(|c| c.trials || c.recordings || c.route || c.references) {
            return Err(format!(
                "the review of trial {id} changed untold: {}",
                differences(view, now)
            ));
        }
    }
    Ok(())
}

/// Where `a` and `b` differ, as `path: a -> b`, for reading a failure.
fn differences(a: &Value, b: &Value) -> String {
    fn walk(path: String, a: &Value, b: &Value, out: &mut Vec<String>) {
        match (a, b) {
            (Value::Object(x), Value::Object(y)) => {
                for key in x.keys().chain(y.keys().filter(|k| !x.contains_key(*k))) {
                    let null = Value::Null;
                    let (p, q) = (x.get(key).unwrap_or(&null), y.get(key).unwrap_or(&null));
                    walk(format!("{path}.{key}"), p, q, out);
                }
            }
            (Value::Array(x), Value::Array(y)) if x.len() == y.len() => {
                for (i, (p, q)) in x.iter().zip(y).enumerate() {
                    walk(format!("{path}[{i}]"), p, q, out);
                }
            }
            _ if a != b => out.push(format!("{path}: {a} -> {b}")),
            _ => {}
        }
    }
    let mut out = Vec::new();
    walk(String::new(), a, b, &mut out);
    out.join(", ")
}

// ---------------------------------------------------------- the harness

struct Harness {
    dir: PathBuf,
    root: PathBuf,
    app: App,
    review: ReviewState,
    model: Model,
    game_time: f64,
    gold: f64,
    level: u32,
    tick: i64,
    now_ms: u64,
}

static CASE: AtomicU64 = AtomicU64::new(0);

impl Harness {
    fn new() -> Self {
        let dir = std::env::temp_dir().join(format!(
            "jungle-lap-model-{}-{}",
            std::process::id(),
            CASE.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        let root = dir.join("recordings");
        fake::set(fake::Screen {
            video_bytes: VIDEO_BYTES,
            ..fake::Screen::default()
        });
        let app = App::new(dir.join("store.json"), Some(root.clone()));
        let review = ReviewState::new(app.recorder.changes());
        Self {
            dir,
            root,
            app,
            review,
            model: Model::new(),
            game_time: 0.0,
            gold: STARTING_GOLD,
            level: 1,
            tick: 0,
            now_ms: 1_800_000_000_000,
        }
    }

    fn screen(&self) {
        fake::set(fake::Screen {
            window: self.model.window,
            refuse_start: self.model.refuse_start,
            video_bytes: VIDEO_BYTES,
        });
    }

    /// Runs one step on the app and the model, then checks them.
    fn step(
        &mut self,
        what: &str,
        real: impl FnOnce(&mut App) -> bool,
        model: impl FnOnce(&mut Model) -> bool,
    ) -> Result<(), String> {
        let before = seen(&self.app, &mut self.review, &self.root);
        let done = real(&mut self.app);
        let expected = model(&mut self.model);
        let change = self.app.take_changes();
        if done != expected {
            return Err(format!("{what}: done {done}, expected {expected}"));
        }
        let after = seen(&self.app, &mut self.review, &self.root);
        check_told(&before, &after, change.as_ref()).map_err(|e| format!("{what}: {e}"))?;
        self.agree(&after).map_err(|e| format!("{what}: {e}"))
    }

    fn poll(&mut self, game_time: f64, gold: f64, level: u32) -> Result<(), String> {
        self.game_time = game_time;
        self.gold = gold;
        self.level = level;
        self.tick += TICK;
        self.now_ms += 3_000;
        let (now, tick) = (self.now_ms, self.tick);
        let sample = Sample {
            game_time,
            gold,
            level,
            creep_score: 0,
            health: None,
        };
        let s = Poll {
            game_time,
            gold,
            level,
        };
        let reading = Reading::Practice {
            sample,
            champion: None,
        };
        self.step(
            &format!("poll at {game_time} with {gold:.2} gold, level {level}"),
            |a| {
                a.observe(Ok(reading), now, tick);
                true
            },
            |m| {
                m.practice(s, now);
                true
            },
        )
    }

    /// A poll `dt` seconds on with passive gold, plus `extra`.
    fn later(&mut self, dt: f64, extra: f64, level: u32) -> Result<(), String> {
        let gold = self.gold + DetectConfig::default().passive_gold_per_sec * dt + extra;
        self.poll(self.game_time + dt, gold, level)
    }

    fn route_id(&self, key: &RouteKey) -> String {
        match key {
            RouteKey::Builtin(id) => id.clone(),
            RouteKey::User(s) => {
                let i = self
                    .model
                    .routes
                    .iter()
                    .position(|r| r.serial == *s)
                    .unwrap();
                self.app.store.routes[i].id.clone()
            }
        }
    }

    fn key_of(&self, id: &str) -> Result<RouteKey, String> {
        if builtin_routes().iter().any(|r| r.id == id) {
            return Ok(RouteKey::Builtin(id.into()));
        }
        let i = self
            .app
            .store
            .routes
            .iter()
            .position(|r| r.id == id)
            .ok_or_else(|| format!("route {id} not in the store"))?;
        self.model
            .routes
            .get(i)
            .map(|r| RouteKey::User(r.serial))
            .ok_or_else(|| format!("route {id} not in the model"))
    }

    fn run(&mut self, op: &Op) -> Result<(), String> {
        let passive = DetectConfig::default().passive_gold_per_sec;
        match op.clone() {
            Op::NewGame { mid } => {
                let t = if mid { 100.0 } else { 0.0 };
                self.poll(t, STARTING_GOLD, 1)
            }
            Op::Idle => self.later(POLL_S, 0.0, 2),
            Op::Kill => {
                let at = self
                    .model
                    .running
                    .as_ref()
                    .map_or(0.0, |t| t.started + 70.0)
                    .max(self.game_time + POLL_S);
                let dt = at - self.game_time;
                self.poll(at, self.gold + passive * dt + 100.0, 2)?;
                self.later(POLL_S, 0.0, 2)
            }
            Op::Reset => {
                self.later(POLL_S, 0.0, 2)?;
                self.poll(self.game_time + POLL_S, STARTING_GOLD, 1)
            }
            Op::Leave => {
                let (now, tick) = (self.now_ms, self.tick);
                self.step(
                    "another mode",
                    |a| {
                        a.observe(Ok(Reading::OtherMode("CLASSIC".into())), now, tick);
                        true
                    },
                    |m| {
                        m.other_mode();
                        true
                    },
                )
            }
            Op::Dropout => {
                for _ in 0..DISCONNECT_AFTER {
                    let (now, tick) = (self.now_ms, self.tick);
                    self.step(
                        "a failed poll",
                        |a| {
                            a.observe(Err(live::Failure::Connect), now, tick);
                            true
                        },
                        |m| {
                            m.failed_poll();
                            true
                        },
                    )?;
                }
                Ok(())
            }
            Op::ManualSplit => self.step(
                "manual split",
                |a| {
                    a.manual_split();
                    true
                },
                |m| {
                    m.manual_split();
                    true
                },
            ),
            Op::Undo => self.step(
                "undo",
                |a| {
                    a.undo_split();
                    true
                },
                |m| {
                    m.undo();
                    true
                },
            ),
            Op::RecordTrials(on) => self.step(
                "record trials",
                |a| {
                    a.set_record_trials(on);
                    true
                },
                |m| {
                    m.set_record_trials(on);
                    true
                },
            ),
            Op::Recording(on) => self.step(
                "recording",
                |a| {
                    a.set_recording(on);
                    true
                },
                |m| {
                    m.set_recording(on);
                    true
                },
            ),
            Op::Window(on) => {
                self.model.window = on;
                self.screen();
                Ok(())
            }
            Op::RefuseStart(on) => {
                self.model.refuse_start = on;
                self.screen();
                Ok(())
            }
            Op::CaptureFails => {
                self.model.capture_failed = true;
                fake::fail_capture();
                Ok(())
            }
            Op::Limit(limit) => self.step(
                "size limit",
                |a| {
                    a.store.settings.recording.max_total_gb = limit.gb();
                    a.save();
                    true
                },
                |m| {
                    m.limit = limit;
                    true
                },
            ),
            Op::DeleteTrial(i) => {
                let Some(i) = pick(i, self.model.trials.len()) else {
                    return Ok(());
                };
                let id = self.app.store.trials[i].id;
                self.step(
                    "delete trial",
                    |a| a.delete_trial(id).is_ok(),
                    |m| m.delete_trial(i),
                )
            }
            Op::Exclude(i, excluded) => {
                let Some(i) = pick(i, self.model.trials.len()) else {
                    return Ok(());
                };
                let id = self.app.store.trials[i].id;
                self.step(
                    "exclude trial",
                    |a| a.set_excluded(id, excluded).is_ok(),
                    |m| m.exclude(i, excluded),
                )
            }
            Op::Reroute(i, r) => {
                let (Some(i), Some(r)) = (
                    pick(i, self.model.trials.len()),
                    pick(r, self.model.all_routes().len()),
                ) else {
                    return Ok(());
                };
                let id = self.app.store.trials[i].id;
                let key = self.model.all_routes()[r].clone();
                let route = self.route_id(&key);
                self.step(
                    "move trial",
                    |a| a.reroute_trial(id, &route).is_ok(),
                    |m| m.reroute(i, key),
                )
            }
            Op::SaveRoute(k) => {
                let camps = camps_for(k);
                let serial = self.model.serial + 1;
                let name = format!("route {serial}");
                let (n, c) = (name.clone(), camps.clone());
                self.step(
                    "save route",
                    |a| a.save_route(&n, c).is_ok(),
                    |m| {
                        let serial = m.next_serial();
                        m.routes.push(MRoute {
                            serial,
                            name,
                            camps,
                        });
                        m.select_route(RouteKey::User(serial));
                        true
                    },
                )
            }
            Op::SelectRoute(r) => {
                let routes = self.model.all_routes();
                let key = routes[r % routes.len()].clone();
                let id = self.route_id(&key);
                self.step(
                    "select route",
                    |a| match a.store.route(&id) {
                        Some(route) => {
                            a.select_route(route);
                            true
                        }
                        None => false,
                    },
                    |m| {
                        m.select_route(key);
                        true
                    },
                )
            }
            Op::RenameRoute(r) => {
                let routes = self.model.all_routes();
                let key = routes[r % routes.len()].clone();
                let id = self.route_id(&key);
                let name = format!("{} *", self.app.store.route(&id).unwrap().name);
                let n = name.clone();
                self.step(
                    "rename route",
                    |a| a.rename_route(&id, &n).is_ok(),
                    |m| match key {
                        RouteKey::Builtin(_) => false,
                        RouteKey::User(s) => {
                            m.routes.iter_mut().find(|r| r.serial == s).unwrap().name = name;
                            true
                        }
                    },
                )
            }
            Op::ReorderRoute(r) => {
                let routes = self.model.all_routes();
                let key = routes[r % routes.len()].clone();
                let id = self.route_id(&key);
                let camps = reordered(&self.app.store.route(&id).unwrap().camps);
                self.step(
                    "reorder route",
                    |a| a.reorder_route(&id, camps).is_ok(),
                    |m| m.reorder_route(&key),
                )
            }
            Op::DeleteRoute(r, with_trials) => {
                let routes = self.model.all_routes();
                let key = routes[r % routes.len()].clone();
                let id = self.route_id(&key);
                self.step(
                    "delete route",
                    |a| a.delete_route(&id, with_trials).is_ok(),
                    |m| m.delete_route(&key, with_trials),
                )
            }
            Op::SaveReference => {
                let camps = self.app.store.active_route().camps.len();
                let name = format!("ref {}", self.model.serial + 1);
                let form = reference_form(&name, camps);
                self.step(
                    "save reference",
                    |a| a.save_reference(&form).is_ok(),
                    |m| {
                        let serial = m.next_serial();
                        let route = m.active();
                        m.refs.push(MRef {
                            serial,
                            route,
                            name,
                        });
                        m.selected_ref = Some(serial);
                        true
                    },
                )
            }
            Op::SelectReference(i) => {
                let chosen = match i {
                    None => None,
                    Some(i) => match pick(i, self.model.refs.len()) {
                        Some(i) => Some(i),
                        None => return Ok(()),
                    },
                };
                let id = chosen.map(|i| self.app.store.references[i].id.clone());
                self.step(
                    "select reference",
                    |a| {
                        a.select_reference(id);
                        true
                    },
                    |m| {
                        m.selected_ref = chosen.map(|i| m.refs[i].serial);
                        true
                    },
                )
            }
            Op::UpdateReference(i) => {
                let Some(i) = pick(i, self.model.refs.len()) else {
                    return Ok(());
                };
                let reference = self.app.store.references[i].clone();
                let camps = self
                    .app
                    .store
                    .route(&reference.route_id)
                    .unwrap()
                    .camps
                    .len();
                let name = format!("{} *", reference.name);
                let form = reference_form(&name, camps);
                self.step(
                    "update reference",
                    |a| a.update_reference(reference.id, &form).is_ok(),
                    |m| {
                        m.refs[i].name = name;
                        m.selected_ref = Some(m.refs[i].serial);
                        true
                    },
                )
            }
            Op::DeleteReference(i) => {
                let Some(i) = pick(i, self.model.refs.len()) else {
                    return Ok(());
                };
                let id = self.app.store.references[i].id.clone();
                self.step(
                    "delete reference",
                    |a| {
                        a.delete_reference(&id);
                        true
                    },
                    |m| {
                        let serial = m.refs.remove(i).serial;
                        if m.selected_ref == Some(serial) {
                            m.selected_ref = None;
                        }
                        true
                    },
                )
            }
            Op::Restart => {
                // As `RunEvent::Exit`, then a new run on the same files. The
                // window reads everything on start, so nothing is told.
                self.app.recorder.stop();
                self.app = App::new(self.dir.join("store.json"), Some(self.root.clone()));
                self.review = ReviewState::new(self.app.recorder.changes());
                self.model.restart();
                let after = seen(&self.app, &mut self.review, &self.root);
                self.agree(&after).map_err(|e| format!("restart: {e}"))
            }
        }
    }

    /// The app holds what the model says.
    fn agree(&self, seen: &Seen) -> Result<(), String> {
        let app = &self.app;
        let m = &self.model;
        // Routes first: trials and references name them.
        let routes: Vec<(String, Vec<Camp>)> = app
            .store
            .routes
            .iter()
            .map(|r| (r.name.clone(), r.camps.clone()))
            .collect();
        let expected: Vec<(String, Vec<Camp>)> = m
            .routes
            .iter()
            .map(|r| (r.name.clone(), r.camps.clone()))
            .collect();
        if routes != expected {
            return Err(format!("routes {routes:?}, expected {expected:?}"));
        }
        let active = self.key_of(&app.store.active_route().id)?;
        if active != m.active() {
            return Err(format!(
                "route {active:?} selected, expected {:?}",
                m.active()
            ));
        }
        let mut ids: Vec<u64> = app.store.trials.iter().map(|t| t.id).collect();
        ids.sort_unstable();
        ids.dedup();
        if ids.len() != app.store.trials.len() {
            return Err(format!("trial ids repeat: {:?}", app.store.trials));
        }
        let trials = app
            .store
            .trials
            .iter()
            .map(|t| {
                Ok(MTrial {
                    serial: 0,
                    route: self.key_of(&t.route_id)?,
                    started: t.started_at,
                    kills: t.kills.clone(),
                    status: t.status,
                    recording: t.recording.clone(),
                    excluded: t.excluded,
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let expected: Vec<MTrial> = m
            .trials
            .iter()
            .map(|t| MTrial {
                serial: 0,
                ..t.clone()
            })
            .collect();
        if trials != expected {
            return Err(format!("trials\n  {trials:?}\nexpected\n  {expected:?}"));
        }
        let refs = app
            .store
            .references
            .iter()
            .map(|r| Ok((self.key_of(&r.route_id)?, r.name.clone())))
            .collect::<Result<Vec<_>, String>>()?;
        let expected: Vec<(RouteKey, String)> = m
            .refs
            .iter()
            .map(|r| (r.route.clone(), r.name.clone()))
            .collect();
        if refs != expected {
            return Err(format!("references {refs:?}, expected {expected:?}"));
        }
        let selected = app.store.selected_reference.as_ref().map(|id| {
            app.store
                .references
                .iter()
                .position(|r| &r.id == id)
                .map(|i| m.refs[i].serial)
        });
        if selected != m.selected_ref.map(Some) {
            return Err(format!(
                "reference {selected:?} selected, expected {:?}",
                m.selected_ref
            ));
        }
        if (app.store.settings.record_trials, app.skip) != (m.record_trials, m.skip) {
            return Err(format!(
                "trials on {} waiting {}, expected {} {}",
                app.store.settings.record_trials, app.skip, m.record_trials, m.skip
            ));
        }
        let running = app
            .tracked()
            .map(|t| (t.kills.clone(), t.recording.clone()));
        let expected = m
            .running
            .as_ref()
            .filter(|_| m.tracked())
            .map(|t| (t.kills.clone(), t.recording.clone()));
        if running != expected {
            return Err(format!("running {running:?}, expected {expected:?}"));
        }
        // The file holds the trials the app holds: one left running by the
        // last run is aborted in the file too, not only once it is read.
        let saved = saved_trials(&self.dir.join("store.json"));
        if saved != app.store.trials {
            return Err(format!(
                "saved trials\n  {saved:?}\nheld\n  {:?}",
                app.store.trials
            ));
        }
        let disk = on_disk(&self.root);
        let expected: Vec<(String, bool)> = m
            .recordings
            .iter()
            .map(|r| (r.id.clone(), r.ready))
            .collect();
        if disk != expected {
            return Err(format!("recordings {disk:?}, expected {expected:?}"));
        }
        if seen.making != m.making {
            return Err(format!("making {:?}, expected {:?}", seen.making, m.making));
        }
        let position = |id: u64| app.store.trials.iter().position(|t| t.id == id).unwrap();
        let recorded: Vec<usize> = seen.recorded.iter().map(|&id| position(id)).collect();
        if recorded != m.recorded_positions() {
            return Err(format!(
                "trials {recorded:?} have a recording, expected {:?}",
                m.recorded_positions()
            ));
        }
        let listed: Vec<usize> = seen.list["trials"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| position(t["id"].as_u64().unwrap()))
            .collect();
        let unrecorded = seen.list["unrecorded"].as_u64().unwrap() as usize;
        if (listed.clone(), unrecorded) != m.picker() {
            return Err(format!(
                "the review lists {listed:?} ({unrecorded} without a recording), expected {:?}",
                m.picker()
            ));
        }
        Ok(())
    }
}

impl Drop for Harness {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn pick(i: usize, len: usize) -> Option<usize> {
    (len > 0).then(|| i % len)
}

/// The trials in the store file as written, without what `Store::load` does
/// to them on reading; none before the file is first written.
fn saved_trials(path: &Path) -> Vec<Trial> {
    match std::fs::read_to_string(path) {
        Ok(text) => serde_json::from_str::<Store>(&text).unwrap().trials,
        Err(_) => Vec::new(),
    }
}

/// This app's recordings under `root`, oldest first, and whether each is ready.
fn on_disk(root: &Path) -> Vec<(String, bool)> {
    capture::own_recordings(root)
        .into_iter()
        .map(|r| {
            let meta: Value = serde_json::from_str(
                &std::fs::read_to_string(r.dir.join("recording.json")).unwrap(),
            )
            .unwrap();
            (r.id, meta["status"] == "ready")
        })
        .collect()
}

fn run_ops(ops: &[Op]) -> Result<(), TestCaseError> {
    let mut harness = Harness::new();
    for (n, op) in ops.iter().enumerate() {
        harness
            .run(op)
            .map_err(|e| TestCaseError::fail(format!("op {n} ({op:?}): {e}")))?;
    }
    Ok(())
}

#[test]
fn random_operations_keep_the_app_and_what_the_window_is_told_right() {
    let cases = std::env::var("PROPTEST_CASES")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(CASES);
    let config = Config {
        cases,
        failure_persistence: None,
        ..Config::default()
    };
    let mut runner = TestRunner::new(config);
    let result = runner.run(&proptest::collection::vec(op(), 1..60), |ops| run_ops(&ops));
    if let Err(err) = result {
        panic!("{err}");
    }
}

/// The model itself, on a sequence written out: a clear in a recording.
#[test]
fn a_recorded_clear_is_listed_for_review() {
    let ops = [
        Op::Window(true),
        Op::NewGame { mid: false },
        Op::Kill,
        Op::Kill,
        Op::Reset,
        Op::Idle,
    ];
    let mut harness = Harness::new();
    for op in &ops {
        harness.run(op).unwrap();
    }
    assert_eq!(harness.model.trials.len(), 1);
    assert_eq!(harness.model.recorded_positions(), [0]);
    assert_eq!(harness.model.picker(), (vec![0], 0));
}
