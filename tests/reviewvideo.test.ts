// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { ReviewVideo, recordingClosed, videoUrl } from "../src/reviewvideo.ts";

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
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 1 });
  // Marks and reference changes render again without reloading.
  assert.deepEqual(video.show(ready), { kind: "keep" });
});

test("reading again loads the file again under a new URL", () => {
  const video = new ReviewVideo();
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 1 });
  video.forget();
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 2 });
});

test("a load that failed is not kept: choosing a trial of that recording loads it again", () => {
  const video = new ReviewVideo();
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 1 });
  video.failed();
  // Another trial in the same recording, or the same one picked again.
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 2 });
  assert.deepEqual(video.show(ready), { kind: "keep" });
});

test("a trial without a recording empties the player", () => {
  const video = new ReviewVideo();
  video.show(ready);
  assert.deepEqual(video.show(null), { kind: "clear", live: false });
  assert.deepEqual(video.show(ready), { kind: "load", path, version: 2 });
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
