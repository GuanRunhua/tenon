import { readFile } from "node:fs/promises";

import { Pool } from "pg";
import { beforeAll, expect, inject, it } from "vite-plus/test";

import { createTestDatabase } from "#test/database.ts";
import { createTestRuntime } from "#test/runtime.ts";

import { accounts, sessions, users, verifications } from "./auth.table.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

it("stamps updated_at with database time unless the update sets it", () => {
  const { db } = runtime;
  const updatedAt = new Date(0);
  const stamped = [
    db.update(users).set({ name: "Renamed" }).toSQL().sql,
    db.update(sessions).set({ token: "token" }).toSQL().sql,
    db.update(accounts).set({ password: "hash" }).toSQL().sql,
    db.update(verifications).set({ value: "value" }).toSQL().sql,
  ];
  expect(stamped).toStrictEqual([
    'update "users" set "name" = $1, "updated_at" = now()',
    'update "sessions" set "token" = $1, "updated_at" = now()',
    'update "accounts" set "password" = $1, "updated_at" = now()',
    'update "verifications" set "value" = $1, "updated_at" = now()',
  ]);
  const explicit = [
    db.update(users).set({ name: "Renamed", updatedAt }).toSQL().sql,
    db.update(sessions).set({ token: "token", updatedAt }).toSQL().sql,
    db.update(accounts).set({ password: "hash", updatedAt }).toSQL().sql,
    db.update(verifications).set({ value: "value", updatedAt }).toSQL().sql,
  ];
  expect(explicit).toStrictEqual([
    'update "users" set "name" = $1, "updated_at" = $2',
    'update "sessions" set "token" = $1, "updated_at" = $2',
    'update "accounts" set "password" = $1, "updated_at" = $2',
    'update "verifications" set "value" = $1, "updated_at" = $2',
  ]);
});

it("applies additive sign-in schema and separate surviving-session backfill on an isolated migration chain", async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  const pool = new Pool({ connectionString: database.url });
  try {
    const column = await pool.query(
      "select data_type, is_nullable from information_schema.columns where table_name='users' and column_name='last_sign_in_at'",
    );
    expect(column.rows).toStrictEqual([
      { data_type: "timestamp with time zone", is_nullable: "YES" },
    ]);
    // Recreate the pre-feature column state only in this disposable fixture, then run both new SQL files.
    await pool.query("alter table users drop column last_sign_in_at");
    const first = crypto.randomUUID();
    const absent = crypto.randomUUID();
    await pool.query(
      "insert into users(id,name,email) values($1,'History',$2),($3,'No history',$4)",
      [first, `${first}@history.test`, absent, `${absent}@history.test`],
    );
    await pool.query(
      "insert into sessions(user_id,token,expires_at,created_at) values($1,$2,now()+interval '1 day','2026-10-01T00:00:00Z'),($1,$3,now()+interval '1 day','2026-10-02T00:00:00.123456Z')",
      [first, crypto.randomUUID(), crypto.randomUUID()],
    );
    await pool.query("insert into user_preferences(user_id,locale) values($1,'zh-CN')", [first]);
    const before = await pool.query("select updated_at from users where id=$1", [first]);
    const schema = await readFile(
      new URL(
        "../../../../drizzle/20261013134127_luxuriant_sleepwalker/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const backfill = await readFile(
      new URL(
        "../../../../drizzle/20261013134128_brainy_texas_twister/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    expect(schema.trim()).toBe(
      'ALTER TABLE "users" ADD COLUMN "last_sign_in_at" timestamp with time zone;',
    );
    await pool.query(schema);
    await pool.query(backfill);
    const history = await pool.query(
      "select id,to_char(last_sign_in_at at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') as instant from users where id=any($1) order by id",
      [[first, absent]],
    );
    expect(history.rows.find((row) => row.id === first)?.instant).toBe(
      "2026-10-02T00:00:00.123456Z",
    );
    expect(history.rows.find((row) => row.id === absent)?.instant).toBeNull();
    expect(
      (await pool.query("select updated_at from users where id=$1", [first])).rows,
    ).toStrictEqual(before.rows);
    expect(
      (await pool.query("select locale from user_preferences where user_id=$1", [first])).rows,
    ).toStrictEqual([{ locale: "zh-CN" }]);
    expect(
      (await pool.query("select count(*)::int as count from sessions where user_id=$1", [first]))
        .rows,
    ).toStrictEqual([{ count: 2 }]);
  } finally {
    await pool.end();
    await database.drop();
  }
});
