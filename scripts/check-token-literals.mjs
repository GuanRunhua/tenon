import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SOURCE = join(ROOT, "apps/admin/src");
// The token owners define values; every other Admin source references them. The typed source
// feeds the generated stylesheet, whose `@theme` blocks hold its pixel tokens.
const TOKEN_FILES = [
  join(SOURCE, "lib/theme/theme.constants.ts"),
  join(SOURCE, "lib/theme/styles/theme.gen.css"),
];

const GENERATED_STYLESHEETS = [
  "lib/theme/styles/theme.gen.css",
  "lib/theme/styles/theme-defaults.gen.css",
];
// One parenthesised argument list, allowing two levels of nested calls such as `var()` fallbacks.
const ARGUMENTS = String.raw`\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)`;
const STATUS_VARIABLE = /var\(--tn-(?:brand|info|success|warning|error|neutral|tone)-/;
// Rule 1 reads derived mode values (`var(--x)` or Tailwind's `(--x)`); writing their keys is
// allowed. Rule 2 finds raw colours; `&#123;` and `#main-content` are not colours. Rule 3 finds
// status colours built from opacity: a utility's `/` modifier, or `color-mix()` over a role or tone.
const RULES = [
  { rule: 1, pattern: /(?<=\(\s*)--tn-[a-z0-9-]+-(?:light|dark)(?![\w-])/g },
  {
    rule: 2,
    pattern: new RegExp(
      String.raw`(?<![A-Za-z0-9-])(?:oklch|rgba?|hsla?)${ARGUMENTS}|(?<![&0-9A-Za-z])#(?:[\da-fA-F]{8}|[\da-fA-F]{6}|[\da-fA-F]{3,4})(?![0-9A-Za-z-])`,
      "g",
    ),
  },
  {
    rule: 3,
    pattern:
      /(?<![\w-])(?:bg|text|border|ring|outline|fill|stroke|from|via|to|decoration|shadow)-(?:tn-(?:brand|info|success|warning|error|neutral|tone)-[a-z-]+|destructive|success|warning|info)\/(?:\d+(?:\.\d+)?|\[[^\]]*\]|\([^)]*\))/g,
  },
  { rule: 3, pattern: new RegExp(String.raw`color-mix${ARGUMENTS}`, "g"), reads: STATUS_VARIABLE },
];
const RULE_HINTS = {
  1: "reads a derived mode value; read the public token without -light/-dark",
  2: "is a raw colour; use a token, or add an ALLOW_LIST entry with its reason",
  3: "builds a status colour from opacity; use the role's surface, border or selected slot, or add an ALLOW_LIST entry with its reason",
};
const INVALID_RING = "Invalid-state ring copying the shadcn inputs' aria-invalid ring (D-820).";
const THUMBNAIL = "Settings thumbnail: a translucent brand sketch, not a status colour (D-820).";
// Audited exceptions: `file` is relative to apps/admin/src and `match` is the exact text found;
// `*` allows every match of that rule in a file whose colours all form one drawing or palette. An
// entry that matches nothing fails the check, so the list stays exact.
const ALLOW_LIST = [
  [
    2,
    "styles/theme-toggle.css",
    ["*"],
    "The theme toggle drawing: track, border, moon, craters, stars, clouds and their shading.",
  ],
  [
    2,
    "components/tenon/tenon-json-viewer/styles/tenon-json-viewer.css",
    ["*"],
    "The JSON viewer's syntax palette, contrast-checked in the file, and its alpha fade mask.",
  ],
  [
    2,
    "components/tenon/tenon-match-highlight/styles/tenon-match-highlight.css",
    ["*"],
    "The conventional search-match yellow and its ink text, contrast-checked in the file.",
  ],
  [
    2,
    "lib/constants/appearance.constants.ts",
    ["#7d40c8", "#ce2854", "#c85d00", "#108846", "#008287"],
    "Brand swatches: seed values a user picks; the solver derives the tokens from them.",
  ],
  [
    2,
    "styles/forms.css",
    ["oklch(0.86 0 0)", "oklch(1 0 0 / 22%)"],
    "The form switches' neutral off track, light and dark, owned by this recipe.",
  ],
  [
    2,
    "components/form/segment/components/segment-item/segment-item.tsx",
    ["oklch(0_0_0/0.12)"],
    "The segment indicator's own drop shadow; a one-owner value stays literal (Q25).",
  ],
  [
    2,
    "components/tenon/tenon-table/components/data-table/utils/column-presentation.util.ts",
    ["rgb(0_0_0/0.18)"],
    "The pinned-column edge shadow; a one-owner value stays literal (Q25).",
  ],
  [
    2,
    "routes/_app/account/-components/two-factor-setup-dialog/two-factor-setup-dialog.tsx",
    ["#ffffff", "#000000"],
    "QR code: scanners need black on white in every theme.",
  ],
  [
    2,
    "components/appearance/watermark/utils/watermark-tile.util.ts",
    ["#ffffff"],
    "Watermark tile text; the overlay's difference blend adapts it to each backdrop.",
  ],
  [
    2,
    "lib/utils/tenon-config-dom.util.ts",
    ['oklch(${value.join(" ")})'],
    "The token writer formats solver material values for the private tier.",
  ],
  [
    3,
    "components/tenon/tenon-tree-select/tenon-tree-select.tsx",
    [
      "ring-tn-error-solid/20",
      "ring-tn-error-solid/40",
      "ring-tn-error-solid/50",
      "border-tn-error-solid/50",
    ],
    INVALID_RING,
  ],
  [
    3,
    "components/tenon/tenon-table/components/reference-picker/reference-picker.tsx",
    [
      "ring-tn-error-solid/20",
      "ring-tn-error-solid/40",
      "ring-tn-error-solid/50",
      "border-tn-error-solid/50",
    ],
    INVALID_RING,
  ],
  [
    3,
    "components/tenon/tenon-tree-select/styles/tenon-tree-select.css",
    [
      "color-mix(in oklab, var(--tn-error-solid) 20%, transparent)",
      "color-mix(in oklab, var(--tn-error-solid) 50%, transparent)",
    ],
    INVALID_RING,
  ],
  [
    3,
    "components/tenon/tenon-slider/styles/tenon-slider.css",
    ["color-mix(in srgb, var(--tn-error-solid) 50%, transparent)"],
    INVALID_RING,
  ],
  [
    3,
    "components/tenon/tenon-form/components/tenon-form-date-picker/styles/tenon-form-date-picker.css",
    ["color-mix(in oklab, var(--tn-error-solid) 50%, transparent)"],
    INVALID_RING,
  ],
  [
    3,
    "components/tenon/tenon-form/components/tenon-form-select/styles/tenon-form-select.css",
    ["color-mix(in oklab, var(--tn-error-solid) 50%, transparent)"],
    INVALID_RING,
  ],
  [
    3,
    "components/tenon/tenon-form/components/tenon-form-tag-input/styles/tenon-form-tag-input.css",
    [
      "color-mix(in oklch, var(--tn-error-solid) 20%, transparent)",
      "color-mix(in oklch, var(--tn-error-solid) 50%, transparent)",
    ],
    INVALID_RING,
  ],
  [
    3,
    "components/appearance/settings-sheet/constants/settings-sheet.constants.ts",
    ["bg-tn-brand-solid/55", "bg-tn-brand-solid/28"],
    THUMBNAIL,
  ],
  [
    3,
    "components/appearance/settings-sheet/components/page-entry-picker/page-entry-picker.tsx",
    ["bg-tn-brand-solid/30"],
    THUMBNAIL,
  ],
  [
    3,
    "components/appearance/settings-sheet/components/page-entry-picker/components/page-entry-preview/page-entry-preview.tsx",
    ["bg-tn-brand-solid/25"],
    THUMBNAIL,
  ],
  [
    3,
    "styles/theme-toggle.css",
    [
      "color-mix(in srgb, var(--tn-brand-solid) 26%, white)",
      "color-mix(in srgb, var(--tn-brand-solid) 24%, white)",
    ],
    "The theme toggle drawing tints its light track and back cloud with the brand (D-820).",
  ],
].flatMap(([rule, file, matches, reason]) =>
  matches.map((match) => ({ rule, file, match, reason })),
);

