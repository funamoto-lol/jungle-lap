// Run with `pnpm test`. Random sequences of what happens to the recording
// review (src/reviewsession.ts): the app changes and says so, the user picks
// trials, reads fail, the video fails to play, and every answer comes back
// in an order fast-check picks. Once things settle, what the review holds
// must be what the app has: no older answer and no failed load stays.
// `FC_RUNS` sets how many sequences run (DESIGN.md「操作の列を試すテスト」).
import assert from "node:assert/strict";
import { test } from "node:test";

import fc from "fast-check";

import { ReviewSession, type TrialsList } from "../src/reviewsession.ts";
import type { ReviewRecording, VideoAction } from "../src/reviewvideo.ts";
import type { StateChanged } from "../src/statechanged.ts";

const RUNS = Number(process.env.FC_RUNS ?? 300);

type Recording = { id: string; path: string };
type AppTrial = { id: number; recording: Recording | null };
/** What the app holds: finished trials, oldest first, and the recording being made. */
type App = { trials: AppTrial[]; making: string | null; recordings: number; nextId: number };
type View = { trial_id: number; recording: ReviewRecording | null };

/** `review_trials`: the trials with a recording, newest first, and the open one. */
function listOf(app: App, open: number | null): TrialsList {
  const recorded = app.trials.filter((t) => t.recording).reverse();
  const asked = app.trials.find((t) => t.id === open) ?? null;
  return {
    route_id: "blue-6",
    trials: recorded.map((t) => ({ id: t.id })),
    unrecorded: app.trials.length - recorded.length,
    open: null,
    open_exists: !!asked,
  };
}

/** `review_open`, or null when the trial is gone. */
function viewOf(app: App, id: number): View | null {
  const trial = app.trials.find((t) => t.id === id);
  if (!trial) return null;
  const recording = trial.recording && { ...trial.recording, video_path: trial.recording.path, live: trial.recording.id === app.making };
  return { trial_id: id, recording: recording ? { id: recording.id, video_path: recording.video_path, live: recording.live } : null };
}

type Change =
  | { kind: "trialEnds"; recorded: boolean }
  | { kind: "trialDeleted"; index: number }
  | { kind: "recordingStarts" }
  | { kind: "recordingCloses" }
  | { kind: "recordingDeleted"; index: number }
  | { kind: "referenceChanged" };

type Step =
  | { kind: "change"; change: Change }
  | { kind: "pick"; index: number }
  | { kind: "refresh" }
  | { kind: "videoError" }
  | { kind: "failNextRead" };

const change: fc.Arbitrary<Change> = fc.oneof(
  fc.record({ kind: fc.constant("trialEnds" as const), recorded: fc.boolean() }),
  fc.record({ kind: fc.constant("trialDeleted" as const), index: fc.nat(5) }),
  fc.constant({ kind: "recordingStarts" as const }),
  fc.constant({ kind: "recordingCloses" as const }),
  fc.record({ kind: fc.constant("recordingDeleted" as const), index: fc.nat(5) }),
  fc.constant({ kind: "referenceChanged" as const }),
);

const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("change" as const), change }) },
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("pick" as const), index: fc.nat(6) }) },
  { weight: 1, arbitrary: fc.constant({ kind: "refresh" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "videoError" as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: "failNextRead" as const }) },
);

/** Applies `c` to the app and says what changed, as `App::notify` would. */
function apply(app: App, c: Change): StateChanged {
  const told: StateChanged = { trials: false, recordings: false, route: false, references: false, making: null };
  switch (c.kind) {
    case "trialEnds": {
      const recording = c.recorded && app.making ? { id: app.making, path: `${app.making}/video.mp4` } : null;
      app.trials.push({ id: app.nextId++, recording });
      told.trials = true;
      break;
    }
    case "trialDeleted":
      if (app.trials.length) app.trials.splice(c.index % app.trials.length, 1);
      told.trials = true;
      break;
    case "recordingStarts":
      app.making = `rec-${++app.recordings}`;
      told.recordings = true;
      break;
    case "recordingCloses":
      app.making = null;
      told.recordings = true;
      break;
    case "recordingDeleted": {
      // Over the size limit: a closed one goes, and trials of it have none.
      const closed = app.trials.filter((t) => t.recording && t.recording.id !== app.making);
      if (closed.length) {
        const gone = closed[c.index % closed.length].recording!.id;
        for (const t of app.trials) if (t.recording?.id === gone) t.recording = null;
      }
      told.recordings = true;
      break;
    }
    case "referenceChanged":
      told.references = true;
      break;
  }
  told.making = app.making;
  return told;
}

