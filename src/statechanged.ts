// What the app says changed (`StateChanged` in src-tauri/src/changes.rs),
// and what the window reads again for it (DESIGN.md「状態と読み直し」). The
// window keeps no copy of trials or recordings that it trusts on its own:
// it reads them again when told, instead of guessing from snapshots.
// Kept apart from src/review.ts and src/main.ts so tests can read it.

import { type ReviewRecording, recordingClosed } from "./reviewvideo.ts";

/** The event's name: `changes::EVENT`. */
export const STATE_CHANGED = "state-changed";

export type StateChanged = {
  /** A finished trial was saved, deleted, moved, or excluded. */
  trials: boolean;
  /** A recording started, finished, or was deleted over the size limit. */
  recordings: boolean;
  /** Another route was selected, or a route was renamed or reordered. */
  route: boolean;
  /** A reference was added, changed, deleted or selected. */
  references: boolean;
  /** The recording being made now. */
  making: string | null;
};

/** Whether `err` (a rejected review command) says the trial is gone. */
export function trialGone(err: unknown): boolean {
  return (err as { key?: unknown } | null)?.key === "error.trialNotFound";
}

/** Whether the trials with a recording (src/ownvideo.ts) are asked again. */
export function readsRecorded(change: StateChanged): boolean {
  return change.trials || change.recordings;
}

/**
 * What the recording review reads again, with `open` the trial it shows:
 * - `list`: the picker's trials.
 * - `view`: the open trial (its recording may be gone, closed or changed,
 *   and its split columns follow the references).
 * - `toStart`: the open recording was being made and has closed, so the
 *   video stops at the trial's start once loaded.
 */
export function reviewReads(
  change: StateChanged,
  open: { recording: ReviewRecording | null } | null,
): { list: boolean; view: boolean; toStart: boolean } {
  return {
    list: change.trials || change.recordings || change.route,
    view: !!open && (change.trials || change.recordings || change.references),
    toStart: !!open && recordingClosed(open.recording, change.making),
  };
}
