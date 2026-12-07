import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SOURCE = /^(?:apps|packages)\/[^/]+\/src\/.+\.tsx?$/;
const TEST = /\.test\.[cm]?[jt]sx?$|(?:^|\/)(?:test|fixtures)\//;
// Files whose exports a tool or framework reads without importing them by name.
const OWNED_ELSEWHERE = [
  // The package entry is the public API of its package.
  /^packages\/[^/]+\/src\/index\.ts$/,
  // TanStack Router reads each route file's `Route`; `-` directories hold route-private code.
  /^apps\/admin\/src\/routes\/(?:(?!\/-)[^])*\.tsx?$/,
  // The shadcn CLI owns these files and their export lists.
  /^apps\/admin\/src\/components\/ui\//,
  // Drizzle Kit loads every table from its schema glob in apps/api/drizzle.config.ts.
  /^apps\/api\/src\/infra\/db\/schema\/[^/]+\.table\.ts$/,
  /\.gen\.ts$/,
];
const USER = /\.(?:[cm]?[jt]sx?|json|jsonc|ya?ml)$/;
const DECLARATION =
  /^export (?:declare )?(?:async )?(?:abstract )?(?:function\*?|const|let|var|class|type|interface|enum) ([A-Za-z_$][\w$]*)/gm;

function countWords(source) {
  const counts = new Map();
  for (const [word] of source.matchAll(/[A-Za-z_$][\w$]*/g)) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return counts;
}

// An export is dead when no other file names it, and test-only when only tests name it. A name
// used again inside its own file is still needed there, so only a lone declaration is reported.
// Matching words rather than imports errs towards "used": a comment or string naming an export
// keeps it.
export function findDeadExports(files) {
  const words = new Map([...files].map(([file, source]) => [file, countWords(source)]));
  const findings = [];
  for (const [file, source] of files) {
    if (!SOURCE.test(file) || TEST.test(file) || OWNED_ELSEWHERE.some((rule) => rule.test(file))) {
      continue;
    }
    const declarations = [...source.matchAll(DECLARATION)];
    const reported = new Set();
    for (const match of declarations) {
      const name = match[1];
      // Overload signatures repeat the declaration; any other mention is a use.
      const declared = declarations.filter((other) => other[1] === name).length;
      if (reported.has(name) || words.get(file).get(name) !== declared) {
        continue;
      }
      reported.add(name);
      const users = [...words].filter(([other, counts]) => other !== file && counts.has(name));
      if (users.some(([other]) => !TEST.test(other))) {
        continue;
      }
      findings.push({
        file,
        line: source.slice(0, match.index).split("\n").length,
        name,
        users: users.map(([other]) => other),
      });
    }
  }
  return findings;
}

function runSelfTests() {
  const files = new Map([
    [
      "apps/admin/src/lib/utils/a.util.ts",
      "export function used() {}\nexport function dead() {}\n",
    ],
    [
      "apps/admin/src/lib/utils/b.util.ts",
      "export const testOnly = 1;\nexport type Kept = string;\nconst local: Kept = 'x';\nexport function $sign() {}\n" +
        "export function overloaded(a: string): string;\nexport function overloaded(a: number): number;\nexport function overloaded(a: unknown) {\n  return a;\n}\n",
    ],
    ["apps/admin/src/lib/utils/b.util.test.ts", "import { testOnly } from './b.util.ts';\n"],
    ["apps/admin/test/harness.tsx", "$sign();\n"],
    ["apps/admin/src/main.tsx", "import { used } from './lib/utils/a.util.ts';\nused();\n"],
    ["apps/admin/src/routes/users/index.tsx", "export const Route = 1;\n"],
    ["apps/admin/src/routes/users/-utils/c.util.ts", "export const routeHelper = 1;\n"],
    ["apps/api/src/infra/db/schema/user.table.ts", "export const user = 1;\n"],
    ["packages/contracts/src/index.ts", "export const publicApi = 1;\n"],
  ]);
  assert.deepEqual(
    findDeadExports(files).map(({ file, line, name, users }) => [file, line, name, users.length]),
    [
      ["apps/admin/src/lib/utils/a.util.ts", 2, "dead", 0],
      ["apps/admin/src/lib/utils/b.util.ts", 1, "testOnly", 1],
      ["apps/admin/src/lib/utils/b.util.ts", 4, "$sign", 1],
      ["apps/admin/src/lib/utils/b.util.ts", 5, "overloaded", 0],
      ["apps/admin/src/routes/users/-utils/c.util.ts", 1, "routeHelper", 0],
    ],
  );
}

const arguments_ = process.argv.slice(2);
assert.ok(
  arguments_.length === 0 || (arguments_.length === 1 && arguments_[0] === "--self-test"),
  "Usage: node scripts/check-dead-exports.mjs [--self-test]",
);
runSelfTests();
if (arguments_[0] === "--self-test") {
  console.log("Dead export self-tests passed.");
} else {
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter((file) => USER.test(file) && !file.startsWith("pnpm-lock"));
  const files = new Map(tracked.map((file) => [file, readFileSync(`${ROOT}${file}`, "utf8")]));
  const findings = findDeadExports(files);
  for (const { file, line, name, users } of findings) {
    console.error(
      users.length === 0
        ? `${file}:${line}: ${name} is exported but nothing uses it; delete it.`
        : `${file}:${line}: ${name} is used only by tests (${users.join(", ")}); delete it with its tests, or test the production code that should call it (docs/coding-standards/testing.md#behavior-and-regressions).`,
    );
  }
  process.exitCode = findings.length ? 1 : 0;
  console.log(
    `Dead exports checked (${[...files.keys()].filter((file) => SOURCE.test(file)).length} source files; ${findings.length} dead or test-only exports).`,
  );
}
