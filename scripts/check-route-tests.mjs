import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FIXTURE_ROOT = mkdtempSync(join(tmpdir(), "tenon-route-tests-"));
const cases = [
  ["apps/admin/src/routes/_app/account/index.test.tsx", true],
  ["apps/admin/src/routes/_app/settings.spec.ts", true],
  ["apps/admin/src/routes/_guest/sign-in.test.jsx", true],
  ["apps/admin/src/routes/_app/-index.test.tsx", false],
  ["apps/admin/src/routes/_app/account/-components/panel/panel.test.tsx", false],
  ["apps/admin/src/routes/_app/-fixtures/deep/value.spec.ts", false],
  ["apps/admin/src/routes/_app/account/-draft.spec.js", false],
  ["apps/admin/src/routes/_app/account/index.tsx", false],
  ["apps/admin/src/lib/utils/value.test.ts", false],
];

try {
  // Exercise the exact root configuration without adding fixture routes to the live generator.
  copyFileSync(join(ROOT, "vite.config.ts"), join(FIXTURE_ROOT, "vite.config.ts"));
  copyFileSync(join(ROOT, "package.json"), join(FIXTURE_ROOT, "package.json"));
  symlinkSync(join(ROOT, "node_modules"), join(FIXTURE_ROOT, "node_modules"), "dir");
  symlinkSync(join(ROOT, "scripts"), join(FIXTURE_ROOT, "scripts"), "dir");
  for (const [filename] of cases) {
    const path = join(FIXTURE_ROOT, filename);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "export {};\n");
  }
  assert.equal(cases.length, 9);
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL("./bin/vp", import.meta.resolve("vite-plus/package.json"))),
      "lint",
      "--deny-warnings",
      "--format",
      "json",
      ...cases.map(([filename]) => filename),
    ],
    { cwd: FIXTURE_ROOT, encoding: "utf8", timeout: 15000 },
  );
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.number_of_files, cases.length);
  const expectedRejected = new Set(
    cases.filter(([, isRejected]) => isRejected).map(([filename]) => filename),
  );
  const actualRejected = new Set();
  for (const diagnostic of report.diagnostics) {
    assert.equal(
      diagnostic.code,
      "tenon-routes(test-location)",
      `${diagnostic.filename}: ${diagnostic.code}`,
    );
    actualRejected.add(diagnostic.filename);
  }
  assert.deepEqual(actualRejected, expectedRejected);
  console.log(`Route test locations passed (${cases.length} real lint CLI cases).`);
} finally {
  rmSync(FIXTURE_ROOT, { recursive: true, force: true });
}
