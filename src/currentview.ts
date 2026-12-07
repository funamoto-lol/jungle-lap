// What the place of the current trial and the header's pills say, from the
// snapshot (src/main.ts draws it). Kept apart from main.ts so the state ×
// operation table in docs/state-matrix/onboarding.md can be tested cell by cell.
import { hasKey, t, translate } from "./i18n/index.ts";
import type { Status } from "./splits.ts";

/** What of a trial decides whether it can become a reference. */
export type TrialFacts = { id: number; status: Status; ignored_kills: number };

/** What of the snapshot decides the place of the current trial. */
export type CurrentInput = {
  recordTrials: boolean;
  /** `awaiting_reset`: in a practice game, the running trial did not start at a reset. */
  awaitingReset: boolean;
  current: TrialFacts | null;
  /** Trials of the route shown in the history, newest first. */
  history: TrialFacts[];
  /** References of the route. */
  referenceCount: number;
  referenceSelected: boolean;
};

/**
 * The button under the table: the running trial once completed
 * (「この試行をお手本にする」), else the latest completed one of the history
 * (「直前の完走をお手本にする」), for those who reset right after the last camp.
 */
export type MakeReference = { trialId: number; label: string; latest: boolean };

export type CurrentView =
  /** Nothing is saved now: a dashed frame with what to do. */
  | { kind: "paused"; text: string }
  /** First use: 「はじめに」 in place of the empty table. */
  | { kind: "firstRun" }
  /** The split table, with a line above it when it can show no deltas, and a button under it. */
  | { kind: "table"; note: string | null; makeReference: MakeReference | null };

/** The same trials the 準備 picker offers: completed, and no kill before its camp spawned. */
const canBeReference = (trial: TrialFacts | null | undefined) =>
  trial?.status === "completed" && trial.ignored_kills === 0;

export function currentView(s: CurrentInput): CurrentView {
  if (!s.recordTrials) return { kind: "paused", text: t("current.paused.off") };
  if (s.awaitingReset) return { kind: "paused", text: t("current.paused.awaiting") };
  if (s.current === null && s.history.length === 0 && s.referenceCount === 0) return { kind: "firstRun" };
  if (s.referenceSelected) return { kind: "table", note: null, makeReference: null };
  const note = t(s.referenceCount === 0 ? "current.noReference" : "current.referenceNotSelected");
  const latest = s.history.find(canBeReference);
  const makeReference = canBeReference(s.current)
    ? { trialId: s.current!.id, label: t("current.makeReference"), latest: false }
    : latest
      ? { trialId: latest.id, label: t("current.makeReference.latest"), latest: true }
      : null;
  return { kind: "table", note, makeReference };
}

/** The title of the game state pill: what turns 「ゲーム待ち」 into 「接続中」. */
export function statusTitle(connected: boolean, otherMode: boolean): string {
  return connected || otherMode ? "" : t("status.waiting.title");
}

/**
 * The name of a mode other than Practice Tool (`other_mode`, the Live Client
 * Data API's `gameMode`) for the band: `gameMode.<value>`, else the value as it
 * comes, so a mode Riot adds later still shows something.
 */
export function gameModeName(mode: string): string {
  if (mode === "") return t("common.unknown");
  const key = `gameMode.${mode}`;
  return hasKey(key) ? translate(key) : mode;
}

/**
 * The band under the header: the mode while not in Practice Tool, else
 * tracking off while connected to Practice Tool, else nothing (out of a game,
 * or once the game is left).
 */
export function modeNotice(connected: boolean, otherMode: string | null, recordTrials: boolean): { text: string; trialsOff: boolean } {
  if (otherMode !== null) return { text: t("mode.other", { mode: gameModeName(otherMode) }), trialsOff: false };
  if (connected && !recordTrials) return { text: t("mode.trialsOff"), trialsOff: true };
  return { text: "", trialsOff: false };
}

/** Recording of the game window, as `RecordStatus` in src-tauri/src/capture/mod.rs. */
export type RecordStatus = {
  enabled: boolean;
  supported: boolean;
  recording: string | null;
  error: { key: string } | null;
};

export type RecordPill = {
  /** Empty: the pill is hidden. */
  text: string;
  kind: "recording" | "failed" | "awaiting" | null;
  title: string;
};

/**
 * The pill beside the recording switch. While the trial waits for a reset,
 * nothing is recorded either: say so there too, not only in the current trial.
 * `error` is the failure already written out (`messageText`).
 */
export function recordPill(r: RecordStatus, trials: boolean, awaiting: boolean, error: string): RecordPill {
  if (!r.supported) return { text: t("record.unsupported"), kind: null, title: error };
  if (r.recording) return { text: t("record.recording"), kind: "recording", title: error };
  if (r.enabled && trials && r.error) return { text: t("record.failed"), kind: "failed", title: error };
  if (r.enabled && trials && awaiting) return { text: t("record.awaiting"), kind: "awaiting", title: t("record.awaiting.title") };
  return { text: "", kind: null, title: error };
}
