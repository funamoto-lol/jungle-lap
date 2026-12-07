import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import {
  type Breakdown,
  type Camp,
  type Loss,
  type SplitRow,
  type StartSource,
  type Status,
  CAMPS,
  campLabel,
  clock,
  dateTime,
  deltaSummary,
  escapeHtml,
  installDetailToggle,
  routeName,
  routeRows,
  signed,
  splitTable,
  statusLabel,
} from "./splits";
import { refVideoOption, relabelRefPlayer, setReference } from "./refplayer";
import { anchorLabel, parseClock, videoClock } from "./refvideo";
import { installCapture, relabelCapture, resetCapture } from "./captureui";
import { installTrialEdit } from "./trialedit";
import { installDiagnostics } from "./diagnostics";
import { carryOverNotice } from "./carryover";
import { HISTORY_PAGE, historyPager, lengthToShow } from "./historypage";
import { STATE_CHANGED, type StateChanged, readsRecorded } from "./statechanged";
import { saveThenReset } from "./form";
import { type MakeReference, currentView, gameModeName, recordPill, statusTitle } from "./currentview";
import { type BackendMessage, type Field, errorMessage, errorParts, messageText } from "./errors";
import { setLanguage, t, translatePage } from "./i18n";
import { LANGUAGES, detectLanguage, findLanguage, resolveLanguage } from "./i18n/languages";
import { deleteNote, referenceListHtml } from "./referenceedit";
import { type Route, type RouteUse, installRouteEdit, routeListHtml, routeLocks } from "./routeedit";
import {
  type ReviewRequest,
  lacksRecording,
  ownVideoRequest,
  refreshRecorded,
  reviewingRecording,
  trialOwnVideo,
} from "./ownvideo";
import {
  type Stats,
  type StatsFilter,
  periods,
  championOptions,
  championValue,
  parseChampion,
  parsePeriod,
  periodValue,
  statsBody,
} from "./stats";
import {
  type Trend,
  type TrendFilter,
  countOptions,
  includeSwitch,
  segmentTable,
  trendChart,
  trendNote,
  trendOpen,
  trendTiles,
  trialTable,
} from "./trend";

// Mirrors the Rust `Snapshot` in src-tauri/src/lib.rs.
type Reference = {
  id: string;
  route_id: string;
  name: string;
  kills: number[];
  fight_starts: (number | null)[];
  /** Where each fight start came from; empty for references saved before it was kept. */
  fight_start_sources?: (StartSource | null)[];
  video_url: string | null;
  video_anchor: number | null;
  champion: string | null;
};
type Mark = { kind: "attack_start" | "leave_start"; game_time: number };
type TrialView = {
  id: number;
  route_id: string;
  started_at: number;
  started_at_ms: number | null;
  kills: number[];
  hits: (number | null)[];
  status: Status;
  marks: Mark[];
  champion: string | null;
  /** Left out of the stats and the trend by hand. */
  excluded: boolean;
  rows: SplitRow[];
  ignored_kills: number;
  loss: Loss | null;
  breakdown: Breakdown | null;
  movable_to: string[];
};
type Snapshot = {
  connected: boolean;
  /** Set while the connected game is not the practice tool; "" when it gave no mode. */
  other_mode: string | null;
  game_time: number | null;
  trial_time: number | null;
  routes: Route[];
  /** What uses each user-made route. */
  route_uses: RouteUse[];
  route: Route;
  references: Reference[];
  reference_id: string | null;
  current: TrialView | null;
  /** The latest of `history_ids`, as many as asked for (`set_history_len`). */
  history: TrialView[];
  /** Every trial of the route but the running one, newest first. */
  history_ids: number[];
  stats_filter: StatsFilter;
  stats: Stats;
  trend_filter: TrendFilter;
  trend: Trend;
  /** Whether practice-tool games make trials (and recordings) at all. */
  record_trials: boolean;
  /** In a practice game, the running trial did not start at a reset (trials
   * turned on mid-trial, the app opened mid-game, a route change that closed
   * a trial, or a dropout): the next reset starts the next recorded one.
   * False out of a game. */
  awaiting_reset: boolean;
  recording: RecordStatus;
  /** The language chosen in the settings; null follows the OS. */
  language: string | null;
  /** Why the earlier version's data could not be carried over on this start. */
  carry_over_error: BackendMessage | null;
};
/** Recording of the game window, as `RecordStatus` in src-tauri/src/capture/mod.rs. */
type RecordStatus = {
  enabled: boolean;
  supported: boolean;
  recording: string | null;
  error: BackendMessage | null;
};

const $ =<T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function lastKill(trial: TrialView): number | null {
  const done = trial.rows.filter((r) => r.kill !== null);
  return done.length ? done[done.length - 1].kill : null;
}

