import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { beforeAll, beforeEach, expect, inject, it } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { createTestDatabase } from "#test/database.ts";
import { createTestRuntime } from "#test/runtime.ts";

const SEED_ENTRY = fileURLToPath(new URL("./seed-super-admin.ts", import.meta.url));

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(async () => {
  // The seed refuses while any super administrator exists, so this file owns its database.
  database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url, passwordHasher: "scrypt" });
  return async () => {
    try {
      await runtime.pool.end();
    } finally {
      await database.drop();
    }
  };
});

beforeEach(async () => {
  await runtime.db.delete(users);
});

// Only these variables reach the command, so it never reads a developer's configuration.
function runSeed(variables: Record<string, string>) {
  const env = {
    DATABASE_URL: database.url,
    BETTER_AUTH_SECRET: runtime.config.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: runtime.config.BETTER_AUTH_URL,
    TRUSTED_IP_HEADER: runtime.config.TRUSTED_IP_HEADER,
    APP_VERSION: "test",
    APP_COMMIT: "test",
    APP_ENV: "test",
    ...variables,
  };
  return new Promise<{ exitCode: number | null; output: string; lines: unknown[] }>(
    (resolve, reject) => {
      const child = spawn(process.execPath, [SEED_ENTRY], {
        env,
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
      child.on("close", (exitCode) => {
        const lines = output
          .split("\n")
          .filter((line) => line.startsWith("{"))
          .map((line): unknown => JSON.parse(line));
        resolve({ exitCode, output, lines });
      });
    },
  );
}

it("exits 0 after seeding and 1 when a super administrator already exists", async () => {
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const created = await runSeed({ SUPER_ADMIN_EMAIL: email, SUPER_ADMIN_PASSWORD: password });
  expect(created.exitCode).toBe(0);
  const user = await runtime.db.query.users.findFirst({
    columns: { id: true, name: true, isSuperAdmin: true, isPasswordSetupRequired: true },
    where: { email },
  });
  expect(user).toStrictEqual({
    id: expect.any(String),
    name: "Super Admin",
    isSuperAdmin: true,
    isPasswordSetupRequired: true,
  });
  expect(created.lines).toStrictEqual([
    {
      timestamp: expect.any(String),
      service: "tenon-api",
      runtime: "node",
      environment: "test",
      version: "test",
      commit: "test",
      level: "info",
      msg: "Super administrator created; the first sign-in requires password setup",
      requestId: "seed-super-admin",
      userId: user?.id,
    },
  ]);
  expect(created.output).not.toContain(password);
  expect(created.output).not.toContain(email);

  const second = await runSeed({
    SUPER_ADMIN_EMAIL: `${crypto.randomUUID()}@example.test`,
    SUPER_ADMIN_PASSWORD: crypto.randomUUID(),
    SUPER_ADMIN_NAME: "Second",
  });
  expect(second.exitCode).toBe(1);
  expect(second.lines).toStrictEqual([
    {
      timestamp: expect.any(String),
      service: "tenon-api",
      runtime: "node",
      environment: "test",
      version: "test",
      commit: "test",
      level: "error",
      msg: "A super administrator already exists",
      requestId: "seed-super-admin",
      reason: "SUPER_ADMIN_EXISTS",
    },
  ]);
  await expect(runtime.db.query.users.findMany({ columns: { id: true } })).resolves.toStrictEqual([
    { id: user?.id },
  ]);
});

it("exits 1 naming each missing or invalid variable without changes", async () => {
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const cases: { variables: Record<string, string>; msg: string }[] = [
    {
      variables: { SUPER_ADMIN_EMAIL: email },
      msg: "Invalid seed configuration: SUPER_ADMIN_PASSWORD",
    },
    {
      variables: { SUPER_ADMIN_EMAIL: "not-an-email", SUPER_ADMIN_PASSWORD: password },
      msg: "Invalid seed configuration: SUPER_ADMIN_EMAIL",
    },
    {
      variables: {
        SUPER_ADMIN_EMAIL: email,
        SUPER_ADMIN_PASSWORD: password,
        BETTER_AUTH_SECRET: "",
      },
      msg: "Invalid API configuration: BETTER_AUTH_SECRET",
    },
  ];
  expect(cases).toHaveLength(3);
  for (const { variables, msg } of cases) {
    const result = await runSeed(variables);
    expect(result.exitCode).toBe(1);
    expect(result.lines).toStrictEqual([
      {
        timestamp: expect.any(String),
        service: "tenon-api",
        runtime: "node",
        level: "error",
        msg,
        requestId: "seed-super-admin",
      },
    ]);
    expect(result.output).not.toContain(password);
  }
  await expect(runtime.db.query.users.findMany({ columns: { id: true } })).resolves.toStrictEqual(
    [],
  );
});
