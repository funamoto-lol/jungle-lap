// Run with `pnpm test` (Node's test runner strips the types).
// #49 moved README sections into docs/ and rewired the links by hand. A relative
// link or a same-repo blob anchor that points nowhere fails here.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..");

/** GitHub's heading slug: drop punctuation (including fullwidth), then spaces become hyphens. */
function githubSlug(text: string): string {
  const plain = text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, "$1");
  return plain
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

function headingSlugs(markdown: string): Set<string> {
  let fence = false;
  const counts = new Map<string, number>();
  const slugs = new Set<string>();
  for (const line of markdown.split("\n")) {
    if (/^```/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const heading = /^(#{1,6}) (.+?)\s*$/.exec(line);
    if (!heading) continue;
    const base = githubSlug(heading[2]);
    if (!base) continue;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    slugs.add(seen === 0 ? base : `${base}-${seen}`);
  }
  return slugs;
}

/** Markdown with fenced and inline code blanked, so a sample link in a command is not a link. */
function stripCode(markdown: string): string {
  const noFence = markdown.replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, " "));
  return noFence.replace(/`[^`\n]*`/g, (span) => " ".repeat(span.length));
}

function markdownLinks(markdown: string): { target: string; line: number }[] {
  const source = stripCode(markdown);
  const links: { target: string; line: number }[] = [];
  for (const m of source.matchAll(/!?\[(?:[^\]\\]|\\.)*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    links.push({ target: m[1], line: source.slice(0, m.index).split("\n").length });
  }
  return links;
}

function markdownFiles(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir, { encoding: "utf8" })) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...markdownFiles(path));
    else if (name.endsWith(".md")) files.push(path);
  }
  return files;
}

function fromRoot(path: string): string {
  return relative(root, path);
}

type Report = { problems: string[]; checked: string[] };

/**
 * Relative links in README.md, README.en.md, and docs/, plus anchors on
 * `github.com/funamoto-lol/jungle-lap/blob/main/...` in those files, the site,
 * and the release notes. `overrides` replaces a file's text (repo-relative path).
 */
export function linkReport(overrides: Record<string, string> = {}): Report {
  const problems: string[] = [];
  const checked: string[] = [];
  const read = (path: string) => overrides[fromRoot(path)] ?? readFileSync(path, "utf8");

  const docs = [join(root, "README.md"), join(root, "README.en.md"), ...markdownFiles(join(root, "docs"))];
  const blobs = [
    ...docs,
    join(root, "site/index.html"),
    join(root, "site/en/index.html"),
    ...markdownFiles(join(root, ".github/release-notes")),
  ];

  for (const file of docs) {
    for (const link of markdownLinks(read(file))) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(link.target)) continue;
      const hashAt = link.target.indexOf("#");
      const pathPart = hashAt === -1 ? link.target : link.target.slice(0, hashAt);
      const hash = hashAt === -1 ? "" : decodeURIComponent(link.target.slice(hashAt + 1));
      if (!pathPart && !hash) continue;
      const where = pathPart ? normalize(join(dirname(file), pathPart)) : file;
      const label = `${fromRoot(file)}:${link.line}`;
      checked.push(`${label} -> ${link.target}`);
      if (relative(root, where).startsWith("..")) {
        problems.push(`${label}: ${link.target} leaves the repository.`);
        continue;
      }
      if (!existsSync(where)) {
        problems.push(`${label}: ${pathPart} does not exist. Fix the relative link.`);
        continue;
      }
      if (!hash) continue;
      if (!where.endsWith(".md")) {
        problems.push(`${label}: #${hash} is on ${fromRoot(where)}, which has no headings.`);
        continue;
      }
      if (!headingSlugs(read(where)).has(hash)) {
        problems.push(
          `${label}: #${hash} matches no heading in ${fromRoot(where)}. Point it at a heading that exists (punctuation is dropped, spaces become hyphens).`,
        );
      }
    }
  }

  for (const file of blobs) {
    const text = read(file);
    for (const m of text.matchAll(/https:\/\/github\.com\/funamoto-lol\/jungle-lap\/blob\/main\/([^\s)#"']+)(?:#([^\s)#"']+))?/g)) {
      const pathPart = decodeURIComponent(m[1]);
      const hash = m[2] ? decodeURIComponent(m[2]) : "";
      const line = text.slice(0, m.index).split("\n").length;
      const label = `${fromRoot(file)}:${line}`;
      checked.push(`${label} -> ${pathPart}${hash ? "#" + hash : ""}`);
      const where = join(root, pathPart);
      if (!existsSync(where)) {
        problems.push(`${label}: blob path ${pathPart} does not exist.`);
        continue;
      }
      if (hash && !headingSlugs(read(where)).has(hash)) {
        problems.push(
          `${label}: #${hash} matches no heading in ${pathPart}. The release notes and the site link these anchors; rename the heading or update the link.`,
        );
      }
    }
  }

  return { problems, checked };
}

test("relative links and same-repo heading anchors resolve", () => {
  const { problems, checked } = linkReport();
  assert.ok(checked.some((c) => c.includes("docs/diagnostics.md")), checked.join("\n"));
  assert.ok(checked.some((c) => c.includes("docs/recording.md#録画のしくみ")), "recording anchors");
  assert.ok(checked.some((c) => c.includes("#install-windows")), "English install anchor");
  assert.ok(checked.some((c) => c.includes("README.md#入れ方windows")), "release-note install anchor");
  assert.ok(checked.some((c) => c.includes("README.md#code-signing-policy")), "site signing anchor");
  assert.deepEqual(problems, []);
});

test("the anchor #49 retargeted fails again when the heading is no longer in README", () => {
  // Before #49: [診断の記録の形（開発者向け）](#診断の記録の形開発者向け), heading in README.
  // The heading moved to docs/diagnostics.md and the link went with it.
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const broken = readme.replace("](docs/diagnostics.md)", "](#診断の記録の形開発者向け)");
  assert.notEqual(broken, readme);
  const { problems } = linkReport({ "README.md": broken });
  assert.ok(
    problems.some((p) => p.includes("#診断の記録の形開発者向け") && p.startsWith("README.md:")),
    problems.join("\n"),
  );
});
