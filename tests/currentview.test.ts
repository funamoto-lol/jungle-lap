// Run with `pnpm test` (Node's test runner strips the types).
// The cells of docs/state-matrix/onboarding.md that the window decides.
import assert from "node:assert/strict";
import { test } from "node:test";

import { type CurrentInput, type RecordStatus, type TrialFacts, currentView, gameModeName, modeNotice, recordPill, statusTitle } from "../src/currentview.ts";
import { setLanguage, t } from "../src/i18n/index.ts";
import en from "../src/i18n/en.ts";
import ja from "../src/i18n/ja.ts";

/** First start: no data, trials on, out of a game. */
const fresh: CurrentInput = {
  recordTrials: true,
  awaitingReset: false,
  current: null,
  history: [],
  referenceCount: 0,
  referenceSelected: false,
};
const running: TrialFacts = { id: 9, status: "in_progress", ignored_kills: 0 };
const completed: TrialFacts = { id: 9, status: "completed", ignored_kills: 0 };
const pastCompleted: TrialFacts = { id: 8, status: "completed", ignored_kills: 0 };
const pastAborted: TrialFacts = { id: 7, status: "aborted", ignored_kills: 0 };

test("first start shows 「はじめに」, riding a lap first and the reference later", () => {
  setLanguage("ja");
  assert.deepEqual(currentView(fresh), { kind: "firstRun" });
});

test("opened mid-game, the current trial says to reset first in two sentences, then what is kept", () => {
  setLanguage("ja");
  for (const s of [fresh, { ...fresh, current: running }, { ...fresh, history: [pastCompleted], referenceCount: 1, referenceSelected: true }]) {
    const view = currentView({ ...s, awaitingReset: true });
    assert.equal(view.kind, "paused");
    const text = view.kind === "paused" ? view.text : "";
    // The thing to do leads, with the button as the Japanese client names it (checked on Windows).
    assert.equal(
      text,
      "練習ツールの「試合をリセット」（Ctrl+Shift+P）を押すと、そこから記録する。何も買わず、キャンプも倒していなければ、アイテムを 1 つ買ってから押す。いま走っている分は保存しない（その前に区切った試行は保存済み）。",
    );
    assert.equal(text.split("。").filter(Boolean).length, 3);
  }
});

test("the Japanese texts name the reset button 「試合をリセット」, never 「時間をリセット」", () => {
  for (const [key, value] of Object.entries(ja.messages)) {
    assert.doesNotMatch(String(value), /時間リセット|時間をリセット/, key);
  }
  for (const key of ["current.paused.awaiting", "firstRun.text", "record.awaiting.title", "guide.record"] as const) {
    assert.match(String(ja.messages[key]), /試合をリセット/, key);
  }
});

test("the band under the header: the mode, else tracking off in Practice Tool, else nothing once the game is left", () => {
  setLanguage("ja");
  // M and U: the mode wins over tracking off.
  assert.deepEqual(modeNotice(true, "CLASSIC", true), {
    text: "練習ツール以外のモード（サモナーズリフト）なので記録しない。記録するのは練習ツールのときだけ。",
    trialsOff: false,
  });
  assert.equal(modeNotice(true, "CLASSIC", false).text, modeNotice(true, "CLASSIC", true).text);
  assert.match(modeNotice(true, "CHERRY", true).text, /（CHERRY）/);
  // G: tracking off in Practice Tool.
  assert.deepEqual(modeNotice(true, null, false), {
    text: "記録オフ：練習ツールに接続しているが、試行は保存せず、録画もしない。記録するときは上部の「記録」に印を付ける（次のリセットから記録する）。",
    trialsOff: true,
  });
  // Leaving the game (other_mode back to null, not connected): no band, tracking on or off.
  assert.deepEqual(modeNotice(false, null, true), { text: "", trialsOff: false });
  assert.deepEqual(modeNotice(false, null, false), { text: "", trialsOff: false });
  // P and R: no band.
  assert.deepEqual(modeNotice(true, null, true), { text: "", trialsOff: false });
  setLanguage("en");
  try {
    assert.match(modeNotice(true, "CLASSIC", true).text, /^Not tracking: this is not Practice Tool \(Summoner’s Rift\)\./);
    assert.match(modeNotice(true, null, false).text, /^Tracking off:/);
  } finally {
    setLanguage("ja");
  }
});

