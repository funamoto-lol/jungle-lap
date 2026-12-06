// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { ReviewVideo, loadAt, recordingClosed, videoUrl } from "../src/reviewvideo.ts";

const path = "C:\\Users\\x\\Videos\\Jungle Lap\\rec\\video.mp4";
const live = { id: "rec", video_path: path, live: true };
const ready = { ...live, live: false };

test("a recording being made is not loaded, however often it is shown", () => {
  const video = new ReviewVideo();
  assert.deepEqual(video.show(live), { kind: "clear", live: true });
  // "読み直す" and choosing it again while the game goes on.
  video.forget();
  assert.deepEqual(video.show(live), { kind: "clear", live: true });
});

test("once it closes, the same file is loaded without a restart, under a new URL", () => {
  const video = new ReviewVideo();
  video.show(live);
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 1, at: 0 });
  // Marks and reference changes render again without reloading.
  assert.deepEqual(video.show(ready), { kind: "keep" });
});

test("reading again loads the file again under a new URL", () => {
  const video = new ReviewVideo();
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 1, at: 0 });
  video.forget();
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 2, at: 0 });
});

test("a load that failed is not kept: choosing a trial of that recording loads it again", () => {
  const video = new ReviewVideo();
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 1, at: 0 });
  video.failed();
  // Another trial in the same recording, or the same one picked again.
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 2, at: 0 });
  assert.deepEqual(video.show(ready), { kind: "keep" });
});

// Kiba's trial on 2026-12-06: 1:42.5 to 4:13.7 of its recording, paused at
// 1:46 and read again; it came back at 3:56, in the krugs' segment.
const span = { seek: 100.5, start: 102.5, end: 253.7 };

test("reading again keeps the place it was paused at while that is in the trial", () => {
  const video = new ReviewVideo();
  assert.deepEqual(video.show(ready, span, () => 0), { kind: "load", path, version: 1, at: 100.5 });
  video.forget();
  assert.deepEqual(video.show(ready, span, () => 106), { kind: "load", path, version: 2, at: 106 });
  // Moved past the trial's end, or before its lead-in: back to its start.
  video.forget();
  assert.deepEqual(video.show(ready, span, () => 300), { kind: "load", path, version: 3, at: 100.5 });
  video.forget();
  assert.deepEqual(video.show(ready, span, () => 50), { kind: "load", path, version: 4, at: 100.5 });
});

test("a file not already in the player starts at the trial, wherever the player stood", () => {
  const video = new ReviewVideo();
  const other = { id: "other", video_path: "other.mp4", live: false };
  video.show(other, null, () => 0);
  assert.deepEqual(video.show(ready, span, () => 106), { kind: "load", path, version: 2, at: 100.5 });
  // The open trial was deleted and the player emptied.
  video.emptied();
  assert.deepEqual(video.show(ready, span, () => 106), { kind: "load", path, version: 3, at: 100.5 });
});

test("where a load stops", () => {
  assert.equal(loadAt(span, 102.5), 102.5);
  // The lead-in before the start counts as inside.
  assert.equal(loadAt(span, 100.5), 100.5);
  assert.equal(loadAt(span, 253.7), 253.7);
  assert.equal(loadAt(span, 253.8), 100.5);
  assert.equal(loadAt(span, null), 100.5);
  // The last trial of a recording runs to its end.
  assert.equal(loadAt({ ...span, end: null }, 900), 900);
  // No span (the trial's place is unknown): where it stood, else the file's start.
  assert.equal(loadAt(null, 42), 42);
  assert.equal(loadAt(null, null), 0);
});

test("a trial without a recording empties the player", () => {
  const video = new ReviewVideo();
  video.show(ready);
  assert.deepEqual(video.show(null), { kind: "clear", live: false });
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 2, at: 0 });
});

test("the review reads the trial again when the recording it shows as live closes", () => {
  assert.equal(recordingClosed(live, "rec"), false);
  assert.equal(recordingClosed(live, null), true);
  // The next game's recording started before the snapshot was seen.
  assert.equal(recordingClosed(live, "next"), true);
  // Already read as finished, or none open: nothing to do.
  assert.equal(recordingClosed(ready, null), false);
  assert.equal(recordingClosed(null, null), false);
});

test("each load's URL is new, so a failed load of the same file is not reused", () => {
  assert.equal(videoUrl("http://asset.localhost/C%3A%5Cv.mp4", 3), "http://asset.localhost/C%3A%5Cv.mp4?v=3");
  assert.equal(videoUrl("asset://localhost/v.mp4?a=1", 1), "asset://localhost/v.mp4?a=1&v=1");
});