// Pixel tokens are `@theme` properties whose whole value is one pixel length.
function getPixelTokens(css) {
  const tokens = new Map();
  for (const block of css.matchAll(/@theme(?:\s+\w+)*\s*\{([^}]*)\}/g)) {
    for (const [, name, value] of block[1].matchAll(/(--[\w-]+)\s*:\s*(\d+(?:\.\d+)?px)\s*;/g)) {
      tokens.set(value, name);
    }
  }
  return tokens;
}

// Blank comments while keeping newlines, so reported lines match the source.
function stripComments(source, isCss) {
  const blank = (text) => text.replace(/[^\n]/g, " ");
  const withoutBlocks = source.replace(/\/\*[\s\S]*?\*\//g, blank);
  return isCss ? withoutBlocks : withoutBlocks.replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

function findTokenLiterals(source, isCss, tokens) {
  // A whole length: `44px` matches, `144px` and `4.44px` do not.
  const patterns = [...tokens].map(([value, name]) => ({
    value,
    name,
    pattern: new RegExp(`(?<![\\w.])${value.replace(".", "\\.")}(?!\\w)`),
  }));
  const found = [];
  const lines = stripComments(source, isCss).split("\n");
  for (const [index, line] of lines.entries()) {
    for (const { value, name, pattern } of patterns) {
      if (pattern.test(line)) {
        found.push({ line: index + 1, value, name });
      }
    }
  }
  return found;
}

// `file` is relative to apps/admin/src. The generated stylesheets may read mode values; the token
// owners in lib/theme/ may hold colours and mix them; shadcn primitives keep their opacity rings.
function findRuleHits(source, isCss, file) {
  const applies = {
    1: !GENERATED_STYLESHEETS.includes(file),
    2: !file.startsWith("lib/theme/"),
    3: !file.startsWith("lib/theme/") && !file.startsWith("components/ui/"),
  };
  const text = stripComments(source, isCss);
  return RULES.filter(({ rule }) => applies[rule]).flatMap(({ rule, pattern, reads }) =>
    [...text.matchAll(pattern)]
      .filter(([match]) => !reads || reads.test(match))
      .map(({ 0: match, index }) => ({
        rule,
        file,
        line: text.slice(0, index).split("\n").length,
        match: match.replace(/\s+/g, " "),
      })),
  );
}

function checkAllowList(hits, allowList) {
  const used = new Set();
  const violations = hits.filter((hit) => {
    const entry = allowList.find(
      ({ rule, file, match }) =>
        rule === hit.rule && file === hit.file && (match === "*" || match === hit.match),
    );
    used.add(entry);
    return !entry;
  });
  return { violations, unused: allowList.filter((entry) => !used.has(entry)) };
}

// Lists the Admin sources to scan: CSS, TS and TSX files outside tests, the token owners and the
// generated route tree.
function listSourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return listSourceFiles(path);
    }
    const isSource = /\.(css|ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name);
    return isSource && !TOKEN_FILES.includes(path) && entry.name !== "route-tree.gen.ts"
      ? [path]
      : [];
  });
}

