// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { HISTORY_PAGE, historyPager, lengthToShow, moreLabel } from "../src/historypage.ts";
import { setLanguage } from "../src/i18n/index.ts";

test("a history that fits the first page says nothing under it", () => {
  setLanguage("ja");
  assert.equal(historyPager(0, 0).text, null);
  assert.equal(historyPager(HISTORY_PAGE, HISTORY_PAGE).text, null);
});

test("a longer one says how many are shown and offers the next page and all", () => {
  setLanguage("ja");
  const pager = historyPager(10, 43);
  assert.equal(pager.text, "直近 10 件を表示中（全 43 件）");
  assert.equal(pager.more, 20);
  assert.deepEqual(pager.toggle, { label: "すべて見る", len: null });
  assert.equal(moreLabel(10, 43), "あと 10 件見る");
  // The last page is what is left of it.
  assert.equal(moreLabel(40, 43), "あと 3 件見る");
});

test("all shown offers to go back to the first page", () => {
  setLanguage("ja");
  const pager = historyPager(43, 43);
  assert.equal(pager.text, "全 43 件を表示中");
  assert.equal(pager.more, null);
  assert.deepEqual(pager.toggle, { label: "直近 10 件に戻す", len: 10 });
});

test("English counts its runs", () => {
  setLanguage("en");
  assert.equal(historyPager(10, 43).text, "Showing the latest 10 of 43 runs");
  assert.equal(historyPager(43, 43).text, "Showing all 43 runs");
  assert.equal(moreLabel(10, 11), "Show 1 more");
  assert.equal(historyPager(43, 43).toggle.label, "Show the latest 10");
  setLanguage("ja");
});

test("a trial further down shows whole pages up to it", () => {
  assert.equal(lengthToShow(0), 10);
  assert.equal(lengthToShow(9), 10);
  assert.equal(lengthToShow(10), 20);
  assert.equal(lengthToShow(42), 50);
});
