import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { idempotencyRecords } from "#/infra/db/schema/idempotency.table.ts";
import { createTestRuntime } from "#test/runtime.ts";

import { fingerprintInput } from "./fingerprint.util.ts";
import {
  claimIdempotencyRecord,
  IdempotentReplay,
  saveIdempotencyResponse,
} from "./idempotency-record.util.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let actorId: string;

beforeAll(async () => {
  runtime = createTestRuntime();
  const [actor] = await runtime.db
    .insert(users)
    .values({
      name: "Idempotency record actor",
      email: `${crypto.randomUUID()}@example.test`,
    })
    .returning({ id: users.id });
  if (!actor) {
    throw new Error("Expected an actor fixture");
  }
  actorId = actor.id;
  return () => runtime.pool.end();
});

it("rolls back the claim and ACK together and replays a committed void ACK", async () => {
  const request = {
    actorId,
    procedure: "account.completePasswordSetup",
    key: crypto.randomUUID(),
    fingerprint: await fingerprintInput(runtime.config.BETTER_AUTH_SECRET, { password: "fixture" }),
  };
  const failure = new Error("Business transaction failed");
  await expect(
    runtime.db.transaction(async (tx) => {
      await claimIdempotencyRecord(tx, request);
      await saveIdempotencyResponse(tx, request, { userId: actorId });
      throw failure;
    }),
  ).rejects.toBe(failure);
  expect(
    await runtime.db
      .select()
      .from(idempotencyRecords)
      .where(eq(idempotencyRecords.key, request.key)),
  ).toStrictEqual([]);

  await runtime.db.transaction(async (tx) => {
    await claimIdempotencyRecord(tx, request);
    await saveIdempotencyResponse(tx, request, undefined);
  });
  const replay = runtime.db.transaction((tx) => claimIdempotencyRecord(tx, request));
  await expect(replay).rejects.toBeInstanceOf(IdempotentReplay);
  await expect(replay).rejects.toMatchObject({ response: null });
});

it("replays reordered JSON object keys but rejects a different array order", async () => {
  const request = {
    actorId,
    procedure: "role.create",
    key: crypto.randomUUID(),
    fingerprint: await fingerprintInput(runtime.config.BETTER_AUTH_SECRET, {
      name: { en: "Role", "zh-CN": "角色" },
      permissions: ["user.read", "user.create"],
    }),
  };
  const ack = { roleId: crypto.randomUUID() };
  await runtime.db.transaction(async (tx) => {
    await claimIdempotencyRecord(tx, request);
    await saveIdempotencyResponse(tx, request, ack);
  });
  const reordered = await fingerprintInput(runtime.config.BETTER_AUTH_SECRET, {
    permissions: ["user.read", "user.create"],
    name: { "zh-CN": "角色", en: "Role" },
  });
  await expect(
    runtime.db.transaction((tx) =>
      claimIdempotencyRecord(tx, { ...request, fingerprint: reordered }),
    ),
  ).rejects.toMatchObject({ response: ack });

  const changed = await fingerprintInput(runtime.config.BETTER_AUTH_SECRET, {
    name: { en: "Role", "zh-CN": "角色" },
    permissions: ["user.create", "user.read"],
  });
  await expect(
    runtime.db.transaction((tx) =>
      claimIdempotencyRecord(tx, { ...request, fingerprint: changed }),
    ),
  ).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED" });
});
