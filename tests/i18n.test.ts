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

/** Production Rust sources under src-tauri/src, excluding test-only modules and `mod tests`. */
function backendSources(): { file: string; source: string }[] {
  const dir = join(root, "src-tauri", "src");
  const testOnly = new Set(["modeltest.rs", join("capture", "fake.rs")]);
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(
    (f) => f.endsWith(".rs") && !testOnly.has(f),
  );
  return files.map((file) => ({
    file,
    // Strip only the unit-test module, not top-of-file `#[cfg(test)] mod ...;` declarations.
    source: readFileSync(join(dir, file), "utf8").split(/#\[cfg\(test\)\]\s*mod\s+tests\b/)[0],
  }));
}

/** The backend's message keys: string literals "error.…" in production Rust sources. */
function backendKeys(): string[] {
  const found = new Set<string>();
  for (const { source } of backendSources()) {
    for (const m of source.matchAll(/"(error\.[A-Za-z.]+)"/g)) found.add(m[1]);
  }
  return [...found].sort();
}

/** Frontend TypeScript sources under src/ (outside src/i18n/). */
function frontendSources(): string {
  const dir = join(root, "src");
  return readdirSync(dir, { encoding: "utf8" })
    .filter((f) => f.endsWith(".ts"))
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .join("\n");
}

/** Commands whose failures are formatted by `errorMessage()` (and need `action.<cmd>`). */
function errorBandCommands(): string[] {
  const src = frontendSources();
  const found = new Set<string>();
  for (const m of src.matchAll(/\b(?:call|errorMessage)(?:<[^>]*>)?\(\s*"([^"]+)"/g)) found.add(m[1]);
  return [...found].sort();
}

test("every message key the backend sends is in the dictionaries", () => {
  const sent = backendKeys();
  // Non-vacuous check across every crate layer: store.rs, capture/win.rs, lib.rs, capture/mod.rs.
  for (const probe of ["error.trialNotFound", "error.capture.gpu", "error.carryOver", "error.recordFolder"]) {
    assert.ok(sent.includes(probe), `backendKeys() missed ${probe}; check #[cfg(test)] stripping`);
  }
  assert.deepEqual(
    sent.filter((key) => !hasKey(key)),
    [],
    "add missing backend error keys to src/i18n/ja.ts and every language dictionary",
  );
});

/** Extracts the parameter names from chained `.with("name", …)` calls starting at `pos`. */
function withParamNames(source: string, pos: number): string[] {
  const out: string[] = [];
  let i = pos;
  while (true) {
    const m = /^\s*\.with\(\s*"([^"]+)"\s*,/.exec(source.slice(i));
    if (!m) break;
    out.push(m[1]);
    // Advance past the opening `(` of `.with(` until its matching `)`.
    i += source.slice(i).indexOf("(") + 1;
    let depth = 1;
    while (i < source.length && depth > 0) {
      if (source[i] === "(") depth++;
      else if (source[i] === ")") depth--;
      i++;
    }
  }
  return out.sort();
}

test("backend Msg::new().with() parameter names match the dictionary placeholders", () => {
  const checked: string[] = [];
  const mismatches: string[] = [];
  for (const { file, source } of backendSources()) {
    for (const m of source.matchAll(/Msg::new\(\s*"(error\.[A-Za-z.]+)"\s*\)/g)) {
      const key = m[1];
      const supplied = withParamNames(source, m.index! + m[0].length);
      const message = ja.messages[key as keyof typeof ja.messages];
      if (!message) continue;
      const expected = [...new Set(names(texts(message)[0]))].sort();
      checked.push(key);
      // `messageText` appends `detail` via `error.detail` even when the template omits `{detail}`.
      const missing = expected.filter((p) => !supplied.includes(p));
      const extra = supplied.filter((p) => p !== "detail" && !expected.includes(p));
      if (missing.length || extra.length) {
        mismatches.push(`${file} ${key}: missing [${missing.join(", ")}], extra [${extra.join(", ")}]`);
      }
    }
  }
  for (const probe of ["error.badClock", "error.recordFolder", "error.rerouteTooManyKills"]) {
    assert.ok(checked.includes(probe), `Msg parameter scan missed ${probe}`);
  }
  assert.deepEqual(mismatches, [], "align Rust Msg::new().with() names with src/i18n/ja.ts placeholders");
});

test("every data-i18n attribute in index.html exists and supplies its placeholders", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const missing: string[] = [];
  const badArgs: string[] = [];
  let count = 0;

  for (const m of html.matchAll(/data-i18n(?:-(?:html|title|placeholder|aria-label))?="([^"]+)"/g)) {
    count++;
    if (!(m[1] in ja.messages)) missing.push(m[1]);
  }
  for (const tag of html.matchAll(/<[^>]+data-i18n(?:-(?:html|title|placeholder|aria-label))?="[^"]+"[^>]*>/g)) {
    const raw = tag[0];
    const argsRaw = raw.match(/data-i18n-args='([^']+)'|data-i18n-args="([^"]+)"/);
    let argKeys: string[] = [];
    if (argsRaw) {
      const parsed = JSON.parse(argsRaw[1] ?? argsRaw[2]) as Record<string, unknown>;
      argKeys = Object.keys(parsed).sort();
    }
    const textKey = raw.match(/\bdata-i18n="([^"]+)"/)?.[1];
    if (textKey && textKey in ja.messages) {
      const want = [...new Set(names(texts(ja.messages[textKey as keyof typeof ja.messages])[0]))].sort();
      if (JSON.stringify(argKeys) !== JSON.stringify(want)) {
        badArgs.push(`${textKey}: expected [${want.join(", ")}], got [${argKeys.join(", ")}]`);
      }
    }
    for (const attr of raw.matchAll(/data-i18n-(?:html|title|placeholder|aria-label)="([^"]+)"/g)) {
      const key = attr[1];
      if (!(key in ja.messages)) continue;
      const want = [...new Set(names(texts(ja.messages[key as keyof typeof ja.messages])[0]))];
      if (want.length) badArgs.push(`${key} (used without args) expects [${want.join(", ")}]`);
    }
  }

  assert.ok(count > 50, "the scan finds index.html data-i18n attributes");
  assert.deepEqual(missing, [], "add missing index.html keys to src/i18n/ja.ts");
  assert.deepEqual(badArgs, [], "match index.html data-i18n-args with src/i18n/ja.ts placeholders");
});

