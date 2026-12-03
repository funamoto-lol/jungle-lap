---------------------------- MODULE RecordTrials ----------------------------
(***************************************************************************)
(* The promise checked here, from README.md (使い方 6) and src/main.ts:     *)
(*                                                                         *)
(*   「記録」を外しているあいだは、試行を保存せず、録画もしない。          *)
(*   試合の途中で付けると、次の時間リセットから記録し、録画も始める。      *)
(*   ゲームに接続していないときに付けたなら、次のゲームの始まりから。      *)
(*                                                                         *)
(* Every app step below is one call that holds the `Mutex<App>` lock in    *)
(* src-tauri/src/lib.rs, so it is one indivisible step in the code too:   *)
(*   PollPractice / PollOther / PollFails  App::observe (one poll of `poll`)*)
(*   TurnTrialsOn / TurnTrialsOff          App::set_record_trials          *)
(*   ChooseRoute                           App::select_route (save_route   *)
(*                                         and reorder_route call it too)  *)
(*   TurnRecordingOn / TurnRecordingOff    set_recording                   *)
(*   SplitByHand / UndoSplit               manual_split / undo_split       *)
(* The game's own steps (GameStarts, PracticeReset, GameEnds,              *)
(* OtherGameStarts) happen between polls; the app sees them only at the    *)
(* next poll.                                                              *)
(*                                                                         *)
(* Left out, because the promise does not depend on them: which recording  *)
(* a trial links to (Tracker::stamp_recording), kill times and hits, the   *)
(* champion, deleting, moving or excluding finished trials (lib.rs refuses *)
(* them for the running trial), app exit. Detection is taken as given: a   *)
(* reset is seen at the first practice poll after it (Tracker::is_reset).  *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS
    Camps,           \* camps on the route; a trial accepts kills until it has this many
    MaxClears,       \* bound: game starts plus practice-tool resets
    MaxTrials,       \* bound: trials the tracker starts (Tracker::next_id)
    DisconnectAfter, \* lib.rs DISCONNECT_AFTER (8 in the code; any value >= 1 gives the same orders)
    Mutation         \* "none" for the code as it is; see the mutations at the end

VARIABLES
    \* ---- the game (what the Live Client Data API would answer) ----
    mode,            \* "none" (no API), "practice", "other" (live::Reading::OtherMode)
    clear,           \* the clear under way: 1.. from a game start or a reset, 0 = none
    clears,          \* clears so far (for the bound and fresh ids)
    resetUnseen,     \* a reset or new game happened since the tracker's last sample
    \* ---- App (lib.rs) ----
    recordTrials,    \* store.settings.record_trials
    recEnabled,      \* store.settings.recording.enabled
    failures,        \* App::failures
    skip,            \* App::skip, 0 = None
    savedWaiting,    \* store.trials holds a trial with mustSkip (Store::upsert_trial wrote one)
    \* ---- Tracker (tracker.rs) ----
    hasPrev,         \* Tracker::prev.is_some()
    cur,             \* Tracker::current, NoTrial = None
    nextId,          \* Tracker::next_id
    \* ---- Recorder (capture/mod.rs) ----
    recording,       \* Recorder::active.is_some()
    \* ---- ghosts: what the promise is about, not in the code ----
    seen,            \* the clear the app shows: set by a practice poll, 0 after OtherMode or a disconnect
    waiting          \* clears that must not be saved or recorded (turned on mid-game, or seen while off)

vars == <<mode, clear, clears, resetUnseen, recordTrials, recEnabled, failures,
          skip, savedWaiting, hasPrev, cur, nextId, recording, seen, waiting>>

(* A trial (model::Trial) cut down to its id and kill count, plus a ghost:  *)
(* `mustSkip` is set when the tracker starts it inside a waiting clear.     *)
NoTrial == [id |-> 0, kills |-> 0, mustSkip |-> FALSE]

TypeOK ==
    /\ mode \in {"none", "practice", "other"}
    /\ clear \in 0..MaxClears /\ clears \in 0..MaxClears
    /\ resetUnseen \in BOOLEAN
    /\ recordTrials \in BOOLEAN /\ recEnabled \in BOOLEAN
    /\ failures \in 0..DisconnectAfter
    /\ skip \in 0..MaxTrials
    /\ savedWaiting \in BOOLEAN
    /\ hasPrev \in BOOLEAN
    /\ cur \in [id : 0..MaxTrials, kills : 0..Camps, mustSkip : BOOLEAN]
    /\ nextId \in 1..(MaxTrials + 1)
    /\ recording \in BOOLEAN
    /\ seen \in 0..MaxClears /\ waiting \subseteq 1..MaxClears

----------------------------------------------------------------------------
(* Tracker (tracker.rs) *)

AddKill(t) == [t EXCEPT !.kills = t.kills + 1]       \* Tracker::push_kill

\* Tracker::close: commits a pending cluster (`extra`) while accepting and
\* drops a trial with no kill.
Close(t, extra) ==
    IF t.id = 0 THEN NoTrial
    ELSE LET k == IF extra /\ t.kills < Camps THEN AddKill(t) ELSE t
         IN IF k.kills = 0 THEN NoTrial ELSE k

\* Tracker::start, in the clear the game is in; `w` is `waiting` after this step.
Fresh(w) == [id |-> nextId, kills |-> 0, mustSkip |-> clear \in w]

----------------------------------------------------------------------------
(* App (lib.rs) *)

Recorded(id, rt, sk) == id # 0 /\ rt /\ sk # id      \* App::recorded

\* App::record(closed): upserts the closed trial and the running one (with a
\* kill) when they are recorded; `rt` and `sk` are what record() reads.
SavesWaiting(closed, c, rt, sk) ==
    LET keepClosed == IF Mutation = "save_unrecorded" THEN closed.id # 0
                      ELSE Recorded(closed.id, rt, sk)
        running == Recorded(c.id, rt, sk) /\ c.kills > 0
    IN savedWaiting \/ (keepClosed /\ closed.mustSkip) \/ (running /\ c.mustSkip)

\* ...then forgets `skip` once its trial is no longer the running one.
SkipAfter(c, sk) == IF c.id # sk THEN 0 ELSE sk

----------------------------------------------------------------------------
(* The game. *)

GameStarts ==
    /\ mode \in {"none", "other"} /\ clears < MaxClears
    /\ mode' = "practice" /\ clears' = clears + 1 /\ clear' = clears + 1
    /\ resetUnseen' = TRUE
    /\ UNCHANGED <<recordTrials, recEnabled, failures, skip, savedWaiting, hasPrev,
                   cur, nextId, recording, seen, waiting>>

PracticeReset ==
    /\ mode = "practice" /\ clears < MaxClears
    /\ clears' = clears + 1 /\ clear' = clears + 1
    /\ resetUnseen' = TRUE
    /\ UNCHANGED <<mode, recordTrials, recEnabled, failures, skip, savedWaiting,
                   hasPrev, cur, nextId, recording, seen, waiting>>

GameEnds ==
    /\ mode \in {"practice", "other"}
    /\ mode' = "none" /\ clear' = 0
    /\ UNCHANGED <<clears, resetUnseen, recordTrials, recEnabled, failures, skip,
                   savedWaiting, hasPrev, cur, nextId, recording, seen, waiting>>

OtherGameStarts ==
    /\ mode = "none"
    /\ mode' = "other"
    /\ UNCHANGED <<clear, clears, resetUnseen, recordTrials, recEnabled, failures,
                   skip, savedWaiting, hasPrev, cur, nextId, recording, seen, waiting>>

----------------------------------------------------------------------------
(* App::observe(Ok(Reading::Practice)): one poll, under the lock.
   `extra`: the reset's close commits a pending cluster.
   `kill`: this sample ends a cluster (Tracker::feed).
   `fails`: Capture::failure() reports that the recording broke.
   `found`: Recorder::try_start finds the window and starts a recording
            (false also covers "not time to search yet" and start errors). *)
PollPractice ==
    /\ mode = "practice"
    /\ \E extra, kill, fails, found \in BOOLEAN :
        LET w == IF recordTrials THEN waiting ELSE waiting \cup {clear}
            isReset == hasPrev /\ resetUnseen               \* Tracker::is_reset
            starts == isReset \/ ~hasPrev                    \* Tracker::start
            closed == IF isReset THEN Close(cur, extra) ELSE NoTrial
            c == IF starts THEN Fresh(w)
                 ELSE IF kill /\ cur.kills < Camps THEN AddKill(cur) ELSE cur
            tracked == IF Mutation = "record_untracked" THEN TRUE
                       ELSE Recorded(c.id, recordTrials, skip)  \* App::tracked
        IN /\ (starts => nextId <= MaxTrials)
           /\ cur' = c
           /\ nextId' = IF starts THEN nextId + 1 ELSE nextId
           \* Recorder::sample when tracked, Recorder::stop when not
           /\ recording' = IF ~tracked \/ ~recEnabled THEN FALSE
                           ELSE IF recording THEN ~fails
                           ELSE found
           /\ savedWaiting' = SavesWaiting(closed, c, recordTrials, skip)
           /\ skip' = SkipAfter(c, skip)
           /\ hasPrev' = TRUE /\ resetUnseen' = FALSE /\ failures' = 0
           /\ seen' = clear /\ waiting' = w
    /\ UNCHANGED <<mode, clear, clears, recordTrials, recEnabled>>

\* What OtherMode, the DISCONNECT_AFTER-th failed poll and turning trials off
\* share: Tracker::disconnect then App::record. Each caller stops the recorder.
Disconnect(extra) ==
    /\ cur' = NoTrial /\ hasPrev' = FALSE
    /\ savedWaiting' = SavesWaiting(Close(cur, extra), NoTrial, recordTrials, skip)
    /\ skip' = SkipAfter(NoTrial, skip)

\* App::observe(Ok(Reading::OtherMode))
PollOther ==
    /\ mode = "other"
    /\ \E extra \in BOOLEAN : Disconnect(extra)
    /\ recording' = FALSE
    /\ failures' = 0 /\ seen' = 0
    /\ UNCHANGED <<mode, clear, clears, resetUnseen, recordTrials, recEnabled,
                   nextId, waiting>>

\* App::observe(Err(_)): the API can fail in any mode (always without a game).
PollFails ==
    /\ failures < DisconnectAfter
    /\ failures' = failures + 1
    /\ IF failures + 1 = DisconnectAfter
       THEN /\ \E extra \in BOOLEAN : Disconnect(extra)
            /\ recording' = FALSE
            /\ seen' = 0
       ELSE UNCHANGED <<cur, hasPrev, savedWaiting, skip, recording, seen>>
    /\ UNCHANGED <<mode, clear, clears, resetUnseen, recordTrials, recEnabled,
                   nextId, waiting>>

----------------------------------------------------------------------------
(* Commands from the window. *)

\* App::set_record_trials(true): the running trial began without it.
TurnTrialsOn ==
    /\ ~recordTrials
    /\ recordTrials' = TRUE
    /\ skip' = IF Mutation = "no_skip" THEN 0 ELSE cur.id
    \* Mid-game (the app shows a practice game) this clear waits for the next reset.
    /\ waiting' = IF seen # 0 THEN waiting \cup {seen} ELSE waiting
    /\ UNCHANGED <<mode, clear, clears, resetUnseen, recEnabled, failures,
                   savedWaiting, hasPrev, cur, nextId, recording, seen>>

\* App::set_record_trials(false): record() runs before the flag flips.
TurnTrialsOff ==
    /\ recordTrials
    /\ \E extra \in BOOLEAN : Disconnect(extra)
    /\ recording' = IF Mutation = "off_keeps_recording" THEN recording ELSE FALSE
    /\ recordTrials' = FALSE
    /\ waiting' = IF seen # 0 THEN waiting \cup {seen} ELSE waiting
    /\ UNCHANGED <<mode, clear, clears, resetUnseen, recEnabled, failures, nextId, seen>>

\* App::select_route: Tracker::set_route closes the trial and forgets `prev`;
\* the recorder is not touched.
ChooseRoute ==
    /\ \E extra \in BOOLEAN : Disconnect(extra)
    /\ UNCHANGED <<mode, clear, clears, resetUnseen, recordTrials, recEnabled,
                   failures, nextId, recording, seen, waiting>>

\* set_recording
TurnRecordingOn ==
    /\ ~recEnabled /\ recEnabled' = TRUE
    /\ UNCHANGED <<mode, clear, clears, resetUnseen, recordTrials, failures, skip,
                   savedWaiting, hasPrev, cur, nextId, recording, seen, waiting>>

TurnRecordingOff ==
    /\ recEnabled /\ recEnabled' = FALSE /\ recording' = FALSE
    /\ UNCHANGED <<mode, clear, clears, resetUnseen, recordTrials, failures, skip,
                   savedWaiting, hasPrev, cur, nextId, seen, waiting>>

\* manual_split: only a tracked trial that still accepts kills.
SplitByHand ==
    /\ Recorded(cur.id, recordTrials, skip) /\ cur.kills < Camps
    /\ cur' = AddKill(cur)
    /\ savedWaiting' = SavesWaiting(NoTrial, AddKill(cur), recordTrials, skip)
    /\ UNCHANGED <<mode, clear, clears, resetUnseen, recordTrials, recEnabled,
                   failures, skip, hasPrev, nextId, recording, seen, waiting>>

\* undo_split: Tracker::undo drops the last kill (or only a pending cluster,
\* which changes nothing here).
UndoSplit ==
    /\ Recorded(cur.id, recordTrials, skip) /\ cur.kills > 0
    /\ cur' = [cur EXCEPT !.kills = cur.kills - 1]
    /\ savedWaiting' = SavesWaiting(NoTrial, cur', recordTrials, skip)
    /\ UNCHANGED <<mode, clear, clears, resetUnseen, recordTrials, recEnabled,
                   failures, skip, hasPrev, nextId, recording, seen, waiting>>

