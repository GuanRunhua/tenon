import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SOURCE = join(ROOT, "apps/admin/src");
// The token owner defines values; every other Admin source references them.
const TOKEN_FILE = join(SOURCE, "styles/foundation.css");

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

function listSourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return listSourceFiles(path);
    }
    const isSource = /\.(css|ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name);
    return isSource && path !== TOKEN_FILE && entry.name !== "route-tree.gen.ts" ? [path] : [];
  });
}

function runSelfTests() {
  const tokens = getPixelTokens(
    "@theme {\n  --spacing-touch: 44px;\n  --spacing-touch-fluid: max(var(--spacing-touch), 2.75rem);\n}\n" +
      "@theme inline {\n  --color-x: var(--x);\n}\n:root {\n  --sheet-enter-x: 40px;\n}",
  );
  assert.deepEqual([...tokens], [["44px", "--spacing-touch"]]);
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
    'const b = "pointer-coarse:min-h-touch"; // 44px',
    'const c = "https://example.test/44px";',
  ].join("\n");
  assert.deepEqual(
    findTokenLiterals(tsx, false, tokens).map(({ line }) => line),
    [1, 4],
  );
}

const arguments_ = process.argv.slice(2);
assert.ok(
  arguments_.length === 0 || (arguments_.length === 1 && arguments_[0] === "--self-test"),
  "Usage: node scripts/check-token-literals.mjs [--self-test]",
);
runSelfTests();
if (arguments_[0] === "--self-test") {
  console.log("Token literal parser and finder self-tests passed.");
} else {
  const tokens = getPixelTokens(readFileSync(TOKEN_FILE, "utf8"));
  const files = listSourceFiles(SOURCE);
  let count = 0;
  for (const file of files) {
    for (const { line, value, name } of findTokenLiterals(
      readFileSync(file, "utf8"),
      file.endsWith(".css"),
      tokens,
    )) {
      count += 1;
      console.error(
        `${relative(ROOT, file)}:${line}: ${value} is the ${name} token; use var(${name}) or its utility`,
      );
    }
  }
  process.exitCode = count ? 1 : 0;
  console.log(
    `Token literals checked (${files.length} Admin source files; ${tokens.size} pixel tokens; ${count} literals).`,
  );
}
