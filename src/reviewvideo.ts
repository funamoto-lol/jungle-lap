// Which file the recording review's video element plays. Kept apart from
// src/review.ts so tests can read it without the window.

/**
 * The open trial's recording, as `RecordingView` in src-tauri/src/review.rs.
 * `live`: still being made when the trial was read.
 */
export type ReviewRecording = { id: string; video_path: string; live: boolean };

/**
 * What to do with the video element:
 * - `keep`: it already has this recording.
 * - `clear`: empty it. `live` when the recording is still being made: its
 *   file has no index until it closes, so the player cannot play it (it sat
 *   at 0:00), and the review says it plays once the recording closes.
 * - `load`: load `path`. `version` makes each load's URL new, so a load that
 *   failed earlier on the same file is not reused.
 */
export type VideoAction =
  | { kind: "keep" }
  | { kind: "clear"; live: boolean }
  | { kind: "load"; path: string; version: number };

export class ReviewVideo {
  /** The file in the video element, null when it has none. */
  private loaded: string | null = null;
  private version = 0;

  /** Shows `recording` (null: the trial has none). */
  show(recording: ReviewRecording | null): VideoAction {
    if (!recording || recording.live) {
      this.loaded = null;
      return { kind: "clear", live: !!recording };
    }
    if (this.loaded === recording.video_path) return { kind: "keep" };
    this.loaded = recording.video_path;
    return { kind: "load", path: recording.video_path, version: ++this.version };
  }

  /** Loads the file again on the next `show` ("読み直す", or the trial was deleted). */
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
