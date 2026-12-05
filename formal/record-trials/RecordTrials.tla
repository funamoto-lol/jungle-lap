---------------------------- MODULE RecordTrials ----------------------------
(***************************************************************************)
(* The promises checked here.                                              *)
(*                                                                         *)
(* From README.md (使い方 6) and src/main.ts:                               *)
(*   「記録」を外しているあいだは、試行を保存せず、録画もしない。          *)
(*   試合の途中で付けると、次の時間リセットから記録し、録画も始める。      *)
(*   ゲームに接続していないときに付けたなら、次のゲームの始まりから。      *)
(* From the owner (2026-12-05, PR #16):                                    *)
(*   保存される試行の開始は、その試行の撃破より前の直近のリセットの時刻。  *)
(*                                                                         *)
(* Every app step below is one call that holds the `Mutex<App>` lock in    *)
(* src-tauri/src/lib.rs, so it is one indivisible step in the code too:   *)
(*   PollPractice / PollOther / PollFails  App::observe (one poll of `poll`)*)
(*   TurnTrialsOn / TurnTrialsOff          App::set_record_trials          *)
(*   ChooseRouteEmpty / ChooseRouteCloses  App::select_route (save_route   *)
(*                                         and reorder_route call it too), *)
(*                                         one per Tracker::set_route branch*)
(*   TurnRecordingOn / TurnRecordingOff    set_recording                   *)
(*   SplitByHand / UndoSplit               manual_split / undo_split       *)
(* The game's own steps (GameStarts, PracticeReset, GameEnds,              *)
(* OtherGameStarts) happen between polls; the app sees them only at the    *)
(* next poll.                                                              *)
(*                                                                         *)
(* Left out, because the promises do not depend on them: which recording  *)
(* a trial links to (Tracker::stamp_recording), kill times and hits, the   *)
(* champion, deleting, moving or excluding finished trials (lib.rs refuses *)
(* them for the running trial), app exit. Detection is taken as given: a   *)
(* reset is seen at the first practice poll after it (Tracker::is_reset),  *)
(* and a new game's first poll has a lower gameTime than the last poll of  *)
(* the game before it (App::observe's `new_game`). Time is not modelled:   *)
(* a trial "starts at the reset" when the tracker starts it at the first   *)
(* practice poll after the reset or game start (`resetUnseen`), so a gap   *)
(* between the reset and that poll (a slow or failed poll) is not seen.    *)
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
    game,            \* the practice game: the number of the clear it started with
    clear,           \* the clear under way: 1.. from a game start or a reset, 0 = none
    clears,          \* clears so far (for the bound and fresh ids)
    resetUnseen,     \* a reset or new game happened since the tracker's last sample
    \* ---- App (lib.rs) ----
    recordTrials,    \* store.settings.record_trials
    recEnabled,      \* store.settings.recording.enabled
    failures,        \* App::failures
    skip,            \* App::skip
    lastGame,        \* the game App::last_game_time was read in, 0 = None
    savedWaiting,    \* store.trials holds a trial with mustSkip (Store::upsert_trial wrote one)
    savedLate,       \* store.trials holds a trial with ~onTime (Store::upsert_trial wrote one)
    \* ---- Tracker (tracker.rs) ----
    hasPrev,         \* Tracker::prev.is_some()
    cur,             \* Tracker::current, NoTrial = None
    nextId,          \* Tracker::next_id
    \* ---- Recorder (capture/mod.rs) ----
    recording,       \* Recorder::active.is_some()
    \* ---- ghosts: what the promises are about, not in the code ----
    seen,            \* the clear the app shows: set by a practice poll, 0 after OtherMode or a disconnect
    waiting          \* clears that must not be saved or recorded (turned on mid-game, or seen while off)

vars == <<mode, game, clear, clears, resetUnseen, recordTrials, recEnabled, failures,
          skip, lastGame, savedWaiting, savedLate, hasPrev, cur, nextId, recording,
          seen, waiting>>

(* A trial (model::Trial) cut down to its id and kill count, plus ghosts:   *)
(* `mustSkip` is set when the tracker starts it inside a waiting clear;     *)
(* `onTime` when it starts at the first practice poll after the reset or    *)
(* game start of its clear, so that Trial::started_at is that reset's       *)
(* gameTime (Tracker::start(s.game_time)).                                  *)
NoTrial == [id |-> 0, kills |-> 0, mustSkip |-> FALSE, onTime |-> TRUE]

TypeOK ==
    /\ mode \in {"none", "practice", "other"}
    /\ game \in 0..MaxClears
    /\ clear \in 0..MaxClears /\ clears \in 0..MaxClears
    /\ resetUnseen \in BOOLEAN
    /\ recordTrials \in BOOLEAN /\ recEnabled \in BOOLEAN
    /\ failures \in 0..DisconnectAfter
    /\ skip \in BOOLEAN
    /\ lastGame \in 0..MaxClears
    /\ savedWaiting \in BOOLEAN /\ savedLate \in BOOLEAN
    /\ hasPrev \in BOOLEAN
    /\ cur \in [id : 0..MaxTrials, kills : 0..Camps, mustSkip : BOOLEAN, onTime : BOOLEAN]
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

\* Tracker::start, in the clear the game is in; `w` is `waiting` after this
\* step. It starts at the reset when the poll is the first since the reset.
Fresh(w) == [id |-> nextId, kills |-> 0, mustSkip |-> clear \in w,
             onTime |-> resetUnseen]

----------------------------------------------------------------------------
(* App (lib.rs) *)

Recorded(rt, sk) == rt /\ ~sk                        \* App::recorded

\* App::record(closed): upserts the closed trial and the running one (with a
\* kill) when trials are recorded; `rt` and `sk` are what record() reads.
KeepsClosed(closed, rt, sk) ==
    closed.id # 0 /\ (Mutation = "save_unrecorded" \/ Recorded(rt, sk))
KeepsRunning(c, rt, sk) == c.id # 0 /\ Recorded(rt, sk) /\ c.kills > 0

SavesWaiting(closed, c, rt, sk) ==
    \/ savedWaiting
    \/ KeepsClosed(closed, rt, sk) /\ closed.mustSkip
    \/ KeepsRunning(c, rt, sk) /\ c.mustSkip

SavesLate(closed, c, rt, sk) ==
    \/ savedLate
    \/ KeepsClosed(closed, rt, sk) /\ ~closed.onTime
    \/ KeepsRunning(c, rt, sk) /\ ~c.onTime

\* What the old code did (F1): `skip` went with the trial that a route change
\* or a dropout closed.
KeepSkip == IF Mutation = "forget_skip" THEN FALSE ELSE skip

----------------------------------------------------------------------------
(* The game. *)

GameStarts ==
    /\ mode \in {"none", "other"} /\ clears < MaxClears
    /\ mode' = "practice" /\ clears' = clears + 1 /\ clear' = clears + 1
    /\ game' = clears + 1
    /\ resetUnseen' = TRUE
    /\ UNCHANGED <<recordTrials, recEnabled, failures, skip, lastGame, savedWaiting,
                   savedLate, hasPrev, cur, nextId, recording, seen, waiting>>

PracticeReset ==
    /\ mode = "practice" /\ clears < MaxClears
    /\ clears' = clears + 1 /\ clear' = clears + 1
    /\ resetUnseen' = TRUE
    /\ UNCHANGED <<mode, game, recordTrials, recEnabled, failures, skip, lastGame,
                   savedWaiting, savedLate, hasPrev, cur, nextId, recording, seen,
                   waiting>>

GameEnds ==
    /\ mode \in {"practice", "other"}
    /\ mode' = "none" /\ clear' = 0
    /\ UNCHANGED <<game, clears, resetUnseen, recordTrials, recEnabled, failures, skip,
                   lastGame, savedWaiting, savedLate, hasPrev, cur, nextId, recording,
                   seen, waiting>>

OtherGameStarts ==
    /\ mode = "none"
    /\ mode' = "other"
    /\ UNCHANGED <<game, clear, clears, resetUnseen, recordTrials, recEnabled, failures,
                   skip, lastGame, savedWaiting, savedLate, hasPrev, cur, nextId,
                   recording, seen, waiting>>

----------------------------------------------------------------------------
(* App::observe(Ok(Reading::Practice)): one poll, under the lock.
   `extra`: the reset's close commits a pending cluster.
   `kill`: this sample ends a cluster (Tracker::feed).
   `fails`: Capture::failure() reports that the recording broke.
   `found`: Recorder::try_start finds the window and starts a recording
            (false also covers "not time to search yet" and start errors).
   `pastStart`: gameTime > GAME_START_WITHIN. Only the first poll of a game
            reads it (last_game_time is None). It is past the start when no
            reset or game start came since the app began (the app opened
            mid-game); right after one it may be either. *)
PollPractice ==
    /\ mode = "practice"
    /\ \E extra, kill, fails, found, pastStart \in BOOLEAN :
        LET w == IF recordTrials THEN waiting ELSE waiting \cup {clear}
            newGame == lastGame # 0 /\ lastGame # game     \* gameTime went back
            isReset == hasPrev /\ resetUnseen               \* Tracker::is_reset
            starts == isReset \/ ~hasPrev                    \* Tracker::start
            \* While skipping, whatever closes began before trials were on.
            closed == IF isReset /\ ~skip THEN Close(cur, extra) ELSE NoTrial
            \* The first poll of a game, past its start: wait for the reset.
            late == lastGame = 0 /\ pastStart /\ Mutation # "no_wait_at_launch"
            \* `before.is_some()`: a trial started without `prev` ends no wait.
            endsWait == IF Mutation = "reset_on_fresh_start" THEN starts ELSE isReset
            sk == (skip \/ late) /\ ~endsWait /\ ~newGame
            c == IF starts THEN Fresh(w)
                 ELSE IF kill /\ cur.kills < Camps THEN AddKill(cur) ELSE cur
            tracked == IF Mutation = "record_untracked" THEN TRUE
                       ELSE c.id # 0 /\ Recorded(recordTrials, sk)  \* App::tracked
        IN /\ (lastGame = 0 /\ ~resetUnseen) => pastStart
           /\ (starts => nextId <= MaxTrials)
           /\ cur' = c
           /\ nextId' = IF starts THEN nextId + 1 ELSE nextId
           \* Recorder::sample when tracked, Recorder::stop when not
           /\ recording' = IF ~tracked \/ ~recEnabled THEN FALSE
                           ELSE IF recording THEN ~fails
                           ELSE found
           /\ savedWaiting' = SavesWaiting(closed, c, recordTrials, sk)
           /\ savedLate' = SavesLate(closed, c, recordTrials, sk)
           /\ skip' = sk
           /\ lastGame' = game
           /\ hasPrev' = TRUE /\ resetUnseen' = FALSE /\ failures' = 0
           /\ seen' = clear /\ waiting' = w
    /\ UNCHANGED <<mode, game, clear, clears, recordTrials, recEnabled>>

\* What OtherMode, the DISCONNECT_AFTER-th failed poll, turning trials off and
\* choosing a route (when it closes the trial) share: Tracker::disconnect or
\* set_route, then App::record.
Disconnect(extra) ==
    /\ cur' = NoTrial /\ hasPrev' = FALSE
    /\ savedWaiting' = SavesWaiting(Close(cur, extra), NoTrial, recordTrials, skip)
    /\ savedLate' = SavesLate(Close(cur, extra), NoTrial, recordTrials, skip)

\* App::observe(Ok(Reading::OtherMode)): the next practice game is another game.
PollOther ==
    /\ mode = "other"
    /\ \E extra \in BOOLEAN : Disconnect(extra)
    /\ recording' = FALSE
    /\ skip' = FALSE /\ lastGame' = 0
    /\ failures' = 0 /\ seen' = 0
    /\ UNCHANGED <<mode, game, clear, clears, resetUnseen, recordTrials, recEnabled,
                   nextId, waiting>>

\* App::observe(Err(_)): the API can fail in any mode (always without a game).
\* A dropout keeps `skip` and `last_game_time`.
PollFails ==
    /\ failures < DisconnectAfter
    /\ failures' = failures + 1
    /\ IF failures + 1 = DisconnectAfter
       THEN /\ \E extra \in BOOLEAN : Disconnect(extra)
            /\ recording' = FALSE
            /\ seen' = 0
            \* In the middle of a practice game (last_game_time is Some), the
            \* next trial waits for the reset or another game.
            /\ skip' = IF lastGame # 0 /\ Mutation # "no_wait_after_dropout"
                       THEN TRUE ELSE KeepSkip
       ELSE UNCHANGED <<cur, hasPrev, savedWaiting, savedLate, recording, seen, skip>>
    /\ UNCHANGED <<mode, game, clear, clears, resetUnseen, recordTrials, recEnabled,
                   nextId, lastGame, waiting>>

----------------------------------------------------------------------------
(* Commands from the window. *)

\* App::set_record_trials(true): mid-game (a practice game seen since the
\* last other mode, also across a dropout) it waits for a reset or a new game.
TurnTrialsOn ==
    /\ ~recordTrials
    /\ recordTrials' = TRUE
    /\ skip' = IF Mutation = "no_skip" THEN FALSE ELSE lastGame # 0
    \* Mid-game (the app shows a practice game) this clear waits for the next reset.
    /\ waiting' = IF seen # 0 THEN waiting \cup {seen} ELSE waiting
    /\ UNCHANGED <<mode, game, clear, clears, resetUnseen, recEnabled, failures,
                   lastGame, savedWaiting, savedLate, hasPrev, cur, nextId, recording,
                   seen>>

\* App::set_record_trials(false): record() runs before the flag flips.
TurnTrialsOff ==
    /\ recordTrials
    /\ \E extra \in BOOLEAN : Disconnect(extra)
    /\ recording' = IF Mutation = "off_keeps_recording" THEN recording ELSE FALSE
    /\ recordTrials' = FALSE /\ skip' = FALSE
    /\ waiting' = IF seen # 0 THEN waiting \cup {seen} ELSE waiting
    /\ UNCHANGED <<mode, game, clear, clears, resetUnseen, recEnabled, failures,
                   lastGame, nextId, seen>>

\* App::select_route, as the two branches of Tracker::set_route. The
\* recorder is not touched by either.
ChooseRouteRest ==
    /\ UNCHANGED <<mode, game, clear, clears, resetUnseen, recordTrials, recEnabled,
                   failures, lastGame, nextId, recording, seen, waiting>>

\* A running trial with no kill and no pending cluster moves to the new
\* route, keeping its start and `prev`. "route_drops_trial" is the code
\* before PR #16: the trial is closed (with no kill, dropped) and `prev`
\* forgotten.
ChooseRouteEmpty ==
    /\ cur.id # 0 /\ cur.kills = 0
    /\ IF Mutation = "route_drops_trial"
       THEN Disconnect(FALSE)
       ELSE UNCHANGED <<cur, hasPrev, savedWaiting, savedLate>>
    /\ skip' = KeepSkip
    /\ ChooseRouteRest

\* Any other trial (a kill, or a pending cluster `extra` that the close
\* commits), or none: closed, and `prev` forgotten. When a trial was running
\* (and so is closed), the next trial waits for the reset or another game.
ChooseRouteCloses ==
    /\ \E extra \in BOOLEAN :
        /\ ~(cur.id # 0 /\ cur.kills = 0 /\ ~extra)
        /\ Disconnect(extra)
    /\ skip' = IF cur.id # 0 /\ Mutation # "no_wait_after_route"
               THEN TRUE ELSE KeepSkip
    /\ ChooseRouteRest

\* set_recording
TurnRecordingOn ==
    /\ ~recEnabled /\ recEnabled' = TRUE
    /\ UNCHANGED <<mode, game, clear, clears, resetUnseen, recordTrials, failures,
                   skip, lastGame, savedWaiting, savedLate, hasPrev, cur, nextId,
                   recording, seen, waiting>>

TurnRecordingOff ==
    /\ recEnabled /\ recEnabled' = FALSE /\ recording' = FALSE
    /\ UNCHANGED <<mode, game, clear, clears, resetUnseen, recordTrials, failures,
                   skip, lastGame, savedWaiting, savedLate, hasPrev, cur, nextId, seen,
                   waiting>>

\* manual_split: only a tracked trial that still accepts kills.
SplitByHand ==
    /\ cur.id # 0 /\ Recorded(recordTrials, skip) /\ cur.kills < Camps
    /\ cur' = AddKill(cur)
    /\ savedWaiting' = SavesWaiting(NoTrial, AddKill(cur), recordTrials, skip)
    /\ savedLate' = SavesLate(NoTrial, AddKill(cur), recordTrials, skip)
    /\ UNCHANGED <<mode, game, clear, clears, resetUnseen, recordTrials, recEnabled,
                   failures, skip, lastGame, hasPrev, nextId, recording, seen, waiting>>

\* undo_split: Tracker::undo drops the last kill (or only a pending cluster,
\* which changes nothing here).
UndoSplit ==
    /\ cur.id # 0 /\ Recorded(recordTrials, skip) /\ cur.kills > 0
    /\ cur' = [cur EXCEPT !.kills = cur.kills - 1]
    /\ savedWaiting' = SavesWaiting(NoTrial, cur', recordTrials, skip)
    /\ savedLate' = SavesLate(NoTrial, cur', recordTrials, skip)
    /\ UNCHANGED <<mode, game, clear, clears, resetUnseen, recordTrials, recEnabled,
                   failures, skip, lastGame, hasPrev, nextId, recording, seen, waiting>>

----------------------------------------------------------------------------

\* store.json's settings carry over from the last run, so both start either way.
\* The app opens with no game, or in the middle of a practice game's first
\* clear (after its start, which the app did not see).
Init ==
    /\ \/ mode = "none" /\ game = 0 /\ clear = 0 /\ clears = 0
       \/ mode = "practice" /\ game = 1 /\ clear = 1 /\ clears = 1
    /\ resetUnseen = FALSE
    /\ recordTrials \in BOOLEAN /\ recEnabled \in BOOLEAN
    /\ failures = 0 /\ skip = FALSE /\ lastGame = 0
    /\ savedWaiting = FALSE /\ savedLate = FALSE
    /\ hasPrev = FALSE /\ cur = NoTrial /\ nextId = 1
    /\ recording = FALSE
    /\ seen = 0 /\ waiting = {}

Next ==
    \/ GameStarts \/ PracticeReset \/ GameEnds \/ OtherGameStarts
    \/ PollPractice \/ PollOther \/ PollFails
    \/ TurnTrialsOn \/ TurnTrialsOff \/ ChooseRouteEmpty \/ ChooseRouteCloses
    \/ TurnRecordingOn \/ TurnRecordingOff \/ SplitByHand \/ UndoSplit

Spec == Init /\ [][Next]_vars

----------------------------------------------------------------------------
(* The promises, as four rules. *)

\* 記録を外しているあいだと、途中で付けてから次のリセットまでのクリアは保存しない。
NotSavedWhileWaiting == ~savedWaiting

\* そのクリアのあいだは録画もしない。
NotRecordedWhileWaiting == (recording /\ mode = "practice") => clear \notin waiting

\* 記録を外しているあいだは録画しない（「録画」の値にかかわらず）。
RecordingOnlyWhileOn == recording => recordTrials

\* 保存される試行の開始は、その試行の撃破より前の直近のリセットの時刻である。
StartsAtTheReset == ~savedLate

(***************************************************************************)
(* Mutations, to see each rule fail (run.sh --mutants):                    *)
(*   "forget_skip"         a route change or a dropout forgets App::skip    *)
(*                         (the code before the F1 fix)                    *)
(*   "no_skip"             set_record_trials(true) does not set App::skip  *)
(*   "save_unrecorded"     App::record saves a closed trial unfiltered     *)
(*   "record_untracked"    observe samples the recorder whether tracked    *)
(*   "off_keeps_recording" set_record_trials(false) does not stop it       *)
(*   "route_drops_trial"   set_route drops a trial with no kill and forgets*)
(*                         `prev` (the code before PR #16)                 *)
(*   "no_wait_after_route" a route change that closes the trial does not   *)
(*                         set App::skip (the code before the F2 fix)      *)
(*   "no_wait_after_dropout" a dropout mid-game does not set App::skip     *)
(*                         (the code before the F2 fix)                    *)
(*   "no_wait_at_launch"   the first poll of a game past its start does    *)
(*                         not set App::skip (the app opened mid-game)     *)
(*   "reset_on_fresh_start" a trial started without `prev` ends the wait   *)
(*                         (observe without `before.is_some()`)            *)
(***************************************************************************)
=============================================================================
