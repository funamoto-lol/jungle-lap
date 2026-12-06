import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import {
  type Breakdown,
  type Loss,
  type SplitRow,
  type TrialSummary,
  campLabel,
  type Camp,
  type OwnMoment,
  clock as fullClock,
  dateTime,
  hourMinute,
  escapeHtml,
  ownSeek,
  splitTable,
  trialSummaryLabel,
} from "./splits";
import { layoutVideos, refVideoOption } from "./refplayer";
import { errorParts } from "./errors";
import { missingRecordingText, recordingText } from "./reviewtext";
import { format, language, t } from "./i18n";
import { type ReviewRequest, refreshRecorded, setReviewingRecording } from "./ownvideo";
import { type ReviewRecording, type VideoAction, type VideoSpan, inSpan, videoUrl } from "./reviewvideo";
import { ReviewSession, listedTrials } from "./reviewsession";
import { STATE_CHANGED, type StateChanged } from "./statechanged";

// Reviewing a trial on its recording. Mirrors src-tauri/src/review.rs.
type MarkKind = "attack_start" | "leave_start";
// The trial history's split row plus what the recording adds.
type ReviewRow = SplitRow & {
  seek: number | null;
  travel_seek: number | null;
  fight_seek: number | null;
  detected_hit: number | null;
  kill_video: number | null;
  attack_start_video: number | null;
  kill_seek: number | null;
  leave_seek: number | null;
};
// Wall-clock ms. An estimated start lies between `from_ms` and `to_ms`.
type TrialTime = { from_ms: number; to_ms: number | null; estimated: boolean; length_s: number | null };
type RecordingTimes = { id: string; started_at_ms: number; ended_at_ms: number };
type ReviewView = {
  trial_id: number;
  summary: TrialSummary;
  recording: (ReviewRecording & { started_at_ms: number }) | null;
  rows: ReviewRow[];
  loss: Loss | null;
  breakdown: Breakdown | null;
  span: VideoSpan | null;
  reference_name: string | null;
  /** The recordings folder's name under Videos, never its full path (it has the user name in it). */
  recordings_folder: string | null;
  trial_time: TrialTime | null;
  nearby: { before: RecordingTimes | null; after: RecordingTimes | null } | null;
};

// What `review_set_mark` adds: the camp the mark went to and its in-game time.
type MarkedView = ReviewView & { marked: { camp: Camp; at: number } };
const MARK_MOMENTS = { attack_start: "moment.start", leave_start: "moment.leave" } as const;

const KEYS: Record<string, MarkKind> = { a: "attack_start", d: "leave_start" };
const SEEK_STEP = 2;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function clock(seconds: number | null): string {
  return seconds === null ? "" : fullClock(seconds);
}

// With a mark in the fight-start cell, the detected hit it replaced.
function startNote(r: ReviewRow): string {
  return r.start_source === "mark" && r.detected_hit !== null
    ? ` <span class="source" title="${escapeHtml(t("review.detectedHit.title"))}">${t("review.detectedHit", { time: clock(r.detected_hit) })}</span>`
    : "";
}

function rowAttrs(r: ReviewRow): string {
  const index = `data-index="${session.view?.rows.indexOf(r) ?? -1}"`;
  return r.seek === null
    ? index
    : `${index} class="seekable" data-seek="${r.seek}" title="${escapeHtml(t("review.row.title"))}"`;
}

// An own time in the table plays the recording a little before it, like a row.
function ownVideo(r: ReviewRow, _index: number, moment: OwnMoment): string | null {
  const at = ownSeek(r, moment);
  return at === null ? null : `data-seek="${at}"`;
}

// The row whose segment holds video second `t`: after the previous kill (the
// trial's start for the first camp), up to the camp's kill. Null outside.
function segmentAt(v: ReviewView, t: number): number | null {
  if (!v.span) return null;
  let from = v.span.start;
  for (const [i, r] of v.rows.entries()) {
    if (r.kill_video === null) return null;
    if (t > from && t <= r.kill_video) return i;
    from = r.kill_video;
  }
  return null;
}

