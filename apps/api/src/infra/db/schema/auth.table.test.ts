import { beforeAll, expect, it } from "vite-plus/test";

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
