// What the place of the current trial and the header's pills say, from the
// snapshot (src/main.ts draws it). Kept apart from main.ts so the state ×
// operation table in docs/state-matrix/onboarding.md can be tested cell by cell.
import { t } from "./i18n/index.ts";
import type { Status } from "./splits.ts";

/** What of the snapshot decides the place of the current trial. */
export type CurrentInput = {
  recordTrials: boolean;
  /** `awaiting_reset`: in a practice game, the running trial did not start at a reset. */
  awaitingReset: boolean;
  current: { status: Status; ignored_kills: number } | null;
  /** Trials of the route shown in the history. */
  historyCount: number;
  /** References of the route. */
  referenceCount: number;
  referenceSelected: boolean;
};

export type CurrentView =
  /** Nothing is saved now: a dashed frame with what to do. */
  | { kind: "paused"; text: string }
  /** First use: 「はじめに」 in place of the empty table. */
  | { kind: "firstRun" }
  /**
   * The split table, with a line above it when it can show no deltas, and
   * 「この試行をお手本にする」 under it once the running trial is completed.
   */
  | { kind: "table"; note: string | null; makeReference: boolean };

export function currentView(s: CurrentInput): CurrentView {
  if (!s.recordTrials) return { kind: "paused", text: t("current.paused.off") };
  if (s.awaitingReset) return { kind: "paused", text: t("current.paused.awaiting") };
  if (s.current === null && s.historyCount === 0 && s.referenceCount === 0) return { kind: "firstRun" };
  const note = s.referenceSelected
    ? null
    : t(s.referenceCount === 0 ? "current.noReference" : "current.referenceNotSelected");
  // The same trials the 準備 picker offers: completed, and no kill before its camp spawned.
  const makeReference =
    !s.referenceSelected && s.current?.status === "completed" && s.current.ignored_kills === 0;
  return { kind: "table", note, makeReference };
}

/** The title of the game state pill: what turns 「ゲーム待ち」 into 「接続中」. */
export function statusTitle(connected: boolean, otherMode: boolean): string {
  return connected || otherMode ? "" : t("status.waiting.title");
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