----------------------------------------------------------------------------

\* store.json's settings carry over from the last run, so both start either way.
Init ==
    /\ mode = "none" /\ clear = 0 /\ clears = 0 /\ resetUnseen = FALSE
    /\ recordTrials \in BOOLEAN /\ recEnabled \in BOOLEAN
    /\ failures = 0 /\ skip = 0 /\ savedWaiting = FALSE
    /\ hasPrev = FALSE /\ cur = NoTrial /\ nextId = 1
    /\ recording = FALSE
    /\ seen = 0 /\ waiting = {}

Next ==
    \/ GameStarts \/ PracticeReset \/ GameEnds \/ OtherGameStarts
    \/ PollPractice \/ PollOther \/ PollFails
    \/ TurnTrialsOn \/ TurnTrialsOff \/ ChooseRoute
    \/ TurnRecordingOn \/ TurnRecordingOff \/ SplitByHand \/ UndoSplit

Spec == Init /\ [][Next]_vars

----------------------------------------------------------------------------
(* The promise, as three rules. *)

\* 記録を外しているあいだと、途中で付けてから次のリセットまでのクリアは保存しない。
NotSavedWhileWaiting == ~savedWaiting

\* そのクリアのあいだは録画もしない。
NotRecordedWhileWaiting == (recording /\ mode = "practice") => clear \notin waiting

\* 記録を外しているあいだは録画しない（「録画」の値にかかわらず）。
RecordingOnlyWhileOn == recording => recordTrials

(***************************************************************************)
(* Mutations, to see each rule fail (run.sh --mutants):                    *)
(*   "no_skip"             set_record_trials(true) does not set App::skip  *)
(*   "save_unrecorded"     App::record saves a closed trial unfiltered     *)
(*   "record_untracked"    observe samples the recorder whether tracked    *)
(*   "off_keeps_recording" set_record_trials(false) does not stop it       *)
(***************************************************************************)
=============================================================================
