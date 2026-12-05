// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { type Band, carryOverNotice } from "../src/carryover.ts";
import { setLanguage } from "../src/i18n/index.ts";

function band(): Band & { text: string | null } {
  const text = { textContent: null as string | null };
  return {
    hidden: true,
    querySelector: () => text,
    get text() {
      return text.textContent;
    },
  };
}

const error = { key: "error.carryOver", params: { detail: "File exists (os error 183)" } };

test("the carry-over band stays shown after the first command hides the error band", () => {
  setLanguage("ja");
  const errorBand = band();
  const carryOver = band();
  const say = carryOverNotice(carryOver);
  // As call("get_snapshot") does at start: render, then hide the error band
  // on success (src/main.ts).
  say(error);
  errorBand.hidden = true;

  assert.equal(carryOver.hidden, false);
  assert.match(carryOver.text ?? "", /^前の版のデータを新しいフォルダに引き継げませんでした（File exists \(os error 183\)）/);
  // It names no single cause: a full disk and a file named Jungle Lap both fail.
  assert.match(carryOver.text ?? "", /ディスクに空きがあるか、%APPDATA% に「Jungle Lap」という名前のフォルダを作れるか/);
  assert.match(carryOver.text ?? "", /「診断情報を書き出す」で書き出して報告してください。$/);
});

test("the band follows the language while open and stays closed once closed", () => {
  setLanguage("ja");
  const carryOver = band();
  const say = carryOverNotice(carryOver);
  say(error);
  setLanguage("en");
  say(error);
  assert.match(carryOver.text ?? "", /^Couldn't move the data of the earlier version/);

  carryOver.hidden = true; // 閉じる
  say(error);
  assert.equal(carryOver.hidden, true);
  setLanguage("ja");
});

test("without an error the band never opens", () => {
  const carryOver = band();
  carryOverNotice(carryOver)(null);
  assert.equal(carryOver.hidden, true);
});
