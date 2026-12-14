// Run with `pnpm test` (Node's test runner strips the types).
// README.md / README.en.md and site/index.html / site/en/index.html are updated by hand
// (#42, #43, #47, #48). This fails when one language's structure or links move alone.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..");

/** The download URL #48 removed from both site pages and both READMEs. */
const OLD_DOWNLOAD = "https://funamoto.lol/jungle-lap/download";

const read = (path: string) => readFileSync(join(root, path), "utf8");

/** `main` / `section` / headings / lists, in order. Comments are not structure. */
function siteOutline(html: string): string[] {
  const body = html.replace(/<!--[\s\S]*?-->/g, "");
  return [...body.matchAll(/<(main|section|h1|h2|h3|ol|ul|li)\b[^>]*>/g)].map((m) => {
    const id = /\bid="([^"]+)"/.exec(m[0]);
    return id ? `${m[1]}#${id[1]}` : m[1];
  });
}

/**
 * An href as the two pages share it. The English page lives in `site/en/`, so its
 * `../` is the Japanese page's root. The language switch and the README link
 * differ by language and fold to one token.
 */
function siteHref(href: string, englishPage: boolean): string {
  let h = href.trim();
  if (englishPage && h.startsWith("../")) h = h.slice(3);
  if (h === "en/" || h === "" || h === "./") return "lang-switch";
  h = h.replaceAll("README.en.md", "README.md");
  if (
    h === "https://github.com/funamoto-lol/jungle-lap#readme" ||
    h === "https://github.com/funamoto-lol/jungle-lap/blob/main/README.md"
  ) {
    return "github-readme";
  }
  return h;
}

function siteHrefs(html: string, englishPage: boolean): string[] {
  return [...html.matchAll(/\bhref="([^"]*)"/g)].map((m) => siteHref(m[1], englishPage));
}

function firstDiff(ja: string[], en: string[]): string {
  const n = Math.max(ja.length, en.length);
  for (let i = 0; i < n; i++) {
    if (ja[i] !== en[i]) {
      return `position ${i + 1}: site/index.html has ${ja[i] ?? "(end)"}, site/en/index.html has ${en[i] ?? "(end)"}`;
    }
  }
  return "";
}

/** Problems keeping the two intro pages the same shape. Empty when they match. */
export function sitePairProblems(jaHtml: string, enHtml: string): string[] {
  const problems: string[] = [];
  const outline = firstDiff(siteOutline(jaHtml), siteOutline(enHtml));
  if (outline) {
    problems.push(
      `site/index.html and site/en/index.html outline drifted (${outline}). Change both pages together: same section ids and the same list shape.`,
    );
  }
  const hrefs = firstDiff(siteHrefs(jaHtml, false), siteHrefs(enHtml, true));
  if (hrefs) {
    problems.push(
      `site/index.html and site/en/index.html links drifted (${hrefs}). Change both pages together. The English page's ../ prefix, the language switch, and README.en.md are already folded out.`,
    );
  }
  return problems;
}

type Heading = { level: number };

/** Headings outside fenced code, in order. */
function headings(markdown: string): Heading[] {
  let fence = false;
  const out: Heading[] = [];
  for (const line of markdown.split("\n")) {
    if (/^```/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const m = /^(#{1,6}) /.exec(line);
    if (m) out.push({ level: m[1].length });
  }
  return out;
}

/** The player-facing prefix: Japanese continues into steps, English into "How to use it". */
function sharedPrefix(markdown: string, splitAt: string): string {
  const at = markdown.indexOf(splitAt);
  if (at === -1) return "";
  return markdown.slice(0, at);
}

function sharedUrls(region: string): string[] {
  const found = new Set<string>();
  for (const m of region.matchAll(/https?:\/\/[^\s)<>`]+/g)) {
    const url = m[0].replace(/[.,)]+$/, "").replace("https://jungle-lap.funamoto.lol/en/", "https://jungle-lap.funamoto.lol/");
    found.add(url.endsWith("/en") ? url.slice(0, -3) : url);
  }
  return [...found].sort();
}

/** Problems keeping the shared README sections aligned. Empty when they match. */
export function readmePairProblems(ja: string, en: string): string[] {
  const jaRegion = sharedPrefix(ja, "\n## ステップ");
  const enRegion = sharedPrefix(en, "\n## How to use it");
  if (!jaRegion || !enRegion) {
    return ["README.md must keep 「## ステップ」 and README.en.md must keep 「## How to use it」 so the shared prefix can be compared."];
  }
  const problems: string[] = [];
  const jaLevels = headings(jaRegion).map((h) => h.level);
  const enLevels = headings(enRegion).map((h) => h.level);
  if (jaLevels.join(",") !== enLevels.join(",")) {
    problems.push(
      `README heading levels drifted before the steps. README.md has [${jaLevels.join(", ")}], README.en.md has [${enLevels.join(", ")}]. Add or remove the section in both files.`,
    );
  }
  const jaUrls = sharedUrls(jaRegion);
  const enUrls = sharedUrls(enRegion);
  const onlyJa = jaUrls.filter((u) => !enUrls.includes(u));
  const onlyEn = enUrls.filter((u) => !jaUrls.includes(u));
  if (onlyJa.length || onlyEn.length) {
    problems.push(
      `README links drifted in the shared sections (through install). Only in README.md: [${onlyJa.join(", ")}]. Only in README.en.md: [${onlyEn.join(", ")}]. Add the link to the other file.`,
    );
  }
  return problems;
}

test("the intro pages and the shared README sections match across languages", () => {
  const jaSite = read("site/index.html");
  const enSite = read("site/en/index.html");
  assert.ok(siteOutline(jaSite).includes("section#install"), "the outline scan finds the install section");
  assert.ok(siteHrefs(jaSite, false).includes("https://forms.gle/9aNm7yB9KHEi4wL18"), "the link scan finds the tester form");
  assert.deepEqual(sitePairProblems(jaSite, enSite), []);

  const ja = read("README.md");
  const en = read("README.en.md");
  assert.ok(sharedUrls(sharedPrefix(ja, "\n## ステップ")).includes("https://forms.gle/9aNm7yB9KHEi4wL18"));
  assert.deepEqual(readmePairProblems(ja, en), []);
});

test("one language still pointing at the old download URL fails, as #48 would have if only one side was updated", () => {
  const jaSite = read("site/index.html");
  const enSite = read("site/en/index.html").replaceAll("https://forms.gle/9aNm7yB9KHEi4wL18", OLD_DOWNLOAD);
  const site = sitePairProblems(jaSite, enSite);
  assert.ok(site.some((p) => p.includes(OLD_DOWNLOAD)), site.join("\n"));

  const ja = read("README.md");
  const en = read("README.en.md").replaceAll("https://forms.gle/9aNm7yB9KHEi4wL18", OLD_DOWNLOAD);
  const readme = readmePairProblems(ja, en);
  assert.ok(readme.some((p) => p.includes(OLD_DOWNLOAD)), readme.join("\n"));

  // #48 also split an install step into two list items. Renaming a section id is the same class of one-sided edit.
  const renamed = read("site/en/index.html").replace('id="privacy"', 'id="privacy-renamed"');
  const outline = sitePairProblems(jaSite, renamed);
  assert.ok(outline.some((p) => p.includes("privacy-renamed")), outline.join("\n"));
});
