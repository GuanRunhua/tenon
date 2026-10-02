import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vitest";

import { rateLimits } from "#infra/db/schema/auth.table.ts";
import { createAuthRequest, createTestRuntime } from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

it("persists numeric rate-limit windows as timestamptz and enforces resets and increments", async () => {
  const ip = "192.0.2.201";
  const key = `${ip}|/get-session`;
  const request = () =>
    runtime.request(createAuthRequest("/api/auth/get-session", undefined, { "x-real-ip": ip }));
  expect((await request()).status).toBe(200);
  const initial = await runtime.db.query.rateLimits.findFirst({ where: { key } });
  expect(initial).toBeDefined();
  expect(typeof initial?.lastRequest).toBe("number");
  expect(initial?.id[14]).toBe("7");

  await runtime.db
    .update(rateLimits)
    .set({ count: 1000, lastRequest: Date.now() })
    .where(eq(rateLimits.key, key));
  const denied = await request();
  expect(denied.status).toBe(429);
  expect(Number(denied.headers.get("x-retry-after"))).toBeGreaterThan(0);

  await runtime.db
    .update(rateLimits)
    .set({ lastRequest: Date.now() - 3600000 })
    .where(eq(rateLimits.key, key));
  expect((await request()).status).toBe(200);
  expect((await runtime.db.query.rateLimits.findFirst({ where: { key } }))?.count).toBe(1);
  expect((await request()).status).toBe(200);
  expect((await runtime.db.query.rateLimits.findFirst({ where: { key } }))?.count).toBe(2);
});

it("migrates UUIDv7 primary keys, real foreign keys and timezone-aware auth dates", async () => {
  const ids = await runtime.pool.query<{
    table_name: string;
    data_type: string;
    column_default: string;
  }>(
    "select table_name, data_type, column_default from information_schema.columns where table_schema='public' and column_name='id' order by table_name",
  );
  expect(ids.rows.map((row) => row.table_name)).toStrictEqual([
    "accounts",
    "rate_limits",
    "sessions",
    "users",
    "verifications",
  ]);
  for (const row of ids.rows) {
    expect(row.data_type).toBe("uuid");
    expect(row.column_default).toBe("uuidv7()");
  }
  const dates = await runtime.pool.query<{ data_type: string }>(
    "select data_type from information_schema.columns where table_schema='public' and (column_name like '%_at' or column_name in ('last_request','ban_expires'))",
  );
  expect(dates.rows.length).toBeGreaterThan(0);
  expect(dates.rows.every((row) => row.data_type === "timestamp with time zone")).toBe(true);
  const foreignKeys = await runtime.pool.query(
    "select 1 from information_schema.table_constraints where constraint_schema='public' and constraint_type='FOREIGN KEY'",
  );
  expect(foreignKeys.rows).toHaveLength(2);
  const naming = await runtime.pool.query<{ column_name: string }>(
    "select column_name from information_schema.columns where table_schema='public' and table_name='users' and column_name='email_verified'",
  );
  expect(naming.rows).toStrictEqual([{ column_name: "email_verified" }]);
});
