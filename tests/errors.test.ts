// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { errorMessage, errorParts, messageText } from "../src/errors.ts";
import { setLanguage } from "../src/i18n/index.ts";

test("the error band says what was being done, then the backend's reason", () => {
  // As a command's error arrives: a `Msg` (src-tauri/src/msg.rs).
  assert.equal(
    errorMessage("reorder_route", { key: "error.reorderRunningRoute" }),
    "ルートの順番を直せませんでした。いま走っている試行のルートは、別のルートを選んでから順番を直してください。",
  );
  assert.equal(errorMessage("unknown_command", new Error("x")), "操作できませんでした。x。");
  assert.equal(errorMessage("delete_trial", ""), "試行を消せませんでした。もう一度試してください。");
});

test("a form's error carries the field it is about, and the band reads its message", () => {
  // As the backend's FormError arrives (src-tauri/src/model.rs).
  const kill = { message: { key: "error.badClock", params: { text: "1:6x" } }, field: { kind: "kill", index: 2 } };
  assert.deepEqual(errorParts(kill), { reason: "「1:6x」は時刻として読めません（例: 1:42）", field: { kind: "kill", index: 2 } });
  assert.equal(errorMessage("save_reference", kill), "お手本を保存できませんでした。「1:6x」は時刻として読めません（例: 1:42）");
  // A form's error that is about no one field.
  const plain = { message: { key: "error.referenceNotFound" }, field: null };
  assert.deepEqual(errorParts(plain), { reason: "お手本が見つかりません", field: null });
  assert.equal(errorMessage("update_reference", plain), "お手本を直せませんでした。お手本が見つかりません。");
});

test("a message's values are written for the window", () => {
  // A time in seconds is a clock; what uses a route is named.
  assert.equal(messageText({ key: "error.killBeforePrevious", params: { time: 100 } }), "前のキャンプの撃破（1:40.0）より後の時刻にしてください");
  assert.equal(
    messageText({
      key: "error.reorderUsedRoute",
      params: { uses: { route_id: "mine", trials: 2, references: ["プロ"] } },
    }),
    "試行 2 件、お手本「プロ」が使っているので、キャンプの順番を直せません。名前だけなら変えられます",
  );
  // A message inside a message, and the OS's words after a colon.
  assert.equal(
    messageText({ key: "error.recordStart", params: { reason: { key: "error.capture.gpu", params: { detail: "E_FAIL (0x80004005)" } } } }),
    "録画を始められません: GPU を使えません: E_FAIL (0x80004005)",
  );
  assert.equal(messageText({ key: "error.internal", params: { detail: "disk full" } }), "disk full");
  // A key no language has shows as itself rather than as nothing.
  assert.equal(messageText({ key: "error.nope" }), "error.nope");
});

test("the band is written in the language shown", () => {
  setLanguage("en");
  try {
    assert.equal(
      errorMessage("save_reference", { message: { key: "error.badClock", params: { text: "1:6x" } }, field: null }),
      "Couldn't save the reference. Not a time: 1:6x (e.g. 1:42)",
    );
    assert.equal(errorMessage("delete_route", { key: "error.builtinRoute" }), "Couldn't delete the route. Built-in routes can't change.");
    assert.equal(
      messageText({ key: "error.deleteRouteWithTrials", params: { uses: { route_id: "mine", trials: 1, references: [] } } }),
      "Used by 1 run, so it can't be deleted. Move the runs to another route, or delete them too",
    );
  } finally {
    setLanguage("ja");
  }
});
