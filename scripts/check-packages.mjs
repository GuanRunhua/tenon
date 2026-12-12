import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const TEMPORARY_DIRECTORY = mkdtempSync(join(tmpdir(), "tenon-packages-"));

// These manifests are repository-owned inputs; the consumer uses their exact installed tool versions.
function readManifest(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

// Run each tool with the disposable consumer as its working directory unless packing a library.
function run(command, arguments_, cwd = TEMPORARY_DIRECTORY) {
  execFileSync(command, arguments_, { cwd, stdio: "inherit" });
}

// Reuse only third-party packages from the frozen install; Tenon libraries are always unpacked artifacts.
function linkDependency(name, source) {
  const destination = join(TEMPORARY_DIRECTORY, "node_modules", name);
  mkdirSync(dirname(destination), { recursive: true });
  if (!existsSync(destination)) {
    symlinkSync(realpathSync(source), destination, "dir");
  }
}

try {
  for (const name of ["exceptions", "contracts", "email-templates"]) {
    const directory = join(ROOT, "packages", name);
    const manifest = readManifest(join(directory, "package.json"));
    run("pnpm", ["--silent", "pack", "--pack-destination", TEMPORARY_DIRECTORY], directory);
    const tarball = join(
      TEMPORARY_DIRECTORY,
      `${manifest.name.replace("@", "").replace("/", "-")}-${manifest.version}.tgz`,
    );
    const destination = join(TEMPORARY_DIRECTORY, "node_modules", manifest.name);
    mkdirSync(destination, { recursive: true });
    run("tar", ["-xf", tarball, "--strip-components=1", "-C", destination]);
    for (const [dependency, version] of Object.entries(manifest.dependencies)) {
      if (!version.startsWith("workspace:")) {
        linkDependency(dependency, join(directory, "node_modules", dependency));
      }
    }
  }

  const exceptions = join(ROOT, "packages/exceptions/node_modules");
  linkDependency("@types/node", join(exceptions, "@types/node"));
  writeFileSync(
    join(TEMPORARY_DIRECTORY, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
  );

  for (const name of ["exceptions", "contracts", "email-templates"]) {
    const directory = join(TEMPORARY_DIRECTORY, "node_modules/@tenon", name);
    const manifest = readManifest(join(directory, "package.json"));
    assert.equal(existsSync(join(directory, "src")), false, `${name} must work without its source`);
    for (const entry of Object.values(manifest.exports)) {
      for (const path of [entry.types, entry.default]) {
        assert.ok(path.startsWith("./dist/"));
        assert.ok(existsSync(join(directory, path)), `${name}: missing ${path}`);
      }
    }
    for (const file of readdirSync(join(directory, "dist"), {
      recursive: true,
      withFileTypes: true,
    })) {
      if (file.isFile()) {
        assert.doesNotMatch(
          readFileSync(join(file.parentPath, file.name), "utf8"),
          /["']#\//,
          `${name}: source alias leaked into ${file.name}`,
        );
      }
    }
  }

  copyFileSync(
    new URL("./fixtures/package-consumer.test.ts", import.meta.url),
    join(TEMPORARY_DIRECTORY, "package-consumer.test.ts"),
  );
  const { compilerOptions } = readManifest(join(ROOT, "tsconfig.base.json"));
  writeFileSync(
    join(TEMPORARY_DIRECTORY, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: { ...compilerOptions, types: ["node"] },
      include: ["package-consumer.test.ts"],
    }),
  );
  const compiler = join(exceptions, "typescript");
  const tsc = join(compiler, readManifest(join(compiler, "package.json")).bin.tsc);
  run(process.execPath, [tsc, "--noEmit"]);
  run(process.execPath, ["package-consumer.test.ts"]);
  // Also verify explicit undefined on optional search query keys under exactOptionalPropertyTypes.
  writeFileSync(
    join(TEMPORARY_DIRECTORY, "package-consumer-exact.test.ts"),
    [
      'import type { InferRouterContractInputs } from "@orpc/contract";',
      'import type { orpcContract } from "@tenon/contracts";',
      "type Inputs = InferRouterContractInputs<typeof orpcContract>;",
      'const offsetOk: Inputs["user"]["list"] = { after: undefined, page: 1 };',
      'const cursorOk: Inputs["email"]["listMessages"] = { pagination: "cursor", page: undefined, after: "opaque" };',
      "// @ts-expect-error offset list must reject a non-undefined cursor under exactOptionalPropertyTypes",
      'const offsetBad: Inputs["user"]["list"] = { after: "opaque" };',
      "// @ts-expect-error cursor list must reject a non-undefined page under exactOptionalPropertyTypes",
      'const cursorBad: Inputs["email"]["listMessages"] = { pagination: "cursor", page: 1 };',
      "void [offsetOk, cursorOk, offsetBad, cursorBad];",
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(TEMPORARY_DIRECTORY, "tsconfig-exact.json"),
    JSON.stringify({
      compilerOptions: { ...compilerOptions, exactOptionalPropertyTypes: true, types: ["node"] },
      include: ["package-consumer-exact.test.ts"],
    }),
  );
  run(process.execPath, [tsc, "--noEmit", "--project", "tsconfig-exact.json"]);
  const invalidFixture = readFileSync(
    new URL("./fixtures/package-consumer-invalid.test.ts", import.meta.url),
    "utf8",
  );
  writeFileSync(join(TEMPORARY_DIRECTORY, "package-consumer-invalid.test.ts"), invalidFixture);
  writeFileSync(
    join(TEMPORARY_DIRECTORY, "tsconfig-invalid.json"),
    JSON.stringify({
      compilerOptions: { ...compilerOptions, types: ["node"] },
      include: ["package-consumer-invalid.test.ts"],
    }),
  );
  let diagnostics = "";
  try {
    execFileSync(
      process.execPath,
      [
        join(compiler, readManifest(join(compiler, "package.json")).bin.tsc),
        "--noEmit",
        "-p",
        "tsconfig-invalid.json",
      ],
      { cwd: TEMPORARY_DIRECTORY, encoding: "utf8", stdio: "pipe" },
    );
  } catch (error) {
    assert.equal(error.status, 1);
    diagnostics = error.stdout;
  }
  const fixtureLines = invalidFixture.split("\n");
  const invalidRanges = fixtureLines.flatMap((line, index) =>
    line.endsWith("// invalid")
      ? [
          {
            start:
              fixtureLines
                .slice(0, index + 1)
                .findLastIndex((candidate) => candidate.startsWith("createSearchConfig(")) + 1,
            end: index + 1,
          },
        ]
      : [],
  );
  assert.equal(invalidRanges.length, 10);
  const diagnosticLines = [
    ...diagnostics.matchAll(/package-consumer-invalid\.test\.ts\((\d+),/g),
  ].map((match) => Number(match[1]));
  for (const range of invalidRanges) {
    assert.ok(
      diagnosticLines.some((line) => line >= range.start && line <= range.end),
      `Missing packed rejection at lines ${range.start}-${range.end}`,
    );
  }
  console.log("Packed package declarations and runtime consumers passed.");
} finally {
  // The disposable consumer contains only files and packages created by this check.
  rmSync(TEMPORARY_DIRECTORY, { recursive: true, force: true });
}