// Where `A` would mark in segment `seg` at `t`, as `Trial::set_mark` decides:
// the next camp when this one already has an earlier attack start.
function attackTarget(v: ReviewView, seg: number, at: number): number {
  const earlier = v.rows[seg].attack_start_video;
  return earlier !== null && earlier < at && seg + 1 < v.rows.length ? seg + 1 : seg;
}

// Highlights the segment's row under the playback, and right under the video
// lists the keys with the camp each mark would go to.
function renderPlayhead() {
  const view = session.view;
  const at = $<HTMLVideoElement>("review-video").currentTime;
  const seg = view && playable() ? segmentAt(view, at) : null;
  const target = view && seg !== null ? attackTarget(view, seg, at) : null;
  for (const tr of $("review-rows").querySelectorAll<HTMLElement>("tr[data-index]")) {
    const i = Number(tr.dataset.index);
    tr.classList.toggle("now", i === seg);
    tr.classList.toggle("a-target", i === target && i !== seg);
  }
  const keys = $("review-keys");
  keys.hidden = !playable();
  if (!view || keys.hidden) return;
  const name = (i: number) => `<strong>${escapeHtml(campLabel(view.rows[i].camp))}</strong>`;
  const items =
    seg === null || target === null
      ? [t("reviewKeys.outside"), t("reviewKeys.attack"), t("reviewKeys.leave")]
      : [
          t("reviewKeys.inSegment", { camp: name(seg) }),
          target === seg
            ? t("reviewKeys.attackTo", { camp: name(seg) })
            : t("reviewKeys.attackForward", { camp: name(target), marked: escapeHtml(campLabel(view.rows[seg].camp)) }),
          // With A already going to the next camp, Shift+A says nothing new.
          ...(target === seg && seg + 1 < view.rows.length ? [t("reviewKeys.shiftAttackTo", { camp: name(seg + 1) })] : []),
          t("reviewKeys.leaveTo", { camp: name(seg) }),
        ];
  items.push(t("keys.undo"), t("keys.skip2"), t("keys.playPause"));
  const html = items.join(t("sep.item"));
  // Compare the generated strings, not innerHTML: the browser does not give back `'` as `&#39;`.
  if (keys.dataset.key !== html) {
    keys.innerHTML = html;
    keys.dataset.key = html;
  }
}

// A button that plays the moment the time was lost: the walk from a little
// before the previous kill, or the fight from a little before it starts.
function lossAction(loss: Loss, r: ReviewRow): string {
  const at = { travel: r.travel_seek, fight: r.fight_seek, segment: r.seek }[loss.part];
  const what = t(`review.watch.${loss.part}`);
  return at === null ? "" : ` <button type="button" class="link" data-seek="${at}">${what}</button>`;
}

function recordingRange(r: RecordingTimes | null): string {
  return r
    ? t("review.recordingRange", { from: dateTime(r.started_at_ms), to: hourMinute(r.ended_at_ms), id: r.id })
    : t("common.none");
}