/** Replaces a select's options only when they change, so an open dropdown stays open. */
function setOptions(select: HTMLSelectElement, options: [string, string][], selected: string) {
  const key = JSON.stringify(options);
  if (select.dataset.key !== key) {
    select.innerHTML = options
      .map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`)
      .join("");
    select.dataset.key = key;
  }
  select.value = selected;
}

/** Plain-text label of a completed trial for the "make it a reference" picker. */
function trialLabel(trial: TrialView): string {
  const attacks = trial.marks.filter((m) => m.kind === "attack_start").length;
  const last = trial.rows[trial.rows.length - 1]?.total_delta;
  return [
    trial.champion,
    t("trial.lastKill", { time: clock(lastKill(trial)) }),
    last == null ? null : t("trial.totalDelta", { delta: signed(last) }),
    t("trial.attackMarks", { marks: attacks, kills: trial.kills.length }),
  ]
    .filter(Boolean)
    .join(t("sep.item"));
}

/** Camps the trial really killed: kills before their camp spawned are left out. */
function keptKills(trial: TrialView): number {
  return trial.kills.length - trial.ignored_kills;
}

/**
 * Says why a trial's table stops early: a kill recorded before its camp
 * spawned. The words say what was left out; no count, since `ignored_kills`
 * also has the kills after the early one.
 */
function earlyKillNote(trial: TrialView): string {
  if (trial.ignored_kills === 0) return "";
  return `<span class="gap" title="${escapeHtml(t("trial.earlyKill.title", { count: trial.ignored_kills }))}">${t("trial.earlyKill")}</span>`;
}

/** The "集計外" mark in a history entry's summary; the switch is inside the entry. */
function excludedBadge(trial: TrialView): string {
  return trial.excluded ? ` <span class="excluded-badge" title="${escapeHtml(t("excluded.title"))}">${t("excluded.badge")}</span>` : "";
}

/** The "集計に入れる" switch above a finished trial's table in the history. */
function includeRow(trial: TrialView): string {
  if (trial.status === "in_progress") return "";
  return `<div class="include-row">${includeSwitch(trial.id, trial.excluded, { text: t("include.label") })}</div>`;
}

/** When, who, how it ended, and how far: the start of a history entry's line. */
function trialHead(trial: TrialView): string[] {
  return [dateTime(trial.started_at_ms), trial.champion ?? t("trial.championUnknown"), statusLabel(trial.status)];
}

/** A reference's name in a list, with its champion. */
function referenceLabel(r: { name: string; champion: string | null }): string {
  return r.champion ? t("reference.withChampion", { name: r.name, champion: r.champion }) : r.name;
}

let renderedRouteKey: string | null = null;
let latest: Snapshot | null = null;
/** The reference the input form overwrites; null while it adds a new one. */
let editingId: string | null = null;

const referenceInputs = (name: "time" | "start") => [
  ...$("reference-fields").querySelectorAll<HTMLInputElement>(`input[name="${name}"]`),
];

function setEditing(reference: Reference | null) {
  editingId = reference?.id ?? null;
  clearFieldErrors($("reference-form"));
  resetCapture();
  $<HTMLInputElement>("reference-name").value = reference?.name ?? "";
  $<HTMLInputElement>("reference-champion").value = reference?.champion ?? "";
  referenceInputs("time").forEach((input, i) => {
    input.value = reference ? clock(reference.kills[i]) : "";
  });
  referenceInputs("start").forEach((input, i) => {
    const start = reference?.fight_starts[i];
    input.value = start == null ? "" : clock(start);
  });
  $<HTMLInputElement>("reference-video-url").value = reference?.video_url ?? "";
  const anchor = reference?.video_anchor;
  $<HTMLInputElement>("reference-video-anchor").value = anchor == null ? "" : videoClock(anchor);
  showAnchorLabel();
  labelReferenceForm();
}

/** The reference form's words for adding a reference or editing `editingId`. */
function labelReferenceForm() {
  const reference = latest?.references.find((r) => r.id === editingId) ?? null;
  $("reference-editing").hidden = !reference;
  $("reference-editing-text").textContent = reference ? t("reference.editing", { name: reference.name }) : "";
  $("reference-form-title").textContent = t(reference ? "reference.formTitle.edit" : "reference.formTitle.new");
  $("reference-submit").textContent = t(reference ? "reference.overwrite" : "reference.save");
}
/** Names the moment the video field wants, from the first camp's typed fight start. */
function showAnchorLabel() {
  const first = referenceInputs("start")[0];
  const camp = latest?.route.camps[0];
  const typed = [...referenceInputs("time"), ...referenceInputs("start")].some((i) => i.value.trim() !== "");
  $("reference-video-anchor-label").textContent = anchorLabel(
    first ? parseClock(first.value) : null,
    camp,
    camp ? campLabel(camp) : "",
    typed,
  );
}

/** 「はじめに」 in place of the current trial on first use (DESIGN.md「節の並び」). */
// Riding a lap comes first, so the reference is a plain button, not the primary one.
function firstRunHtml(): string {
  return `<div class="first-run">
  <p><strong>${t("firstRun.title")}</strong>${t("sep.lead")}${t("firstRun.text")}</p>
  <a class="button" href="#reference-form-title">${t("firstRun.action")}</a>
</div>`;
}

/**
 * The reference button under the table while no reference is chosen. For the
 * running trial just completed it is the primary one; for the latest
 * completed trial of the history it shows during the next run, so it stays plain.
 */
function makeReferenceHtml(make: MakeReference): string {
  return `<div class="actions make-reference"><button type="button"${make.latest ? "" : ` class="primary"`} data-make-reference="${make.trialId}" title="${escapeHtml(t("current.makeReference.title"))}">${escapeHtml(make.label)}</button></div>`;
}

/** History entries the user expanded; the list is rebuilt on every snapshot. */
const openTrials = new Set<number>();

/** Own times link to the recording once the trial is finished and has one. */
function ownVideo(trial: TrialView) {
  return trial.status === "in_progress" ? undefined : trialOwnVideo(trial.id);
}

/** The OS's language among the window's (`navigator.languages`, "ja-JP", ...). */
const osLanguage = () => detectLanguage(navigator.languages ?? [navigator.language]);

/**
 * The footer's language picker: following the OS (named with the language
 * it gives now), then each language in its own name.
 */
function renderLanguagePicker(chosen: string | null) {
  const os = findLanguage(osLanguage());
  setOptions(
    $("language"),
    [["", t("language.auto", { name: os?.name ?? "" })], ...LANGUAGES.map((l): [string, string] => [l.code, l.name])],
    findLanguage(chosen) ? chosen! : "",
  );
}

/**
 * Shows `code` from now on: the static page, then everything drawn in code
 * (src/review.ts listens for `language-changed`). Typed values stay.
 */
/** Shows the page, hidden from the first paint by `starting` (index.html). */
function showPage() {
  document.documentElement.classList.remove("starting");
}

function applyLanguage(code: string) {
  if (!setLanguage(code)) return;
  translatePage();
  renderCampButtons();
  renderDraft();
  labelRouteForm();
  labelReferenceForm();
  showAnchorLabel();
  relabelCapture();
  relabelRefPlayer();
  // Errors shown were written in the old language; trying again says them in the new one.
  clearFieldErrors(document.body);
  for (const id of ["error", "reference-form-error", "reference-trial-form-error", "route-form-error"]) $(id).hidden = true;
  window.dispatchEvent(new CustomEvent("language-changed", { detail: { code } }));
}

/** Says once a run, in its own band, that the earlier version's data was not carried over. */
const sayCarryOver = carryOverNotice($("carry-over"));

function render(s: Snapshot) {
  latest = s;
  applyLanguage(resolveLanguage(s.language, navigator.languages ?? [navigator.language]));
  renderLanguagePicker(s.language);
  sayCarryOver(s.carry_over_error);
  const otherMode = s.other_mode !== null;
  const practice = s.connected && !otherMode;
  const trialsOff = !s.record_trials;
  $("status").textContent = t(otherMode ? "status.otherMode" : s.connected ? (trialsOff ? "status.trialsOff" : "status.connected") : "status.waiting");
  $("status").title = statusTitle(s.connected, otherMode);
  $("status").classList.toggle("connected", practice && !trialsOff);
  $("status").classList.toggle("other-mode", otherMode);
  $("status").classList.toggle("trials-off", practice && trialsOff);
  const notice = $("mode-notice");
  notice.textContent = otherMode
    ? t("mode.other", { mode: gameModeName(s.other_mode ?? "") })
    : practice && trialsOff
      ? t("mode.trialsOff")
      : "";
  notice.hidden = notice.textContent === "";
  notice.classList.toggle("trials-off", !otherMode && practice && trialsOff);
  $("clock").textContent = clock(s.trial_time);
  $<HTMLInputElement>("trials-enabled").checked = s.record_trials;
  renderRecording(s.recording, s.record_trials, s.awaiting_reset);
  $<HTMLButtonElement>("split").disabled = s.current === null;
  $<HTMLButtonElement>("undo").disabled = s.current === null;

  setOptions($("route"), s.routes.map((r) => [r.id, routeName(r)]), s.route.id);
  setOptions(
    $("reference"),
    [["", t("common.none")], ...s.references.map((r): [string, string] => [r.id, referenceLabel(r)])],
    s.reference_id ?? "",
  );
  renderReferences(s);
  const selected = s.references.find((r) => r.id === s.reference_id) ?? null;
  setReference(selected, s.routes.find((r) => r.id === selected?.route_id)?.camps[0]);
  const refVideo = refVideoOption();

  const current = s.current;
  $("trial-title").innerHTML = current
    ? `${escapeHtml(t("current.titleWith", { status: statusLabel(current.status), kills: keptKills(current), camps: s.route.camps.length }))} <span class="current-delta">${deltaSummary(current.rows)}</span>`
    : escapeHtml(t(trialsOff ? "current.titleOff" : "current.title"));
  // The first time (no trial and no reference on this route) the place of the
  // current trial says what to do first; it goes as soon as a trial starts.
  const view = currentView({
    recordTrials: s.record_trials,
    awaitingReset: s.awaiting_reset,
    current,
    history: s.history,
    referenceCount: s.references.length,
    referenceSelected: selected !== null,
  });
  // The split buttons do nothing without a trial; on first use they would
  // only crowd the one thing to do next.
  $("current-actions").hidden = view.kind === "firstRun";
  const currentHtml =
    view.kind === "paused"
      ? `<p class="trials-paused">${view.text}</p>`
      : view.kind === "firstRun"
        ? firstRunHtml()
        : `${view.note ? `<p class="hint no-reference">${escapeHtml(view.note)}</p>` : ""}${splitTable(current?.rows ?? routeRows(s.route.camps, selected), {
            loss: current?.loss,
            breakdown: current?.breakdown,
            refVideo,
            ownVideo: current ? ownVideo(current) : undefined,
          })}${view.makeReference ? makeReferenceHtml(view.makeReference) : ""}`;
  // Snapshots come several times a second: rewriting the same HTML would
  // swap 「この試行をお手本にする」 under a press, which then clicks nothing.
  const currentEl = $("current");
  if (currentEl.dataset.key !== currentHtml) {
    currentEl.innerHTML = currentHtml;
    currentEl.dataset.key = currentHtml;
  }

  const historyHtml = s.history.length
    ? s.history
        .map((trial) => {
          const id = trial.id;
          const finished = trial.status !== "in_progress";
          const lacks = finished && lacksRecording(id);
          const review =
            finished && !lacks
              ? `<button type="button" class="link" data-review="${id}" title="${escapeHtml(t("trial.watch.title"))}">${t("trial.watch")}</button>`
              : "";
          const head = trialHead(trial).map(escapeHtml);
          const line = [
            ...head,
            trial.status === "completed" ? "" : t("trial.camps", { count: keptKills(trial) }),
            t("trial.lastKill", { time: clock(lastKill(trial)) }),
            deltaSummary(trial.rows),
            earlyKillNote(trial),
          ];
          const menu = escapeHtml(t("trial.menu"));
          // The actions sit in the line above 800px; at 800 and below they
          // fold into a "…" menu (a popover) so the line does not wrap.
          return `<details data-id="${id}"${openTrials.has(id) ? " open" : ""}${trial.excluded ? ` class="excluded"` : ""}>
            <summary>${line.filter(Boolean).join(t("sep.item"))}${
              lacks ? ` <span class="no-recording" title="${escapeHtml(t("trial.noRecording.title"))}">${t("trial.noRecording")}</span>` : ""
            }${excludedBadge(trial)}<button type="button" class="link row-menu-toggle" data-row-menu="trial-menu-${id}" style="anchor-name: --trial-menu-${id}" aria-label="${menu}" aria-haspopup="menu" aria-expanded="false" title="${menu}">…</button><span class="row-menu" id="trial-menu-${id}" style="position-anchor: --trial-menu-${id}" popover><span class="row-menu-title">${head.join(t("sep.item"))}</span>${review}<button type="button" class="link" data-edit-trial="reroute" data-trial="${id}" title="${escapeHtml(t("trial.reroute.title"))}">${t("trial.reroute")}</button><button type="button" class="link danger" data-edit-trial="delete" data-trial="${id}" title="${escapeHtml(t("trial.delete.title"))}">${t("common.delete")}</button></span></summary>
            ${includeRow(trial)}${splitTable(trial.rows, { loss: trial.loss, breakdown: trial.breakdown, refVideo, ownVideo: ownVideo(trial) })}
          </details>`;
        })
        .join("")
    : `<p class="hint">${t("history.empty")}</p>`;
  // Snapshots come several times a second while connected: rewriting the
  // same list would close an open "…" menu and lose the focus.
  const historyEl = $("history");
  if (historyEl.dataset.key !== historyHtml) {
    historyEl.innerHTML = historyHtml;
    historyEl.dataset.key = historyHtml;
  }
  renderHistoryPager(s.history.length, s.history_ids.length);
  renderReviewInHistory();

  renderStats(s);
  renderTrend(s);
  renderRoutes(s);

  const completed = s.history.filter((trial) => trial.status === "completed" && trial.ignored_kills === 0);
  const fromTrial = $<HTMLSelectElement>("reference-trial");
  setOptions(
    fromTrial,
    [["", t("common.pickTrial")], ...completed.map((trial): [string, string] => [String(trial.id), trialLabel(trial)])],
    completed.some((trial) => String(trial.id) === fromTrial.value) ? fromTrial.value : "",
  );

  // Reordering the selected route changes its camps but not its id.
  const routeKey = JSON.stringify([s.route.id, s.route.camps]);
  if (renderedRouteKey !== routeKey) {
    renderedRouteKey = routeKey;
    // The words come from translatePage, so a change of language relabels
    // the fields without touching what is typed in them.
    const fields = $("reference-fields");
    fields.innerHTML = s.route.camps
      .map(
        (camp) => `<fieldset>
          <legend data-i18n="camp.${camp}"></legend>
          <label><span data-i18n="reference.field.kill"></span> <input name="time" data-i18n-placeholder="reference.field.killPlaceholder" required /></label>
          <label><span data-i18n="reference.field.start"></span> <input name="start" data-i18n-placeholder="common.optional" /></label>
        </fieldset>`,
      )
      .join("");
    translatePage(fields);
    resetCapture();
    showAnchorLabel();
  }
  // Switching routes or deleting the reference ends the edit.
  if (editingId !== null && !s.references.some((r) => r.id === editingId)) setEditing(null);
}

function renderStats(s: Snapshot) {
  const filter = s.stats_filter;
  setOptions($("stats-champion"), championOptions(s.stats, filter.champion), championValue(filter.champion));
  setOptions($("stats-period"), periods(), periodValue(filter.period));
  $<HTMLInputElement>("stats-aborted").checked = filter.include_aborted;
  $("stats-body").innerHTML = statsBody(s.stats, filter);
  const names = s.stats.champions.map((n) => `<option value="${escapeHtml(n)}"></option>`).join("");
  // Compare the generated strings, not innerHTML: the browser does not give back `'` as `&#39;`.
  const championNames = $("champion-names");
  if (championNames.dataset.key !== names) {
    championNames.innerHTML = names;
    championNames.dataset.key = names;
  }
}

/** Whether the trend's trial table is unfolded; the table is rebuilt when the trend changes. */
let trendTrialsOpen = false;

function renderTrend(s: Snapshot) {
  const trend = s.trend;
  const filter = s.trend_filter;
  setOptions($("trend-route"), s.routes.map((r) => [r.id, routeName(r)]), trend.route_id);
  setOptions($("trend-champion"), championOptions(trend, filter.champion), championValue(filter.champion));
  setOptions($("trend-n"), countOptions(filter.n), String(filter.n));
  setOptions($("trend-reference"), trend.references.map((r): [string, string] => [r.id, referenceLabel(r)]), trend.reference_id ?? "");
  $("trend-reference-field").hidden = trend.references.length === 0;
  const camps = s.routes.find((r) => r.id === trend.route_id)?.camps ?? [];
  const body = $("trend-body");
  // The chart is drawn at the section's width; a snapshot arrives 4 times a
  // second, so the HTML is replaced only when it changes.
  const width = Math.max(body.clientWidth, 280);
  // Shown or not yet: picking it shows more of the history (gotoTrial).
  const where = (id: number) => (s.history_ids.includes(id) ? "history" : "review");
  const html =
    trend.trials.length === 0
      ? `<p class="hint">${t(filter.champion === "all" ? "trend.empty" : "trend.emptyChampion")}</p>`
      : `${trendTiles(trend)}${trendNote(trend, filter.n)}<div class="trend-chart-box">${trendChart(trend, width)}</div>${
          trend.counted ? `<p class="legend">${t("trend.chart.legend")}</p>` : ""
        }${segmentTable(trend, camps)}${trialTable(trend, camps, where, trendTrialsOpen)}`;
  if (body.dataset.key !== html) {
    body.innerHTML = html;
    body.dataset.key = html;
  }
}

/**
 * Handles a change of a "集計に入れる" switch. It can be undone, so it asks
 * nothing; unchecked leaves the trial out of the stats and the trend.
 */
function onIncludeChange(e: Event) {
  const box = e.target as HTMLInputElement;
  if (box.dataset.include === undefined) return;
  void call("set_trial_excluded", { trialId: Number(box.dataset.include), excluded: !box.checked });
}

/** Saves the trend filter with one field changed. */
function setTrendFilter(change: Partial<TrendFilter>) {
  if (latest) void call("set_trend_filter", { filter: { ...latest.trend_filter, ...change } });
}

/** Sets a button's words and shows it, or hides it for null. */
function showButton(id: string, label: string | null) {
  const button = $<HTMLButtonElement>(id);
  button.hidden = label === null;
  if (label !== null && button.textContent !== label) button.textContent = label;
}

/**
 * The line under the history: how many of the route's trials are shown, and
 * buttons for the next page, all of them and back to the first page. Only
 * the words change, so a button keeps the focus. The line is not read out
 * here: a run ending changes it during play (see `setHistoryLen`).
 */
function renderHistoryPager(shown: number, total: number) {
  const pager = historyPager(shown, total);
  $("history-pager").hidden = pager.text === null;
  $("history-count").textContent = pager.text ?? "";
  showButton("history-more", pager.more?.label ?? null);
  $("history-more").dataset.len = String(pager.more?.len ?? "");
  showButton("history-all", pager.all);
  showButton("history-less", pager.less);
}

/**
 * Shows `len` trials (`null`: all), asked by a button under the history, and
 * says how many are shown now. Showing more moves the focus to the first
 * one added, where reading goes on; showing fewer moves it to the next-page
 * button, brought back into view as the list shrinks above it.
 */
async function setHistoryLen(len: number | null) {
  const before = latest?.history.length ?? 0;
  if (!(await call("set_history_len", { len }))) return;
  const after = latest?.history.length ?? 0;
  if (after > before) {
    // The entries' own summaries, not those of the folds inside them.
    $("history").querySelectorAll<HTMLElement>(":scope > details > summary")[before]?.focus();
  } else {
    const more = $("history-more");
    more.focus({ preventScroll: true });
    more.scrollIntoView({ block: "nearest" });
  }
  $("history-said").textContent = $("history-count").textContent;
}

/** Opens a trial's entry in the history and brings it into view; false when it is not shown. */
function openEntry(id: number): boolean {
  const entry = $("history").querySelector<HTMLDetailsElement>(`details[data-id="${id}"]`);
  if (!entry) return false;
  entry.open = true;
  entry.scrollIntoView({ behavior: "smooth", block: "start" });
  // Keyboard reading goes on from the trial opened.
  entry.querySelector("summary")?.focus({ preventScroll: true });
  return true;
}

/**
 * Opens a trial picked on the trend (or "これまでの試行で開く" in the review)
 * where `trendOpen` says: in the trial history when it is one of the route's
 * (showing more of them when it is older than those shown), else in the
 * recording review. From the trend, one in the history without a recording
 * is also named in the review when it has no recording open, without
 * scrolling there or reading it out.
 */
async function gotoTrial(id: number, fromTrend = false) {
  const index = latest?.history_ids.indexOf(id) ?? -1;
  const shown = openEntry(id) || (index >= 0 && (await call("set_history_len", { len: lengthToShow(index) })) && openEntry(id));
  const where = trendOpen(shown, lacksRecording(id), reviewingRecording());
  if (where === "history" || (where === "both" && !fromTrend)) return;
  const request: ReviewRequest = where === "both" ? { trialId: id, scroll: false } : { trialId: id };
  window.dispatchEvent(new CustomEvent("review-trial", { detail: request }));
}

/** The trial open in the recording review (src/review.ts says when it opens one). */
let reviewOpen: number | null = null;

/**
 * "これまでの試行で開く" in the review: for a trial of the header's route, so
 * its row (集計から外す, ルートを変える, 消す) is a press away. The history
 * grows to it only when pressed.
 */
function renderReviewInHistory() {
  $("review-in-history").hidden = reviewOpen === null || !latest?.history_ids.includes(reviewOpen);
}

/**
 * The header's recording switch and what the recorder is doing. Without
 * trials nothing is recorded, so the switch is greyed out but keeps its value.
 */
function renderRecording(r: RecordStatus, trials: boolean, awaiting: boolean) {
  const toggle = $<HTMLInputElement>("record-enabled");
  toggle.checked = r.enabled;
  toggle.disabled = !r.supported || !trials;
  $("record-label").classList.toggle("disabled", !trials);
  $("record-label").title = t(trials ? "header.record.title" : "header.record.titleOff");
  const status = $("record-status");
  const error = r.error ? messageText(r.error) : "";
  const pill = recordPill(r, trials, awaiting, error);
  const failed = pill.kind === "failed";
  status.textContent = pill.text;
  status.title = pill.title;
  status.hidden = pill.text === "";
  status.classList.toggle("recording", pill.kind === "recording");
  status.classList.toggle("failed", failed);
  status.classList.toggle("awaiting", pill.kind === "awaiting");
  // The reason is written out next to the pill, not only in the tooltip.
  const reason = $("record-reason");
  reason.textContent = failed ? error : "";
  reason.hidden = !failed;
}

/** Saves the stats filter with one field changed. */
function setStatsFilter(change: Partial<StatsFilter>) {
  if (latest) void call("set_stats_filter", { filter: { ...latest.stats_filter, ...change } });
}

/** Where the focus was when each error band opened, to go back to on 閉じる. */
const focusBeforeError = new WeakMap<HTMLElement, HTMLElement>();

/** The element of a form field the backend refused. */
function fieldElement(field: Field): HTMLElement | null {
  switch (field.kind) {
    case "kill":
      return referenceInputs("time")[field.index] ?? null;
    case "start":
      return referenceInputs("start")[field.index] ?? null;
    case "video_url":
      return $("reference-video-url");
    case "video_anchor":
      return $("reference-video-anchor");
    case "route_name":
      return $("route-name");
    case "route_camps":
      return $("camp-buttons");
  }
}

let fieldErrorCount = 0;

/** Takes the marks and the lines of refused fields out of `form`. */
function clearFieldErrors(form: Element) {
  form.querySelectorAll<HTMLElement>("[aria-invalid]").forEach(unmarkField);
  form.querySelectorAll(".field-error").forEach((line) => line.remove());
}

/**
 * Takes the mark of one refused field away: its line, and the description
 * on it (and on the camp button the focus went to).
 */
function unmarkField(el: HTMLElement) {
  const id = el.getAttribute("aria-describedby");
  if (id) {
    document.getElementById(id)?.remove();
    document.querySelectorAll(`[aria-describedby="${id}"]`).forEach((d) => d.removeAttribute("aria-describedby"));
  }
  el.removeAttribute("aria-invalid");
}

/**
 * Says `reason` on a line under the refused field `el` (DESIGN.md「エラー」:
 * an input error goes under its field), marks it invalid and moves the focus
 * there; a screen reader reads the line as the field's description.
 */
function showFieldError(el: HTMLElement, reason: string) {
  const line = document.createElement("p");
  line.className = "field-error";
  line.id = `field-error-${++fieldErrorCount}`;
  line.textContent = reason;
  (el.closest("label") ?? el).after(line);
  el.setAttribute("aria-invalid", "true");
  el.setAttribute("aria-describedby", line.id);
  // The camps are buttons in a group: the focus goes to the first one, which
  // carries the description too (the group's is read only on entering it).
  const target = el.matches("input") ? el : el.querySelector<HTMLElement>("button") ?? el;
  if (target !== el) target.setAttribute("aria-describedby", line.id);
  // Moving the focus reads the description. When the focus is there already
  // (Enter in the field), nothing would be read: say the line as an alert.
  if (document.activeElement === target) line.setAttribute("role", "alert");
  target.focus({ preventScroll: true });
  // Centred, so the sticky header never covers the field or its line.
  el.scrollIntoView({ block: "center" });
}

/** Typing in a refused field (or pressing a camp) takes its mark away. */
function installFieldErrorClear() {
  const clear = (e: Event) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[aria-invalid]");
    if (el) unmarkField(el);
  };
  document.addEventListener("input", clear);
  $("camp-buttons").addEventListener("click", clear);
}

