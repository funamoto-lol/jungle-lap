import { invoke } from "@tauri-apps/api/core";

import type { OwnMoment } from "./splits.ts";

// Which finished trials have a recording, so the trial history and
// the current trial link their own times to it only where it can play them.
// A click opens the trial in the recording review (src/review.ts) and plays
// that moment.

/**
 * What a click outside the review asks the review to open. `scroll: false`
 * opens it where it is: the trend names a trial without a recording there
 * while the trial history shows its row.
 */
export type ReviewRequest = { trialId: number; at?: { row: number; moment: OwnMoment }; scroll?: boolean };

let recorded = new Set<number>();
/** Whether `recorded` has been read at least once. */
let known = false;

/** How long after a failed read it is read again. */
export const RETRY_MS = 2000;
let retry: ReturnType<typeof setTimeout> | undefined;
// Calls so far: only the last call's answer counts, as nothing promises
// that answers come back in the order asked (formal/record-trials/ReviewScreen.tla).
let asked = 0;

/**
 * Asks which trials have a recording; tells the window when that changed
 * (the split tables re-render their own times). src/main.ts asks when the
 * app says a trial or a recording changed. A failed read is not kept: it is
 * read again shortly, so the links do not stay wrong until the next change.
 */
export async function refreshRecorded(rescan = false) {
  clearTimeout(retry);
  retry = undefined;
  const call = ++asked;
  try {
    const ids = await invoke<number[]>("review_recorded", { rescan });
    // A later call read the app after this one: its answer counts.
    if (call !== asked) return;
    const next = new Set(ids);
    const changed = !known || next.size !== recorded.size || ids.some((id) => !recorded.has(id));
    recorded = next;
    known = true;
    if (changed) window.dispatchEvent(new Event("recorded-trials"));
  } catch (err) {
    if (call !== asked) return;
    // Meanwhile the own times keep the last answer; "録画で見る" still works.
    console.warn("which trials have a recording could not be read; trying again", err);
    retry ??= setTimeout(() => void refreshRecorded(), RETRY_MS);
  }
}

/** Whether finished trial `trialId` surely has no recording: false until the list is read. */
export function lacksRecording(trialId: number): boolean {
  return known && !recorded.has(trialId);
}

/** Whether the recording review has a recording open (src/review.ts sets it). */
let reviewing = false;

export function setReviewingRecording(open: boolean) {
  reviewing = open;
}

/**
 * Whether the review shows a recording now. The trend names a trial without
 * one in the review only when it does not, so a recording being watched is
 * not closed out of sight (review of #27).
 */
export function reviewingRecording(): boolean {
  return reviewing;
}

/** The split table's `ownVideo` for trial `trialId`, or undefined when it has no recording. */
export function trialOwnVideo(trialId: number): ((row: unknown, index: number, moment: OwnMoment) => string) | undefined {
  if (!recorded.has(trialId)) return undefined;
  return (_row, index, moment) => `data-own-video="${trialId}" data-row="${index}" data-moment="${moment}"`;
}

/** The review request of a clicked own time (from `trialOwnVideo`'s attributes), or null. */
export function ownVideoRequest(target: EventTarget | null): ReviewRequest | null {
  const el = (target as HTMLElement | null)?.closest<HTMLElement>("[data-own-video]");
  if (!el) return null;
  return {
    trialId: Number(el.dataset.ownVideo),
    at: { row: Number(el.dataset.row), moment: el.dataset.moment as OwnMoment },
  };
}
