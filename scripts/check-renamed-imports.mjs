import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FIXTURE_ROOT = mkdtempSync(join(tmpdir(), "tenon-renamed-imports-"));
const cases = [
  [
    "apps/admin/src/lib/utils/plain-rename.util.ts",
    'import { readFile as read } from "node:fs/promises";\nexport const load = read;\n',
    true,
  ],
  [
    "apps/admin/src/lib/utils/property-key.util.ts",
    'import { readFile as read } from "node:fs/promises";\nexport const files = { readFile: read };\n',
    true,
  ],
  [
    "apps/admin/src/lib/utils/declared.util.ts",
    'import { readFile as readNodeFile } from "node:fs/promises";\nexport function readFile() {\n  return readNodeFile;\n}\n',
    false,
  ],
  [
    "apps/admin/src/lib/utils/imported-twice.util.ts",
    'import { join } from "node:path";\nimport { join as joinPosix } from "node:path/posix";\nexport const joins = [join, joinPosix];\n',
    false,
  ],
  [
    "apps/admin/src/lib/utils/global-type.util.ts",
    'import type { PointerEvent as ReactPointerEvent } from "react";\nexport type Events = [PointerEvent, ReactPointerEvent];\n',
    false,
  ],
  [
    "apps/admin/src/components/ui/generated.tsx",
    'import { readFile as read } from "node:fs/promises";\nexport const load = read;\n',
    false,
  ],
  [
    "apps/admin/src/lib/utils/exported-name.util.ts",
    'import { readFile } from "node:fs/promises";\nexport const load = readFile;\n',
    false,
  ],
];

try {
  // Exercise the exact root configuration on fixtures outside the workspace.
  copyFileSync(join(ROOT, "vite.config.ts"), join(FIXTURE_ROOT, "vite.config.ts"));
  copyFileSync(join(ROOT, "package.json"), join(FIXTURE_ROOT, "package.json"));
  symlinkSync(join(ROOT, "node_modules"), join(FIXTURE_ROOT, "node_modules"), "dir");
  symlinkSync(join(ROOT, "scripts"), join(FIXTURE_ROOT, "scripts"), "dir");
  for (const [filename, source] of cases) {
    const path = join(FIXTURE_ROOT, filename);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source);
  }
  assert.equal(cases.length, 7);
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
    cases.filter(([, , isRejected]) => isRejected).map(([filename]) => filename),
  );
  const actualRejected = new Set();
  for (const diagnostic of report.diagnostics) {
    assert.equal(
      diagnostic.code,
      "tenon-imports(no-renamed-import)",
      `${diagnostic.filename}: ${diagnostic.code}`,
    );
    actualRejected.add(diagnostic.filename);
  }
  assert.deepEqual(actualRejected, expectedRejected);
  console.log(`Renamed imports passed (${cases.length} real lint CLI cases).`);
} finally {
  rmSync(FIXTURE_ROOT, { recursive: true, force: true });
}