/** The video element, as the page drives it. */
class Video {
  src: { path: string; version: number } | null = null;
  readonly failed = new Set<number>();

  play(action: VideoAction) {
    if (action.kind === "load") this.src = { path: action.path, version: action.version };
    else if (action.kind === "clear") this.src = null;
  }
}

test("the review ends up showing what the app has, whatever order the answers come in", async () => {
  await fc.assert(
    fc.asyncProperty(fc.scheduler(), fc.array(step, { maxLength: 25 }), async (s, steps) => {
      const app: App = { trials: [], making: null, recordings: 0, nextId: 1 };
      const video = new Video();
      let failNext = false;
      // Each read is answered from the app as it is when asked; the answer
      // arrives when the scheduler lets it.
      const answer = <T>(label: string, value: T | null): Promise<T> => {
        const failed = failNext;
        failNext = false;
        return s.schedule(Promise.resolve(), label).then(() => {
          if (failed || value === null) throw new Error(`${label} failed`);
          return value;
        });
      };
      const session = new ReviewSession<TrialsList, View>(
        {
          trials: (open) => answer(`trials(${open})`, structuredClone(listOf(app, open))),
          open: (id) => answer(`open(${id})`, structuredClone(viewOf(app, id))),
        },
        {
          list: () => {},
          view: (_v, action) => video.play(action),
          opened: () => {},
          deleted: () => {},
          error: () => {},
        },
      );
      const pending: Promise<unknown>[] = [];
      // The trial the user chose last: the review shows it while it exists.
      let picked: number | null = null;
      for (const st of steps) {
        switch (st.kind) {
          case "change":
            pending.push(session.onStateChanged(apply(app, st.change)));
            break;
          case "pick":
            // One the picker offers now; it may be gone by the time it is read.
            if (!app.trials.length) break;
            picked = app.trials[st.index % app.trials.length].id;
            pending.push(session.open(picked, false, true));
            break;
          case "refresh":
            pending.push(session.refresh());
            break;
          case "videoError":
            if (video.src) {
              video.failed.add(video.src.version);
              session.videoFailed();
            }
            break;
          case "failNextRead":
            failNext = true;
            break;
        }
        // Some answers come before the next step, some after.
        if (s.count() > 0) await s.waitOne();
      }
      // Reads started by answers are answered too.
      await s.waitFor(Promise.all(pending));
      // Settled: the app tells everything once more and every read works.
      failNext = false;
      const last = session.onStateChanged({
        trials: true,
        recordings: true,
        route: true,
        references: true,
        making: app.making,
      });
      await s.waitFor(last);
      await s.waitAll();

      const shown = session.view?.trial_id ?? null;
      const expected = app.trials.some((t) => t.id === picked) ? picked : null;
      assert.equal(shown, expected, "the review shows the trial chosen last while it exists");
      assert.deepEqual(session.list, listOf(app, shown), "the list is the app's");
      if (session.view) {
        assert.deepEqual(session.view, viewOf(app, session.view.trial_id), "the open trial is the app's");
      }
      const recording = session.view?.recording;
      if (recording && !recording.live) {
        assert.equal(video.src?.path, recording.video_path, "the open recording is loaded");
        assert.ok(!video.failed.has(video.src!.version), "a load that failed is not kept");
      } else {
        assert.equal(video.src, null, "no file for a trial without a closed recording");
      }
      assert.equal(session.making, app.making);
    }),
    { numRuns: RUNS },
  );
});