// Checks token extraction from `@theme` blocks, including an alias that is not a pixel value, and
// the literal finder on CSS and TSX samples.
function runSelfTests() {
  const tokens = getPixelTokens(
    "@theme static {\n  --spacing-tn-touch: 44px;\n  --spacing-tn-touch-fluid: max(var(--spacing-tn-touch), 2.75rem);\n" +
      "  --spacing-tn-target: var(--spacing-tn-touch);\n}\n" +
      "@theme inline {\n  --color-x: var(--x);\n}\n:root {\n  --sheet-enter-x: 40px;\n}",
  );
  assert.deepEqual([...tokens], [["44px", "--spacing-tn-touch"]]);
  const css = [
    "a { min-height: 44px; }",
    "b { inset: calc((100% - max(44px, 2.75rem)) / 2); }",
    "/* a 44px comment */",
    "c { width: 144px; height: 4.44px; margin: -44px; }",
  ].join("\n");
  assert.deepEqual(
    findTokenLiterals(css, true, tokens).map(({ line }) => line),
    [1, 2, 4],
  );
  const tsx = [
    'const a = "pointer-coarse:min-h-[44px]";',
    "// keeps 44px on touch screens",
    'const b = "pointer-coarse:min-h-tn-touch"; // 44px',
    'const c = "https://example.test/44px";',
  ].join("\n");
  assert.deepEqual(
    findTokenLiterals(tsx, false, tokens).map(({ line }) => line),
    [1, 4],
  );
  const ruleTsx = [
    'const a = "bg-tn-warning-surface/10 text-tn-tone-fg/50 bg-tn-canvas/50 ring-destructive/[0.2]";',
    'const b = "shadow-[0_1px_oklch(0_0_0/0.1)] text-[#a1b2c3] fill-[#fff]";',
    'const c = "rgb(0 0 0) hsl(0 0% 0%) oklch(${value.join(" ")})";',
    'const d = "&#123; #main-content #value-text #add-item";',
    "// rgb(0 0 0) #fff and bg-tn-error-solid/10 in a comment",
    'css["--tn-brand-solid-light"] = x; const e = "var(--tn-brand-solid-light) bg-(--tn-panel-dark)";',
  ].join("\n");
  const hits = findRuleHits(ruleTsx, false, "components/x/x.tsx");
  assert.deepEqual(
    hits.map(({ rule, line, match }) => [rule, line, match]),
    [
      [1, 6, "--tn-brand-solid-light"],
      [1, 6, "--tn-panel-dark"],
      [2, 2, "oklch(0_0_0/0.1)"],
      [2, 2, "#a1b2c3"],
      [2, 2, "#fff"],
      [2, 3, "rgb(0 0 0)"],
      [2, 3, "hsl(0 0% 0%)"],
      [2, 3, 'oklch(${value.join(" ")})'],
      [3, 1, "bg-tn-warning-surface/10"],
      [3, 1, "text-tn-tone-fg/50"],
      [3, 1, "ring-destructive/[0.2]"],
    ],
  );
  const ruleCss = [
    "a { box-shadow: 0 0 0 3px color-mix(in oklab, var(--tn-error-solid) 20%, transparent); }",
    "b { background: color-mix(in srgb, var(--tn-canvas) 50%, transparent); }",
    "c { color: var(--tn-brand-solid-light); }",
  ].join("\n");
  assert.deepEqual(
    findRuleHits(ruleCss, true, "styles/x.css").map(({ rule, match }) => [rule, match]),
    [
      [1, "--tn-brand-solid-light"],
      [3, "color-mix(in oklab, var(--tn-error-solid) 20%, transparent)"],
    ],
  );
  // Generated stylesheets read mode values, token owners hold colours, primitives keep opacity.
  assert.deepEqual(findRuleHits(ruleCss, true, "lib/theme/styles/theme.gen.css"), []);
  assert.deepEqual(
    findRuleHits(ruleTsx, false, "components/ui/x.tsx").map(({ rule }) => rule),
    [1, 1, 2, 2, 2, 2, 2, 2],
  );
  const allowed = { rule: 3, file: "components/x/x.tsx", match: "bg-tn-warning-surface/10" };
  const wholeFile = { rule: 2, file: "components/x/x.tsx", match: "*" };
  const unused = { rule: 2, file: "components/y/y.tsx", match: "#ffffff" };
  const result = checkAllowList(hits, [allowed, wholeFile, unused]);
  assert.deepEqual(
    result.violations.map(({ rule, match }) => [rule, match]),
    [
      [1, "--tn-brand-solid-light"],
      [1, "--tn-panel-dark"],
      [3, "text-tn-tone-fg/50"],
      [3, "ring-destructive/[0.2]"],
    ],
  );
  assert.deepEqual(result.unused, [unused]);
}

