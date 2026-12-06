// Run with `pnpm test` (Node's test runner strips the types).
// Mechanically checkable rules from DESIGN.md (「色」「文字」「文言の置き場」).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..");

/** Strips CSS block comments and `:root { ... }` token blocks, keeping line numbers intact. */
function cssOutsideRoot(css: string): { line: number; text: string }[] {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  const masked = noComments.replace(/:root\s*\{[^}]*\}/g, (m) => m.replace(/[^\n]/g, " "));
  return masked.split("\n").map((text, index) => ({ line: index + 1, text }));
}

test("styles.css uses role tokens for colors outside :root (DESIGN.md「色」)", () => {
  const css = readFileSync(join(root, "src", "styles.css"), "utf8");
  const rawColors: string[] = [];
  // DESIGN.md explicitly exempts `#000` (video background) and `rgb(0 0 0 / 0.6)` (dialog backdrop).
  const allowed = new Set(["background: #000;", "background: rgb(0 0 0 / 0.6);"]);
  for (const { line, text } of cssOutsideRoot(css)) {
    const trimmed = text.trim();
    if (allowed.has(trimmed)) continue;
    if (/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/.test(trimmed)) {
      rawColors.push(`src/styles.css:${line}: ${trimmed}`);
    }
  }
  assert.deepEqual(
    rawColors,
    [],
    "replace raw color literals with a role token from :root in src/styles.css (DESIGN.md「色」)",
  );
});

test("styles.css uses only the six --text-* steps for font-size outside :root (DESIGN.md「文字」)", () => {
  const css = readFileSync(join(root, "src", "styles.css"), "utf8");
  const badSizes: string[] = [];
  for (const { line, text } of cssOutsideRoot(css)) {
    const m = text.match(/\bfont-size:\s*([^;]+);/);
    if (!m) continue;
    const value = m[1].trim();
    if (!/^(?:var\(--text-(?:xs|sm|md|lg|xl|2xl)\)|inherit)$/.test(value)) {
      badSizes.push(`src/styles.css:${line}: font-size: ${value};`);
    }
  }
  assert.deepEqual(
    badSizes,
    [],
    "use one of the six var(--text-*) tokens (xs..2xl) or inherit for font-size (DESIGN.md「文字」)",
  );
});

test("every CSS custom property in styles.css is both defined and used", () => {
  const css = readFileSync(join(root, "src", "styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const defined = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...css.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((m) => m[1]));
  assert.ok(defined.size > 20, "the scan finds the :root tokens");
  assert.deepEqual(
    [...used].filter((name) => !defined.has(name)).sort(),
    [],
    "define missing CSS custom properties in :root of src/styles.css",
  );
  assert.deepEqual(
    [...defined].filter((name) => !used.has(name)).sort(),
    [],
    "remove unused CSS custom properties from src/styles.css",
  );
});

test("measured numbers use decimal(), not toFixed() (DESIGN.md「文言の置き場」)", () => {
  const srcDir = join(root, "src");
  const files = readdirSync(srcDir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
  // Game clocks (m:ss.s) and video clocks always keep `.` across locales; nothing else may call toFixed.
  const allowed = new Map<string, number>([
    ["splits.ts", 1],
    ["refvideo.ts", 1],
  ]);
  const bad: string[] = [];
  for (const file of files) {
    const source = readFileSync(join(srcDir, file), "utf8");
    const lines = source.split("\n");
    const hits: string[] = [];
    for (const [i, line] of lines.entries()) {
      const code = line.replace(/\/\/.*$/, "");
      if (/\.toFixed\s*\(/.test(code)) hits.push(`src/${file}:${i + 1}: ${line.trim()}`);
    }
    const max = allowed.get(file) ?? 0;
    if (hits.length > max) bad.push(...hits);
  }
  assert.deepEqual(
    bad,
    [],
    "format measured numbers with decimal() from src/i18n/index.ts instead of .toFixed() (DESIGN.md「文言の置き場」)",
  );
});

test("index.html keeps user-facing text in src/i18n/ rather than hardcoding words (DESIGN.md「文言の置き場」)", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");
  const body = (html.match(/<body[\s\S]*<\/body>/)?.[0] ?? "").replace(/<!--[\s\S]*?-->/g, "");
  // Remove the Riot Games legal boilerplate paragraph, which is required verbatim in English.
  const withoutLegal = body.replace(/<footer class="legal">[\s\S]*?(<p>[\s\S]*?<\/p>)[\s\S]*?<\/footer>/, (m, p) =>
    m.replace(p, ""),
  );

  const hardcodedText: string[] = [];
  for (const m of withoutLegal.matchAll(/>([^<]+)</g)) {
    const text = m[1].trim();
    if (text && /\p{L}/u.test(text)) hardcodedText.push(text);
  }
  assert.deepEqual(
    hardcodedText,
    [],
    "move hardcoded words in index.html into src/i18n/ and reference them with data-i18n (DESIGN.md「文言の置き場」)",
  );

  const hardcodedAttrs: string[] = [];
  for (const attr of ["title", "placeholder", "aria-label"]) {
    const re = new RegExp(`\\b(?<!data-i18n-)${attr}="([^"]+)"`, "g");
    for (const m of withoutLegal.matchAll(re)) {
      if (attr === "placeholder" && m[1].startsWith("https://")) continue;
      if (/\p{L}/u.test(m[1])) hardcodedAttrs.push(`${attr}="${m[1]}"`);
    }
  }
  assert.deepEqual(
    hardcodedAttrs,
    [],
    "move hardcoded attribute text in index.html into src/i18n/ with data-i18n-* (DESIGN.md「文言の置き場」)",
  );
});
