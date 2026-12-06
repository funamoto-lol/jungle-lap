// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { setLanguage } from "../src/i18n/index.ts";
import { missingRecordingText, recordingText } from "../src/reviewtext.ts";

test("a recording being made says it plays once it closes", () => {
  setLanguage("ja");
  assert.equal(recordingText("rec", "2026/12/06 21:00:00", false), "録画 rec（2026/12/06 21:00:00 開始）");
  assert.equal(
    recordingText("rec", "2026/12/06 21:00:00", true),
    "録画 rec（2026/12/06 21:00:00 開始） ・ 録画中。ゲームを終えて録画が閉じると、ここで再生できる",
  );
  setLanguage("en");
  assert.equal(
    recordingText("rec", "2026/12/06 21:00:00", true),
    "Recording rec (started 2026/12/06 21:00:00) · Still recording. It plays here once the game ends and the recording closes",
  );
  setLanguage("ja");
});

test("a missing recording names the folder under Videos, not the user's path", () => {
  setLanguage("ja");
  assert.equal(
    missingRecordingText("12/05 21:30", "Jungle Lap"),
    "試行 12/05 21:30 の録画が見つからない（探した場所: ビデオフォルダの Jungle Lap）",
  );
  setLanguage("en");
  assert.equal(
    missingRecordingText("12/05 21:30", "Jungle Lap"),
    "No recording found for the run 12/05 21:30 (looked in Jungle Lap in your Videos folder)",
  );
  setLanguage("ja");
});

test("without a Videos folder it says so", () => {
  setLanguage("ja");
  assert.equal(
    missingRecordingText("12/05 21:30", null),
    "試行 12/05 21:30 の録画が見つからない（探した場所: ビデオフォルダが分からない）",
  );
});
