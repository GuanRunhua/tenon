import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { readMigrationFiles } from "drizzle-orm/migrator";
import { Pool } from "pg";
import { expect, inject, it, vi } from "vite-plus/test";

import { createTestDatabase } from "#test/database.ts";
import { createTestRuntime } from "#test/runtime.ts";

const MIGRATIONS = readMigrationFiles({ migrationsFolder: "./drizzle" });

function startNode(databaseUrl: string, options: string[] = [], appEnv = "development") {
  // A read-only connection makes even temporary DDL/DML from the entry fail at PostgreSQL.
  const readOnlyUrl = new URL(databaseUrl);
  readOnlyUrl.searchParams.set("options", "-c default_transaction_read_only=on");
  const runtime = createTestRuntime({ databaseUrl: readOnlyUrl.href });
  const child = spawn(
    process.execPath,
    [...options, fileURLToPath(new URL("./node.ts", import.meta.url))],
    {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: { ...runtime.config, APP_ENV: appEnv, PORT: "0", LOG_LEVEL: "info" },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 12000,
    },
  );
  const output = { stdout: "", stderr: "", port: 0 };
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    output.stdout += chunk;
    const match = /"port":(\d+)/.exec(output.stdout);
    if (match?.[1]) {
      output.port = Number(match[1]);
    }
  });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    output.stderr += chunk;
  });
  const exited = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  return {
    child,
    output,
    exited,
    async close() {
      child.kill("SIGTERM");
      await exited;
      await runtime.pool.end();
    },
  };
}

async function readDatabaseState(pool: Pool) {
  return {
    tables: (
      await pool.query(
        "SELECT schemaname, tablename FROM pg_tables WHERE schemaname IN ('public', 'drizzle') ORDER BY schemaname, tablename",
      )
    ).rows,
    users: (await pool.query("SELECT * FROM users ORDER BY id")).rows,
    metadata: (await pool.query("SELECT to_regclass('drizzle.__drizzle_migrations') AS table_name"))
      .rows,
  };
}

it.each(["pending", "missing metadata"])(
  "refuses the actual development entry before listening with %s, without writing",
  async (state) => {
    const database = await createTestDatabase(inject("databaseServerUrl"));
    const pool = new Pool({ connectionString: database.url });
    try {
      await pool.query("INSERT INTO users (name, email) VALUES ('Preserved', $1)", [
        `${crypto.randomUUID()}@preflight.test`,
      ]);
      if (state === "pending") {
        await pool.query("DELETE FROM drizzle.__drizzle_migrations WHERE name = ANY($1)", [
          MIGRATIONS.slice(-2).map((migration) => migration.name),
        ]);
      } else {
        await pool.query("DROP SCHEMA drizzle CASCADE");
      }
      const before = await readDatabaseState(pool);
      const startupStartedAt = performance.now();
      const node = startNode(database.url);
      try {
        await vi.waitFor(
          () =>
            expect(
              node.output.stderr,
              `Native Node has not reported pending migrations: ${JSON.stringify({
                version: process.version,
                executable: process.execPath,
                elapsedMs: Math.round(performance.now() - startupStartedAt),
                launcherExitCode: node.child.exitCode,
                launcherSignal: node.child.signalCode,
                stdout: node.output.stdout,
                stderr: node.output.stderr,
              })}`,
            ).toContain('"phase":"migrations"'),
          { timeout: 5000 },
        );
        expect(await node.exited).toBe(1);
        expect(node.output.stdout).not.toContain('"msg":"API listening"');
        expect(node.output.stderr.trim().split("\n")).toHaveLength(1);
        const pending = state === "pending" ? MIGRATIONS.slice(-2) : MIGRATIONS;
        for (const migration of pending) {
          expect(node.output.stderr).toContain(migration.name);
        }
        expect(node.output.stderr).toContain("pnpm --filter api db:migrate");
        expect(node.output.stderr).toContain("authorization");
        expect(node.output.stderr).toContain("restart");
        expect(await readDatabaseState(pool)).toStrictEqual(before);
        const appliedNames =
          state === "pending"
            ? (
                await pool.query(
                  "SELECT name FROM drizzle.__drizzle_migrations ORDER BY created_at",
                )
              ).rows.map((row) => row.name)
            : [];
        expect(appliedNames).toStrictEqual(
          state === "pending" ? MIGRATIONS.slice(0, -2).map((migration) => migration.name) : [],
        );
      } finally {
        await node.close();
      }
    } finally {
      await pool.end();
      await database.drop();
    }
  },
);

it("serves a matched development chain without changing migration metadata", async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  const pool = new Pool({ connectionString: database.url });
  const before = (await pool.query("SELECT * FROM drizzle.__drizzle_migrations ORDER BY id")).rows;
  const startupStartedAt = performance.now();
  const node = startNode(database.url);
  try {
    await vi.waitFor(
      () =>
        expect(
          node.output.port,
          `Native Node development has not listened: ${JSON.stringify({
            version: process.version,
            executable: process.execPath,
            elapsedMs: Math.round(performance.now() - startupStartedAt),
            launcherExitCode: node.child.exitCode,
            launcherSignal: node.child.signalCode,
            stdout: node.output.stdout,
            stderr: node.output.stderr,
          })}`,
        ).toBeGreaterThan(0),
      { timeout: 5000 },
    );
    const health = await fetch(`http://127.0.0.1:${node.output.port}/api/health`);
    expect(health.status).toBe(200);
    expect(node.output.stderr).toBe("");
    expect(
      (await pool.query("SELECT * FROM drizzle.__drizzle_migrations ORDER BY id")).rows,
    ).toStrictEqual(before);
  } finally {
    await node.close();
    await pool.end();
    await database.drop();
  }
});