/**
 * Runs a command and renders its snapshot. Returns whether it succeeded.
 * A failure is said in the band `errorAt` (next to the form that was used,
 * DESIGN.md「エラー」), or in the page's band under the header. A form's
 * input error that names its field goes under that field instead.
 */
async function call(command: string, args: Record<string, unknown> = {}, errorAt = "error"): Promise<boolean> {
  const band = $(errorAt);
  const form = errorAt === "error" ? null : band.closest("form");
  if (form) clearFieldErrors(form);
  try {
    render(await invoke<Snapshot>(command, args));
    band.hidden = true;
    if (errorAt !== "error") $("error").hidden = true;
    return true;
  } catch (err) {
    const { reason, field } = errorParts(err);
    const el = form && field ? fieldElement(field) : null;
    if (el && form?.contains(el)) {
      band.hidden = true;
      showFieldError(el, reason);
      return false;
    }
    band.querySelector(".error-text")!.textContent = errorMessage(command, err);
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      focusBeforeError.set(band, document.activeElement);
    }
    band.hidden = false;
    if (errorAt !== "error") band.scrollIntoView({ block: "nearest" });
    return false;
  }
}

/** 閉じる on any error band: hide it and put the focus back where it was. */
function installErrorClose() {
  document.addEventListener("click", (e) => {
    const close = (e.target as HTMLElement).closest(".error-close");
    const band = close?.closest<HTMLElement>(".error-band");
    if (!band) return;
    band.hidden = true;
    const back = focusBeforeError.get(band);
    (back && back.isConnected ? back : $("group-now")).focus();
  });
}