// Explains a missing recording: when the trial was and which recordings are around it.
function nearbyText(v: ReviewView): string[] {
  const time = v.trial_time;
  if (!time || !v.nearby) return [];
  const length = time.length_s === null ? "" : t("review.trialLength", { time: clock(time.length_s) });
  const when = time.estimated
    ? t("review.when.estimated", {
        from: dateTime(time.from_ms),
        before: time.to_ms === null ? "" : t("review.when.before", { to: dateTime(time.to_ms) }),
        length,
      })
    : t("review.when.known", { from: dateTime(time.from_ms), length });
  const { before, after } = v.nearby;
  // The latest the trial can have started. An estimate's `to_ms` is a later
  // trial's start, so this trial had ended by then. Null when nothing bounds it.
  const latestStart = time.estimated
    ? time.to_ms === null
      ? null
      : time.to_ms - (time.length_s ?? 0) * 1000
    : time.from_ms;
  const from = before ? dateTime(before.ended_at_ms) : t("review.gap.earlier");
  const to = after ? dateTime(after.started_at_ms) : t("review.gap.now");
  // Why there can be no recording: recording was off or failed, it was
  // deleted over the size limit, or the trial is older than own recording.
  const why = t("review.why");
  let verdict: string;
  if (before && before.ended_at_ms > time.from_ms) {
    // Trials are linked to the recording running when they start.
    verdict = t("review.verdict.notLinked");
  } else if (latestStart !== null && (!after || after.started_at_ms > latestStart)) {
    verdict = t("review.verdict.inGap", { from, to, why });
  } else {
    verdict = t("review.verdict.maybe", { from, to, why });
  }
  return [
    t("review.thisTrial", { when }),
    t("review.recordingBefore", { range: recordingRange(before) }),
    t("review.recordingAfter", { range: recordingRange(after) }),
    verdict,
  ];
}

// The list, the open trial and its video, as the reads answer them
// (src/reviewsession.ts); this file draws them.
const session = new ReviewSession<ReviewTrials, ReviewView>(
  {
    trials: (open, rescan) => invoke<ReviewTrials>("review_trials", { open, rescan }),
    open: (trialId, rescan) => invoke<ReviewView>("review_open", { trialId, rescan }),
  },
  {
    list: () => renderTrials(),
    view: render,
    time: () => $<HTMLVideoElement>("review-video").currentTime,
    opened,
    deleted: showDeleted,
    error: showError,
  },
);
// Whether the open recording can be played, marked and seeked now.
const playable = () => session.playable();
// Where to seek once the newly loaded video can seek.
let pendingSeek: number | null = null;
// Whether to play from `pendingSeek` once it is reached.
let pendingPlay = false;

function showError(err: unknown) {
  $("review-error").textContent = err ? errorParts(err).reason : "";
  $("review-error").hidden = !err;
  if (err) showNote(null);
}

function showNote(text: string | null) {
  $("review-note").textContent = text ?? "";
  $("review-note").hidden = !text;
}

// A trial without a recording is not in the picker, so the line under it
// names the trial (with its route when not the header's) and is read out.
function renderMissing(v: ReviewView) {
  const list = session.list;
  const trial = trialSummaryLabel(v.summary, { route: !!list && v.summary.route_id !== list.route_id });
  setInfo(missingRecordingText(trial, v.recordings_folder));
}

// While true, `#review-info` is written without being read out: the trend
// opened a trial here while the focus stays on its row in the trial history,
// which already says it has no recording (review of #27).
let quietInfo = false;

// `#review-info` is a live region: write it only when it changes, so a mark
// or a reference change does not read it out again.
function setInfo(text: string) {
  const info = $("review-info");
  if (info.textContent === text) return;
  if (!quietInfo) {
    info.textContent = text;
    return;
  }
  info.removeAttribute("role");
  info.textContent = text;
  requestAnimationFrame(() => info.setAttribute("role", "status"));
}

