import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
// Workspaces cannot share code except through a package's public exports, so a name repeated in
// two workspaces may be two contracts; each workspace is checked on its own.
const SOURCE = /^((?:apps|packages)\/[^/]+)\/src\/.+\.tsx?$/;
const EXCLUDED = [
  /\.test\.tsx?$/,
  /\.gen\.ts$/,
  // The shadcn CLI owns these files.
  /^apps\/admin\/src\/components\/ui\//,
];
// Components share names across routes on purpose, so only camelCase helpers and hooks count.
const HELPER =
  /^(?:export )?(?:(?:async )?function\*? ([a-z][\w$]*)|const ([a-z][\w$]*) = (?:async )?(?:\(|function\b|[a-z_$][\w$]* =>))/gm;
export function findDuplicateHelpers(files) {
  const owners = new Map();
  for (const [file, source] of files) {
    if (!SOURCE.test(file) || EXCLUDED.some((rule) => rule.test(file))) {
      continue;
    }
    for (const match of source.matchAll(HELPER)) {
      const name = `${SOURCE.exec(file)[1]}:${match[1] ?? match[2]}`;
      const line = source.slice(0, match.index).split("\n").length;
      const sites = owners.get(name) ?? new Map();
      if (!sites.has(file)) {
        sites.set(file, line);
      }
      owners.set(name, sites);
    }
  }
  return [...owners]
    .filter(([, sites]) => sites.size > 1)
    .map(([key, sites]) => ({
      name: key.slice(key.indexOf(":") + 1),
      sites: [...sites].map(([file, line]) => ({ file, line })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function runSelfTests() {
  const files = new Map([
    [
      "apps/admin/src/a.ts",
      "function isRecord(v: unknown) {}\nexport const toKey = (v: string) => v;\n",
    ],
    ["apps/admin/src/b.tsx", "export function isRecord(v: unknown) {}\nfunction Panel() {}\n"],
    ["apps/api/src/c.ts", "const toKey = async (v: string) => v;\nconst limit = 3;\n"],
    [
      "apps/admin/src/d.ts",
      "function only(a: string): string;\nfunction only(a: unknown) {}\nfunction Panel() {}\n",
    ],
    ["apps/admin/src/d.test.ts", "function only() {}\n"],
    ["apps/admin/src/components/ui/x.tsx", "function isRecord() {}\n"],
    ["apps/admin/src/e.ts", "function createTraceparent() {}\nconst limit = 4;\n"],
    ["apps/api/src/f.ts", "export function createTraceparent(id: string) {}\n"],
  ]);
  assert.deepEqual(findDuplicateHelpers(files), [
    {
      name: "isRecord",
      sites: [
        { file: "apps/admin/src/a.ts", line: 1 },
        { file: "apps/admin/src/b.tsx", line: 1 },
      ],
    },
  ]);
}

const arguments_ = process.argv.slice(2);
assert.ok(
  arguments_.length === 0 || (arguments_.length === 1 && arguments_[0] === "--self-test"),
  "Usage: node scripts/check-duplicate-helpers.mjs [--self-test]",
);
runSelfTests();
if (arguments_[0] === "--self-test") {
  console.log("Duplicate helper self-tests passed.");
} else {
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" })
    .split("\0")
    .filter((file) => SOURCE.test(file));
  const files = new Map(tracked.map((file) => [file, readFileSync(`${ROOT}${file}`, "utf8")]));
  const duplicates = findDuplicateHelpers(files);
  for (const { name, sites } of duplicates) {
    const [first, ...others] = sites;
    console.error(
      `${first.file}:${first.line}: ${name} is also defined in ${others.map(({ file, line }) => `${file}:${line}`).join(", ")}. ` +
        "Keep one definition in a `utils/` file every caller can import, and import it; a fix in one copy does not reach the others.",
    );
  }
  process.exitCode = duplicates.length ? 1 : 0;
  console.log(
    `Duplicate helpers checked (${files.size} source files; ${duplicates.length} duplicated names).`,
  );
}
