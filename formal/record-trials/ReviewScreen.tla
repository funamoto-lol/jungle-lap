---------------------------- MODULE ReviewScreen ----------------------------
(***************************************************************************)
(* What the window shows about trials and recordings, against what the app *)
(* holds (DESIGN.md「状態と読み直し」, docs/state-matrix/recording-trial.md). *)
(*                                                                         *)
(* RecordTrials.tla checks the app's side: which trials are saved and when *)
(* the recorder runs. This module takes that side as given and abstracts   *)
(* it to what the window can see of it: a trial ends linked to the         *)
(* recording being made when it started (or to none), a recording closes  *)
(* (or breaks), one is deleted over the size limit, a trial is deleted.    *)
(* Each moves a revision, and App::notify tells the window in one          *)
(* `state-changed` event (src-tauri/src/changes.rs), merging whatever      *)
(* changed since the last one.                                             *)
(*                                                                         *)
(* The window side follows the code:                                       *)
(*   src/main.ts + src/ownvideo.ts  which trials have a recording           *)
(*                                  ("録画で見る" and the own-time links)  *)
(*   src/review.ts + src/reviewvideo.ts + src/statechanged.ts               *)
(*                                  the recording review: its picker, the *)
(*                                  open trial, and the video element      *)
(* Each `invoke` is a request that the app answers in one step (`Exec*`:  *)
(* the command reads under the app lock) and that the window takes later   *)
(* (`Deliver*`), in any order: nothing in Tauri promises that answers come *)
(* back in the order asked. Events reach each listener in the order sent,  *)
(* and are lost for a listener not yet registered (`listen` resolves once  *)
(* it is registered). Which call was asked last is a flag on each request  *)
(* (`last`), not a counter, to keep the states few.                        *)
(*                                                                         *)
(* Left out: the route and the references (they only filter or re-label   *)
(* what the same event reads again), LIST_LEN, marks, the current trial's  *)
(* own display (the snapshot), errors of the review commands other than    *)
(* "trial not found" (a poisoned lock), and time: a recording being made   *)
(* is readable once a trial in it has ended (timeline.json is written      *)
(* every two seconds since #31, and a trial lasts longer).                 *)
(***************************************************************************)
EXTENDS Integers, Sequences

CONSTANTS
    Trials,     \* trial ids, e.g. 1..2
    Recs,       \* recording ids, e.g. 1..2
    MaxUser,    \* bound: the user's choices and "読み直す" clicks
    MaxFails,   \* bound: failed review_recorded calls (ownvideo.ts retries them)
    Windows,    \* the parts checked: {"main"}, {"review"} or both. They share only
                \* the app and "読み直す"'s refreshRecorded(), so each is checked
                \* alone to keep the states few.
    Mutation    \* "none" for the code as it is; see the mutations at the end

\* The old forms are sets of mutations.
Muts == CASE Mutation = "bug_1206_list" -> {"timeline_at_finish", "ask_on_trials_only"}
          [] Mutation = "bug_1206_play" -> {"no_live", "same_url"}
          [] Mutation = "before_this_pr" -> {"recorded_any_order", "open_any_order",
                                             "state_any_open", "listen_after_load"}
          [] OTHER -> {Mutation}
Mut(m) == m \in Muts

VARIABLES
    \* ---- the app ----
    rec,        \* recording -> "none" (not started), "making", "closed", "broken", "gone"
    trial,      \* trial -> "none", "running", "done", "deleted"
    link,       \* trial -> the recording it was linked to when it started, 0 = none
    dirty,      \* the kinds changed since the last notify: subset of {"trials", "recordings"}
    \* ---- events, per listener (main.ts, review.ts) ----
    qM, qR,     \* sent and not yet handled
    lM, lR,     \* the listener is registered
    \* ---- main.ts / ownvideo.ts ----
    mStarted,   \* DOMContentLoaded ran
    recorded,   \* ownvideo.ts `recorded`
    mReqs,      \* review_recorded calls not yet taken
    retry,      \* the retry timer is set
    fails,      \* failed calls so far
    \* ---- review.ts ----
    rStarted,   \* DOMContentLoaded ran
    list,       \* the picker's trials (`trials`)
    tReqs,      \* review_trials calls not yet taken
    view,       \* the open trial: [t, r, live], t = 0 when none
    making,     \* `making`, -1 = undefined (no event yet)
    reopening,  \* `reopening`, 0 = null
    oReqs,      \* review_open calls not yet taken
    loaded,     \* ReviewVideo `loaded`, 0 = null
    src,        \* the video element's file, 0 = none
    vst,        \* the video element: "none", "loading", "ok", "bad"
    \* ---- the user ----
    want,       \* ghost: the trial the user last chose, 0 = none
    uLeft       \* user actions left

appVars == <<rec, trial, link, dirty>>
mainVars == <<mStarted, recorded, mReqs, retry, fails>>
revVars == <<rStarted, list, tReqs, view, making, reopening, oReqs, loaded, src, vst>>
vars == <<appVars, qM, qR, lM, lR, mainVars, revVars, want, uLeft>>

NoView == [t |-> 0, r |-> 0, live |-> FALSE]

\* Every request in S is no longer the last one asked.
NotLast(S) == {[q EXCEPT !.last = FALSE] : q \in S}

----------------------------------------------------------------------------
(* What the app answers. *)

Making == IF \E r \in Recs : rec[r] = "making" THEN CHOOSE r \in Recs : rec[r] = "making" ELSE 0

\* recording::load reads it: closed, broken (a fragmented mp4 read as far
\* as it goes), or being made once its timeline is written.
Readable(r) ==
    /\ r # 0
    /\ \/ rec[r] \in {"closed", "broken"}
       \/ rec[r] = "making" /\ ~Mut("timeline_at_finish")

\* review_recorded (recorded_ids), and the picker's list (review_list).
AppRecorded == {t \in Trials : trial[t] = "done" /\ Readable(link[t])}

\* What review_open returns for trial t (with_trial).
RecOf(t) == IF Readable(link[t]) THEN link[t] ELSE 0
LiveOf(r) == r # 0 /\ rec[r] = "making" /\ ~Mut("no_live")

----------------------------------------------------------------------------
(* The app's steps. None is fair: the app may stop anytime. *)

Touch(kind) == dirty' = dirty \cup {kind}

StartRecording(r) ==
    /\ rec[r] = "none" /\ Making = 0
    /\ \A q \in Recs : q < r => rec[q] # "none"
    /\ rec' = [rec EXCEPT ![r] = "making"] /\ Touch("recordings")
    /\ UNCHANGED <<trial, link>>

\* Recorder::stop, or a capture failure.
FinishRecording(r) ==
    /\ rec[r] = "making"
    /\ \E how \in {"closed", "broken"} : rec' = [rec EXCEPT ![r] = how]
    /\ Touch("recordings")
    /\ UNCHANGED <<trial, link>>

\* capture::clean_up, over the size limit.
DeleteRecording(r) ==
    /\ rec[r] \in {"closed", "broken"}
    /\ rec' = [rec EXCEPT ![r] = "gone"] /\ Touch("recordings")
    /\ UNCHANGED <<trial, link>>

\* Tracker::start and stamp_recording: linked once, to the one being made.
StartTrial(t) ==
    /\ trial[t] = "none" /\ \A u \in Trials : trial[u] # "running"
    /\ \A u \in Trials : u < t => trial[u] # "none"
    /\ trial' = [trial EXCEPT ![t] = "running"] /\ link' = [link EXCEPT ![t] = Making]
    /\ UNCHANGED <<rec, dirty>>

\* App::record saves it finished (completed or aborted).
EndTrial(t) ==
    /\ trial[t] = "running"
    /\ trial' = [trial EXCEPT ![t] = "done"] /\ Touch("trials")
    /\ UNCHANGED <<rec, link>>

\* delete_trial, from the trial history.
DeleteTrial(t) ==
    /\ trial[t] = "done"
    /\ trial' = [trial EXCEPT ![t] = "deleted"] /\ Touch("trials")
    /\ UNCHANGED <<rec, link>>

AppStep ==
    /\ \/ \E r \in Recs : StartRecording(r) \/ FinishRecording(r) \/ DeleteRecording(r)
       \/ \E t \in Trials : StartTrial(t) \/ EndTrial(t) \/ DeleteTrial(t)
    /\ UNCHANGED <<qM, qR, lM, lR, mainVars, revVars, want, uLeft>>

\* App::notify, after every poll and command: one event for all changes.
Notify ==
    /\ dirty # {}
    /\ LET e == [trials |-> "trials" \in dirty, recordings |-> "recordings" \in dirty,
                 making |-> Making]
       IN /\ qM' = IF lM THEN Append(qM, e) ELSE qM
          /\ qR' = IF lR THEN Append(qR, e) ELSE qR
    /\ dirty' = {}
    /\ UNCHANGED <<rec, trial, link, lM, lR, mainVars, revVars, want, uLeft>>

----------------------------------------------------------------------------
(* main.ts and ownvideo.ts: which trials have a recording. *)

\* refreshRecorded(): clears the retry timer and asks (not when main.ts is
\* left out of this check).
AskRecorded ==
    IF "main" \in Windows
    THEN /\ mReqs' = NotLast(mReqs) \cup {[last |-> TRUE, done |-> FALSE, ok |-> TRUE, ids |-> {}]}
         /\ retry' = FALSE
    ELSE UNCHANGED <<mReqs, retry>>

\* `await listen(...)`, then refreshRecorded().
MainStarts ==
    /\ "main" \in Windows /\ ~mStarted
    /\ mStarted' = TRUE /\ lM' = TRUE /\ AskRecorded
    /\ UNCHANGED <<appVars, qM, qR, lR, recorded, fails, revVars, want, uLeft>>

\* main.ts: `if (readsRecorded(e.payload)) void refreshRecorded();`
MainHandles ==
    /\ qM # <<>>
    /\ LET e == Head(qM)
       IN IF e.trials \/ (e.recordings /\ ~Mut("ask_on_trials_only"))
          THEN AskRecorded
          ELSE UNCHANGED <<mReqs, retry>>
    /\ qM' = Tail(qM)
    /\ UNCHANGED <<appVars, qR, lM, lR, mStarted, recorded, fails, revVars, want, uLeft>>

ExecRecorded ==
    /\ \E q \in mReqs :
        /\ ~q.done
        /\ \E ok \in IF fails < MaxFails THEN BOOLEAN ELSE {TRUE} :
            /\ mReqs' = (mReqs \ {q}) \cup
                        {[q EXCEPT !.done = TRUE, !.ok = ok, !.ids = IF ok THEN AppRecorded ELSE {}]}
            /\ fails' = IF ok THEN fails ELSE fails + 1
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, mStarted, recorded, retry, revVars, want, uLeft>>

\* The answer is taken. Only the last call's answer counts (`recordedAsked`);
\* "recorded_any_order" is the code before this PR, which wrote any answer.
DeliverRecorded ==
    /\ \E q \in mReqs :
        /\ q.done
        /\ mReqs' = mReqs \ {q}
        /\ IF ~q.last /\ ~Mut("recorded_any_order")
           THEN UNCHANGED <<recorded, retry>>
           ELSE IF q.ok THEN recorded' = q.ids /\ retry' = retry
           ELSE recorded' = recorded /\ retry' = TRUE
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, mStarted, fails, revVars, want, uLeft>>

RetryFires ==
    /\ retry /\ AskRecorded
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, mStarted, recorded, fails, revVars, want, uLeft>>

----------------------------------------------------------------------------
(* review.ts: the picker, the open trial and the video. *)

\* loadTrials(open). `cont` is what the caller does once the ids come:
\* "none", "state" (onStateChanged) or "refresh" ("読み直す"). `quiet`:
\* no open() was called since; any open() clears it (OpenReqs').
AskTrials(open, cont, toStart) ==
    tReqs' = NotLast(tReqs) \cup
             {[last |-> TRUE, open |-> open, cont |-> cont, toStart |-> toStart,
               quiet |-> TRUE, done |-> FALSE, ids |-> {}, openExists |-> FALSE]}

\* open(t): `then` is "読み直す"'s refreshRecorded() after it; `reopen`
\* clears `reopening` when it settles.
OpenReq(t, toStart, reopen, then) ==
    [last |-> TRUE, t |-> t, toStart |-> toStart, reopen |-> reopen, then |-> then,
     done |-> FALSE, found |-> FALSE, r |-> 0, live |-> FALSE]

\* Calls open(t): the open calls and the loadTrials calls before it are no
\* longer the last. `others` is oReqs without the one taken in this step.
CallOpen(others, tr, t, toStart, reopen, then) ==
    /\ oReqs' = NotLast(others) \cup {OpenReq(t, toStart, reopen, then)}
    /\ tReqs' = {[q EXCEPT !.quiet = FALSE] : q \in tr}

\* review.ts on DOMContentLoaded. Since this PR loadTrials() waits for the
\* listener; with "listen_after_load" (before it) the two were started
\* together, and the listener could be registered after the list was read.
ReviewStarts ==
    /\ "review" \in Windows /\ ~rStarted
    /\ rStarted' = TRUE
    /\ lR' = ~Mut("listen_after_load")
    /\ AskTrials(0, "none", FALSE)
    /\ UNCHANGED <<appVars, qM, qR, lM, mainVars, list, view, making, reopening, oReqs,
                   loaded, src, vst, want, uLeft>>

ReviewListens ==
    /\ rStarted /\ ~lR /\ lR' = TRUE
    /\ UNCHANGED <<appVars, qM, qR, lM, mainVars, revVars, want, uLeft>>

\* The trial the review shows or is opening: the last open() call's while
\* it is unanswered (`opening`), else the view's. Before this PR
\* ("state_any_open") onStateChanged looked at the view only, so an open()
\* answered after a deletion was handled showed the deleted trial.
Target ==
    IF (\E q \in oReqs : q.last) /\ ~Mut("state_any_open")
    THEN (CHOOSE q \in oReqs : q.last).t
    ELSE view.t

\* onStateChanged: `making = change.making`, then reviewReads.
ReviewHandles ==
    /\ qR # <<>>
    /\ LET e == Head(qR)
           listRead == e.trials \/ e.recordings
           viewRead == Target # 0 /\ (e.trials \/ e.recordings)
           toStart == view.t # 0 /\ view.r # 0 /\ view.live /\ e.making # view.r
       IN /\ making' = e.making
          /\ IF listRead \/ viewRead
             THEN AskTrials(Target, IF viewRead THEN "state" ELSE "none", toStart)
             ELSE UNCHANGED tReqs
    /\ qR' = Tail(qR)
    /\ UNCHANGED <<appVars, qM, lM, lR, mainVars, rStarted, list, view, reopening, oReqs,
                   loaded, src, vst, want, uLeft>>

ExecTrials ==
    /\ \E q \in tReqs :
        /\ ~q.done
        /\ tReqs' = (tReqs \ {q}) \cup
                    {[q EXCEPT !.done = TRUE, !.ids = AppRecorded,
                               !.openExists = q.open # 0 /\ trial[q.open] = "done"]}
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, mainVars, rStarted, list, view, making,
                   reopening, oReqs, loaded, src, vst, want, uLeft>>

ExecOpen ==
    /\ \E q \in oReqs :
        /\ ~q.done
        /\ oReqs' = (oReqs \ {q}) \cup
                    {[q EXCEPT !.done = TRUE, !.found = trial[q.t] = "done",
                               !.r = RecOf(q.t), !.live = LiveOf(RecOf(q.t))]}
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, mainVars, rStarted, list, tReqs, view, making,
                   reopening, loaded, src, vst, want, uLeft>>

\* The ids loadTrials returns: the listed ones, plus `open` when it exists.
IdsOf(q) == q.ids \cup (IF q.open # 0 /\ q.openExists THEN {q.open} ELSE {})

\* closeDeleted(): empties the review. Since this PR an open() still under
\* way is no longer the last, so its answer does not show the trial again.
CloseDeleted ==
    /\ view' = NoView /\ loaded' = 0 /\ src' = 0 /\ vst' = "none"
    /\ oReqs' = IF Mut("state_any_open") THEN oReqs ELSE NotLast(oReqs)

\* loadTrials' answer, and what its caller does next. The list is written
\* only by the last call (`trialsAsked`).
\*   "state": onStateChanged. Since this PR it does nothing when open() was
\*            called meanwhile (`quiet`): that call reads the trial after the
\*            change. Before it ("state_any_open") it went on with whatever
\*            view was shown then.
\*   "refresh": "読み直す": forget the video, open the trial again, then
\*            refreshRecorded().
DeliverTrials ==
    /\ \E q \in tReqs :
        /\ q.done
        /\ LET tr == tReqs \ {q}
               \* The trial asked about; before this PR, the view shown now.
               tgt == IF Mut("state_any_open") THEN view.t ELSE q.open
           IN CASE q.cont = "state" ->
                     IF tgt = 0 \/ (~q.quiet /\ ~Mut("state_any_open"))
                     THEN tReqs' = tr /\ UNCHANGED <<view, loaded, src, vst, oReqs>>
                     ELSE IF tgt \in IdsOf(q)
                     THEN /\ CallOpen(oReqs, tr, tgt, q.toStart, FALSE, FALSE)
                          /\ UNCHANGED <<view, loaded, src, vst>>
                     ELSE tReqs' = tr /\ CloseDeleted
                [] q.cont = "refresh" ->
                     /\ loaded' = IF Mut("same_url") THEN loaded ELSE 0
                     /\ IF view.t # 0
                        THEN CallOpen(oReqs, tr, view.t, FALSE, FALSE, TRUE)
                        ELSE tReqs' = tr /\ UNCHANGED oReqs
                     /\ UNCHANGED <<view, src, vst>>
                [] OTHER -> tReqs' = tr /\ UNCHANGED <<view, loaded, src, vst, oReqs>>
        /\ list' = IF q.last THEN q.ids ELSE list
        \* "読み直す" without a trial open goes straight to refreshRecorded().
        /\ IF q.cont = "refresh" /\ view.t = 0
           THEN AskRecorded /\ UNCHANGED <<mStarted, recorded, fails>>
           ELSE UNCHANGED mainVars
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, rStarted, making, reopening, want, uLeft>>

\* open(t)'s answer: render (ReviewVideo.show), then reopenIfClosed, then
\* the `finally` of a reopen, then "読み直す"'s refreshRecorded(). Since this
\* PR only the last open() renders (`opened`); "open_any_order" is the code
\* before it, which rendered every answer.
DeliverOpen ==
    /\ \E q \in oReqs :
        /\ q.done
        /\ LET renders == q.found /\ (q.last \/ Mut("open_any_order"))
               \* ReviewVideo.show. "same_url" is the code before #33, which
               \* kept the element's file whenever the path was the same.
               keep == IF Mut("same_url") THEN src = q.r ELSE loaded = q.r
               again == renders /\ q.r # 0 /\ q.live /\ making # -1 /\ making # q.r
                        /\ reopening # q.r
               rAfter == IF again THEN q.r ELSE reopening
               \* Since this PR the last open() answered "error.trialNotFound"
               \* closes the review: onStateChanged left the deletion to it.
               gone == ~q.found /\ q.last /\ ~Mut("state_any_open")
           IN /\ IF gone
                 THEN view' = NoView /\ loaded' = 0 /\ src' = 0 /\ vst' = "none"
                 ELSE IF ~renders
                 THEN UNCHANGED <<view, loaded, src, vst>>
                 ELSE /\ view' = [t |-> q.t, r |-> q.r, live |-> q.live]
                      /\ IF q.r = 0 \/ q.live
                         THEN loaded' = 0 /\ src' = 0 /\ vst' = "none"
                         ELSE IF keep
                         THEN UNCHANGED <<loaded, src, vst>>
                         ELSE loaded' = q.r /\ src' = q.r /\ vst' = "loading"
              /\ IF again
                 THEN CallOpen(oReqs \ {q}, tReqs, q.t, TRUE, TRUE, FALSE)
                 ELSE oReqs' = oReqs \ {q} /\ UNCHANGED tReqs
              /\ reopening' = IF q.reopen THEN 0 ELSE rAfter
              /\ IF q.then
                 THEN AskRecorded /\ UNCHANGED <<mStarted, recorded, fails>>
                 ELSE UNCHANGED mainVars
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, rStarted, list, making, want, uLeft>>

\* The element finishes loading `src`. A closed file plays. A broken or
\* deleted one fires `error`: ReviewVideo.failed() forgets it, so the next
\* show loads it again. One still being made sits at 0:00 with no error.
VideoSettles ==
    /\ vst = "loading"
    /\ IF rec[src] = "closed"
       THEN vst' = "ok" /\ loaded' = loaded
       ELSE /\ vst' = "bad"
            /\ loaded' = IF rec[src] = "making" \/ Mut("same_url") THEN loaded ELSE 0
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, mainVars, rStarted, list, tReqs, view, making,
                   reopening, oReqs, src, want, uLeft>>

----------------------------------------------------------------------------
(* The user. Not fair: they may stop anytime. *)

\* Choosing in the picker, "録画で見る", an own time or the trend: open(t).
\* A trial the window still shows may already be deleted.
Choose(t) ==
    /\ uLeft > 0 /\ rStarted /\ trial[t] \in {"done", "deleted"}
    /\ uLeft' = uLeft - 1 /\ want' = t
    /\ CallOpen(oReqs, tReqs, t, TRUE, FALSE, FALSE)
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, mainVars, rStarted, list, view, making,
                   reopening, loaded, src, vst>>

\* "読み直す".
Refresh ==
    /\ uLeft > 0 /\ rStarted
    /\ uLeft' = uLeft - 1
    /\ AskTrials(view.t, "refresh", FALSE)
    /\ UNCHANGED <<appVars, qM, qR, lM, lR, mainVars, rStarted, list, view, making,
                   reopening, oReqs, loaded, src, vst, want>>

----------------------------------------------------------------------------

Init ==
    /\ rec = [r \in Recs |-> "none"]
    /\ trial = [t \in Trials |-> "none"] /\ link = [t \in Trials |-> 0]
    /\ dirty = {}
    /\ qM = <<>> /\ qR = <<>> /\ lM = FALSE /\ lR = FALSE
    /\ mStarted = FALSE /\ recorded = {} /\ mReqs = {} /\ retry = FALSE /\ fails = 0
    /\ rStarted = FALSE /\ list = {} /\ tReqs = {}
    /\ view = NoView /\ making = -1 /\ reopening = 0 /\ oReqs = {}
    /\ loaded = 0 /\ src = 0 /\ vst = "none"
    /\ want = 0 /\ uLeft = MaxUser

\* What the window does on its own, and the app's notify: all fair.
WindowStep ==
    \/ Notify
    \/ MainStarts \/ MainHandles \/ ExecRecorded \/ DeliverRecorded \/ RetryFires
    \/ ReviewStarts \/ ReviewListens \/ ReviewHandles \/ ExecTrials \/ ExecOpen
    \/ DeliverTrials \/ DeliverOpen \/ VideoSettles

UserStep == (\E t \in Trials : Choose(t)) \/ Refresh

Next == AppStep \/ WindowStep \/ UserStep

Spec == Init /\ [][Next]_vars /\ WF_vars(WindowStep)

----------------------------------------------------------------------------
(* The promises. *)

\* 画面が「録画で見る」を出すのは、その試行に録画が結び付いているときだけ。
\* ("これまでの試行" from ownvideo.ts, and the review's picker.)
LinkOnly == \A t \in recorded \cup list : link[t] # 0

\* 再生しようとするのは、録画が閉じているときだけ。
PlaysOnlyClosed == src # 0 => rec[src] \in {"closed", "broken", "gone"}

\* What the window shows once it has read everything again.
Matches ==
    /\ "main" \in Windows => recorded = AppRecorded
    /\ "review" \in Windows => list = AppRecorded
    \* The trial the user last chose is open while it exists.
    /\ (want # 0 /\ trial[want] = "done") => view.t = want
    \* The open trial is the app's: its recording, and whether it is being made.
    /\ view.t # 0 => /\ trial[view.t] = "done"
                     /\ view.r = RecOf(view.t)
                     /\ view.live = (view.r # 0 /\ rec[view.r] = "making")
    \* A closed recording plays; a broken one says so and is not kept.
    /\ IF view.t # 0 /\ view.r # 0 /\ ~view.live
       THEN /\ src = view.r
            /\ vst = IF rec[view.r] = "closed" THEN "ok" ELSE "bad"
            /\ vst = "bad" => loaded = 0
       ELSE src = 0

\* 裏側が落ち着けば、やがて画面は裏側と一致する（公平性の仮定つき）。
Converges == <>[]Matches

\* Part of SettlesToMatch, checked alone to show the 2026-12-06 bug: once
\* the window is done, an open trial whose recording has closed plays.
ClosedPlays ==
    (~ENABLED WindowStep /\ view.t # 0 /\ view.r # 0 /\ rec[view.r] = "closed"
     /\ trial[view.t] = "done") => vst = "ok"

\* The same, as an invariant. Every action is bounded, so each fair
\* behaviour ends in a state where the window has nothing left to do and
\* stays there; Converges holds iff every such reachable state matches.
SettlesToMatch == ~ENABLED WindowStep => Matches

(***************************************************************************)
(* Mutations (run.sh --mutants):                                           *)
(*   "bug_1206_list"  the old form of「一覧が録画なしのまま」(#31):          *)
(*                    timeline.json written only at finish                 *)
(*                    ("timeline_at_finish"), and the window asking again  *)
(*                    only when the finished trials change                 *)
(*                    ("ask_on_trials_only")                               *)
(*   "bug_1206_play"  the old form of「録画中に選んだ録画が閉じたあとも再  *)
(*                    生できない」(#33): no `live` ("no_live"), and the    *)
(*                    same URL kept ("same_url")                           *)
(*   "before_this_pr" the window as #36 left it: the four below together   *)
(*   "recorded_any_order" refreshRecorded writes any answer                *)
(*   "open_any_order"  open() renders any answer                           *)
(*   "state_any_open"  onStateChanged opens the trial shown when its list  *)
(*                    comes back, even when another open() was called      *)
(*   "listen_after_load" review.ts may read the list before its listener   *)
(*                    is registered                                        *)
(***************************************************************************)
=============================================================================
