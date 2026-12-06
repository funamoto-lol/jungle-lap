// Run with `pnpm test` (Node's test runner strips the types).
// Mechanically checkable rules from DESIGN.md (「色」「文字」「文言の置き場」).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "..");

/** A `property: value` declaration of styles.css outside the `:root` token blocks, with its line. */
type Declaration = { line: number; property: string; value: string };

/** Declarations outside comments and `:root { ... }` blocks. Selectors such as `#id` or `a:hover` are not values. */
function declarationsOutsideRoot(css: string): Declaration[] {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  const masked = noComments.replace(/:root\s*\{[^}]*\}/g, (m) => m.replace(/[^\n]/g, " "));
  const declarations: Declaration[] = [];
  for (const m of masked.matchAll(/(?<=^|[;{])\s*([a-z-]+)\s*:\s*([^;{}]+)(?=;|\})/g)) {
    const line = masked.slice(0, m.index + m[0].indexOf(m[1])).split("\n").length;
    declarations.push({ line, property: m[1], value: m[2].trim().replace(/\s+/g, " ") });
  }
  return declarations;
}

// CSS named colors (CSS Color 4), so `color: white` cannot slip past the token rule.
const namedColors = new Set(
  (
    "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown " +
    "burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan " +
    "darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred " +
    "darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink " +
    "deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold " +
    "goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush " +
    "lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey " +
    "lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow " +
    "lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen " +
    "mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin " +
    "navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise " +
    "palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue " +
    "saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow " +
    "springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen"
  ).split(" "),
);

test("styles.css uses role tokens for colors outside :root (DESIGN.md「色」)", () => {
  const css = readFileSync(join(root, "src", "styles.css"), "utf8");
  const rawColors: string[] = [];
  // DESIGN.md explicitly exempts `#000` (video background) and `rgb(0 0 0 / 0.6)` (dialog backdrop).
  const allowed = new Set(["background: #000", "background: rgb(0 0 0 / 0.6)"]);
  const declarations = declarationsOutsideRoot(css);
  assert.ok(
    declarations.some((d) => d.property === "background" && d.value === "#000"),
    "the scan reads declaration values",
  );
  for (const { line, property, value } of declarations) {
    const declaration = `${property}: ${value}`;
    if (allowed.has(declaration)) continue;
    // Token names inside var() and quoted text are not colors.
    const bare = value.replace(/var\([^)]*\)/g, " ").replace(/"[^"]*"|'[^']*'/g, " ");
    const literal = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/.test(bare);
    const named = (bare.toLowerCase().match(/[a-z]+/g) ?? []).some((word) => namedColors.has(word));
    if (literal || named) rawColors.push(`src/styles.css:${line}: ${declaration};`);
  }
  assert.deepEqual(
    rawColors,
    [],
    "replace raw color literals with a role token from :root in src/styles.css (DESIGN.md「色」)",
  );
});

test("styles.css uses only the six --text-* steps for font sizes outside :root (DESIGN.md「文字」)", () => {
  const css = readFileSync(join(root, "src", "styles.css"), "utf8");
  const step = /var\(--text-(?:xs|sm|md|lg|xl|2xl)\)/;
  const badSizes: string[] = [];
  for (const { line, property, value } of declarationsOutsideRoot(css)) {
    if (value === "inherit") continue;
    if (property === "font-size" && new RegExp(`^${step.source}$`).test(value)) continue;
    // The `font` shorthand also sets the size: it must name a step and no length of its own.
    if (property === "font" && step.test(value) && !/\d(?:px|r?em|%|pt|vw|vh)\b/.test(value)) continue;
    if (property === "font-size" || property === "font") badSizes.push(`src/styles.css:${line}: ${property}: ${value};`);
  }
  assert.deepEqual(
    badSizes,
    [],
    "use one of the six var(--text-*) tokens (xs..2xl) or inherit for font-size and font (DESIGN.md「文字」)",
  );
});

test("measured numbers use decimal(), not toFixed() (DESIGN.md「文言の置き場」)", () => {
  const srcDir = join(root, "src");
  const files = readdirSync(srcDir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
  // Game clocks (m:ss.s) and video clocks keep `.` in every locale. Such a line carries the marker
  // comment `// toFixed: <which clock>`; every other toFixed fails, wherever it is.
  const bad: string[] = [];
  for (const file of files) {
    const source = readFileSync(join(srcDir, file), "utf8");
    for (const [i, line] of source.split("\n").entries()) {
      const code = line.replace(/\/\/.*$/, "");
      if (!/\.toFixed\s*\(/.test(code)) continue;
      if (/\/\/ toFixed: \S/.test(line)) continue;
      bad.push(`src/${file}:${i + 1}: ${line.trim()}`);
    }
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