test("the English texts say the reset resets the game, not the time, and name no button", () => {
  for (const [key, value] of Object.entries(en.messages)) {
    assert.doesNotMatch(String(value), /time reset|reset the (game )?time/i, key);
  }
  for (const key of ["current.paused.awaiting", "record.awaiting.title", "guide.record"] as const) {
    assert.match(String(en.messages[key]), /[Rr]eset the game in Practice Tool/, key);
    assert.doesNotMatch(String(en.messages[key]), /‘Reset|"Reset/, key);
  }
});

test("the band names a mode other than Practice Tool, or shows the value as it comes", () => {
  setLanguage("ja");
  assert.equal(gameModeName("CLASSIC"), "サモナーズリフト");
  assert.equal(gameModeName("SWIFTPLAY"), "Swiftplay");
  assert.equal(gameModeName("ARAM"), "ARAM");
  assert.equal(gameModeName("CHERRY"), "CHERRY");
  assert.equal(gameModeName(""), "不明");
  assert.equal(t("mode.other", { mode: gameModeName("SWIFTPLAY") }), "練習ツール以外のモード（Swiftplay）なので記録しない。記録するのは練習ツールのときだけ。");
  setLanguage("en");
  try {
    assert.equal(gameModeName("CLASSIC"), "Summoner’s Rift");
    assert.equal(gameModeName("TUTORIAL"), "Tutorial");
    assert.equal(gameModeName("CHERRY"), "CHERRY");
    assert.equal(gameModeName(""), "Unknown");
  } finally {
    setLanguage("ja");
  }
});

test("the reset comes first in English too, and a language switch rewrites it", () => {
  setLanguage("en");
  try {
    const view = currentView({ ...fresh, awaitingReset: true });
    assert.match(
      view.kind === "paused" ? view.text : "",
      /^Reset the game in Practice Tool and tracking starts from there\. If you haven’t bought anything or killed a camp, buy one item/,
    );
  } finally {
    setLanguage("ja");
  }
  const again = currentView({ ...fresh, awaitingReset: true });
  assert.match(again.kind === "paused" ? again.text : "", /^練習ツールの「試合をリセット」/);
});

test("trials off wins over waiting for a reset", () => {
  setLanguage("ja");
  const view = currentView({ ...fresh, recordTrials: false, awaitingReset: true });
  assert.deepEqual(view, { kind: "paused", text: "記録オフ：試行は保存しない。録画もしない。" });
});

test("without a reference, the table says why it has no deltas, and nothing to press while running", () => {
  setLanguage("ja");
  const view = currentView({ ...fresh, current: running });
  assert.deepEqual(view, {
    kind: "table",
    note: "お手本がないので差は出ない。完走した試行をお手本にすると、次の周から差が出る。",
    makeReference: null,
  });
  // After a reset with only an aborted run, the next run waits with the line and no button.
  assert.deepEqual(currentView({ ...fresh, history: [pastAborted] }), { ...view });
});

test("a completed run with no reference offers 「この試行をお手本にする」 in place", () => {
  setLanguage("ja");
  const view = currentView({ ...fresh, current: completed, history: [pastCompleted] });
  assert.deepEqual(view.kind === "table" && view.makeReference, { trialId: 9, label: "この試行をお手本にする", latest: false });
  // Not a run that killed a camp before it spawned: the command refuses it.
  const early = currentView({ ...fresh, current: { ...completed, ignored_kills: 1 } });
  assert.equal(early.kind === "table" && early.makeReference, null);
  // Not an aborted one.
  const aborted = currentView({ ...fresh, current: { ...completed, status: "aborted" } });
  assert.equal(aborted.kind === "table" && aborted.makeReference, null);
});

test("reset right after the last camp: the next run offers the latest completed run of the history", () => {
  setLanguage("ja");
  // Running or waiting on an empty table: newest first, the aborted one is skipped.
  for (const current of [running, null]) {
    const view = currentView({ ...fresh, current, history: [pastAborted, pastCompleted, { ...pastCompleted, id: 3 }] });
    assert.deepEqual(view.kind === "table" && view.makeReference, { trialId: 8, label: "直前の完走をお手本にする", latest: true });
  }
  // One with a kill before its camp spawned is not offered.
  const early = currentView({ ...fresh, current: running, history: [{ ...pastCompleted, ignored_kills: 1 }] });
  assert.equal(early.kind === "table" && early.makeReference, null);
});

test("once a reference is chosen, the line and the button go", () => {
  setLanguage("ja");
  // As after pressing the button: the command makes the reference and selects it.
  const view = currentView({ ...fresh, current: completed, history: [pastCompleted], referenceCount: 1, referenceSelected: true });
  assert.deepEqual(view, { kind: "table", note: null, makeReference: null });
});

test("references there but none chosen points at the header's picker and still offers the button", () => {
  setLanguage("ja");
  const view = currentView({ ...fresh, current: completed, referenceCount: 1 });
  assert.equal(view.kind === "table" && view.note, "お手本を選んでいないので差は出ない。上部の「お手本」で選ぶと差が出る。");
  assert.equal(view.kind === "table" && view.makeReference?.trialId, 9);
  const empty = currentView({ ...fresh, history: [pastCompleted], referenceCount: 1 });
  assert.equal(empty.kind === "table" && empty.note, "お手本を選んでいないので差は出ない。上部の「お手本」で選ぶと差が出る。");
});

test("「ゲーム待ち」 says what turns it into 「接続中」, and only then", () => {
  setLanguage("ja");
  assert.equal(statusTitle(false, false), "練習ツールの試合に入ると「接続中」に変わる");
  assert.equal(statusTitle(true, false), "");
  assert.equal(statusTitle(true, true), "");
  setLanguage("en");
  try {
    assert.equal(statusTitle(false, false), "Turns to Connected once you are in a Practice Tool game");
  } finally {
    setLanguage("ja");
  }
});

test("the words always on screen are plain, not polite (DESIGN.md「文言」)", () => {
  const keys = [
    "status.waiting.title",
    "record.awaiting.title",
    "current.paused.awaiting",
    "current.noReference",
    "current.referenceNotSelected",
    "current.makeReference.title",
    "firstRun.text",
    "mode.other",
    "mode.trialsOff",
    "current.paused.off",
  ] as const;
  for (const key of keys) assert.doesNotMatch(String(ja.messages[key]), /です|ます|ください/, key);
});

const windows: RecordStatus = { enabled: true, supported: true, recording: null, error: null };

test("waiting for a reset shows on the recording pill", () => {
  setLanguage("ja");
  const pill = recordPill(windows, true, true, "");
  assert.deepEqual(pill, {
    text: "リセット待ち",
    kind: "awaiting",
    title: "試行を記録するまで録画しない。練習ツールの「試合をリセット」を押すと、録画も始まる",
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