it("rechecks migrations on a native Node watch restart before opening another listener", async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  const pool = new Pool({ connectionString: database.url });
  const directory = await mkdtemp(join(tmpdir(), "tenon-watch-"));
  const trigger = join(directory, "restart.txt");
  await writeFile(trigger, "first");
  const startupStartedAt = performance.now();
  const node = startNode(database.url, ["--watch", `--watch-path=${directory}`]);
  try {
    await vi.waitFor(
      () =>
        expect(
          node.output.port,
          `Native Node watch has not listened: ${JSON.stringify({
            version: process.version,
            executable: process.execPath,
            elapsedMs: Math.round(performance.now() - startupStartedAt),
            launcherExitCode: node.child.exitCode,
            launcherSignal: node.child.signalCode,
            stdout: node.output.stdout,
            stderr: node.output.stderr,
          })}`,
        ).toBeGreaterThan(0),
      { timeout: 5000 },
    );
    expect((await fetch(`http://127.0.0.1:${node.output.port}/api/health`)).status).toBe(200);
    await pool.query("DELETE FROM drizzle.__drizzle_migrations WHERE name = $1", [
      MIGRATIONS.at(-1)?.name,
    ]);
    const before = (await pool.query("SELECT * FROM drizzle.__drizzle_migrations ORDER BY id"))
      .rows;
    await writeFile(trigger, "restart");
    await vi.waitFor(() => expect(node.output.stderr).toContain('"phase":"migrations"'), {
      timeout: 5000,
    });
    expect(node.output.stdout.match(/"msg":"API listening"/g)).toHaveLength(1);
    await expect(fetch(`http://127.0.0.1:${node.output.port}/api/health`)).rejects.toThrow(
      "fetch failed",
    );
    expect(
      (await pool.query("SELECT * FROM drizzle.__drizzle_migrations ORDER BY id")).rows,
    ).toStrictEqual(before);
  } finally {
    await node.close();
    await rm(directory, { recursive: true, force: true });
    await pool.end();
    await database.drop();
  }
});

it("keeps production startup independent of local migration metadata", async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  const pool = new Pool({ connectionString: database.url });
  await pool.query("DROP SCHEMA drizzle CASCADE");
  const startupStartedAt = performance.now();
  const node = startNode(database.url, [], "production");
  try {
    await vi.waitFor(
      () =>
        expect(
          node.output.port,
          `Native Node production has not listened: ${JSON.stringify({
            version: process.version,
            executable: process.execPath,
            elapsedMs: Math.round(performance.now() - startupStartedAt),
            launcherExitCode: node.child.exitCode,
            launcherSignal: node.child.signalCode,
            stdout: node.output.stdout,
            stderr: node.output.stderr,
          })}`,
        ).toBeGreaterThan(0),
      { timeout: 5000 },
    );
    expect((await fetch(`http://127.0.0.1:${node.output.port}/api/health`)).status).toBe(200);
    expect(node.output.stderr).toBe("");
    expect((await readDatabaseState(pool)).metadata).toStrictEqual([{ table_name: null }]);
  } finally {
    await node.close();
    await pool.end();
    await database.drop();
  }
});

it("checks migrations through the explicit command without auth configuration or writes", async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  const pool = new Pool({ connectionString: database.url });
  const readOnlyUrl = new URL(database.url);
  readOnlyUrl.searchParams.set("options", "-c default_transaction_read_only=on");
  function check() {
    return spawnSync(process.execPath, ["src/db-check.ts"], {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: { DATABASE_URL: readOnlyUrl.href },
      encoding: "utf8",
      timeout: 10000,
    });
  }
  try {
    const matched = check();
    expect(matched.status).toBe(0);
    expect(matched.stdout).toContain("Database migrations are up to date");
    expect(matched.stderr).toBe("");
    await pool.query("DELETE FROM drizzle.__drizzle_migrations WHERE name = $1", [
      MIGRATIONS.at(-1)?.name,
    ]);
    const before = (await pool.query("SELECT * FROM drizzle.__drizzle_migrations ORDER BY id"))
      .rows;
    const pending = check();
    expect(pending.status).toBe(1);
    expect(pending.stderr).toContain(MIGRATIONS.at(-1)?.name);
    expect(pending.stderr).toContain("pnpm --filter api db:migrate");
    expect(pending.stderr).not.toContain(readOnlyUrl.href);
    expect(
      (await pool.query("SELECT * FROM drizzle.__drizzle_migrations ORDER BY id")).rows,
    ).toStrictEqual(before);
  } finally {
    await pool.end();
    await database.drop();
  }
});
