import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const EXCLUDED_DIRECTORIES = new Set([
  "node_modules",
  "dist",
  "build",
  "coverage",
  "skills",
  "workspace-docs",
]);
const INLINE_TAIL = /^(?:\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^)\\])*\)))?\s*\)/;
const REFERENCE_TAIL =
  /^(?:[ \t]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^)\\])*\)))?[ \t]*$/;

// Retain character positions and newlines so diagnostics point at the authored link.
function mask(text) {
  return text.replace(/[^\n]/g, " ");
}

// Code examples and HTML comments do not contribute rendered Markdown links.
function maskCode(source) {
  let fence;
  const text = source
    .replace(/<!--[\s\S]*?(?:-->|$)/g, mask)
    .split("\n")
    .map((line) => {
      const marker = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
      if (fence) {
        if (
          marker &&
          marker[1][0] === fence[0] &&
          marker[1].length >= fence.length &&
          !marker[2].trim()
        ) {
          fence = undefined;
        }
        return mask(line);
      }
      if (marker && (marker[1][0] !== "\x60" || !marker[2].includes("\x60"))) {
        fence = marker[1];
        return mask(line);
      }
      return /^(?: {4}|\t)/.test(line) ? mask(line) : line;
    })
    .join("\n");
  return text.replace(/(?<![\\\x60])(\x60+)(?!\x60)[\s\S]*?(?<!\x60)\1(?!\x60)/g, mask);
}

// Bare paths may contain balanced or escaped parentheses; angle paths may contain spaces.
function readDestination(source, offset) {
  let index = offset;
  while (index < source.length && /\s/.test(source[index])) {
    index += 1;
  }
  if (source[index] === "<") {
    const angle = /^<((?:\\.|[^<>\\\n])*)>/.exec(source.slice(index));
    return angle ? { target: angle[1], end: index + angle[0].length } : undefined;
  }
  const start = index;
  let depth = 0;
  for (; index < source.length; index += 1) {
    const character = source[index];
    if (character === "\\") {
      index += 1;
    } else if (/\s/.test(character)) {
      break;
    } else if (character === "(") {
      depth += 1;
    } else if (character === ")") {
      if (depth === 0) {
        break;
      }
      depth -= 1;
    } else if (character === "<" || character === ">") {
      return undefined;
    }
  }
  return depth === 0 && index > start
    ? { target: source.slice(start, index), end: index }
    : undefined;
}