// Draws the review the session shows, doing `action` to the video element.
function render(v: ReviewView, action: VideoAction) {
  setReviewingRecording(!!v.recording);
  const video = $<HTMLVideoElement>("review-video");
  if (action.kind === "load") {
    video.src = videoUrl(convertFileSrc(action.path), action.version);
    // Every load says where it stops; before, "読み直す" left it wherever
    // the new load landed.
    showAt(action.at);
  } else if (action.kind === "clear") {
    pendingSeek = null;
    pendingPlay = false;
    if (video.hasAttribute("src")) {
      video.removeAttribute("src");
      video.load();
    }
  }
  if (v.recording) {
    const started = format("dateTimeLong")(new Date(v.recording.started_at_ms), language().locale);
    setInfo(recordingText(v.recording.id, started, session.live));
  } else {
    renderMissing(v);
  }
  const nearby = v.recording ? [] : nearbyText(v);
  $("review-nearby").innerHTML = nearby.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  $("review-nearby").hidden = !nearby.length;
  // A recording being made is not played: the player would sit at 0:00.
  video.hidden = !playable();
  layoutVideos();
  const summary =
    v.reference_name === null ? t("review.noReference") : t("review.comparing", { name: escapeHtml(v.reference_name) });
  $("review-rows").innerHTML =
    `<p class="hint">${summary}</p>` + splitTable(v.rows, {
      startNote,
      rowAttrs,
      loss: v.loss,
      breakdown: v.breakdown,
      lossAction: playable() ? lossAction : undefined,
      refVideo: refVideoOption(),
      ownVideo: playable() ? ownVideo : undefined,
    });
  renderSpan();
}

// Shows where the trial lies on the video and whether playback is inside it.
function renderSpan() {
  const video = $<HTMLVideoElement>("review-video");
  const view = session.view;
  const span = view && playable() ? view.span : null;
  $("review-span").hidden = !span;
  renderPlayhead();
  if (!span) return;
  const duration = Number.isFinite(video.duration) ? video.duration : null;
  const end = span.end ?? duration;
  const range = $("review-span-range");
  const head = $("review-span-head");
  range.hidden = head.hidden = !duration;
  if (duration) {
    const pct = (s: number) => `${Math.min(100, Math.max(0, (s / duration) * 100))}%`;
    range.style.left = pct(span.start);
    range.style.width = `calc(${pct(end ?? duration)} - ${pct(span.start)})`;
    head.style.left = pct(video.currentTime);
  }
  const now = video.currentTime;
  // The lead-in before the start, where choosing the trial seeks to, counts as inside.
  const outside = !inSpan(span, now, end);
  const label = t("review.span", { start: clock(span.start), end: span.end === null ? t("review.span.noEnd") : clock(span.end) });
  $("review-span-text").textContent = outside ? t("review.span.outside", { label, now: clock(now) }) : label;
  $("review-span").classList.toggle("outside", outside);
}

// Seeks to `seconds` and stays paused, waiting for the video to load if needed.
function showAt(seconds: number) {
  const video = $<HTMLVideoElement>("review-video");
  video.pause();
  pendingPlay = false;
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
    pendingSeek = null;
    video.currentTime = seconds;
  } else {
    pendingSeek = seconds;
  }
}

// A trial opened (`ReviewSession::open`).
function opened(v: ReviewView, toStart: boolean) {
  const trialId = v.trial_id;
  // "これまでの試行で開く" follows the trial open here (src/main.ts).
  window.dispatchEvent(new CustomEvent("review-opened", { detail: { trialId } }));
  // The trial added outside the route's list goes once another is open.
  const extra = $("review-trial").querySelector("optgroup option");
  if (extra && extra.getAttribute("value") !== String(trialId)) void session.loadTrials();
  showNote(null);
  if (toStart && v.recording && v.span) showAt(v.span.seek);
  showError(null);
}

// The header's route's trials with a recording, as the trial history narrows
// them, how many were left out for having none, and the open trial when the
// list leaves it out. Mirrors `ReviewTrials` in src-tauri/src/review.rs.
type ReviewTrials = {
  route_id: string;
  trials: TrialSummary[];
  unrecorded: number;
  open: TrialSummary | null;
  // Whether the asked open trial still exists, listed or not.
  open_exists: boolean;
};

let trialsHtml = "";

// One line of the picker: the route only where the list is not of one route.
function option(trial: TrialSummary, route: boolean): string {
  return `<option value="${trial.id}">${escapeHtml(trialSummaryLabel(trial, { route }))}</option>`;
}