const arguments_ = process.argv.slice(2);
assert.ok(
  arguments_.length === 0 || (arguments_.length === 1 && arguments_[0] === "--self-test"),
  "Usage: node scripts/check-token-literals.mjs [--self-test]",
);
runSelfTests();
if (arguments_[0] === "--self-test") {
  console.log("Token literal and token rule self-tests passed.");
} else {
  const tokens = getPixelTokens(TOKEN_FILES.map((file) => readFileSync(file, "utf8")).join("\n"));
  const files = listSourceFiles(SOURCE);
  let count = 0;
  const hits = [];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const isCss = file.endsWith(".css");
    for (const { line, value, name } of findTokenLiterals(source, isCss, tokens)) {
      count += 1;
      console.error(
        `${relative(ROOT, file)}:${line}: ${value} is the ${name} token; use var(${name}) or its utility`,
      );
    }
    hits.push(...findRuleHits(source, isCss, relative(SOURCE, file)));
  }
  const { violations, unused } = checkAllowList(hits, ALLOW_LIST);
  for (const { rule, file, line, match } of violations) {
    console.error(
      `${relative(ROOT, join(SOURCE, file))}:${line}: rule ${rule}: ${match} ${RULE_HINTS[rule]}`,
    );
  }
  for (const { rule, file, match } of unused) {
    console.error(
      `scripts/check-token-literals.mjs: rule ${rule} allow-list entry for ${file} matches nothing: ${match}`,
    );
  }
  const ruleCounts = [1, 2, 3]
    .map((rule) => `rule ${rule}: ${violations.filter((hit) => hit.rule === rule).length}`)
    .join(", ");
  process.exitCode = count || violations.length || unused.length ? 1 : 0;
  console.log(
    `Token literals checked (${files.length} Admin source files; ${tokens.size} pixel tokens; ${count} literals; ` +
      `${ruleCounts} violations, ${hits.length - violations.length} allow-listed; ${unused.length} unused allow-list entries).`,
  );
}
