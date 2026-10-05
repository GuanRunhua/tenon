import { beforeAll, expect, it } from "vite-plus/test";

import { createTestRuntime } from "#test/runtime.ts";

import { users } from "./auth.table.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

// Every audit constraint test owns its actor so it never depends on another test's records.
async function createActor() {
  const [actor] = await runtime.db
    .insert(users)
    .values({ name: "Audit actor", email: `${crypto.randomUUID()}@example.test` })
    .returning({ id: users.id });
  if (!actor) {
    throw new Error("Expected an audit actor");
  }
  return actor.id;
}

it("generates UUIDv7 and timezone-aware occurrence time with empty details", async () => {
  const actorId = await createActor();
  const before = Date.now();
  const { rows } = await runtime.pool.query<{
    id: string;
    occurred_at: Date;
    details: unknown;
    target_id: string | null;
    error_code: string | null;
    ip_address: string | null;
    user_agent: string | null;
  }>(
    "insert into audit_logs (actor_id, action, target_type, outcome, request_id) values ($1, 'user.create', 'user', 'success', $2) returning id, occurred_at, details, target_id, error_code, ip_address, user_agent",
    [actorId, crypto.randomUUID()],
  );
  expect(rows).toHaveLength(1);
  const row = rows[0];
  expect(row?.id[14]).toBe("7");
  expect(row?.occurred_at.getTime()).toBeGreaterThanOrEqual(before);
  expect(row?.occurred_at.getTime()).toBeLessThanOrEqual(Date.now());
  expect(row).toMatchObject({
    details: {},
    target_id: null,
    error_code: null,
    ip_address: null,
    user_agent: null,
  });
  const metadata = await runtime.pool.query<{ data_type: string }>(
    "select data_type from information_schema.columns where table_schema='public' and table_name='audit_logs' and column_name='occurred_at'",
  );
  expect(metadata.rows).toStrictEqual([{ data_type: "timestamp with time zone" }]);
});

it("accepts only success without an error code and failure with an error code", async () => {
  const actorId = await createActor();
  const write = (outcome: string, errorCode: string | null) =>
    runtime.pool.query(
      "insert into audit_logs (actor_id, action, target_type, outcome, error_code, request_id) values ($1, 'user.disable', 'user', $2, $3, $4)",
      [actorId, outcome, errorCode, crypto.randomUUID()],
    );
  expect((await write("success", null)).rowCount).toBe(1);
  expect((await write("failure", "NOT_FOUND")).rowCount).toBe(1);
  await expect(write("unknown", "NOT_FOUND")).rejects.toMatchObject({
    code: "23514",
    constraint: "audit_logs_outcome_check",
  });
  await expect(write("success", "NOT_FOUND")).rejects.toMatchObject({
    code: "23514",
    constraint: "audit_logs_outcome_error_code_check",
  });
  await expect(write("failure", null)).rejects.toMatchObject({
    code: "23514",
    constraint: "audit_logs_outcome_error_code_check",
  });
});

it("requires an existing actor and prevents deleting an actor with retained history", async () => {
  const actorId = await createActor();
  const write = (actor: string) =>
    runtime.pool.query(
      "insert into audit_logs (actor_id, action, target_type, outcome, request_id) values ($1, 'user.update', 'user', 'success', $2)",
      [actor, crypto.randomUUID()],
    );
  expect((await write(actorId)).rowCount).toBe(1);
  await expect(write(crypto.randomUUID())).rejects.toMatchObject({
    code: "23503",
    constraint: "audit_logs_actor_id_fkey",
  });
  await expect(
    runtime.pool.query("delete from users where id = $1", [actorId]),
  ).rejects.toMatchObject({ code: "23001", constraint: "audit_logs_actor_id_fkey" });
});

it("keeps polymorphic target IDs independent while requiring actor and request identity", async () => {
  const actorId = await createActor();
  const write = (actor: string | null, requestId: string | null) =>
    runtime.pool.query(
      "insert into audit_logs (actor_id, action, target_type, target_id, outcome, request_id) values ($1, 'user.update', 'user', $2, 'success', $3)",
      [actor, crypto.randomUUID(), requestId],
    );
  expect((await write(actorId, crypto.randomUUID())).rowCount).toBe(1);
  await expect(write(null, crypto.randomUUID())).rejects.toMatchObject({
    code: "23502",
    column: "actor_id",
  });
  await expect(write(actorId, null)).rejects.toMatchObject({ code: "23502", column: "request_id" });
});
