// Run with `pnpm test` (Node's test runner strips the types).
// The cells of docs/state-matrix/onboarding.md that the window decides.
import assert from "node:assert/strict";
import { test } from "node:test";

import { type CurrentInput, type RecordStatus, currentView, recordPill, statusTitle } from "../src/currentview.ts";
import { setLanguage } from "../src/i18n/index.ts";

/** First start: no data, trials on, out of a game. */
const fresh: CurrentInput = {
  recordTrials: true,
  awaitingReset: false,
  current: null,
  historyCount: 0,
  referenceCount: 0,
  referenceSelected: false,
};
const running = { status: "in_progress" as const, ignored_kills: 0 };
const completed = { status: "completed" as const, ignored_kills: 0 };

test("first start shows 「はじめに」, riding a lap first and the reference later", () => {
  setLanguage("ja");
  assert.deepEqual(currentView(fresh), { kind: "firstRun" });
});

test("opened mid-game, the current trial says to reset first, then why", () => {
  setLanguage("ja");
  for (const s of [fresh, { ...fresh, current: running }, { ...fresh, historyCount: 2, referenceCount: 1, referenceSelected: true }]) {
    const view = currentView({ ...s, awaitingReset: true });
    assert.equal(view.kind, "paused");
    const text = view.kind === "paused" ? view.text : "";
    // The thing to do leads; the button's name in the game is not asserted.
    assert.match(text, /^練習ツールで時間をリセットすると、そこから記録します。/);
    assert.match(text, /何も買っていなければ、アイテムを 1 つ買ってからリセットしてください。/);
    assert.ok(text.indexOf("リセットから始まっていない") > text.indexOf("アイテム"), "the reason comes after what to do");
    assert.doesNotMatch(text, /「/);
  }
});

test("the reset comes first in English too", () => {
  setLanguage("en");
  try {
    const view = currentView({ ...fresh, awaitingReset: true });
    assert.match(view.kind === "paused" ? view.text : "", /^Reset the game time in Practice Tool and tracking starts from there\. If you haven’t bought anything, buy one item/);
  } finally {
    setLanguage("ja");
  }
});

test("trials off wins over waiting for a reset", () => {
  setLanguage("ja");
  const view = currentView({ ...fresh, recordTrials: false, awaitingReset: true });
  assert.deepEqual(view, { kind: "paused", text: "記録オフ：試行は保存しない。録画もしない。" });
});

test("without a reference, the table says why it has no deltas until a run is completed", () => {
  setLanguage("ja");
  const view = currentView({ ...fresh, current: running });
  assert.deepEqual(view, {
    kind: "table",
    note: "お手本がないので差は出ません。完走したら「この試行をお手本にする」で、次の周から差が出ます。",
    makeReference: false,
  });
  // After a reset, the next run waits on an empty table with the same line.
  assert.equal(currentView({ ...fresh, historyCount: 1 }).kind, "table");
});

test("a completed run with no reference offers 「この試行をお手本にする」 in place", () => {
  setLanguage("ja");
  const view = currentView({ ...fresh, current: completed });
  assert.equal(view.kind === "table" && view.makeReference, true);
  // Not a run that killed a camp before it spawned: the command refuses it.
  const early = currentView({ ...fresh, current: { status: "completed", ignored_kills: 1 } });
  assert.equal(early.kind === "table" && early.makeReference, false);
  // Not an aborted one.
  const aborted = currentView({ ...fresh, current: { status: "aborted", ignored_kills: 0 } });
  assert.equal(aborted.kind === "table" && aborted.makeReference, false);
});

test("once a reference is chosen, the line and the button go", () => {
  setLanguage("ja");
  // As after pressing the button: the command makes the reference and selects it.
  const view = currentView({ ...fresh, current: completed, historyCount: 0, referenceCount: 1, referenceSelected: true });
  assert.deepEqual(view, { kind: "table", note: null, makeReference: false });
});

test("references there but none chosen points at the header's picker", () => {
  setLanguage("ja");
  const view = currentView({ ...fresh, current: completed, referenceCount: 1 });
  assert.equal(view.kind === "table" && view.note, "お手本を選んでいないので差は出ません。上部の「お手本」で選ぶと差が出ます。");
  assert.equal(view.kind === "table" && view.makeReference, true);
});

test("「ゲーム待ち」 says what turns it into 「接続中」, and only then", () => {
  setLanguage("ja");
  assert.equal(statusTitle(false, false), "練習ツールの試合に入ると「接続中」に変わります");
  assert.equal(statusTitle(true, false), "");
  assert.equal(statusTitle(true, true), "");
  setLanguage("en");
  try {
    assert.equal(statusTitle(false, false), "Turns to Connected once you are in a Practice Tool game");
  } finally {
    setLanguage("ja");
  }
});

const windows: RecordStatus = { enabled: true, supported: true, recording: null, error: null };

test("waiting for a reset shows on the recording pill", () => {
  setLanguage("ja");
  const pill = recordPill(windows, true, true, "");
  assert.deepEqual(pill, {
    text: "リセット待ち",
    kind: "awaiting",
    title: "試行を記録するまで録画しません。練習ツールでリセットすると、録画も始まります",
  });
});

test("the recording pill otherwise keeps what it said", () => {
  setLanguage("ja");
  // Tracking a run, the window not found yet: nothing.
  assert.equal(recordPill(windows, true, false, "").text, "");
  assert.deepEqual(recordPill({ ...windows, recording: "r1" }, true, false, ""), { text: "録画中", kind: "recording", title: "" });
  const failed = recordPill({ ...windows, error: { key: "error.capture.gpu" } }, true, false, "GPU");
  assert.deepEqual(failed, { text: "録画できない", kind: "failed", title: "GPU" });
  // A failure says more than waiting does.
  assert.equal(recordPill({ ...windows, error: { key: "error.capture.gpu" } }, true, true, "GPU").kind, "failed");
  assert.equal(recordPill({ ...windows, supported: false }, true, true, "").text, "録画は Windows のみ");
  // Recording off, or trials off: nothing is waiting to be recorded.
  assert.equal(recordPill({ ...windows, enabled: false }, true, true, "").text, "");
  assert.equal(recordPill(windows, false, true, "").text, "");
});
