// Which languages the window speaks and how the first one is chosen. To add
// a language, add its file next to this one (copy en.ts), then its import
// and its entry in LANGUAGES (DESIGN.md「新しい言語の足し方」); nothing else changes.
import type { Language } from "./types.ts";
import ja from "./ja.ts";
import en from "./en.ts";

/** Every language of the window, in the order the picker lists them. */
export const LANGUAGES: readonly Language[] = [ja, en];

/** A key missing from a language is looked up in these, in order. */
export const FALLBACKS: readonly string[] = ["en", "ja"];

/** The language when the OS asks for none of LANGUAGES. */
export const DEFAULT_LANGUAGE = "en";

export function findLanguage(code: string | null | undefined): Language | undefined {
  return LANGUAGES.find((l) => l.code === code);
}

/**
 * The language for the OS's preferred languages (`navigator.languages`,
 * "ja-JP", "en-US", ...): the first whose primary subtag is in LANGUAGES,
 * else DEFAULT_LANGUAGE.
 */
export function detectLanguage(preferred: readonly string[]): string {
  for (const tag of preferred) {
    const code = tag.split(/[-_]/)[0].toLowerCase();
    if (findLanguage(code)) return code;
  }
  return DEFAULT_LANGUAGE;
}

/**
 * The language to show: the one chosen in the settings (`Settings::language`
 * in src-tauri/src/store.rs) while the window knows it, else the OS's.
 */
export function resolveLanguage(chosen: string | null | undefined, preferred: readonly string[]): string {
  return findLanguage(chosen)?.code ?? detectLanguage(preferred);
}
