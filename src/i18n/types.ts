// The shape of a language file in src/i18n/ (DESIGN.md「文言の置き場」).
import type { Key } from "./ja.ts";

/**
 * One text per plural category of the language (Intl.PluralRules): the
 * category of the number in `{count}` picks it. `other` is always there.
 */
export type Plural = { [category in Intl.LDMLPluralRule]?: string } & { other: string };

/**
 * A text with `{name}` where a value goes, so each language puts the values
 * in its own word order. Texts used as HTML may hold markup (<kbd>, <strong>).
 */
export type Message = string | Plural;

/** How a language writes what is not words. Every entry has a default. */
export type Format = {
  /** A trial's start on the local clock, "11/30 21:26". */
  dateTime: (date: Date, locale: string) => string;
  /** A recording's start with the year and seconds, "2026/11/30 21:08:00". */
  dateTimeLong: (date: Date, locale: string) => string;
  /**
   * A number of seconds with `digits` decimals, "12.3" (or "12,3"): lengths,
   * deltas, spreads. Game clocks (m:ss.s) and typed times keep the point.
   */
  decimal: (value: number, digits: number, locale: string) => string;
};

export type Language = {
  /** The primary language subtag, as an OS reports it ("ja", "en", "ko"). */
  code: string;
  /** The language's name in itself, for the language picker. */
  name: string;
  /** BCP 47 tag for Intl (numbers, plurals, dates). */
  locale: string;
  /** Missing keys fall back to English, then Japanese (src/i18n/index.ts). */
  messages: { [key in Key]?: Message };
  format?: Partial<Format>;
};