/** Writes the picker from the list read last, leaving it alone when nothing changed (an open picker stays open). */
function renderTrials() {
  const list = session.list;
  if (!list) return;
  const select = $<HTMLSelectElement>("review-trial");
  const otherRoute = !!list.open && list.open.route_id !== list.route_id;
  const group = t(otherRoute ? "review.outside.route" : "review.outside.older");
  const html =
    `<option value="">${t("common.pickTrial")}</option>` +
    list.trials.map((trial) => option(trial, false)).join("") +
    (list.open ? `<optgroup label="${escapeHtml(group)}">${option(list.open, otherRoute)}</optgroup>` : "");
  const listed = listedTrials(list);
  if (html !== trialsHtml) {
    const selected = select.value;
    select.innerHTML = trialsHtml = html;
    select.value = listed.some((trial) => String(trial.id) === selected) ? selected : "";
  }
  $("review-trial-field").hidden = !listed.length;
  // No trial to review on the route, even with another route's trial open:
  // none yet, or none of them recorded.
  const empty = $("review-empty");
  empty.hidden = list.trials.length > 0;
  empty.textContent = t(list.unrecorded ? "review.empty.noRecording" : "review.empty");
  // With some listed, say that the others were left out (DESIGN.md「選択肢」).
  const unlisted = $("review-unlisted");
  unlisted.hidden = !(list.trials.length > 0 && list.unrecorded > 0);
  unlisted.textContent = unlisted.hidden ? "" : t("review.unlisted", { count: list.unrecorded });
  // The route name in the open trial's line follows the header's route.
  const view = session.view;
  if (view && !view.recording) renderMissing(view);
}

async function mark(kind: MarkKind, next: boolean) {
  const view = session.view;
  if (!view || !playable()) return;
  const videoS = $<HTMLVideoElement>("review-video").currentTime;
  const seg = segmentAt(view, videoS);
  // Shown unless another trial was asked for meanwhile.
  const v = (await session.answer(
    invoke<MarkedView>("review_set_mark", { trialId: view.trial_id, kind, videoS, next }),
  )) as MarkedView | null;
  if (!v) return;
  showError(null);
  const forwarded = kind === "attack_start" && !next && seg !== null && v.rows[seg].camp !== v.marked.camp;
  showNote(
    t("review.marked", {
      camp: campLabel(v.marked.camp),
      mark: t(MARK_MOMENTS[kind]),
      time: clock(v.marked.at),
      forwarded: forwarded ? t("review.forwarded") : "",
    }),
  );
}

async function undoMark() {
  const view = session.view;
  if (!view) return;
  const v = await session.answer(invoke<ReviewView>("review_undo_mark", { trialId: view.trial_id }));
  if (v) showNote(t("review.undone"));
}

// Plays from `seconds`, once the video can seek if it is still loading.
function seek(seconds: number) {
  const video = $<HTMLVideoElement>("review-video");
  if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
    pendingSeek = Math.max(0, seconds);
    pendingPlay = true;
    return;
  }
  pendingSeek = null;
  pendingPlay = false;
  video.currentTime = Math.max(0, seconds);
  void video.play().catch(() => {});
}

/**
 * Opens a trial from elsewhere in the window: the trial history's "録画で見る"
 * (stopped before the trial's start), an own time in a split table (played
 * from a little before it), or the trend (src/main.ts `gotoTrial`).
 */
async function openFromHistory({ trialId, at, scroll = true }: ReviewRequest) {
  const select = $<HTMLSelectElement>("review-trial");
  const listed = () => [...select.options].some((o) => o.value === String(trialId));
  if (!listed()) await session.loadTrials(trialId);
  // A trial without a recording is not listed: the picker reads "試行を選ぶ"
  // rather than going blank.
  select.value = listed() ? String(trialId) : "";
  if (scroll) $("review").scrollIntoView({ behavior: "smooth", block: "start" });
  quietInfo = !scroll;
  try {
    await session.open(trialId, false, at === undefined);
  } finally {
    quietInfo = false;
  }
  const view = session.view;
  const row = at && view && playable() && view.trial_id === trialId ? view.rows[at.row] : undefined;
  const seconds = row && at ? ownSeek(row, at.moment) : null;
  if (seconds !== null) seek(seconds);
}