test("every command routed through errorMessage() has an action.<cmd> translation", () => {
  const commands = errorBandCommands();
  assert.ok(commands.includes("save_reference") && commands.includes("set_history_len"), commands.join(" "));
  const missing = commands.filter((cmd) => !(`action.${cmd}` in ja.messages));
  assert.deepEqual(missing, [], "add missing action.<command> entries to src/i18n/ja.ts and every language dictionary");
});

/**
 * Keys the frontend builds at run time, as the static parts around one `${…}` of a
 * template literal: `` `camp.${camp}` `` gives ["camp.", ""], `` `source.${s}.title` `` gives ["source.", ".title"].
 * `action.<command>` is left out: those keys are checked exactly against the commands called.
 */
function templateKeyParts(src: string): [prefix: string, suffix: string][] {
  const parts = new Map<string, [string, string]>();
  for (const m of src.matchAll(/`([A-Za-z]\w*(?:\.\w+)*\.)\$\{[^`}]*\}((?:\.\w+)*)`/g)) {
    if (m[1] !== "action.") parts.set(`${m[1]}|${m[2]}`, [m[1], m[2]]);
  }
  return [...parts.values()];
}

test("no unused keys remain in the dictionaries", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const src = frontendSources();
  const sent = new Set(backendKeys());
  const commands = new Set(errorBandCommands());
  const templates = templateKeyParts(src);
  const prefixes = templates.map(([prefix]) => prefix);
  assert.ok(
    prefixes.includes("camp.") && prefixes.includes("routeName."),
    `the scan finds the template keys: ${prefixes.join(" ")}`,
  );
  const built = (key: string) =>
    templates.some(
      ([prefix, suffix]) => key.length > prefix.length + suffix.length && key.startsWith(prefix) && key.endsWith(suffix),
    );
  const exact = new Set(["action.unknown", ...[...commands].map((c) => `action.${c}`), ...sent]);
  const corpus = `${html}\n${src}`;
  const unused = keys.filter(
    (key) => !exact.has(key) && !built(key) && !corpus.includes(`"${key}"`) && !corpus.includes(`'${key}'`),
  );
  assert.deepEqual(unused, [], "remove unused keys from src/i18n/ja.ts and every language dictionary");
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
