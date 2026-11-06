import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { beforeAll, beforeEach, expect, inject, it } from "vite-plus/test";

import { emailTemplateVersions } from "#/infra/db/schema/email.table.ts";
import { createTestDatabase } from "#test/database.ts";
import { createTestRuntime } from "#test/runtime.ts";
import { emailTemplates } from "@tenon/email-templates";

const ENTRY = fileURLToPath(new URL("./register-email-templates.ts", import.meta.url));

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(async () => {
  database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  return async () => {
    try {
      await runtime.pool.end();
    } finally {
      await database.drop();
    }
  };
});

beforeEach(async () => {
  await runtime.db.delete(emailTemplateVersions);
});

function runRegistration(variables: Record<string, string> = {}) {
  return new Promise<{ exitCode: number | null; output: string }>((resolve, reject) => {
    const child = spawn(process.execPath, [ENTRY], {
      env: { DATABASE_URL: database.url, PATH: process.env.PATH, ...variables },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
    });
    child.on("error", reject);
    child.on("close", (exitCode) => resolve({ exitCode, output }));
  });
}

it("registers every current template with the real Git SHA and leaves a second release unchanged", async () => {
  const commitHash = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const first = await runRegistration();
  expect(first.exitCode).toBe(0);
  const versions = await runtime.db.query.emailTemplateVersions.findMany({
    columns: { id: true, templateKey: true, contentHash: true, commitHash: true, createdAt: true },
    orderBy: { templateKey: "asc" },
  });
  expect(
    versions.map((version) => ({
      templateKey: version.templateKey,
      contentHash: version.contentHash,
      commitHash: version.commitHash,
    })),
  ).toStrictEqual(
    Object.entries(emailTemplates)
      .map(([templateKey, template]) => ({
        templateKey,
        contentHash: template.contentHash,
        commitHash,
      }))
      .toSorted((left, right) => left.templateKey.localeCompare(right.templateKey)),
  );

  const second = await runRegistration();
  expect(second.exitCode).toBe(0);
  await expect(
    runtime.db.query.emailTemplateVersions.findMany({
      columns: {
        id: true,
        templateKey: true,
        contentHash: true,
        commitHash: true,
        createdAt: true,
      },
      orderBy: { templateKey: "asc" },
    }),
  ).resolves.toStrictEqual(versions);
});

it("fails without Git before writing any template version", async () => {
  const result = await runRegistration({ PATH: "" });
  expect(result.exitCode).toBe(1);
  expect(result.output).toContain("Email template registration failed");
  await expect(
    runtime.db.query.emailTemplateVersions.findMany({ columns: { id: true } }),
  ).resolves.toStrictEqual([]);
});
