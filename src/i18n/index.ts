// Looking up the window's words in the language dictionaries
// (DESIGN.md「文言の置き場」). Without the DOM except in `translatePage`,
// so the tests can run the rest; until `setLanguage` is called it speaks
// Japanese, the language the texts were written in.
import type { Format, Language, Message } from "./types.ts";
import type { EnMessages } from "./en.ts";
import type { JaMessages, Key } from "./ja.ts";
import { FALLBACKS, LANGUAGES, findLanguage } from "./languages.ts";

export type { Key } from "./ja.ts";
/** Values for the `{name}`s of a text. Numbers are written for the language. */
export type Params = Record<string, string | number>;

type ExtractPlaceholders<S extends string> = S extends `${string}{${infer Name}}${infer Rest}`
  ? Name | ExtractPlaceholders<Rest>
  : never;

type MessagePlaceholders<M> = M extends string
  ? ExtractPlaceholders<M>
  : M extends { readonly other: infer O extends string }
    ? "count" | ExtractPlaceholders<O>
    : never;

// ja.ts is the source of the keys and of their value names (the tests keep every language's names
// the same). Only whether a text changes with `{count}` is read from en.ts too: Japanese writes
// many counted texts as a plain string, English as a `Plural`.
type IsPlural<K extends Key> = JaMessages[K] extends string ? (EnMessages[K] extends string ? false : true) : true;

type KeyParamNames<K extends Key> = MessagePlaceholders<JaMessages[K]> | (IsPlural<K> extends true ? "count" : never);

type ParamsFor<K extends Key> = {
  [P in KeyParamNames<K>]: P extends "count" ? (IsPlural<K> extends true ? number : string | number) : string | number;
};

/** Keys whose text takes no `{name}` values. */
export type PlainKey = { [K in Key]: [KeyParamNames<K>] extends [never] ? K : never }[Key];

let current: Language = findLanguage("ja") ?? LANGUAGES[0];

/** The language shown now. */
export function language(): Language {
  return current;
}

/** Shows `code` from now on (an unknown code keeps the language). Returns whether it changed. */
export function setLanguage(code: string): boolean {
  const next = findLanguage(code);
  if (!next || next === current) return false;
  current = next;
  if (typeof document !== "undefined") document.documentElement.lang = next.code;
  return true;
}

/** The text of `key` in the language shown, else in FALLBACKS, else null. */
function lookup(key: string): { message: Message; locale: string } | null {
  for (const lang of [current, ...FALLBACKS.map(findLanguage)]) {
    const message = lang?.messages[key as Key];
    if (message !== undefined) return { message, locale: lang!.locale };
  }
  return null;
}

/** Whether some language has `key` (for keys made at run time, such as the backend's). */
export function hasKey(key: string): boolean {
  return lookup(key) !== null;
}

function pluralForm(message: Message, locale: string, params: Params): string {
  if (typeof message === "string") return message;
  const count = params.count;
  if (typeof count !== "number") return message.other;
  const category = new Intl.PluralRules(locale).select(count);
  return message[category] ?? message.other;
}

/** `text` with each `{name}` replaced by its value; an unknown name stays as it is. */
export function fill(text: string, params: Params, locale = current.locale): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    if (value === undefined) return whole;
    return typeof value === "number" ? new Intl.NumberFormat(locale, { maximumFractionDigits: 20, useGrouping: false }).format(value) : value;
  });
}

/**
 * The text of `key` in the language shown, with `params` in it. A key no
 * language has is returned as it is, so a missing word shows up as its key
 * rather than as nothing (tests/i18n.test.ts checks there are none).
 */
export function t<K extends Key>(
  key: K,
  ...args: [KeyParamNames<K>] extends [never] ? [] : [params: ParamsFor<K>]
): string {
  return translate(key, args[0] ?? {});
}

/** `t` for a key made at run time (the backend's message keys). */
export function translate(key: string, params: Params = {}): string {
  const found = lookup(key);
  if (!found) return key;
  return fill(pluralForm(found.message, found.locale, params), params, current.locale);
}

const DEFAULT_FORMAT: Format = {
  dateTime: (date, locale) => {
    const day = new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric" }).format(date);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  },
  dateTimeLong: (date, locale) => date.toLocaleString(locale),
  decimal: (value, digits, locale) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false }).format(value),
};

/** How the language shown writes `what` (src/i18n/types.ts `Format`). */
export function format<K extends keyof Format>(what: K): Format[K] {
  return current.format?.[what] ?? DEFAULT_FORMAT[what];
}

/** Seconds and other measured numbers, in the language shown: "12.3". */
export function decimal(value: number, digits = 1): string {
  return format("decimal")(value, digits, current.locale);
}

/** The values an element gives its text in `data-i18n-args` (JSON), if any. */
function args(el: HTMLElement): Params {
  try {
    return el.dataset.i18nArgs ? (JSON.parse(el.dataset.i18nArgs) as Params) : {};
  } catch {
    return {};
  }
}

/**
 * Writes the language shown into the static page: each element's text from
 * `data-i18n` (with the values in `data-i18n-args`), its HTML from
 * `data-i18n-html`, and attributes from `data-i18n-title`,
 * `data-i18n-placeholder` and `data-i18n-aria-label`.
 */
export function translatePage(root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    const text = translate(el.dataset.i18n!, args(el));
    if (el.textContent !== text) el.textContent = text;
  }
  for (const el of root.querySelectorAll<HTMLElement>("[data-i18n-html]")) {
    const html = translate(el.dataset.i18nHtml!);
    if (el.dataset.i18nShown !== html) {
      el.innerHTML = html;
      el.dataset.i18nShown = html;
    }
  }
  for (const [data, attr] of [
    ["i18nTitle", "title"],
    ["i18nPlaceholder", "placeholder"],
    ["i18nAriaLabel", "aria-label"],
  ] as const) {
    const selector = `[data-${data.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`;
    for (const el of root.querySelectorAll<HTMLElement>(selector)) {
      el.setAttribute(attr, translate(el.dataset[data]!));
    }
  }
}
