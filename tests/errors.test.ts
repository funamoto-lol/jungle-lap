// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { errorMessage, errorParts } from "../src/errors.ts";

test("the error band says what was being done, then the backend's reason", () => {
  assert.equal(
    errorMessage("reorder_route", "いま走っている試行のルートは、別のルートを選んでから順番を直してください"),
    "ルートの順番を直せませんでした。いま走っている試行のルートは、別のルートを選んでから順番を直してください。",
  );
  assert.equal(errorMessage("unknown_command", new Error("x")), "操作できませんでした。x。");
  assert.equal(errorMessage("delete_trial", ""), "試行を消せませんでした。もう一度試してください。");
});

test("a form's error carries the field it is about, and the band reads its message", () => {
  // As the backend's FormError arrives (src-tauri/src/model.rs).
  const kill = { message: "「1:6x.2」は時刻として読めません（例: 1:42.3）", field: { kind: "kill", index: 2 } };
  assert.deepEqual(errorParts(kill), { reason: kill.message, field: { kind: "kill", index: 2 } });
  assert.equal(errorMessage("save_reference", kill), "お手本を保存できませんでした。「1:6x.2」は時刻として読めません（例: 1:42.3）");
  // A form's error that is about no one field.
  const plain = { message: "お手本が見つかりません", field: null };
  assert.deepEqual(errorParts(plain), { reason: "お手本が見つかりません", field: null });
  assert.equal(errorMessage("update_reference", plain), "お手本を直せませんでした。お手本が見つかりません。");
  // Other commands fail with a string.
  assert.deepEqual(errorParts("ルートが見つかりません"), { reason: "ルートが見つかりません", field: null });
});
