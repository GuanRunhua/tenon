import { and, eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import { users } from "#/infra/db/schema/auth.table.ts";
import { idempotencyRecords } from "#/infra/db/schema/idempotency.table.ts";
import { roles } from "#/infra/db/schema/role.table.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";
import { INITIAL_EDIT_VERSION } from "@tenon/contracts";

const PASSWORD = crypto.randomUUID();
let runtime: ReturnType<typeof createTestRuntime>;
let cookie: string;
let actorId: string;

beforeAll(async () => {
  runtime = createTestRuntime();
  const { user } = await runtime.auth.api.createUser({
    body: {
      name: "Idempotency administrator",
      email: `${crypto.randomUUID()}@example.test`,
      password: PASSWORD,
      data: { isSuperAdmin: true },
    },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password: PASSWORD },
      { "x-real-ip": "198.19.82.1" },
    ),
  );
  if (response.status !== 200) {
    throw new Error("Expected the idempotency administrator fixture to sign in");
  }
  cookie = getSessionCookie(response);
  actorId = user.id;
  return () => runtime.pool.end();
});

it("replays one user creation and its public ACK without another mutation or audit", async () => {
  const key = crypto.randomUUID();
  const input = {
    name: "Created once",
    email: `${crypto.randomUUID()}@example.test`,
    password: PASSWORD,
  };
  const first = await createRpcClient(runtime.request, {
    cookie,
    "idempotency-key": key.toUpperCase(),
  }).user.create(input);
  await expect(
    createRpcClient(runtime.request, { cookie, "idempotency-key": key }).user.create(input),
  ).resolves.toStrictEqual(first);
  expect(
    await runtime.db.query.users.findMany({ columns: { id: true }, where: { email: input.email } }),
  ).toStrictEqual([{ id: first.userId }]);
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { outcome: true },
      where: { targetId: first.userId, action: "user.create" },
    }),
  ).toStrictEqual([{ outcome: "success" }]);
  expect(
    await runtime.db
      .select()
      .from(idempotencyRecords)
      .where(and(eq(idempotencyRecords.actorId, actorId), eq(idempotencyRecords.key, key))),
  ).toStrictEqual([
    {
      actorId,
      procedure: "user.create",
      key,
      fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
      response: first,
      createdAt: expect.any(Date),
    },
  ]);
});

it("rejects missing required and malformed keys but accepts an unkeyed optional write", async () => {
  const statuses: number[] = [];
  const unkeyed = createRpcClient(
    async (request) => {
      request.headers.delete("idempotency-key");
      const response = await runtime.request(request);
      statuses.push(response.status);
      return response;
    },
    { cookie },
  );
  await expect(
    unkeyed.user.create({
      name: "Missing key",
      email: `${crypto.randomUUID()}@example.test`,
      password: PASSWORD,
    }),
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
    data: { tenon: { data: { issues: [{ path: ["Idempotency-Key"] }] } } },
  });

  const target = await createRpcClient(runtime.request, { cookie }).user.create({
    name: "Optional key",
    email: `${crypto.randomUUID()}@example.test`,
    password: PASSWORD,
  });
  await expect(
    unkeyed.user.update({ userId: target.userId, name: "Unkeyed update", version: 0 }),
  ).resolves.toStrictEqual(target);
  await expect(
    createRpcClient(
      async (request) => {
        const response = await runtime.request(request);
        statuses.push(response.status);
        return response;
      },
      { cookie, "idempotency-key": "invalid" },
    ).user.update({
      userId: target.userId,
      name: "Invalid key",
      version: 1,
    }),
  ).rejects.toMatchObject({
    code: "BAD_REQUEST",
    data: { tenon: { data: { issues: [{ path: ["Idempotency-Key"] }] } } },
  });
  expect(statuses).toStrictEqual([400, 200, 400]);
});

it("returns the same ACK to two parallel creates with one key", async () => {
  const client = createRpcClient(runtime.request, {
    cookie,
    "idempotency-key": crypto.randomUUID(),
  });
  const input = {
    name: "Concurrent creation",
    email: `${crypto.randomUUID()}@example.test`,
    password: PASSWORD,
  };
  const [first, second] = await Promise.all([client.user.create(input), client.user.create(input)]);

  expect(first).toStrictEqual(second);
  expect(
    await runtime.db.query.users.findMany({ columns: { id: true }, where: { email: input.email } }),
  ).toStrictEqual([{ id: first.userId }]);
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { outcome: true },
      where: { targetId: first.userId, action: "user.create" },
    }),
  ).toStrictEqual([{ outcome: "success" }]);
});

