// English (US). Keys follow ja.ts; LoL words are what English-speaking
// players say (Blue Buff, Raptors, Scuttle), not the client's monster names
// (Blue Sentinel, Crimson Raptor). See DESIGN.md「英語の書き方」.
import type { Language, Message } from "./types.ts";
import type { Key } from "./ja.ts";

const messages = {
  // ── Separators ──
  "sep.item": " · ",
  "sep.list": ", ",
  "sep.arrow": " → ",
  "sep.slash": " / ",
  "sep.sentence": ". ",
  "punct.end": ".",
  "sep.names": ", ",
  "sep.between": " ",
  "sep.lead": " ",

  // ── Common ──
  "common.close": "Close",
  "common.cancel": "Cancel",
  "common.delete": "Delete",
  "common.none": "None",
  "common.all": "All",
  "common.unknown": "Unknown",
  "common.howTo": "How to use",
  "common.saveSelect": "Save and select",
  "common.pickTrial": "Pick a run",
  "common.optional": "optional",
  "date.unknown": "Date unknown",
  "unit.seconds": "{seconds}s",

  // ── Camps, run states, kinds of time ──
  "camp.blue": "Blue Buff",
  "camp.gromp": "Gromp",
  "camp.wolves": "Wolves",
  "camp.raptors": "Raptors",
  "camp.red": "Red Buff",
  "camp.krugs": "Krugs",
  "camp.scuttle": "Scuttle",
  "trialStatus.in_progress": "Running",
  "trialStatus.completed": "Completed",
  "trialStatus.aborted": "Aborted",
  "moment.kill": "kill",
  "moment.start": "engage",
  "moment.leave": "leave",
  "part.travel": "travel",
  "part.fight": "fight",
  "part.segment": "split",
  "routeName.red-6": "Red start, 6 camps",
  "routeName.blue-6": "Blue start, 6 camps",

  // ── Header ──
  "status.waiting": "Waiting for game",
  "status.waiting.title": "Turns to Connected once you are in a Practice Tool game",
  "status.connected": "Connected",
  "status.trialsOff": "Tracking off",
  "status.otherMode": "Not Practice Tool",
  "header.clock.title": "Time since the run started (game start or the last reset)",
  "header.trials": "Track",
  "header.trials.title": "Save Practice Tool games as runs. Turn off for practice other than full clears (combos, ganks…)",
  "header.record": "Record",
  "header.record.title": "Record the game screen (Windows only)",
  "header.record.titleOff": "Nothing is recorded while tracking is off. Check ‘Track’ to use it",
  "header.route": "Route",
  "header.reference": "Reference",
  "header.guide": "Guide",
  "header.guide.title": "Open the practice guide",
  "record.unsupported": "Recording is Windows only",
  "record.recording": "Recording",
  "record.failed": "Can't record",
  "record.awaiting": "Waiting for reset",
  "record.awaiting.title": "Nothing is recorded until a run is tracked. Reset in Practice Tool and recording starts too",
  "mode.other": "Not tracking: this is not Practice Tool ({mode}). Runs are tracked only in Practice Tool.",
  "gameMode.CLASSIC": "Summoner’s Rift",
  "gameMode.ARAM": "ARAM",
  "gameMode.URF": "URF",
  "gameMode.ONEFORALL": "One for All",
  "gameMode.NEXUSBLITZ": "Nexus Blitz",
  "gameMode.ULTBOOK": "Ultimate Spellbook",
  "gameMode.SWIFTPLAY": "Swiftplay",
  "gameMode.BRAWL": "Brawl",
  "gameMode.TUTORIAL": "Tutorial",
  "mode.trialsOff":
    "Tracking off: connected to Practice Tool, but runs are not saved or recorded. To track, check ‘Track’ at the top (tracking starts at the next reset).",
  "language.label": "Language",
  "language.auto": "System default ({name})",
  "diagnostics.lead": "Reporting a bug? Export diagnostics and attach them to a GitHub issue.",
  "diagnostics.open": "Export diagnostics",
  "diagnostics.title": "Export diagnostics?",
  "diagnostics.what": {
    one: "Saves the tracking log of the last 7 days (1 day, {size} MB) and the following in one zip, where you choose.",
    other: "Saves the tracking log of the last 7 days ({count} days, {size} MB) and the following in one zip, where you choose.",
  },
  "diagnostics.empty": "There is no tracking log yet. Saves only the following in one zip, where you choose.",
  "diagnostics.includes": "Included",
  "diagnostics.include.log": "The tracking log: game time, gold, level, CS and health when they move, when and why each run began and ended, kills, and actions such as choosing a route",
  "diagnostics.include.app": "Versions of the app, the OS and WebView, your time zone offset, and settings (language, tracking, recording, detection values)",
  "diagnostics.include.store": "How many runs, routes and references are saved, and the times of the latest 20 runs",
  "diagnostics.excludes": "Not included",
  "diagnostics.exclude.names": "Summoner name and Riot ID",
  "diagnostics.exclude.champions": "Champions",
  "diagnostics.exclude.routes": "Names of routes and references",
  "diagnostics.exclude.recordings": "Recordings",
  "diagnostics.note": "Nothing is sent anywhere.",
  "diagnostics.save": "Choose where to save",
  "diagnostics.saved": "Saved as {name}.",
  "diagnostics.reveal": "Show in folder",

  // ── Page navigation ──
  "nav.label": "Page sections",
  "nav.now": "Now",
  "nav.now.title": "Current run",
  "nav.review": "Review",
  "nav.review.title": "Past runs, the recording, stats, and trend",
  "nav.prep": "Prepare",
  "nav.prep.title": "References and routes",
  "nav.toNow": "↑ Now",
  "nav.toPrep": "↓ Prepare",
  "nav.toReview": "↑ Review",

  // ── Current run ──
  "current.title": "Current run",
  "current.titleOff": "Current run (tracking off)",
  "current.titleWith": "Current run ({status}, {kills}/{camps})",
  "current.split": "Split now",
  "current.undo": "Undo last split",
  "current.paused.off": "Tracking off: runs are not saved or recorded.",
  "current.paused.awaiting": "Reset the game time in Practice Tool and tracking starts from there. If you haven’t bought anything or killed a camp, buy one item before you reset. What runs now is not saved (a run cut off before this one was saved).",
  "current.noReference": "No reference, so no deltas yet. Make one from a completed run and the next run shows them.",
  "current.referenceNotSelected": "No reference chosen, so no deltas. Choose one under ‘Reference’ at the top.",
  "current.makeReference": "Use this run as the reference",
  "current.makeReference.latest": "Use the last completed run as the reference",
  "current.makeReference.title": "Makes a reference from a completed run’s kills, engages and champion, and selects it",
  "firstRun.title": "Getting started",
  "firstRun.text": "Just clear once in Practice Tool and the run is tracked (keep the app open as you enter the game; if you were in one already, reset once). Choose the order you clear in ‘Route’ at the top. You can make a reference later.",
  "firstRun.action": "Make a reference",

  // ── Past runs ──
  "history.title": "Past runs",
  "history.empty": "No runs yet. Full clear in Practice Tool and they appear here.",
  "history.shown": { one: "Showing the latest {shown} of {count} run", other: "Showing the latest {shown} of {count} runs" },
  "history.shownAll": { one: "Showing all {count} run", other: "Showing all {count} runs" },
  "history.more": "Show {count} more",
  "history.all": "Show all",
  "history.less": "Show the latest {count}",
  "trial.championUnknown": "Champion unknown",
  "trial.camps": { one: "{count} camp", other: "{count} camps" },
  "trial.lastKill": "Last kill {time}",
  "trial.totalDelta": "Total {delta}",
  "trial.attackMarks": "Engage marks {marks}/{kills}",
  "trial.earlyKill": "Pre-spawn kill excluded",
  "trial.earlyKill.title":
    "A kill before camps spawn (0:55, Gromp 1:07) is a shop refund or the like taken for a kill. From that kill on ({count}), the run is left out of the table and stats",
  "trial.noRecording": "No recording",
  "trial.noRecording.title": "No recording for this run was found in the recording folder",
  "trial.menu": "Actions for this run",
  "trial.watch": "Watch recording",
  "trial.watch.title": "Open this run in ‘Review recording’",
  "trial.reroute": "Change route",
  "trial.reroute.title": "Move a run played on another route to that route",
  "trial.delete.title": "Remove this run from the table and stats",
  "excluded.badge": "Excluded",
  "excluded.title": "Left out of the trend and stats",
  "include.label": "Count in stats",
  "include.title": "Uncheck to leave it out of the trend and stats (best, average, spread). The run is kept",

  // ── Split table ──
  "delta.total": "Total",
  "delta.upTo": "To {camp}",
  "delta.summary": "{label} {delta}",
  "breakdown.head": "{label}:",
  "breakdown.noStarts": "{head} no engage times, so travel and fight can't be split",
  "breakdown.line": "{head} {parts}",
  "breakdown.travel": "travel {delta}",
  "breakdown.fight": "fight {delta}",
  "breakdown.unsplit": "unsplit {delta}",
  "unsplit.reason": "Travel/fight can't be split ({why})",
  "unsplit.own": "you have no engage time; mark A in the recording to split it",
  "unsplit.ref": "the reference has no engage time here; add one with Edit in the reference list",
  "next.estimatedStart": "The {camp} engage is estimated from damage taken (about 0.7s late); mark A in the recording to check it",
  "next.fight": "Watch from 1s before the engage: ability order, missed casts, and auto-attack cancels",
  "next.firstTravel": "Watch the path from the start to engaging {camp}, and any wait for the spawn",
  "next.markLeave": "Mark the leave (D) at {from} to tell leaving late from a slow path",
  "next.leaveEarlier": "Start walking to {camp} before {from} dies (overlap {overlap})",
  "next.leftEarly": "You left {from} early (overlap {overlap}). Check the path and the gap between arriving and engaging",
  "loss.none": "No split lost more than 0.5s to the reference",
  "loss.watchRef": "Watch in the reference video",
  "loss.segment": "Biggest loss: {camp} split, {delta}. {why}",
  "loss.line": "Biggest loss: {camp} {what} (split {segment})",
  "loss.both": "travel and fight, {delta} each",
  "loss.part": "{part} {delta}",
  "loss.next": "Next: {check}",
  "loss.others": "Other things to check",
  "loss.checks.travel": "leaving the last camp late / path / gap before engaging / waiting for the spawn",
  "loss.checks.fight": "ability order, missed casts / auto-attack cancels and resets / smite timing / positioning and grouping / level or item differences",
  "gap.own_start": "No engage time of yours (damage wasn't detected). Mark A in the recording",
  "gap.ref_start": "The reference has no engage time here. Add one with Edit in the reference list",
  "gap.leave": "No leave mark. Mark D in the recording",
  "gap.previous_leave": "The last camp has no leave mark. Mark D in the recording",
  "gap.first": "The first camp has no camp before it",
  "source.mark": "mark",
  "source.mark.title": "Engage mark (A) set in the recording",
  "source.hit": "hit",
  "source.hit.title": "When health started to drop. About 0.7s after the first attack",
  "source.manual": "typed",
  "source.manual.title": "Typed in the reference form",
  "source.differ.title": "You and the reference got the engage time from different sources (hit is about 0.7s late), so this delta is off by that much",
  "ownVideo.title": "Watch your recording from {lead}s before the {moment}",
  "refVideo.fromKill.title": "Watch the reference video from 5s before the kill",
  "refVideo.fromStart.title": "Watch the reference video from 1s before the engage",
  "splits.noRefStarts":
    "The reference has no engage times, so there is no engage delta and no travel/fight delta. Add them with Edit in the reference list.",
  "splits.legend":
    "Red is slower than the reference, green is faster; 0.5s or less is gray as noise. Without a mark (A), the engage time falls back to when you took damage, about 0.7s late.",
  "col.camp": "Camp",
  "col.kill": "Kill",
  "col.start": "Engage",
  "col.leave": "Leave",
  "col.interpret": "Breakdown",
  "col.interpret.title": "Per-split deltas from the kill and engage times",
  "detail.toggle.title": "The seconds behind the deltas (split, travel, fight, overlap…)",
  "detail.show": "Show details",
  "detail.hide": "Hide details",
  "col.detail": "Details (s)",
  "col.detail.title": "The seconds behind the deltas",
  "col.own": "You",
  "col.ref": "Ref",
  "col.totalDelta": "Delta",
  "col.killDelta.title": "How many seconds behind the reference you were when this camp died (+ is behind)",
  "col.ownStart.title": "The mark (A) where set, else when you started taking damage",
  "col.refStart.title": "When the reference engaged this camp (from the run start). mark / hit / typed is the source",
  "col.startDelta.title": "How far behind the reference's engage you were when you engaged (or took damage, without a mark) (+ is behind)",
  "col.ownLeave.title": "When you left this camp for the next, from the mark (D). The reference has none",
  "col.segmentDelta": "Split Δ",
  "col.segmentDelta.title": "How much the delta grew in this split (+ means you fell further behind). Travel + fight = split",
  "col.travelDelta": "Travel Δ",
  "col.travelDelta.title": "How much longer your travel was than the reference's. ? means the engage sources differ",
  "col.fightDelta": "Fight Δ",
  "col.fightDelta.title": "How much longer your fight was than the reference's. ? means the engage sources differ",
  "col.segment": "Split",
  "col.travel": "Travel",
  "col.travel.title": "From the last kill (the spawn for the first camp) to engaging this camp",
  "col.fight": "Fight",
  "col.fight.title": "From the engage to the kill. Travel + fight = split",
  "col.refSegment": "Ref split",
  "col.refTravel": "Ref travel",
  "col.refFight": "Ref fight",
  "col.overlap": "Overlap",
  "col.overlap.title":
    "Time spent heading to the next camp before this one died (kill − leave mark D). Not added to the split. Near 0 means you left late",
  "col.actualTravel": "Real travel",
  "col.actualTravel.title": "From leaving the last camp (mark D) to engaging this one. Usually the last overlap + travel",

  // ── Stats ──
  "stats.title": "Stats",
  "filter.champion": "Champion",
  "filter.period": "Period",
  "stats.aborted": "Include aborted runs up to the camps they reached",
  "stats.aborted.title": "Count runs reset before the last camp, up to the camps they killed",
  "period.today": "Today",
  "period.last": "Last {count}",
  "stats.spread.one": "Only 1 run, so no spread",
  "stats.spread": "±{sd}",
  "stats.spreadSeconds": "±{sd}s",
  "stats.part.none": "No run has engage times (mark A in the recording, or let damage be detected)",
  "stats.count": " ({count})",
  "stats.line": "{period}{completed} completed{aborted}. {left}",
  "stats.line.last": "Last {count}: ",
  "stats.line.today": "Today: ",
  "stats.line.aborted": ", {count} aborted (up to the camps reached)",
  "stats.line.excluded": { one: "{count} excluded run isn't counted.", other: "{count} excluded runs aren't counted." },
  "stats.line.early": { one: "{count} run with a pre-spawn kill isn't counted.", other: "{count} runs with a pre-spawn kill aren't counted." },
  "stats.line.earlyAborted": {
    one: "{count} run with a pre-spawn kill is counted only up to that kill.",
    other: "{count} runs with a pre-spawn kill are counted only up to that kill.",
  },
  "stats.line.excludedEarly": "Not counted: {excluded} excluded, {early} with a pre-spawn kill.",
  "stats.line.excludedEarlyAborted": "Not counted: {excluded} excluded. Counted up to the pre-spawn kill: {early}.",
  "stats.total.none": "No run reached the last camp, so there is no clear time yet. Full clear to see it.",
  "stats.total.caption": "Clear time ({camp} kill)",
  "tile.vsRef": "vs ref {delta}",
  "tile.best": "Best",
  "stats.tile.mean": "Average ({count})",
  "stats.tile.spread": "spread {spread}",
  "stats.variable.few": "Spread needs 2 or more runs.",
  "stats.variable": "Least steady split: {camp} {spread} (average {mean}, best {best})",
  "stats.empty": "No run matches the filters. Change them, or full clear in Practice Tool.",
  "stats.emptyCompleted": "No completed run matches the filters. Change them, or full clear in Practice Tool.",
  "stats.mostVariable": "Least steady split",
  "stats.col.count": "Runs",
  "stats.col.count.title": "Runs that reached and killed this camp",
  "stats.col.kill": "Kill (total)",
  "stats.col.kill.title": "Kill time from the run start",
  "stats.col.segment.title": "From the last kill (the spawn for the first camp) to this camp's kill",
  "stats.col.parts": "Travel · fight (average ± spread)",
  "stats.col.parts.title": "From runs with engage times only. Run count in brackets",
  "stats.col.best": "Best",
  "stats.col.mean": "Average",
  "stats.col.spread": "Spread (s)",
  "stats.col.killSpread.title": "Standard deviation: how far a run usually lands from the average",
  "stats.col.vsRefMean": "vs ref (average)",
  "stats.col.vsRefBest": "vs ref (best)",
  "stats.col.killVsRefMean.title": "How much later the average kill is than the reference (+ is behind)",
  "stats.col.killVsRefBest.title": "How much later your best kill is than the reference (+ is behind)",
  "stats.col.bestSeconds": "Best (s)",
  "stats.col.meanSeconds": "Average (s)",
  "stats.col.segmentSpread.title": "Standard deviation. The largest gets a thick bar on the left",
  "stats.col.segmentVsRef.title": "How much longer the average split is than the reference's (+ is behind)",
  "stats.col.travel": "Travel (s)",
  "stats.col.travel.title": "From the last kill to the engage",
  "stats.col.fight": "Fight (s)",
  "stats.col.fight.title": "From the engage to the kill",
  "stats.legend":
    "Spread is the standard deviation; about 2 in 3 runs fall within average ± spread. Compare how steady camps are by split spread.",

  // ── Trend ──
  "trend.title": "Trend",
  "trend.route": "Trend route",
  "trend.route.title": "Chosen apart from the route at the top",
  "trend.n": "Runs to compare",
  "trend.n.option": { one: "{count} run", other: "{count} runs" },
  "trend.n.title": "How many first and latest runs to average and compare",
  "trend.reference": "Trend reference",
  "trend.reference.title": "Chosen apart from the reference at the top",
  "trend.empty": "No completed run on this route yet. Full clear in Practice Tool to see it.",
  "trend.emptyChampion": "No completed run on this route with this champion yet. Set Champion to All to see other runs.",
  "trend.chart.legend": "Across: runs. Up: clear time. Click a point to open the run.",
  "trend.chart.label": "Clear time over runs",
  "trend.best": "Best",
  "trend.latest": "Latest",
  "trend.bestAndLatest": "Best, latest",
  "trend.pointMarks": "{head} ({marks})",
  "trend.point.title": "{label}. Click to open this run",
  "trend.excludedMark": "#{number} excluded",
  "trend.tile.recent": "Average of last {count}",
  "trend.tile.first": "Average of first {count}",
  "trend.tile.change": "{change} since first",
  "trend.note.counted": { one: "{count} completed run{left}.", other: "{count} completed runs{left}." },
  "trend.note.left": " (not counting {items})",
  "trend.note.excluded": "{count} excluded",
  "trend.note.early": "{count} with a pre-spawn kill",
  "trend.note.join": " and ",
  "trend.note.one": "Comparing first and latest needs 2 or more completed runs.",
  "trend.note.fewer": "Only {count} completed runs, so the first and latest {n} are compared.",
  "trend.next.none": "Every split's latest average is within 0.5s of the reference.",
  "trend.next": "Next: {segment} (latest − ref {delta}). Check in the recording whether travel or fight lost the time.",
  "trend.fromSpawn": "{camp} (from spawn)",
  "trend.fromSpawn.suffix": " (from spawn)",
  "trend.segments.title": "Change per split",
  "trend.col.first": "First {count} (s)",
  "trend.col.recent": "Last {count} (s)",
  "trend.col.best": "Best (s)",
  "trend.col.best.title": "The fastest of each split; not always from the same run",
  "trend.col.ref": "Ref (s)",
  "trend.col.vsRef": "Latest − ref",
  "trend.col.vsRef.title": "Latest average − reference (+ is still slower)",
  "trend.col.change": "Since first",
  "trend.col.change.title": "Latest average − first average (− is faster)",
  "trend.legend.ref": "Any delta of 0.5s or less is gray as noise. Only Latest − ref is red or green; Since first compares you with yourself, so it has no color.",
  "trend.legend.plain": "0.5s or less is gray as noise.",
  "trend.where.history": "‘Past runs’",
  "trend.where.review": "‘Review recording’",
  "trend.open.title": "Open this run in {where}",
  "trend.include.aria": "Count #{number} in stats",
  "trend.trials.summary": "Time per run ({count})",
  "trend.col.number": "#",
  "trend.col.include.title": "Uncheck to leave it out of the trend and stats",
  "trend.col.date": "Date",
  "trend.col.champion": "Champion",
  "trend.col.clear": "Clear",
  "trend.col.campSegment.title": "Split up to {camp}",
  "trend.col.campSeconds": "{camp} (s)",

  // ── Review recording ──
  "review.title": "Review recording",
  "review.refresh": "Reload",
  "review.refresh.title": "Reload runs and recordings",
  "review.inHistory": "Open in Past runs",
  "review.inHistory.title": "Open this run in ‘Past runs’ (count in stats, change route, delete)",
  "review.empty": "No runs on this route yet. Full clear in Practice Tool to review the run here.",
  "review.empty.noRecording":
    "No runs on this route have a recording. Keep ‘Track’ and ‘Record’ checked in the header and full clear in Practice Tool (Windows only) to record the run and review it here.",
  "review.unlisted": {
    one: "{count} run without a recording is not listed.",
    other: "{count} runs without a recording are not listed.",
  },
  "review.openNoRecording": "No recording found for the run {trial} (looked in {place})",
  "review.inVideos": "{folder} in your Videos folder",
  "review.trial": "Run",
  "review.outside.route": "Other route",
  "review.outside.older": "Older than this list",
  "review.help.1":
    "Opens the recording a run started in, from this app's recordings (Jungle Lap in your Videos folder). Pick a run of the route at the top (or use <b>Watch recording</b> in <b>Past runs</b>): the video stops just before the run starts, and the same table as <b>Past runs</b> (delta to the reference and more) shows with your marks. Click a row to play from just before that camp's fight.",
  "review.help.2":
    "Marks go to the camp of the split being played (the row with a bar on the left). If you engaged the next camp before the last one died, press <kbd>Shift</kbd>+<kbd>A</kbd> to mark the next camp's engage. If the camp of the split already has an engage, <kbd>A</kbd> alone goes to the next camp (dotted row). Where a mark goes shows in the key line under the video.",
  "review.help.3": "The engage mark replaces the damage-taken time in travel and fight. Set the leave mark before the kill (your last attack on that camp); it is used for overlap and real travel.",
  "review.track.title": "The selected run's range in the whole video, and the play position",
  "review.detectedHit": "hit {time}",
  "review.detectedHit.title": "When health started to drop (detected)",
  "review.row.title": "Plays from just before the damage taken (or the engage mark), or 5s before the kill",
  "reviewKeys.outside": "Outside the run (no marks)",
  "reviewKeys.attack": "<kbd>A</kbd> engage",
  "reviewKeys.leave": "<kbd>D</kbd> leave",
  "reviewKeys.inSegment": "In the {camp} split",
  "reviewKeys.attackTo": "<kbd>A</kbd> engage → {camp}",
  "reviewKeys.attackForward": "<kbd>A</kbd> engage → {camp} ({marked} is marked, so the next)",
  "reviewKeys.shiftAttackTo": "<kbd>Shift</kbd>+<kbd>A</kbd> → {camp}",
  "reviewKeys.leaveTo": "<kbd>D</kbd> leave → {camp}",
  "keys.undo": "<kbd>Z</kbd> undo",
  "keys.skip2": "<kbd>←</kbd><kbd>→</kbd> 2s",
  "keys.playPause": "<kbd>Space</kbd> play/pause",
  "review.watch.travel": "Watch from 2s before the last kill",
  "review.watch.fight": "Watch from 1s before the engage",
  "review.watch.segment": "Watch this camp",
  "review.recordingRange": "{from}–{to} ({id})",
  "review.trialLength": " (last kill at {time})",
  "review.when.estimated":
    "Date unknown (a run saved before start times were kept). It must have started after {from}{before} (from the app start and the runs around it){length}",
  "review.when.before": " and before {to}",
  "review.when.known": "Started about {from}{length}",
  "review.gap.earlier": "earlier",
  "review.gap.now": "now",
  "review.why": " (recording was off, failed, was deleted at the size limit, or the run is from before the app recorded)",
  "review.verdict.notLinked": "The recording before it runs past this time, but this run isn't linked to it (a run from before the app recorded).",
  "review.verdict.inGap": "Nothing was recorded from {from} to {to}, and this run started then{why}.",
  "review.verdict.maybe": "Nothing was recorded from {from} to {to}. If this run was then, it has no recording{why}.",
  "review.thisTrial": "This run: {when}",
  "review.recordingBefore": "Recording before: {range}",
  "review.recordingAfter": "Recording after: {range}",
  "review.recording": "Recording {id} (started {started})",
  "review.recordingLive": "Still recording. It plays here once the game ends and the recording closes",
  "review.videoFailed": "Can't play this recording. The file is broken or cut off. Pick the run again or press ‘Reload’ to load it again.",
  "review.noVideoFolder": "Videos folder unknown",
  "review.noReference": "No reference",
  "review.comparing": "Compared with reference {name}",
  "review.span": "This run is {start}–{end} of the video",
  "review.span.noEnd": "(end not recorded)",
  "review.span.outside": "{label} · now outside it ({now})",
  "review.marked": "Marked {camp} {mark} at {time}{forwarded}",
  "review.forwarded": " (moved to the next camp; Z undoes)",
  "review.undone": "Removed the last mark",
  "review.deleted": "The run being reviewed was deleted",
  "refVideo.browser": "Open in browser",
  "refVideo.browser.title": "Open the scene now playing on YouTube (default browser)",
  "refVideo.frame": "Reference video",
  "refVideo.title": "Video of reference {name}",
  "refVideo.at": "from {time}",
  "refVideo.error.embed": "This video can't play in the app (YouTube error {code}). Use ‘Open in browser’.",
  "refVideo.error.other": "The video can't play (YouTube error {code}). Use ‘Open in browser’.",

  // ── References ──
  "reference.section": "References",
  "reference.listTitle": "References for this route",
  "reference.listEmpty": "No reference for this route yet. Type the times below, or make one from a completed run.",
  "reference.formTitle.new": "Make a reference",
  "reference.formTitle.edit": "Edit reference",
  "reference.editing": "Editing {name}",
  "reference.formHint":
    "Type the in-game time each camp died (e.g. 1:42). Engage times and a YouTube video are optional; with them you get travel/fight deltas and the reference's scenes.",
  "reference.videoHelp.summary": "Syncing the video, and ‘Type while watching’",
  "reference.videoHelp.1":
    "With the reference's YouTube video, click a reference kill or engage in the table to see that scene. Pause the video the moment the first camp is engaged and type that video time. If the reference has no engage for the first camp, sync to the moment the camp spawns (0:55, Gromp 1:07).",
  "reference.videoHelp.2":
    "<b>Type while watching</b> plays the URL's video here and lets you enter times with keys. Press <kbd>S</kbd> the moment the first camp is engaged (that becomes 0:55), <kbd>K</kbd> at each kill, and <kbd>A</kbd> at an engage (optional). Times go into the next empty field in route order. Press <kbd>Z</kbd> to undo one, or fix the field directly.",
  "reference.field.kill": "Kill",
  "reference.field.start": "Engage",
  "reference.field.killPlaceholder": "1:42",
  "reference.name": "Name",
  "reference.defaultName": "Reference",
  "reference.champion": "Champion (optional)",
  "reference.champion.title": "As the API writes it (e.g. Talon), to match when filtering stats by champion",
  "reference.champion.placeholder": "e.g. Talon",
  "reference.video": "Reference video (optional)",
  "reference.videoUrl": "YouTube URL",
  "reference.anchor.title": "Pause the video and type its time (e.g. 4:13, 1:02:03)",
  "reference.anchor.placeholder": "e.g. 4:13",
  "reference.anchor.start": "The first camp{camp} is engaged (in-game {time}) at video time",
  "reference.anchor.spawn": "The first camp{camp} spawns (in-game {time}) at video time",
  "reference.anchor.spawnNoStart": "The reference has no engage times, so sync to the spawn. The first camp{camp} spawns (in-game {time}) at video time",
  "reference.anchor.camp": " ({name})",
  "reference.save": "Save and select",
  "reference.overwrite": "Overwrite and select",
  "reference.fromTrial.title": "Use a run as the reference",
  "reference.fromTrial.hint": "Uses a completed run's kills, engages and champion. Engages come from your marks where set, else from damage taken.",
  "reference.fromTrial.submit": "Use and select",
  "reference.hasVideo": "Video",
  "reference.edit": "Edit",
  "reference.edit.title": "Edit the name, times and video",
  "reference.delete.title": "Delete this reference (asks first)",
  "reference.dialog.title": "Delete this reference?",
  "reference.delete.note": "Its times and video settings are deleted, and the table and trend can no longer compare with it.",
  "reference.delete.selected": "It is the selected reference, so the reference becomes None.",
  "reference.delete.kept": "Runs, recording files and the YouTube video are kept. This can't be undone.",
  "reference.withChampion": "{name} ({champion})",

  // ── Type while watching ──
  "capture.open": "Type while watching",
  "capture.open.title": "Play the URL's video here and enter times with keys",
  "capture.rate": "{rate}×",
  "capture.clear": "Clear times",
  "capture.clear.title": "Empty the kill, engage and video time fields. The URL stays (Z undoes)",
  "capture.frame": "Reference video (for typing)",
  "capture.wrote.anchor": "sync scene at video {value}",
  "capture.wrote.time": "{camp} {field} {value}",
  "capture.last": "Entered: {what}",
  "capture.cleared": "Times cleared",
  "capture.nothingToUndo": "Nothing to undo",
  "capture.undone": "Undid one",
  "capture.badUrl": "Enter a YouTube video URL (e.g. https://www.youtube.com/watch?v=…)",
  "capture.at.video": "video {time}",
  "capture.at.game": "in-game {time}",
  "capture.at.rate": "{rate}× speed",
  "capture.noCamp": "(none)",
  "captureKeys.sync": "<kbd>S</kbd> make this the {camp} engage (in-game {time})",
  "captureKeys.kill": "<kbd>K</kbd> kill → {camp}",
  "captureKeys.start": "<kbd>A</kbd> engage → {camp}",
  "captureKeys.fine": "<kbd>,</kbd><kbd>.</kbd> 0.1s",
  "captureKeys.rate": "<kbd>&lt;</kbd><kbd>&gt;</kbd> speed",
  "capture.playerError": "This video can't play in the app (YouTube error {code}). Type the times by hand.",
  "capture.syncFirst": "Press S first, at the moment the first camp is engaged",
  "capture.beforeZero": "This is before in-game 0:00. Press S to sync again",
  "capture.allKills": "Every camp has a kill. To change one, press Z or clear the field",
  "capture.noStartSlot": "No camp left for an engage time (the rest are filled)",

  // ── Routes ──
  "route.section": "Routes",
  "route.hint": "You can rename your routes any time. Reorder and delete only work while the route has no runs and no references (built-in routes can't change).",
  "route.formTitle.new": "Make a route",
  "route.formTitle.reorder": "Reorder route",
  "route.camps.label": "Camps (click in clear order)",
  "route.order": "Order:",
  "route.draftEmpty": "(click camps in order)",
  "route.reordering": "Reordering {name} (now: {camps}). Click the camps in the new order.",
  "route.name.placeholder": "e.g. Blue start, no Krugs",
  "route.clear": "Start over",
  "route.saveOrder": "Save order",
  "route.builtin": "Built-in",
  "route.usedBy": "Used by {uses}",
  "route.unused": "Unused",
  "route.rename": "Rename",
  "route.rename.title": "You can rename any time",
  "route.reorder": "Reorder",
  "route.reorder.title": "Set the camp order again",
  "route.delete.title": "Delete this route",
  "use.trials": { one: "{count} run", other: "{count} runs" },
  "use.references": { one: "reference {names}", other: "references {names}" },
  "use.referenceName": "‘{name}’",
  "route.lock.builtin": "Built-in routes can't change.",
  "route.lock.running": "The current run uses this route. Select another route first.",
  "route.lock.used": "Used by {uses}, so it can't be reordered (you can rename it).",
  "route.lock.selected": "This is the selected route. Select another route first.",
  "route.selected": " (selected)",
  "route.lock.references": "Used by {uses}, so it can't be deleted. Delete the references first, or make a new route.",
  "route.dialog.rename": "Rename this route?",
  "route.dialog.delete": "Delete this route?",
  "route.dialog.what": "{name} ({camps})",
  "route.dialog.newName": "New name",
  "route.dialog.withTrials": { one: "Also delete its {count} run", other: "Also delete all {count} of its runs" },
  "route.dialog.renameNote": "Runs and references stay; only the route's name changes.",
  "route.dialog.renameOk": "Rename",
  "route.dialog.trialsNote": {
    one: "This route has {count} run. To keep it, move it with ‘Change route’ in ‘Past runs’ before deleting. Deleting the run too keeps the recording file but can't be undone.",
    other:
      "This route has {count} runs. To keep them, move them with ‘Change route’ in ‘Past runs’ before deleting. Deleting the runs too keeps the recording files but can't be undone.",
  },
  "route.dialog.unusedNote": "No runs or references use this route. This can't be undone.",

  // ── Moving and deleting runs ──
  "trialDialog.newRoute": "New route",
  "trialDialog.noRoute": "No route to move to. Only routes whose camps fit the kills and marks can be chosen, with the same camp count for a completed run.",
  "trialDialog.renamed": "Kill {n}: {from} → {to}",
  "trialDialog.delete": "Delete this run?",
  "trialDialog.reroute": "Move this run to another route?",
  "trialDialog.what": "{trial} ({route})",
  "trialDialog.deleteNote": "The run leaves ‘Past runs’ and the stats. Recording files and references made from it are kept. This can't be undone.",
  "trialDialog.rerouteNote":
    "Kills keep their order; camps are renamed in the new route's order. Recording marks and engages follow that order. Splits, deltas and stats are worked out again on the new route, and the run moves to that route's ‘Past runs’. Do the same to move it back.",
  "trialDialog.rerouteOk": "Move",

  // ── Error band (what failed) ──
  "action.save_reference": "Couldn't save the reference",
  "action.update_reference": "Couldn't edit the reference",
  "action.reference_from_trial": "Couldn't make a reference from the run",
  "action.delete_reference": "Couldn't delete the reference",
  "action.save_route": "Couldn't save the route",
  "action.rename_route": "Couldn't rename the route",
  "action.reorder_route": "Couldn't reorder the route",
  "action.delete_route": "Couldn't delete the route",
  "action.delete_trial": "Couldn't delete the run",
  "action.reroute_trial": "Couldn't move the run",
  "action.set_trial_excluded": "Couldn't change whether the run counts",
  "action.manual_split": "Couldn't split",
  "action.undo_split": "Couldn't undo the split",
  "action.set_trend_filter": "Couldn't change the trend filter",
  "action.set_stats_filter": "Couldn't change the stats filter",
  "action.set_history_len": "Couldn't change how many runs are shown",
  "action.get_snapshot": "Couldn't load the app state",
  "action.select_route": "Couldn't select the route",
  "action.select_reference": "Couldn't select the reference",
  "action.set_record_trials": "Couldn't switch tracking",
  "action.set_recording": "Couldn't switch recording",
  "action.set_language": "Couldn't switch the language",
  "action.export_diagnostics": "Couldn't export diagnostics",
  "action.reveal_diagnostics": "Couldn't open the folder",
  "action.unknown": "That didn't work",
  "error.band": "{action}. {reason}",
  "error.band.retry": "{action}. Please try again.",

  // ── Backend texts (Msg keys from src-tauri) ──
  "error.internal": "{detail}",
  "error.carryOver": "Couldn't move the data of the earlier version to the new folder ({detail}). The app is using the earlier version's folder for now, and nothing is lost. Check that the disk has free space and that a folder named Jungle Lap can be made in %APPDATA% (no file has that name), then start the app again. If that doesn't help, use Export diagnostics at the very bottom of the page and report it.",
  "error.trialNotFound": "Run not found",
  "error.referenceNotFound": "Reference not found",
  "error.referenceRouteNotFound": "The reference's route was not found",
  "error.referenceNoVideo": "The reference has no video",
  "error.referenceEarlyKill": "A run with a pre-spawn kill can't be a reference",
  "error.referenceNotCompleted": "Only a completed run can be a reference",
  "error.timesPerCamp": "Enter one time per camp",
  "error.routeNotFound": "Route not found",
  "error.builtinRoute": "Built-in routes can't change",
  "error.routeNameMissing": "Enter a route name",
  "error.routeNameRequired": "Enter a name for the route",
  "error.routeCampsMissing": "Add at least one camp",
  "error.routeCampsPress": "Click at least one camp, in clear order",
  "error.reorderUsedRoute": "Used by {uses}, so the camp order can't change. You can still rename it",
  "error.deleteRouteWithReferences": "Used by {uses}, so it can't be deleted. Delete the references first, or make a new route",
  "error.deleteRouteWithTrials": "Used by {uses}, so it can't be deleted. Move the runs to another route, or delete them too",
  "error.reorderRunningRoute": "The current run uses this route. Select another route before reordering it",
  "error.deleteSelectedRoute": "The selected route can't be deleted. Select another route first",
  "error.currentTrialEdit": "The current run can be deleted or moved once a reset ends it",
  "error.currentTrialExclude": "The current run can be left out of stats once a reset ends it",
  "error.trendCount": "Compare at least 1 run",
  "error.reviewInProgress": "A running run can't be reviewed",
  "error.markNoRecording": "No recording was found for this run",
  "error.markNoGameTime": "This point in the recording has no game time",
  "error.markFailed": "Couldn't set the mark",
  "error.noCampAfterLast": "There is no camp after the last one",
  "error.rerouteCompletedCamps": "A completed run can only move to a route with the same camp count ({kills})",
  "error.rerouteTooManyKills": "It has {kills} kills, but the route has only {camps} camps",
  "error.rerouteMarkOutside": "A marked camp isn't on the new route, so it can't move",
  "error.badClock": "Not a time: {text} (e.g. 1:42)",
  "error.killMissing": "Enter the kill (e.g. 1:42)",
  "error.killBeforePrevious": "Must be after {time}",
  "error.startAfterKill": "Must be before the kill",
  "error.badYoutubeUrl": "Not a YouTube video URL: {url} (e.g. https://www.youtube.com/watch?v=xxxxxxxxxxx)",
  "error.badVideoTime": "Not a video time: {text} (e.g. 1:02:03, 3:15, -0:05)",
  "error.videoAnchorMissing": "Enter the video time of the first camp's engage",
  "error.openBrowser": "Couldn't open the browser: {detail}",
  "error.exportDiagnostics": "Couldn't write there ({detail}). Choose another place.",
  "error.revealDiagnostics": "Open the folder you saved the zip in from File Explorer ({detail}).",
  "error.recordNoVideoFolder": "Can't record: the Videos folder is unknown",
  "error.recordFolder": "Can't create {path}: {detail}",
  "error.recordLowSpace": "Not recording: less than 1 GB free",
  "error.recordStart": "Can't start recording: {reason}",
  "error.recordFinish": "Error while finishing the recording: {reason}",
  "error.recordUnsupportedOs": "Recording isn't available on this OS",
  "error.capture.timeout": "Recording setup didn't finish in 10s",
  "error.capture.mediaFoundation": "Can't start Media Foundation",
  "error.capture.videoProcessing": "GPU video processing isn't available",
  "error.capture.converterSetup": "Can't set up the video converter",
  "error.capture.convert": "Can't convert the video",
  "error.capture.output": "Can't create the video output",
  "error.capture.texture": "Can't create the video buffer",
  "error.capture.gpu": "Can't use the GPU",
  "error.capture.unsupported": "Screen capture isn't available (needs Windows 10 1903 or later)",
  "error.capture.window": "Can't capture the LoL window",
  "error.capture.encoderStart": "Can't start the H.264 encoder",
  "error.capture.captureStart": "Can't start capturing the LoL window",
  "error.capture.frame": "Can't read a frame",
  "error.capture.encode": "Can't write H.264",
  "error.capture.finalize": "Can't close the recording",
  "error.detail": "{text}: {detail}",

  // ── Guide ──
  "guide.title": "Jungle full clear practice guide",
  "guide.toc.prep": "1. Prepare",
  "guide.toc.record": "2. Tracking",
  "guide.toc.review": "3. Review recording",
  "guide.toc.table": "4. Reading the table",
  "guide.toc.stats": "5. Stats and practice",
  "guide.toc.trend": "6. Trend",
  "guide.toc.about": "About this app",
  "guide.prep": `<h3>1. Prepare</h3>
        <p>
          From the top, the page has <b>Now</b> (the current run), <b>Review</b> (past runs, review recording, stats, trend) and <b>Prepare</b> (references, routes). The three links at the top jump to each. <b>Review</b> and <b>Prepare</b> also start with links to the other sections. Until you have a run or a reference, <b>Getting started</b> and what to do next show where the current run would be.
        </p>
        <h4>Start the game in Practice Tool</h4>
        <p>
          The app reads the game's Live Client Data API every 0.25s to detect kills. Enter a Practice Tool game and <b>Waiting for game</b> at the top turns into <b>Connected</b>.
        </p>
        <p>
          Only Practice Tool is tracked. Ranked, normal, ARAM and other modes track nothing (and record nothing), and <b>Not Practice Tool</b> shows at the top. If another mode is detected during Practice Tool, the run ends there and so does the recording.
        </p>
        <h4>Choose a route and a reference</h4>
        <ul>
          <li><strong>Route</strong>: choose it under <b>Route</b> at the top. The built-ins are <b>Red start, 6 camps</b> and <b>Blue start, 6 camps</b>. For another order, use <b>Make a route</b>: click the camps in order and save. A route of a single camp drills that camp.</li>
          <li><strong>Reference</strong>: the times to compare against. Choose it under <b>Reference</b> at the top. Make one in the <b>References</b> section: type each camp's kill time in <b>Make a reference</b> (by hand, or with <b>Type while watching</b> below), or turn one of your completed runs into one with <b>Use a run as the reference</b>. Without a reference, the table shows no deltas. Until you choose one, <b>Use this run as the reference</b> also appears under the current run's table once it is a full clear. If you reset right after the last camp, <b>Use the last completed run as the reference</b> appears under the next run's table. Edit or delete references with <b>Edit</b> and <b>Delete</b> in the list in the same section.</li>
          <li><strong>Champion</strong>: taken from the API when a run starts. Nothing to type. Optional for a reference.</li>
        </ul>
        <h4>Type a reference while watching its video</h4>
        <p>Put a YouTube URL in <b>Reference video (optional)</b> and press <b>Type while watching</b>: the video plays under the form, and keys enter the times. The camp a key fills follows the selected route and shows in the key line under the video.</p>
        <table class="guide-keys">
          <tbody>
            <tr><th><kbd>S</kbd></th><td>Sync this scene as the first camp's engage. If the engage is empty, it syncs as the spawn (0:55, Gromp 1:07). Press it first.</td></tr>
            <tr><th><kbd>K</kbd></th><td>Kill. Goes to the first camp without a kill.</td></tr>
            <tr><th><kbd>A</kbd></th><td>Engage (optional). Goes to the first camp, from the next one to die on, without an engage.</td></tr>
            <tr><th><kbd>Z</kbd></th><td>Undo the last key.</td></tr>
            <tr><th><kbd>,</kbd> <kbd>.</kbd> / <kbd>←</kbd> <kbd>→</kbd></th><td>Pause and step 0.1s / step 2s.</td></tr>
            <tr><th><kbd>&lt;</kbd> <kbd>&gt;</kbd> / <kbd>Space</kbd></th><td>Slower, faster / play and pause.</td></tr>
          </tbody>
        </table>
        <p>You can fix any value in its field. <b>Clear times</b> empties the kill, engage and video time fields (the URL stays, and <kbd>Z</kbd> undoes it). Save with <b>Save and select</b>, as with typed times.</p>
        <h4>The time base</h4>
        <p>
          Times in the tables are measured from the run start (game start or the last time reset) as 0:00. Camps first spawn at 0:55 (Gromp at 1:07). The first camp's split is measured from that spawn.
        </p>`,
  "guide.record": `<h3>2. Tracking</h3>
        <ol>
          <li>Full clear along the route. Each kill fills the <b>Current run</b> table (kills are detected from how your gold goes up).</li>
          <li>Reset the time in Practice Tool and the run ends and the next begins. Just reset and full clear, again and again, and runs pile up in <b>Past runs</b>. <b>Past runs</b> starts with the latest few; the buttons under it bring up older runs. Reopening the app or choosing another route at the top goes back to the latest few.</li>
        </ol>
        <ul>
          <li><strong>Completed</strong>: a run that killed every camp on the route.</li>
          <li><strong>Aborted</strong>: a run reset before that. It is kept up to the camps you killed.</li>
        </ul>
        <p>
          If an automatic split is wrong, fix it with <b>Split now</b> and <b>Undo last split</b> in <b>Current run</b>. With unlimited gold on, gold doesn't go up, so kills can't be detected.
        </p>
        <h4>Moving or deleting a run</h4>
        <p>Use the buttons in each run's heading in <b>Past runs</b> (at 800 wide or less, press <b>…</b> in the heading). <b>Change route</b> and <b>Delete</b> ask first. <b>Count in stats</b>, inside an open run, switches without asking (see 6. Trend).</p>
        <ul>
          <li><strong>Change route</strong>: moves a run played with the wrong route selected to the route you really played. Kills keep their order; camps are renamed in the new route's order. Recording marks and engages follow that order. Splits, deltas and stats are worked out again, and the run moves to that route's <b>Past runs</b>. A completed run can only move to a route with the same camp count, an aborted run only to a route its kills and marks fit.</li>
          <li><strong>Delete</strong>: removes the run from the table and stats. This can't be undone. Recording files are kept, and so are references made from the run.</li>
        </ul>
        <p>Fix the current run once a reset has moved it to <b>Past runs</b>.</p>
        <h4>Editing or deleting a route</h4>
        <p>Edit your routes in the <b>Routes</b> list at the bottom. Built-in routes can't change.</p>
        <ul>
          <li><strong>Rename</strong>: any time. Runs and references stay.</li>
          <li><strong>Reorder</strong>: only while the route has no runs and no references. Runs count kills in camp order, so reordering a used route would mislabel past runs. For a different order, make a new route.</li>
          <li><strong>Delete</strong>: not for the selected route or a route with references (delete them first, or make a new route). For a route with runs, move them with <b>Change route</b> first, or check <b>Also delete all N of its runs</b> in the dialog. Deleting runs can't be undone. Recording files are kept.</li>
        </ul>
        <h4>Practice you don't track</h4>
        <p>
          For practice other than full clears (combos, gank paths, trying another route), uncheck <b>Track</b> at the top. While it is off, no runs are made, saved or recorded (<b>Record</b> can't be pressed). In Practice Tool, the status at the top turns orange, <b>Tracking off</b>, and <b>Current run</b> says so too. The setting carries over to the next launch, so check it again when you go back to full clears.
        </p>
        <ul>
          <li><strong>Turning it off mid-run</strong>: the run ends there as aborted, and recording stops.</li>
          <li><strong>Turning it on mid-run</strong>: tracking and recording start at the next time reset, not right away. Until then <b>Current run</b> tells you to reset the time in Practice Tool, and the recording pill says <b>Waiting for reset</b>. If you haven't bought anything or killed a camp, buy one item before you reset (a reset that changes nothing may go unnoticed). The run that was going is not saved; one cut off before it was. Turned on before a game, it tracks from the game start.</li>
          <li><strong>Choosing a route mid-run, or a dropped connection</strong>: if you choose another route after a camp is down, or the connection to the game drops and comes back in the same game, the run so far ends there and is kept, and tracking resumes at the next time reset. After a dropped connection, nothing is tracked until the app sees a reset. Opening the app in the middle of a game also waits for the next time reset. Saved runs are always timed from a reset. Before the first kill, choosing a route only changes the route of the run.</li>
        </ul>
        <h4>Pre-spawn kills left out</h4>
        <p>
          Gold that comes in before camps spawn (undoing a buy or selling right after a reset) is not a kill. Pre-spawn kills saved by older versions are left out of the table and stats from that kill on, and <b>Past runs</b> shows <b>Pre-spawn kill excluded</b>. Such runs can't be references.
        </p>`,
  "guide.review": `<h3>3. Review recording</h3>
        <p>
          On Windows, the app records the game screen itself and shows the video of a run. With <b>Track</b> and <b>Record</b> checked, recording starts once it is connected to a Practice Tool game and finds the LoL window (no other mode is recorded), and stops when the game disconnects or the app closes. While recording, <b>Recording</b> shows at the top and Windows draws a yellow border around the LoL window (it isn't in the video). No sound is recorded.
        </p>
        <p>
          Recordings are saved in Jungle Lap in your Videos folder, one per game (1080p, 30fps, 8 Mbps, about 1.8 GB for 30 minutes). Once this app's recordings pass 20 GB, the oldest are deleted. A run is linked to the recording it started in, so a run without one shows <b>No recording</b> in <b>Past runs</b> and is left out of <b>Review recording</b> (LoL Guide recordings are not read). Pick a run in <b>Review recording</b> (like <b>Past runs</b>, it lists the recorded runs of the route at the top), or press <b>Watch recording</b> in <b>Past runs</b>.
        </p>
        <h4>Keys for marks</h4>
        <table class="guide-keys">
          <tbody>
            <tr><th><kbd>A</kbd></th><td>Engage. Splits travel from fight.</td></tr>
            <tr><th><kbd>Shift</kbd>+<kbd>A</kbd></th><td>The next camp's engage, for when you hit the next camp before the last one died.</td></tr>
            <tr><th><kbd>D</kbd></th><td>Leave. Press it where your last attack on the camp sends you to the next (before the kill).</td></tr>
            <tr><th><kbd>Z</kbd></th><td>Undo the last mark.</td></tr>
            <tr><th><kbd>←</kbd> <kbd>→</kbd> / <kbd>Space</kbd></th><td>Back 2s, forward 2s / play and pause.</td></tr>
          </tbody>
        </table>
        <p>Which camp a mark goes to shows in the key line under the video. The details are under <b>How to use</b> in <b>Review recording</b>.</p>
        <h4>Jumping to a scene</h4>
        <ul>
          <li>Click a row of the <b>Review recording</b> table to play from just before that camp's fight.</li>
          <li>Time buttons with a solid blue border play that scene of your recording. From the <b>Past runs</b> table, they open <b>Review recording</b> on that run.</li>
          <li>Time buttons with a dotted purple border and ▶ play that scene of the reference's YouTube video. They show only when the reference has a video (<b>Reference video</b> in the <b>References</b> section).</li>
        </ul>`,
  "guide.table": `<h3>4. Reading the table</h3>
        <h4>Start with the delta</h4>
        <p>
          The kill <strong>delta</strong> is how many seconds behind the reference you were when that camp died (+ is behind; red is slower, green faster). The last camp's delta is the whole run's (Total). Deltas of 0.5s or less are gray as noise.
        </p>
        <h4>Split it to find the cause</h4>
        <p><b>Split Δ</b> is how much the delta grew in that camp's split. A split is travel plus fight, and camps with a <kbd>D</kbd> mark also show overlap and real travel.</p>
        <ul>
          <li><strong>Travel</strong>: from the last camp's kill (the spawn for the first) to engaging this camp.</li>
          <li><strong>Fight</strong>: from the engage to the kill. Travel plus fight is the split, and the travel and fight deltas add up to the split Δ.</li>
          <li><strong>Overlap</strong>: from the leave (mark <kbd>D</kbd>) to the kill: time already spent heading on before the camp died.</li>
          <li><strong>Real travel</strong>: from leaving the last camp to engaging this one.</li>
        </ul>
        <p>The seconds themselves open with <b>Show details</b> in the <b>Breakdown</b> heading.</p>
        <p>
          Killing a camp faster can still lose time overall if you engage the next camp later. Look not only at the kill delta but at the next camp's engage delta and travel delta.
        </p>
        <h4>Biggest loss</h4>
        <p>
          The line above the table names the split where the delta grew most against the reference, and whether travel or fight grew it. The <b>Next:</b> line below it is the first thing to check; <b>Other things to check</b> lists the rest. If no split lost more than 0.5s, it says so.
        </p>
        <h4>Where engage times come from</h4>
        <p>
          The API has no engage time. Camps without an <kbd>A</kbd> mark use when your health started to drop (damage taken), shown as <b>hit</b>. That is about 0.7s after the real engage. When you and the reference got it from different sources, the travel and fight deltas get a ?.
        </p>`,
  "guide.stats": `<h3>5. Stats and practice</h3>
        <h4>What Stats shows</h4>
        <p>
          <b>Stats</b> sums up the selected route's runs per camp: your best, the average and the spread (standard deviation), for the kill (total) and for the split, plus the delta to the reference if one is selected. The camp with the largest split spread is named as the least steady split. Total spread piles up toward the later camps, so compare how steady camps are by split spread.
        </p>
        <h4>Filters</h4>
        <ul>
          <li><strong>Champion</strong>: all, one champion, or unknown (runs where it couldn't be read).</li>
          <li><strong>Period</strong>: all, today, last 10, or last 30.</li>
          <li><strong>Aborted runs</strong>: by default only completed runs count. Check <b>Include aborted runs up to the camps they reached</b> to count aborted runs up to the camps they killed. Each camp's run count is then the runs that reached it.</li>
        </ul>
        <p>
          Last N is the N newest of the runs being counted: completed ones only, or completed and aborted together if aborted are included. Runs without a valid kill (only a pre-spawn kill) and the running run aren't counted. The excluded and pre-spawn kill counts above the table also count only from the oldest of those N.
        </p>
        <h4>How to practice</h4>
        <ol>
          <li>In <b>Stats</b>, find the camps with a large delta to the reference (weak) and a large split spread (unsteady).</li>
          <li>On the next full clear, focus on that camp.</li>
          <li>Review the recording, mark <kbd>A</kbd> and <kbd>D</kbd>, and see whether travel or fight lost the time.</li>
          <li>After a while, set <b>Period</b> to <b>Last 10</b> and see whether that camp's average and spread changed. <b>Trend</b> also shows whether you improved.</li>
        </ol>`,
  "guide.trend": `<h3>6. Trend</h3>
        <p>
          <b>Trend</b> draws the clear time of the route's completed runs (the last camp's kill, from the run start) as a line in the order they were tracked. The reference is a dotted line, the best a double circle and the latest a thick ring, labeled <b>Best</b> and <b>Latest</b> beside them. Excluded runs get a small × on the bottom axis. Aborted runs are left out. Old runs without a date are placed in order too, with an empty date.
        </p>
        <h4>What you can choose</h4>
        <ul>
          <li><strong>Trend route</strong>: chosen apart from the route at the top. At launch it is the route of the latest run.</li>
          <li><strong>Champion</strong>: as in Stats, all, one champion, or unknown. At launch it is the latest run's champion (All if that is unknown).</li>
          <li>A route and champion you pick are kept until the app closes. At the next launch they follow the latest run again.</li>
          <li><strong>Runs to compare</strong>: how many first and latest runs to average (3 by default). It carries over to the next launch. With few completed runs it drops to half of them, so first and latest don't overlap. With one completed run nothing is compared, and that run shows as the best.</li>
          <li><strong>Reference</strong>: one of the route's references. If the reference at the top is for that route, it starts as that one.</li>
        </ul>
        <h4>Reading it</h4>
        <ul>
          <li>The numbers on top are the average of the last N (delta to the reference and change since the first N), the best (delta to the reference), the average of the first N, and the reference's clear time.</li>
          <li><b>Change per split</b> shows, for each split from one kill to the next (from the spawn for the first), the average of the first N and the last N, the best, the reference, latest − ref, and the change since the first. A + (red) latest − ref is a split you can still improve; the largest shows as <b>Next:</b> above the table. A − since first is a split that got faster (no color, since it compares you with your past self).</li>
          <li>Click a point on the chart, or a run number such as #14 in <b>Time per run</b>, to open that run. If the route at the top matches, it opens in <b>Past runs</b> (an older run not shown there brings the list down to it); otherwise in <b>Review recording</b>.</li>
        </ul>
        <h4>Leaving outliers out</h4>
        <p>
          For an old run whose detection was off, or an accident (a 50s split, say), uncheck <b>Count in stats</b> in <b>Time per run</b> under <b>Trend</b>, or inside the run in <b>Past runs</b>. An excluded run leaves the trend and stats (best, average, spread) but isn't deleted; it stays in the table and <b>Past runs</b> marked <b>Excluded</b>. Check it again any time to bring it back, so nothing asks first. Leave the current run out once a reset ends it.
        </p>`,
  "guide.about": `<h3>About this app</h3>
        <p>
          Jungle Lap isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
        </p>
        <ul>
          <li>It never writes to the game or automates input. It only reads your own numbers from the Live Client Data API that the game serves on your PC.</li>
          <li>It tracks only in Practice Tool. What it saves stays on this PC and is never sent anywhere. Reference videos play through YouTube's embed.</li>
          <li>MIT license. The source is on GitHub at funamoto-lol/jungle-lap.</li>
          <li>Switch the language with <b>Language</b> at the very bottom of the page (your system language by default).</li>
        </ul>
        <h4>Report a bug</h4>
        <p>
          The app logs the numbers it reads from the game, and when and why each run began and ended, in the diagnostics folder of its data folder on this PC (up to 20 MB in all; today's is kept and the oldest days go first).
          For a bug such as a run that started at the wrong time or a missed kill, save a zip with <b>Export diagnostics</b> at the very bottom of the page, attach it to an issue on GitHub at funamoto-lol/jungle-lap, and say when it happened and what you did.
          The zip holds no summoner name or Riot ID, no names of routes or references, and no recordings. It leaves your PC only when you attach it yourself.
        </p>`,
} as const satisfies Record<Key, Message>;

export type EnMessages = typeof messages;

const en: Language = {
  code: "en",
  name: "English",
  locale: "en-US",
  messages: { ...messages },
};

export default en;
