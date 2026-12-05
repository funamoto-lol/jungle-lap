// Run with `pnpm test` (Node's test runner strips the types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { HISTORY_PAGE, historyPager, lengthToShow } from "../src/historypage.ts";
import { setLanguage } from "../src/i18n/index.ts";

test("a history that fits the first page says nothing under it", () => {
  setLanguage("ja");
  assert.deepEqual(historyPager(0, 0), { text: null, more: null, all: null, less: null });
  assert.equal(historyPager(HISTORY_PAGE, HISTORY_PAGE).text, null);
});

test("the first page offers the next page and all", () => {
  setLanguage("ja");
  assert.deepEqual(historyPager(10, 43), {
    text: "直近 10 件を表示中（全 43 件）",
    more: { label: "あと 10 件出す", len: 20 },
    all: "すべて出す",
    less: null,
  });
});

test("part way, the first page is one press back", () => {
  setLanguage("ja");
  const pager = historyPager(20, 43);
  assert.equal(pager.all, "すべて出す");
  assert.equal(pager.less, "直近 10 件に戻す");
});

test("on the last page the next page is all of them, so すべて出す goes", () => {
  setLanguage("ja");
  const pager = historyPager(40, 43);
  assert.deepEqual(pager.more, { label: "あと 3 件出す", len: 50 });
  assert.equal(pager.all, null);
  assert.equal(pager.less, "直近 10 件に戻す");
});

test("all shown offers only going back", () => {
  setLanguage("ja");
  assert.deepEqual(historyPager(43, 43), { text: "全 43 件を表示中", more: null, all: null, less: "直近 10 件に戻す" });
});

test("English counts its runs", () => {
  setLanguage("en");
  assert.equal(historyPager(10, 43).text, "Showing the latest 10 of 43 runs");
  assert.equal(historyPager(43, 43).text, "Showing all 43 runs");
  assert.equal(historyPager(10, 11).more?.label, "Show 1 more");
  assert.equal(historyPager(43, 43).less, "Show the latest 10");
  setLanguage("ja");
});

test("a trial further down shows whole pages up to it", () => {
  assert.equal(lengthToShow(0), 10);
  assert.equal(lengthToShow(9), 10);
  assert.equal(lengthToShow(10), 20);
  assert.equal(lengthToShow(42), 50);
});