let routeDraft: Camp[] = [];
/** The route the route form reorders; null while it makes a new one. */
let reorderingId: string | null = null;

function renderDraft() {
  $("route-draft").textContent = routeDraft.length ? routeDraft.map(campLabel).join(t("sep.arrow")) : t("route.draftEmpty");
}

/** The camp buttons of the route form, in the language shown. */
function renderCampButtons() {
  $("camp-buttons").innerHTML = CAMPS.map((camp) => `<button type="button" data-camp="${camp}">${escapeHtml(campLabel(camp))}</button>`).join("");
}

/** Points the route form at reordering `route`, or back at making a new one. */
function setReordering(route: Route | null) {
  reorderingId = route?.id ?? null;
  clearFieldErrors($("route-form"));
  routeDraft = [];
  renderDraft();
  labelRouteForm();
}

/** The route form's words for making a route or reordering `reorderingId`. */
function labelRouteForm() {
  const route = latest?.routes.find((r) => r.id === reorderingId) ?? null;
  $("route-editing").hidden = !route;
  $("route-editing-text").textContent = route
    ? t("route.reordering", { name: routeName(route), camps: route.camps.map(campLabel).join(t("sep.arrow")) })
    : "";
  $("route-name-field").hidden = route !== null;
  $("route-form-title").textContent = t(route ? "route.formTitle.reorder" : "route.formTitle.new");
  $("route-submit").textContent = t(route ? "route.saveOrder" : "common.saveSelect");
}

