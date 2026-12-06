// What the recording review holds: the picker's list, the open trial and
// the file in its video element, and how answers and `state-changed`
// (src/statechanged.ts) move them. Kept apart from the page (src/review.ts)
// so tests can answer its reads in any order (tests/reviewsession.test.ts).

import { type ReviewRecording, ReviewVideo, type VideoAction, type VideoSpan, recordingClosed } from "./reviewvideo.ts";
import { type StateChanged, reviewReads } from "./statechanged.ts";

/** The picker's list, as `ReviewTrials` in src-tauri/src/review.rs. */
export type TrialsList<T extends { id: number } = { id: number }> = {
  route_id: string;
  trials: T[];
  unrecorded: number;
  open: T | null;
  open_exists: boolean;
};

/** What the session reads of a review (`ReviewView`). */
export type OpenView = { trial_id: number; recording: ReviewRecording | null; span: VideoSpan | null };

/** The commands it reads with (`review_trials`, `review_open`). */
export type Backend<L, V> = {
  trials(open: number | null, rescan: boolean): Promise<L>;
  open(trialId: number, rescan: boolean): Promise<V>;
};

/** What the page does with it. */
export type Page<L, V> = {
  /** Writes the picker. */
  list(list: L): void;
  /** Shows a review, with what to do with the video element. */
  view(view: V, video: VideoAction): void;
  /** Where the video element stands, in seconds. */
  time(): number;
  /** A trial opened (`toStart`: stop the video at its start). */
  opened(view: V, toStart: boolean): void;
  /** The open trial was deleted: empty the review and say so. */
  deleted(): void;
  error(err: unknown): void;
};

export const listedTrials = <T extends { id: number }>(list: TrialsList<T>): T[] => [
  ...list.trials,
  ...(list.open ? [list.open] : []),
];

export class ReviewSession<L extends TrialsList, V extends OpenView> {
  /** The last list read. */
  list: L | null = null;
  /** The review shown. */
  view: V | null = null;
  /**
   * The trial asked for last: the one the review shows once its answer
   * comes, and reads again when told. Null once it was deleted.
   */
  target: number | null = null;
  /** The recording being made as the last `state-changed` said; undefined before one. */
  making: string | null | undefined;
  /** Whether the open recording is still being made: shown but not played. */
  live = false;
  readonly video = new ReviewVideo();
  private listAsked = 0;
  private viewAsked = 0;
  // The closed recording being read again, so it is asked once.
  private reopening: string | null = null;

  private readonly backend: Backend<L, V>;
  private readonly page: Page<L, V>;

  constructor(backend: Backend<L, V>, page: Page<L, V>) {
    this.backend = backend;
    this.page = page;
  }

  /** Whether the open recording can be played, marked and seeked now. */
  playable(): boolean {
    return !!this.view?.recording && !this.live;
  }

  /**
   * Lists the trials to review, with `open` (the trial shown, by default).
   * Returns the ids listed and `open` when it still exists, or null when
   * they could not be read.
   */
  async loadTrials(open = this.target ?? undefined, rescan = false): Promise<Set<number> | null> {
    const asked = ++this.listAsked;
    try {
      const list = await this.backend.trials(open ?? null, rescan);
      const ids = new Set(listedTrials(list).map((trial) => trial.id));
      // The open trial without a recording is not listed but is still there.
      if (open !== undefined && list.open_exists) ids.add(open);
      // A later call (a route switch while another loads) writes the list.
      if (asked !== this.listAsked) return ids;
      this.list = list;
      this.page.list(list);
      return ids;
    } catch (err) {
      if (asked === this.listAsked) this.page.error(err);
      return null;
    }
  }

  async open(trialId: number, rescan = false, toStart = false): Promise<void> {
    this.target = trialId;
    const view = await this.answer(this.backend.open(trialId, rescan));
    if (!view) return;
    this.page.opened(view, toStart);
    this.reopenIfClosed();
  }

  /**
   * Shows the review `read` answers (`open`, or a mark), unless a later
   * read was asked meanwhile: answers can come in any order, and an older
   * one must not replace a newer one. Returns it when shown.
   */
  async answer(read: Promise<V>): Promise<V | null> {
    const asked = ++this.viewAsked;
    try {
      const view = await read;
      if (asked !== this.viewAsked) return null;
      this.view = view;
      this.target = view.trial_id;
      const action = this.video.show(view.recording, view.span, () => this.page.time());
      this.live = action.kind === "clear" && action.live;
      this.page.view(view, action);
      return view;
    } catch (err) {
      if (asked === this.viewAsked) this.page.error(err);
      return null;
    }
  }

  /**
   * "読み直す": the list from the recordings read again, and the video loaded
   * again, stopped where it stood while that is in the trial (`loadAt`).
   */
  async refresh() {
    await this.loadTrials(this.target ?? undefined, true);
    this.video.forget();
    if (this.target !== null) await this.open(this.target);
  }

  /** The video element could not play the file. */
  videoFailed() {
    this.video.failed();
  }

  /**
   * The app said what changed (src-tauri/src/changes.rs): the list follows
   * the header's route and takes a trial as soon as it ends; the open trial
   * is read again, so a recording that closed loads, one deleted over the
   * size limit shows as gone, and the split columns follow the references.
   * A trial deleted (from the history, or with its route) closes here.
   */
  async onStateChanged(change: StateChanged) {
    this.making = change.making;
    // The trial asked for counts as open while its answer is on the way (or
    // after it failed): the answer may be from before this change.
    const asked = this.target;
    const open = asked === null ? null : this.view?.trial_id === asked ? this.view : { recording: null };
    const reads = reviewReads(change, open);
    const ids = reads.list || reads.view ? await this.loadTrials(asked ?? undefined) : null;
    // Another trial asked for meanwhile is read by its own `open`.
    if (asked === null || !reads.view || this.target !== asked) return;
    if (!ids || ids.has(asked)) {
      await this.open(asked, false, reads.toStart);
      return;
    }
    this.closeDeleted();
  }

  // A trial read while its recording was being made, answered after the event
  // saying it closed: read it again, which loads the finished file.
  private reopenIfClosed() {
    const recording = this.view?.recording ?? null;
    if (!this.view || this.making === undefined || !recordingClosed(recording, this.making)) return;
    if (this.reopening === recording!.id) return;
    this.reopening = recording!.id;
    void this.open(this.view.trial_id, false, true).finally(() => (this.reopening = null));
  }

  private closeDeleted() {
    this.view = null;
    this.target = null;
    // An answer still on the way is of the deleted trial.
    this.viewAsked++;
    this.video.emptied();
    this.live = false;
    this.page.deleted();
  }
}