it("rejects reuse with different input as 422 without another audit", async () => {
  const requestId = crypto.randomUUID();
  const statuses: number[] = [];
  const client = createRpcClient(
    async (request) => {
      const response = await runtime.request(request);
      statuses.push(response.status);
      return response;
    },
    { cookie, "idempotency-key": crypto.randomUUID(), "x-request-id": requestId },
  );
  const input = {
    name: "Original input",
    email: `${crypto.randomUUID()}@example.test`,
    password: PASSWORD,
  };
  const created = await client.user.create(input);
  await expect(client.user.create({ ...input, name: "Different input" })).rejects.toMatchObject({
    code: "IDEMPOTENCY_KEY_REUSED",
    data: { tenon: { codeNumber: 10008, kind: "validation" } },
  });
  expect(statuses).toStrictEqual([200, 422]);
  expect(
    await runtime.db.query.users.findFirst({
      columns: { name: true },
      where: { id: created.userId },
    }),
  ).toStrictEqual({ name: input.name });
  expect(
    await runtime.db.query.auditLogs.findMany({ columns: { outcome: true }, where: { requestId } }),
  ).toStrictEqual([{ outcome: "success" }]);
});

it("rolls back a rejected claim so the same request can succeed after its email conflict clears", async () => {
  const input = {
    name: "Rejected then retried",
    email: `${crypto.randomUUID()}@example.test`,
    password: PASSWORD,
  };
  const occupied = await createRpcClient(runtime.request, { cookie }).user.create(input);
  const key = crypto.randomUUID();
  const client = createRpcClient(runtime.request, { cookie, "idempotency-key": key });

  await expect(client.user.create(input)).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
  expect(
    await runtime.db.select().from(idempotencyRecords).where(eq(idempotencyRecords.key, key)),
  ).toStrictEqual([]);
  await runtime.db
    .update(users)
    .set({ email: `${crypto.randomUUID()}@example.test` })
    .where(eq(users.id, occupied.userId));

  const retried = await client.user.create(input);
  expect(retried.userId).not.toBe(occupied.userId);
  expect(
    await runtime.db
      .select({ response: idempotencyRecords.response })
      .from(idempotencyRecords)
      .where(eq(idempotencyRecords.key, key)),
  ).toStrictEqual([{ response: retried }]);
});

it("replays a completed disable instead of rechecking the changed user state", async () => {
  const target = await createRpcClient(runtime.request, { cookie }).user.create({
    name: "Disable once",
    email: `${crypto.randomUUID()}@example.test`,
    password: PASSWORD,
  });
  const client = createRpcClient(runtime.request, {
    cookie,
    "idempotency-key": crypto.randomUUID(),
  });

  await expect(client.user.disable(target)).resolves.toStrictEqual(target);
  await expect(client.user.disable(target)).resolves.toStrictEqual(target);
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { outcome: true },
      where: { targetId: target.userId, action: "user.disable" },
    }),
  ).toStrictEqual([{ outcome: "success" }]);
});

it("scopes one action's key separately for create and setRoles", async () => {
  const roleKey = crypto.randomUUID();
  const [role] = await runtime.db
    .insert(roles)
    .values({ key: roleKey, name: { en: roleKey } })
    .returning();
  if (!role) {
    throw new Error("Expected a role fixture");
  }
  const key = crypto.randomUUID();
  const client = createRpcClient(runtime.request, { cookie, "idempotency-key": key });
  const created = await client.user.create({
    name: "Created with roles",
    email: `${crypto.randomUUID()}@example.test`,
    password: PASSWORD,
  });
  await expect(
    client.user.setRoles({
      userId: created.userId,
      roleIds: [role.id],
      version: INITIAL_EDIT_VERSION,
    }),
  ).resolves.toStrictEqual(created);

  expect(
    await runtime.db
      .select({ procedure: idempotencyRecords.procedure, response: idempotencyRecords.response })
      .from(idempotencyRecords)
      .where(and(eq(idempotencyRecords.actorId, actorId), eq(idempotencyRecords.key, key)))
      .orderBy(idempotencyRecords.procedure),
  ).toStrictEqual([
    { procedure: "user.create", response: created },
    { procedure: "user.setRoles", response: created },
  ]);
  expect(
    await runtime.db.query.userRoles.findMany({
      columns: { roleId: true },
      where: { userId: created.userId },
    }),
  ).toStrictEqual([{ roleId: role.id }]);
});