function renderReferences(s: Snapshot) {
  const html = referenceListHtml(s.references, s.reference_id);
  const list = $("reference-list");
  if (list.dataset.key !== html) {
    list.innerHTML = html;
    list.dataset.key = html;
  }
  list.hidden = s.references.length === 0;
  $("reference-list-empty").hidden = s.references.length > 0;
}

/** The reference the delete dialog asks about. */
let deletingReference: string | null = null;

function openReferenceDelete(id: string) {
  const reference = latest?.references.find((r) => r.id === id);
  if (!reference) return;
  deletingReference = id;
  $("reference-dialog-what").textContent = referenceLabel(reference);
  $("reference-dialog-note").textContent = deleteNote(latest?.reference_id === id);
  $<HTMLDialogElement>("reference-dialog").showModal();
  // Deleting starts on キャンセル (DESIGN.md「ダイアログ」).
  $<HTMLButtonElement>("reference-dialog-cancel").focus();
}

function installReferenceEdit() {
  $("reference-list").addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-reference-edit]");
    const id = button?.dataset.reference;
    if (!button || !id) return;
    if (button.dataset.referenceEdit === "delete") return openReferenceDelete(id);
    const reference = latest?.references.find((r) => r.id === id);
    if (!reference) return;
    setEditing(reference);
    // The heading, then which reference and キャンセル, below the sticky header.
    $("reference-form-title").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  const dialog = $<HTMLDialogElement>("reference-dialog");
  $("reference-dialog-cancel").addEventListener("click", () => dialog.close());
  $("reference-dialog-ok").addEventListener("click", async () => {
    const id = deletingReference;
    dialog.close();
    deletingReference = null;
    if (!id) return;
    await call("delete_reference", { referenceId: id });
    // The deleted row is gone with the focus on it: go to the list's first
    // button, or to お手本を作る when the list is empty.
    const next = $("reference-list").querySelector<HTMLButtonElement>("button");
    (next ?? $("reference-form-title")).focus();
  });
}

