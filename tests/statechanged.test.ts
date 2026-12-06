// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { type StateChanged, readsRecorded, reviewReads } from "../src/statechanged.ts";

const nothing: StateChanged = { trials: false, recordings: false, route: false, references: false, making: null };
const live = { id: "rec", video_path: "v.mp4", live: true };
const ready = { ...live, live: false };

test("a trial that ends or is deleted asks again which trials have a recording, and so does a recording", () => {
  assert.equal(readsRecorded({ ...nothing, trials: true }), true);
  assert.equal(readsRecorded({ ...nothing, recordings: true }), true);
  // Choosing a route or a reference changes no recording.
  assert.equal(readsRecorded({ ...nothing, route: true, references: true }), false);
});

test("the review reads its list again for trials, recordings and the route", () => {
  for (const kind of ["trials", "recordings", "route"] as const) {
    assert.equal(reviewReads({ ...nothing, [kind]: true }, null).list, true, kind);
  }
  assert.equal(reviewReads({ ...nothing, references: true }, null).list, false);
});

test("the open trial is read again when its recording may have changed or gone, or the references did", () => {
  const open = { recording: ready };
  // A recording deleted over the size limit: read again, it shows none.
  assert.equal(reviewReads({ ...nothing, recordings: true }, open).view, true);
  // Moved, excluded or deleted: read again (a deleted one is closed).
  assert.equal(reviewReads({ ...nothing, trials: true }, open).view, true);
  // The split columns compare against the selected reference.
  assert.equal(reviewReads({ ...nothing, references: true }, open).view, true);
  // The open trial names its route, which may have been renamed (the Rust
  // model test, src-tauri/src/modeltest.rs, found it left with the old name).
  assert.equal(reviewReads({ ...nothing, route: true }, open).view, true);
  // Nothing open, nothing to read.
  assert.equal(reviewReads({ ...nothing, recordings: true }, null).view, false);
});

test("a recording shown as being made is read again from the trial's start once it closes", () => {
  const closed = { ...nothing, recordings: true, making: null };
  assert.deepEqual(reviewReads(closed, { recording: live }), { list: true, view: true, toStart: true });
  // The next game's recording started before the event was seen.
  assert.equal(reviewReads({ ...closed, making: "next" }, { recording: live }).toStart, true);
  // Still being made (another change came): not from the start.
  assert.equal(reviewReads({ ...nothing, trials: true, making: "rec" }, { recording: live }).toStart, false);
  // Already playable: stays where it is.
  assert.equal(reviewReads(closed, { recording: ready }).toStart, false);
});