// References own their destination at the definition, avoiding duplicate usage diagnostics.
// shortcut: add parser support for indented nested-list links or multiline references when public docs adopt them.
function getLocalFileLinks(source) {
  const links = [];
  let text = maskCode(source);
  // Anchors and remote schemes have no repository file target.
  function addLocalLink(target, index) {
    if (target && !/^(?:[#?]|\/\/|[a-z][\w+.-]*:)/i.test(target)) {
      links.push({ line: text.slice(0, index).split("\n").length, target });
    }
  }
  text = text.replace(/^ {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*(.*)$/gm, (definition, rest, index) => {
    const destination = readDestination(rest, 0);
    if (!destination || !REFERENCE_TAIL.test(rest.slice(destination.end))) {
      return definition;
    }
    addLocalLink(destination.target, index);
    return mask(definition);
  });
  const inline = /\[[^\]\n]*\]\(/g;
  let consumed = 0;
  for (const match of text.matchAll(inline)) {
    if (match.index < consumed) {
      continue;
    }
    let escapes = 0;
    for (let index = match.index - 1; index >= 0 && text[index] === "\\"; index -= 1) {
      escapes += 1;
    }
    if (escapes % 2 !== 0) {
      continue;
    }
    const destination = readDestination(text, match.index + match[0].length);
    const tail = destination && INLINE_TAIL.exec(text.slice(destination.end));
    if (destination && tail) {
      addLocalLink(destination.target, match.index);
      consumed = destination.end + tail[0].length;
    }
  }
  return links.sort((left, right) => left.line - right.line);
}

// Strip URL metadata and Markdown escapes before checking the actual repository target.
function findMissingLinks(file, source) {
  return getLocalFileLinks(source)
    .filter(({ target }) => {
      const path = target.split(/[?#]/, 1)[0].replace(/\\([!-/:-@[-\x60{-~])/g, "$1");
      let decoded = path;
      try {
        decoded = decodeURIComponent(path);
      } catch {
        // A literal percent sign remains a possible filename.
      }
      return !existsSync(resolve(dirname(file), decoded));
    })
    .map((link) => ({ file, ...link }));
}

// Public Markdown is recursive; private/managed trees and machine-local guides stay out.
function listMarkdownFiles(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || EXCLUDED_DIRECTORIES.has(entry.name)) {
      continue;
    }
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listMarkdownFiles(path));
    } else if (entry.isFile() && entry.name.endsWith(".md") && !entry.name.endsWith(".local.md")) {
      files.push(path);
    }
  }
  return files.sort((left, right) => {
    if (left < right) {
      return -1;
    }
    if (left > right) {
      return 1;
    }
    return 0;
  });
}

// Exercise parsing and real file existence without touching repository documents.
function runSelfTests() {
  const positive = [
    "[Source](../source.ts?view=code#name)",
    "[Space](<Some File.md#intro>)",
    "[Nested](guide(draft).md)",
    '[Escaped](guide\\(draft\\).md "Title")',
    '[ref]: ../README.md#intro "Reference title"',
    '[Title](README.md "[Example](not-a-link.md)")',
  ].join("\n");
  assert.deepEqual(getLocalFileLinks(positive), [
    { line: 1, target: "../source.ts?view=code#name" },
    { line: 2, target: "Some File.md#intro" },
    { line: 3, target: "guide(draft).md" },
    { line: 4, target: "guide\\(draft\\).md" },
    { line: 5, target: "../README.md#intro" },
    { line: 6, target: "README.md" },
  ]);
  const negative = [
    "\x60\x60\x60md\n[Code](missing.md)\n\x60\x60\x60",
    "~~~md\n[Code](missing.md)\n~~~~",
    "    [Indented](missing.md)\n\t[Indented](missing.md)",
    "Use \x60[Code](missing.md)\x60 or \x60\x60a \x60 [Code](missing.md)\x60\x60.",
    "<!--\n\x60\x60\x60\n[Comment](missing.md)\n-->",
    "[Web](https://example.test) [Email](mailto:a@example.test) [Web](//example.test)",
    "[Same](#intro) [Same](?view=code) [Empty]()",
    "\\[Escaped](missing.md) [Not a link](README.md explanatory prose) [Unclosed](README.md",
    "[^note]: This is a footnote, not a reference destination.",
  ];
  assert.equal(negative.length, 9);
  for (const source of negative) {
    assert.deepEqual(getLocalFileLinks(source), [], source);
  }
  const directory = mkdtempSync(join(tmpdir(), "tenon-document-links-"));
  try {
    for (const name of ["docs", ".trellis", "node_modules", "dist", "workspace-docs"]) {
      mkdirSync(join(directory, name));
    }
    for (const name of [
      "README.md",
      "docs/Some File.md",
      "docs/guide(draft).md",
      ".trellis/README.md",
      "node_modules/README.md",
      "dist/README.md",
      "workspace-docs/README.md",
      "AGENTS.local.md",
    ]) {
      writeFileSync(
        join(directory, name),
        name.endsWith(".local.md") || name.includes("/README")
          ? "[Private](missing.md)"
          : "Fixture",
      );
    }
    const file = join(directory, "docs/check.md");
    writeFileSync(
      file,
      [
        "[Present](../README.md#intro)",
        "[Space](<Some%20File.md#intro>)",
        "[Nested](guide\\(draft\\).md)",
        "[Missing](missing.ts#member)",
      ].join("\n"),
    );
    assert.deepEqual(
      listMarkdownFiles(directory).map((path) => relative(directory, path)),
      ["README.md", "docs/Some File.md", "docs/check.md", "docs/guide(draft).md"],
    );
    assert.deepEqual(findMissingLinks(file, readFileSync(file, "utf8")), [
      { file, line: 4, target: "missing.ts#member" },
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const arguments_ = process.argv.slice(2);
assert.ok(
  arguments_.length === 0 || (arguments_.length === 1 && arguments_[0] === "--self-test"),
  "Usage: node scripts/check-document-links.mjs [--self-test]",
);
runSelfTests();
if (arguments_[0] === "--self-test") {
  console.log("Document link parser and missing-target self-tests passed.");
} else {
  const files = listMarkdownFiles(ROOT);
  const missing = files.flatMap((file) => findMissingLinks(file, readFileSync(file, "utf8")));
  for (const { file, line, target } of missing) {
    console.error(relative(ROOT, file) + ":" + line + ":" + target);
  }
  process.exitCode = missing.length ? 1 : 0;
  console.log(
    "Document file links checked (" +
      files.length +
      " public Markdown files; " +
      missing.length +
      " missing targets).",
  );
}
