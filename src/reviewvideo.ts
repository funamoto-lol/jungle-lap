// Which file the recording review's video element plays. Kept apart from
// src/review.ts so tests can read it without the window.

/**
 * The open trial's recording, as `RecordingView` in src-tauri/src/review.rs.
 * `live`: still being made when the trial was read.
 */
export type ReviewRecording = { id: string; video_path: string; live: boolean };

/**
 * Where the trial lies on its recording, in video seconds (`TrialSpan` in
 * src-tauri/src/review.rs): `seek` is a little before `start`, where
 * choosing the trial stops the video; `end` is null when the recording does
 * not hold the trial's end.
 */
export type VideoSpan = { seek: number; start: number; end: number | null };

/**
 * What to do with the video element:
 * - `keep`: it already has this recording.
 * - `clear`: empty it. `live` when the recording is still being made: its
 *   file has no index until it closes, so the player cannot play it (it sat
 *   at 0:00), and the review says it plays once the recording closes.
 * - `load`: load `path`, stopped at `at`. `version` makes each load's URL
 *   new, so a load that failed earlier on the same file is not reused.
 */
export type VideoAction =
  | { kind: "keep" }
  | { kind: "clear"; live: boolean }
  | { kind: "load"; path: string; version: number; at: number };

/** Whether `now` lies in `span`, counting the lead-in before its start. */
export function inSpan(span: VideoSpan, now: number, end = span.end): boolean {
  return now >= span.seek - 0.05 && (end === null || now <= end);
}

/**
 * Where a newly loaded file stops (DESIGN.md「状態と読み直し」): where the
 * element stood in the same file (`kept`, null: it had another or none)
 * while that is in the trial's span, else the trial's start. "読み直す"
 * then keeps the place it was paused at, and no load lands outside the
 * trial (it landed in a later camp's segment, Kiba 2026-12-06).
 */
export function loadAt(span: VideoSpan | null, kept: number | null): number {
  if (!span) return kept ?? 0;
  return kept !== null && inSpan(span, kept) ? kept : span.seek;
}

export class ReviewVideo {
  /** The file the review's video was told to keep, null when it must load again. */
  private loaded: string | null = null;
  /** The file in the video element, also once forgotten; null when it has none. */
  private inElement: string | null = null;
  private version = 0;

  /**
   * Shows `recording` (null: the trial has none) in `span`. `now` is where
   * the element stands, read only when it loads the file it already has.
   */
  show(recording: ReviewRecording | null, span: VideoSpan | null = null, now: () => number = () => 0): VideoAction {
    if (!recording || recording.live) {
      this.loaded = this.inElement = null;
      return { kind: "clear", live: !!recording };
    }
    const path = recording.video_path;
    if (this.loaded === path) return { kind: "keep" };
    const at = loadAt(span, this.inElement === path ? now() : null);
    this.loaded = this.inElement = path;
    return { kind: "load", path, version: ++this.version, at };
  }

  /** Loads the file again on the next `show` ("読み直す"), from where it stands. */
  forget() {
    this.loaded = null;
  }

  /**
   * The video element could not play the file (broken, or cut off). The
   * review says so, and choosing a trial again loads it again under a new
   * URL instead of keeping the failed load.
   */
  failed() {
    this.forget();
  }

  /** The element was emptied (the open trial was deleted). */
  emptied() {
    this.loaded = this.inElement = null;
  }
}

/**
 * Whether `recording`, read while being made, has closed now that the
 * recorder makes `making` (the snapshot's; null: none). The review then
 * reads the trial again to play it.
 */
export function recordingClosed(recording: ReviewRecording | null, making: string | null): boolean {
  return !!recording?.live && making !== recording.id;
}

/** The URL to load: `fileUrl` (the asset URL of the file) made new by `version`. */
export function videoUrl(fileUrl: string, version: number): string {
  return `${fileUrl}${fileUrl.includes("?") ? "&" : "?"}v=${version}`;
}
