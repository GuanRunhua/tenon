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
  for (const name of ["exceptions", "contracts"]) {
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

  for (const name of ["exceptions", "contracts"]) {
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
  run(process.execPath, [
    join(compiler, readManifest(join(compiler, "package.json")).bin.tsc),
    "--noEmit",
  ]);
  run(process.execPath, ["package-consumer.test.ts"]);
  console.log("Packed package declarations and runtime consumers passed.");
} finally {
  // The disposable consumer contains only files and packages created by this check.
  rmSync(TEMPORARY_DIRECTORY, { recursive: true, force: true });
}