/** The open trial was deleted (`ReviewSession`): empty the review and say so. */
function showDeleted() {
  setReviewingRecording(false);
  const video = $<HTMLVideoElement>("review-video");
  pendingSeek = null;
  pendingPlay = false;
  video.removeAttribute("src");
  video.load();
  video.hidden = true;
  for (const id of ["review-rows", "review-info", "review-nearby"]) $(id).innerHTML = "";
  renderSpan();
  showNote(t("review.deleted"));
}

window.addEventListener("DOMContentLoaded", () => {
  // The list is read once the listener is there, so a change between the
  // two is not lost (formal/record-trials/ReviewScreen.tla).
  void listen<StateChanged>(STATE_CHANGED, (e) => void session.onStateChanged(e.payload)).then(() =>
    session.loadTrials(),
  );
  window.addEventListener("review-trial", (e) => void openFromHistory((e as CustomEvent<ReviewRequest>).detail));
  // Written again in the language just chosen (src/main.ts sends it).
  window.addEventListener("language-changed", () => {
    void session.loadTrials();
    if (session.view) render(session.view, { kind: "keep" });
    renderSpan();
    renderPlayhead();
    showNote(null);
    showError(null);
  });
  $("review-refresh").addEventListener("click", async () => {
    // Reads the recordings again once and the open trial, loading its video
    // again in case its last load failed.
    await session.refresh();
    await refreshRecorded();
  });
  $("review-trial").addEventListener("change", (e) => {
    const id = (e.target as HTMLSelectElement).value;
    if (id) void session.open(Number(id), false, true);
  });
  const video = $<HTMLVideoElement>("review-video");
  video.addEventListener("loadedmetadata", () => {
    if (pendingSeek !== null) video.currentTime = pendingSeek;
    if (pendingSeek !== null && pendingPlay) void video.play().catch(() => {});
    pendingSeek = null;
    pendingPlay = false;
    renderSpan();
  });
  // A broken or cut-off file: say so instead of a player stuck at 0:00, and
  // load it again when a trial of it is chosen again (DESIGN.md「状態と読み直し」).
  // Emptying the player (no `src`) is not a failure.
  video.addEventListener("error", () => {
    if (!video.getAttribute("src")) return;
    session.videoFailed();
    showError({ key: "review.videoFailed" });
  });
  for (const event of ["timeupdate", "seeked", "durationchange"]) {
    video.addEventListener(event, renderSpan);
  }
  $("review-rows").addEventListener("click", (e) => {
    // A row, or the button that plays where the most time was lost.
    const target = (e.target as HTMLElement).closest<HTMLElement>("[data-seek]");
    if (target && playable()) seek(Number(target.dataset.seek));
  });
  document.addEventListener("keydown", (e) => {
    const target = e.target as HTMLElement;
    if (!playable() || e.ctrlKey || e.metaKey || e.altKey) return;
    // Typing in a field, or reading the guide over the review, is not marking.
    if (target.closest("input, select, textarea, dialog")) return;
    const video = $<HTMLVideoElement>("review-video");
    const key = e.key.toLowerCase();
    // Shift+A marks the next camp's attack start (started before this one died).
    if (KEYS[key]) void mark(KEYS[key], e.shiftKey && KEYS[key] === "attack_start");
    else if (key === "z") void undoMark();
    else if (key === "arrowleft") video.currentTime -= SEEK_STEP;
    else if (key === "arrowright") video.currentTime += SEEK_STEP;
    else if (key === " " && target !== video) void (video.paused ? video.play() : video.pause());
    else return;
    e.preventDefault();
  });
});
