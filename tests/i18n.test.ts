// Run with `pnpm test` (Node's test runner strips the types).
// The dictionaries in src/i18n/ (DESIGN.md「文言の置き場」).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { fill, hasKey, setLanguage, t, translate } from "../src/i18n/index.ts";
import { DEFAULT_LANGUAGE, FALLBACKS, LANGUAGES, detectLanguage, resolveLanguage } from "../src/i18n/languages.ts";
import ja from "../src/i18n/ja.ts";
import type { Language } from "../src/i18n/types.ts";
import { cellSeconds, clock, duration, signed } from "../src/splits.ts";

const keys = Object.keys(ja.messages);
const root = join(import.meta.dirname, "..");

/** The `{name}`s of a text, sorted. */
const names = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const texts = (message: unknown) => (typeof message === "string" ? [message] : Object.values(message as object));

test("every language has every key, so nothing falls back by accident", () => {
  for (const language of LANGUAGES) {
    const missing = keys.filter((key) => !(key in language.messages));
    assert.deepEqual(missing, [], `${language.code} lacks keys`);
    const extra = Object.keys(language.messages).filter((key) => !(key in ja.messages));
    assert.deepEqual(extra, [], `${language.code} has keys ja.ts does not`);
  }
});

test("a translation fills the same values as the Japanese", () => {
  for (const language of LANGUAGES) {
    for (const key of keys) {
      const want = names(texts(ja.messages[key as keyof typeof ja.messages])[0]);
      for (const text of texts(language.messages[key as keyof typeof ja.messages])) {
        // A plural's `one` may say the count in words, so it may drop {count}.
        assert.deepEqual(names(text).filter((n) => n !== "count"), want.filter((n) => n !== "count"), `${language.code} ${key}`);
      }
    }
  }
});

test("texts used in attributes have no straight double quote", () => {
  for (const language of LANGUAGES) {
    for (const [key, message] of Object.entries(language.messages)) {
      // The guide is HTML with attributes of its own.
      if (key.startsWith("guide.")) continue;
      for (const text of texts(message)) assert.doesNotMatch(text, /"/, `${language.code} ${key}`);
    }
  }
});

/** The backend's message keys: string literals "error.…" in src-tauri/src, outside the tests. */
function backendKeys(): string[] {
  const dir = join(root, "src-tauri", "src");
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".rs"));
  const found = new Set<string>();
  for (const file of files) {
    const source = readFileSync(join(dir, file), "utf8").split("#[cfg(test)]")[0];
    for (const m of source.matchAll(/"(error\.[A-Za-z.]+)"/g)) found.add(m[1]);
  }
  return [...found].sort();
}

test("every message key the backend sends is in the dictionaries", () => {
  const sent = backendKeys();
  // The scan finds the keys at all (a moved source would make this pass vacuously).
  assert.ok(sent.includes("error.trialNotFound") && sent.includes("error.capture.gpu"), sent.join(" "));
  assert.deepEqual(sent.filter((key) => !hasKey(key)), []);
});

test("CSS shows no words, which would skip the dictionaries", () => {
  const css = readFileSync(join(root, "src", "styles.css"), "utf8");
  // `content`, not `justify-content` or `align-content`.
  const contents = [...css.matchAll(/(?<![\w-])content:\s*([^;]+);/g)].map((m) => m[1]);
  assert.ok(contents.length > 0, "the scan finds the content declarations");
  // Symbols (● ⚠ ! ▶) are fine; letters and kana/kanji are words.
  const words = contents.filter((value) => /\p{L}/u.test(value));
  assert.deepEqual(words, []);
});

test("the OS's language picks the window's, else English", () => {
  assert.equal(detectLanguage(["ja-JP", "en-US"]), "ja");
  assert.equal(detectLanguage(["en-GB"]), "en");
  assert.equal(detectLanguage(["fr-FR", "ja"]), "ja");
  assert.equal(detectLanguage(["fr-FR"]), DEFAULT_LANGUAGE);
  assert.equal(detectLanguage([]), "en");
  // A choice in the settings wins while the window knows it.
  assert.equal(resolveLanguage("ja", ["en-US"]), "ja");
  assert.equal(resolveLanguage(null, ["ja-JP"]), "ja");
  assert.equal(resolveLanguage("xx", ["ja-JP"]), "ja");
});

test("a missing word falls back to English, then Japanese, then the key", () => {
  assert.deepEqual(FALLBACKS, ["en", "ja"]);
  const en = LANGUAGES.find((l) => l.code === "en")!;
  const saved = en.messages["common.close"];
  delete en.messages["common.close"];
  setLanguage("en");
  try {
    assert.equal(t("common.close"), "閉じる");
  } finally {
    en.messages["common.close"] = saved;
    setLanguage("ja");
  }
  assert.equal(translate("no.such.key"), "no.such.key");
});

test("values go where the language puts them, and plurals follow the count", () => {
  setLanguage("en");
  try {
    assert.equal(t("trial.camps", { count: 1 }), "1 camp");
    assert.equal(t("trial.camps", { count: 3 }), "3 camps");
    assert.equal(t("use.trials", { count: 2 }), "2 runs");
    assert.equal(t("delta.upTo", { camp: "Gromp" }), "To Gromp");
    assert.match(t("route.dialog.trialsNote", { count: 1 }), /^This route has 1 run\. To keep it,/);
    assert.match(t("route.dialog.trialsNote", { count: 2 }), /^This route has 2 runs\. To keep them,/);
  } finally {
    setLanguage("ja");
  }
  assert.equal(t("trial.camps", { count: 3 }), "3 キャンプ");
  assert.equal(t("delta.upTo", { camp: "グロンプ" }), "グロンプまで");
  // An unknown name stays, so a missing value shows.
  assert.equal(fill("{a} and {b}", { a: 1 }), "1 and {b}");
});

test("a language writes measured seconds with its own decimal mark, and game clocks keep the point", () => {
  // A language that writes "12,3", added for the test only.
  const list = LANGUAGES as Language[];
  list.push({ code: "de", name: "Deutsch", locale: "de-DE", messages: {} });
  setLanguage("de");
  try {
    assert.equal(signed(-1.3), "−1,3");
    assert.equal(cellSeconds(12.3), "12,3");
    assert.equal(duration(0.6), "0,6s");
    assert.equal(clock(102.3), "1:42.3");
  } finally {
    setLanguage("ja");
    list.pop();
  }
  assert.equal(signed(-1.3), "−1.3");
  assert.equal(cellSeconds(12.3), "12.3");
});

test("time examples are whole seconds (issue #1)", () => {
  for (const language of LANGUAGES) {
    for (const key of ["error.badClock", "error.killMissing", "reference.formHint", "reference.field.killPlaceholder"] as const) {
      const text = String(language.messages[key]);
      assert.match(text, /1:42(?![.\d])/, `${language.code} ${key}`);
    }
  }
});
