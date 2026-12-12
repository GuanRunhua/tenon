import { execFile } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import type { V4ModuleDefinition } from "miniflare";

// Build through the same project-local CLI/config as production, outside the Vitest process.
export function buildArtifact(command: "build" | "pack", ...options: string[]) {
  return runBuild(
    command,
    command === "build" ? ["--config", "test/vite.config.ts", ...options] : options,
  );
}

// Demo tests exercise the same default configuration and entry that are used for release.
export function buildDemoWorkerArtifact(directory: string) {
  return runBuild("build", ["--outDir", directory]);
}

// Restore the Wrangler redirect after temporary test builds.
async function runBuild(command: "build" | "pack", options: string[]) {
  const { VITEST: _vitest, ...env } = process.env;
  env.WRANGLER_SEND_METRICS = "false";
  const redirect = new URL("../.wrangler/deploy/config.json", import.meta.url);
  const original = command === "build" && existsSync(redirect) ? readFileSync(redirect) : undefined;
  try {
    await promisify(execFile)(
      process.execPath,
      [
        fileURLToPath(new URL("./bin/vp", import.meta.resolve("vite-plus/package.json"))),
        command,
        ...options,
      ],
      { cwd: fileURLToPath(new URL("../", import.meta.url)), env, timeout: 30000 },
    );
  } finally {
    // Temporary Worker builds must not redirect later Wrangler commands to deleted test output.
    if (command === "build") {
      if (original) {
        writeFileSync(redirect, original);
      } else {
        rmSync(redirect, { force: true });
      }
    }
  }
}

// Miniflare 5 needs every emitted chunk explicitly; the first module remains the Worker entry.
export async function readWorkerModules(directory: string): Promise<V4ModuleDefinition[]> {
  const files = await readdir(directory, { recursive: true });
  return ["index.js", ...files.filter((file) => file.endsWith(".js") && file !== "index.js")].map(
    (file) => ({ type: "ESModule", path: join(directory, file) }),
  );
}