function renderRoutes(s: Snapshot) {
  const state = { selected: s.route.id, running: s.current?.route_id ?? null };
  // The browser rewrites attributes, so compare what was set, not innerHTML.
  const html = routeListHtml(s.routes, s.route_uses, state);
  const list = $("route-list");
  if (list.dataset.key !== html) {
    list.innerHTML = html;
    list.dataset.key = html;
  }
  // The route went away or became used: the reorder cannot be saved.
  const reordering = s.routes.find((r) => r.id === reorderingId);
  if (reorderingId !== null && (!reordering || routeLocks(reordering, s.route_uses.find((u) => u.route_id === reorderingId), state).reorder)) {
    setReordering(null);
  }
}

window.addEventListener("DOMContentLoaded", async () => {
  installDetailToggle();
  installErrorClose();
  installFieldErrorClear();
  const guide = $<HTMLDialogElement>("guide");
  $("guide-open").addEventListener("click", () => guide.showModal());
  $("guide-close").addEventListener("click", () => guide.close());
  installDiagnostics(invoke);
  // The OS's language until the settings say otherwise (the first snapshot).
  // The page stays hidden until then, so a language chosen in the settings
  // does not flash in from the OS's; a slow or failed first call shows it anyway.
  window.setTimeout(showPage, 1500);
  setLanguage(osLanguage());
  translatePage();
  renderCampButtons();
  renderDraft();
  labelRouteForm();
  labelReferenceForm();
  renderLanguagePicker(null);
  $("language").addEventListener("change", (e) =>
    call("set_language", { language: (e.target as HTMLSelectElement).value || null }),
  );
  $("camp-buttons").addEventListener("click", (e) => {
    const camp = (e.target as HTMLElement).dataset.camp as Camp | undefined;
    if (camp) {
      routeDraft.push(camp);
      renderDraft();
    }
  });
  $("route-clear").addEventListener("click", () => {
    routeDraft = [];
    renderDraft();
  });
  $("route-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (reorderingId !== null) {
      if (await call("reorder_route", { routeId: reorderingId, camps: routeDraft }, "route-form-error")) setReordering(null);
      return;
    }
    await saveThenReset(
      () => call("save_route", { name: $<HTMLInputElement>("route-name").value, camps: routeDraft }, "route-form-error"),
      () => {
        $<HTMLInputElement>("route-name").value = "";
        routeDraft = [];
        renderDraft();
      },
    );
  });
  $("route-cancel").addEventListener("click", () => setReordering(null));
  installRouteEdit({
    routes: () => latest?.routes ?? [],
    uses: () => latest?.route_uses ?? [],
    state: () => ({ selected: latest?.route.id ?? "", running: latest?.current?.route_id ?? null }),
    call,
    reorder: (route) => {
      setReordering(route);
      $("route-form-title").scrollIntoView({ behavior: "smooth", block: "start" });
    },
  });

  $("reference-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = {
      // A reference without a name is named in the language shown.
      name: $<HTMLInputElement>("reference-name").value.trim() || t("reference.defaultName"),
      champion: $<HTMLInputElement>("reference-champion").value,
      times: referenceInputs("time").map((i) => i.value),
      starts: referenceInputs("start").map((i) => i.value),
      videoUrl: $<HTMLInputElement>("reference-video-url").value,
      videoAnchor: $<HTMLInputElement>("reference-video-anchor").value,
    };
    if (editingId === null) {
      await saveThenReset(() => call("save_reference", { form }, "reference-form-error"), () => setEditing(null));
    } else if (await call("update_reference", { id: editingId, form }, "reference-form-error")) {
      setEditing(null);
    }
  });
  $("reference-fields").addEventListener("input", showAnchorLabel);
  installCapture({
    route: () => latest?.route.camps ?? [],
    // A key press fills the fields without an input event: what it wrote is
    // a new value, so the marks of refused fields go.
    changed: () => {
      clearFieldErrors($("reference-form"));
      showAnchorLabel();
    },
  });
  $("reference-cancel").addEventListener("click", () => setEditing(null));
  installReferenceEdit();
  $("reference-trial-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $<HTMLSelectElement>("reference-trial").value;
    if (!id) return;
    const name = $<HTMLInputElement>("reference-trial-name");
    await saveThenReset(
      () =>
        call(
          "reference_from_trial",
          { trialId: Number(id), name: name.value.trim() || t("reference.defaultName") },
          "reference-trial-form-error",
        ),
      () => (name.value = ""),
    );
  });

  $("route").addEventListener("change", (e) =>
    call("select_route", { routeId: (e.target as HTMLSelectElement).value }),
  );
  $("trials-enabled").addEventListener("change", (e) =>
    call("set_record_trials", { enabled: (e.target as HTMLInputElement).checked }),
  );
  $("record-enabled").addEventListener("change", (e) =>
    call("set_recording", { enabled: (e.target as HTMLInputElement).checked }),
  );
  $("reference").addEventListener("change", (e) =>
    call("select_reference", { referenceId: (e.target as HTMLSelectElement).value || null }),
  );
  // `toggle` does not bubble, so listen in the capture phase.
  $("history").addEventListener(
    "toggle",
    (e) => {
      const el = e.target as HTMLDetailsElement;
      // Only the trial entries; the "…" menus and nested folds fire toggle too.
      if (!(el instanceof HTMLDetailsElement) || !el.dataset.id) return;
      const id = Number(el.dataset.id);
      if (el.open) openTrials.add(id);
      else openTrials.delete(id);
    },
    true,
  );
  // Opens the trial in the recording review (src/review.ts listens for it),
  // at the own time clicked in its table.
  const review = (detail: ReviewRequest) => window.dispatchEvent(new CustomEvent("review-trial", { detail }));
  $("history").addEventListener("change", onIncludeChange);
  $("history-more").addEventListener("click", () => void setHistoryLen(Number($("history-more").dataset.len)));
  $("history-all").addEventListener("click", () => void setHistoryLen(null));
  $("history-less").addEventListener("click", () => void setHistoryLen(HISTORY_PAGE));
  window.addEventListener("review-opened", (e) => {
    reviewOpen = (e as CustomEvent<{ trialId: number }>).detail.trialId;
    renderReviewInHistory();
  });
  $("review-in-history").addEventListener("click", () => {
    if (reviewOpen !== null) void gotoTrial(reviewOpen);
  });
  // The "…" menu of a history entry (800px and below): open it without
  // toggling the entry, and close it once one of its actions is chosen.
  // A press outside an open "…" menu only closes the menu: the click that
  // follows must not also open the trial under the pointer (Kiba's Windows
  // check of e5b44f5). Light dismiss closes the menu around pointerdown, and
  // whether before or after this listener runs is the browser's to choose:
  // `openMenu` follows the `toggle` event, which comes in a later task, so it
  // still names the menu during the pointerdown that closes it.
  let openMenu: HTMLElement | null = null;
  const openAtPress = (menu: Element | null) => !!menu && (menu.matches(":popover-open") || menu === openMenu);
  let swallowClick = false;
  document.addEventListener(
    "pointerdown",
    (e) => {
      const open = document.querySelector(".row-menu:popover-open") ?? (openMenu?.isConnected ? openMenu : null);
      const target = e.target as HTMLElement;
      swallowClick = !!open && !open.contains(target) && !target.closest("button[data-row-menu]") && !!target.closest("summary");
    },
    true,
  );
  document.addEventListener(
    "click",
    (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  // Pressing "…" while its menu is open closes it on pointerdown (light
  // dismiss); remember that, so the click does not open it again.
  $("history").addEventListener(
    "pointerdown",
    (e) => {
      const toggle = (e.target as HTMLElement).closest<HTMLElement>("button[data-row-menu]");
      if (toggle) toggle.dataset.wasOpen = String(openAtPress(document.getElementById(toggle.dataset.rowMenu!)));
    },
    true,
  );
  // `toggle` does not bubble: keep "…"'s aria-expanded in step with its menu.
  $("history").addEventListener(
    "toggle",
    (e) => {
      const menu = e.target as HTMLElement;
      if (!menu.classList?.contains("row-menu")) return;
      // The event comes a task later: read the state it was fired for, not
      // the menu's state now (it may have closed again since).
      const open = (e as ToggleEvent).newState === "open";
      if (open) openMenu = menu;
      else if (openMenu === menu) openMenu = null;
      $("history").querySelector(`button[data-row-menu="${menu.id}"]`)?.setAttribute("aria-expanded", String(open));
    },
    true,
  );
  $("history").addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const toggle = target.closest<HTMLElement>("button[data-row-menu]");
    if (toggle) {
      e.preventDefault();
      const wasOpen = toggle.dataset.wasOpen === "true";
      delete toggle.dataset.wasOpen;
      if (!wasOpen) document.getElementById(toggle.dataset.rowMenu!)?.togglePopover();
      return;
    }
    const menu = target.closest<HTMLElement>(".row-menu");
    if (menu && target.closest("button") && menu.matches(":popover-open")) menu.hidePopover();
  });
  $("history").addEventListener("click", (e) => {
    const at = ownVideoRequest(e.target);
    if (at) return review(at);
    const button = (e.target as HTMLElement).closest<HTMLElement>("button[data-review]");
    if (!button) return;
    e.preventDefault(); // inside <summary>: do not toggle the entry
    review({ trialId: Number(button.dataset.review) });
  });
  $("current").addEventListener("click", (e) => {
    const at = ownVideoRequest(e.target);
    if (at) return review(at);
    // The same command as 準備's 「この試行をお手本にする」, with the default name.
    // Pressed once until the answer: a double click must not make two
    // references. On success the button goes with the re-render; on failure
    // it can be pressed again.
    const make = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-make-reference]");
    if (!make || make.disabled) return;
    make.disabled = true;
    void call("reference_from_trial", { trialId: Number(make.dataset.makeReference), name: t("reference.defaultName") }).then((ok) => {
      if (!ok) make.disabled = false;
    });
  });
  installTrialEdit({
    trial: (id) => latest?.history.find((trial) => trial.id === id),
    routes: () => latest?.routes ?? [],
    describe: (id) => {
      const trial = latest?.history.find((h) => h.id === id);
      return trial
        ? [
            ...trialHead(trial),
            t("trial.camps", { count: keptKills(trial) }),
            t("trial.lastKill", { time: clock(lastKill(trial)) }),
          ].join(t("sep.item"))
        : "";
    },
    call,
  });
  // Learning which trials have a recording links their own times.
  window.addEventListener("recorded-trials", () => {
    if (latest) render(latest);
  });
  $("stats-champion").addEventListener("change", (e) =>
    setStatsFilter({ champion: parseChampion((e.target as HTMLSelectElement).value) }),
  );
  $("stats-period").addEventListener("change", (e) =>
    setStatsFilter({ period: parsePeriod((e.target as HTMLSelectElement).value) }),
  );
  $("stats-aborted").addEventListener("change", (e) =>
    setStatsFilter({ include_aborted: (e.target as HTMLInputElement).checked }),
  );
  $("trend-route").addEventListener("change", (e) =>
    // A new route has its own references: let the reference fall back.
    setTrendFilter({ route: (e.target as HTMLSelectElement).value, reference: null }),
  );
  $("trend-champion").addEventListener("change", (e) =>
    setTrendFilter({ champion: parseChampion((e.target as HTMLSelectElement).value) }),
  );
  $("trend-n").addEventListener("change", (e) => setTrendFilter({ n: Number((e.target as HTMLSelectElement).value) }));
  $("trend-reference").addEventListener("change", (e) =>
    setTrendFilter({ reference: (e.target as HTMLSelectElement).value || null }),
  );
  const trendBody = $("trend-body");
  trendBody.addEventListener("change", onIncludeChange);
  trendBody.addEventListener("click", (e) => {
    const target = (e.target as Element).closest<Element>("[data-trial], [data-goto]");
    const id = target?.getAttribute("data-goto") ?? target?.getAttribute("data-trial");
    if (id) void gotoTrial(Number(id), true);
  });
  trendBody.addEventListener("keydown", (e) => {
    const point = (e.target as Element).closest<Element>("g[data-trial]");
    if (point && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      void gotoTrial(Number(point.getAttribute("data-trial")), true);
    }
  });
  trendBody.addEventListener(
    "toggle",
    (e) => {
      const el = e.target as HTMLDetailsElement;
      if (el.classList.contains("trend-trials")) trendTrialsOpen = el.open;
    },
    true,
  );
  // The chart is drawn at the section's width.
  let resizeTimer: number | undefined;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => latest && renderTrend(latest), 100);
  });
  $("split").addEventListener("click", () => call("manual_split"));
  $("undo").addEventListener("click", () => call("undo_split"));

  await listen<Snapshot>("snapshot", (e) => render(e.payload));
  // Which trials have a recording is read once here, then again whenever the
  // app says a trial or a recording changed (DESIGN.md「状態と読み直し」).
  await listen<StateChanged>(STATE_CHANGED, (e) => {
    if (readsRecorded(e.payload)) void refreshRecorded();
  });
  void refreshRecorded();
  await call("get_snapshot", { utcOffsetMinutes: -new Date().getTimezoneOffset() });
  showPage();
});
