// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { whatText } from "../src/diagnostics.ts";
import { setLanguage } from "../src/i18n/index.ts";

test("the export dialog says how much of the log goes in", () => {
  setLanguage("ja");
  assert.equal(
    whatText({ days: 3, bytes: 1_234_567 }),
    "直近 7 日の計測の記録（3 日分、1.2 MB）と次の情報を 1 つの zip にまとめ、選んだ場所に保存します。",
  );
  setLanguage("en");
  assert.match(whatText({ days: 1, bytes: 10 }), /\(1 day, 0\.1 MB\)/);
  assert.match(whatText({ days: 2, bytes: 2_000_000 }), /\(2 days, 2\.0 MB\)/);
});

test("with no log yet, or no answer, it says only the rest goes in", () => {
  setLanguage("en");
  assert.equal(whatText({ days: 0, bytes: 0 }), whatText(null));
  assert.match(whatText(null), /no tracking log yet/);
});
