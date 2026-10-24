import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, inject, it, vi } from "vite-plus/test";

import {
  hashPassword,
  insertCredentialUser,
  verifyPassword,
} from "#/infra/auth/utils/password.util.ts";
import { passkeys, sessions, users } from "#/infra/db/schema/auth.table.ts";
import { roles, rolePermissions, userRoles } from "#/infra/db/schema/role.table.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { userSearchConfig } from "@tenon/contracts";
import { PERMISSION } from "@tenon/contracts/permissions";
type UserOperation = (typeof TARGET_OPERATIONS)[number];
import { preferencesSchema } from "@tenon/contracts/schemas";

const PASSWORD = crypto.randomUUID();
const NEW_PASSWORD = crypto.randomUUID();
const AUDIT_IP = "198.51.100.240";
const AUDIT_AGENT = "User management integration";
const OPERATIONS = [
  "list",
  "create",
  "update",
  "disable",
  "enable",
  "delete",
  "restore",
  "resetPassword",
] as const;
const TARGET_OPERATIONS = [
  "update",
  "disable",
  "enable",
  "delete",
  "restore",
  "resetPassword",
] as const;
let runtime: ReturnType<typeof createTestRuntime>;
let mailRuntime: ReturnType<typeof createTestRuntime>;
let passwordHash: string;
let actorIp = 1;
let actors: Record<
  "admin" | "ordinary" | "pending" | "disabled" | "deleted",
  Awaited<ReturnType<typeof signInActor>>
>;
const mailLines: { to?: unknown; subject?: unknown; text?: unknown }[] = [];
const mailLog: Logger = {
  child: () => mailLog,
  error: () => {},
  warn: () => {},
  info: (_message, fields) => mailLines.push({ ...fields }),
  debug: () => {},
};

beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  mailRuntime = createTestRuntime({ databaseUrl: database.url, mailLog });
  passwordHash = await hashPassword(runtime.auth, PASSWORD);
  actors = {
    admin: await signInActor(true),
    ordinary: await signInActor(false),
    pending: await signInActor(true, true),
    disabled: await signInActor(true),
    deleted: await signInActor(true, true),
  };
  await runtime.db
    .update(users)
    .set({ disabledAt: new Date(), updatedAt: sql`now()` })
    .where(eq(users.id, actors.disabled.id));
  await runtime.db
    .update(users)
    .set({ disabledAt: new Date(), deletedAt: new Date(), updatedAt: sql`now()` })
    .where(eq(users.id, actors.deleted.id));
  return async () => {
    await runtime.pool.end();
    await mailRuntime.pool.end();
    await database.drop();
  };
});

// Actor credentials come from real Better Auth, including pending and subsequently blocked sessions.
async function signInActor(isSuperAdmin: boolean, isPasswordSetupRequired = false) {
  const { user } = await runtime.auth.api.createUser({
    body: {
      email: `${crypto.randomUUID()}@example.test`,
      password: PASSWORD,
      name: "Actor",
      data: { isSuperAdmin, isPasswordSetupRequired },
    },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password: PASSWORD },
      { "x-real-ip": `203.0.113.${actorIp++}` },
    ),
  );
  expect(response.status).toBe(200);
  return { ...user, cookie: getSessionCookie(response) };
}

// Seed persisted target state; user procedures must resolve that state rather than receive a test override.
async function createTarget(
  fields: Partial<
    Pick<
      typeof users.$inferInsert,
      | "name"
      | "email"
      | "createdAt"
      | "updatedAt"
      | "isSuperAdmin"
      | "twoFactorEnabled"
      | "isPasswordSetupRequired"
      | "disabledAt"
      | "deletedAt"
    >
  > = {},
) {
  const email = fields.email ?? `${crypto.randomUUID()}@example.test`;
  const name = fields.name ?? "Target";
  const target = await runtime.db.transaction((tx) =>
    insertCredentialUser(tx, { email, name, passwordHash }),
  );
  await runtime.db
    .update(users)
    .set({ isPasswordSetupRequired: false, updatedAt: sql`now()`, ...fields })
    .where(eq(users.id, target.id));
  return { ...target, email, name, password: PASSWORD };
}

// A unique request ID isolates each call's audit evidence; all traffic still uses the real app boundary.
function rpc(cookie = actors.admin.cookie, targetRuntime = runtime) {
  const requestId = crypto.randomUUID();
  return {
    requestId,
    client: createRpcClient(targetRuntime.request, {
      cookie,
      "x-request-id": requestId,
      "x-real-ip": AUDIT_IP,
      "user-agent": AUDIT_AGENT,
    }),
  };
}

// Raw protocol requests cover deliberately invalid input without casting it into a typed client.
async function rawUserRequest(operation: string, input: unknown, cookie?: string) {
  const requestId = crypto.randomUUID();
  const response = await runtime.request(
    new Request(`${TEST_ORIGIN}/api/rpc/user/${operation}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(cookie && { cookie }),
        "x-request-id": requestId,
        "x-real-ip": AUDIT_IP,
        "user-agent": AUDIT_AGENT,
      },
      body: JSON.stringify({ json: input }),
    }),
  );
  return { requestId, response };
}

// The inputs exercise each endpoint's own contract rather than bypassing it with an ORM call.
function operationInput(
  operation: (typeof OPERATIONS)[number],
  userId: string = crypto.randomUUID(),
) {
  if (operation === "list") {
    return {};
  }
  if (operation === "create") {
    return { name: "Created", email: `${crypto.randomUUID()}@example.test`, password: PASSWORD };
  }
  if (operation === "update") {
    return { userId, name: "Renamed" };
  }
  if (operation === "resetPassword") {
    return { userId, newPassword: NEW_PASSWORD };
  }
  return { userId };
}

// Audit reads are scoped to one request, so other successful operations cannot satisfy an assertion.
function readAudit(requestId: string) {
  return runtime.db.query.auditLogs.findMany({ where: { requestId } });
}

const ACCESS_CASES = [
  { actor: undefined, code: "UNAUTHORIZED", status: 401 },
  { actor: "ordinary", code: "FORBIDDEN", status: 403 },
  { actor: "pending", code: "PASSWORD_SETUP_REQUIRED", status: 403 },
  { actor: "disabled", code: "ACCOUNT_DISABLED", status: 403 },
  { actor: "deleted", code: "UNAUTHORIZED", status: 401 },
] as const;

it("covers all eight user procedures and all five rejected actor states", () => {
  expect(OPERATIONS).toHaveLength(8);
  expect(ACCESS_CASES).toHaveLength(5);
});

it.each(ACCESS_CASES)(
  "rejects $actor actors with $code before audit or mutation",
  async ({ actor, code, status }) => {
    for (const operation of OPERATIONS) {
      const { response, requestId } = await rawUserRequest(
        operation,
        operationInput(operation),
        actor ? actors[actor].cookie : undefined,
      );
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toMatchObject({ json: { code } });
      expect(await readAudit(requestId)).toStrictEqual([]);
    }
  },
);

// Each input violates its own procedure's contract, so validation rejects it before any audit.
function getInvalidInput(operation: (typeof OPERATIONS)[number]) {
  if (operation === "list") {
    return { page: 1.5 };
  }
  if (operation === "create") {
    return { name: "" };
  }
  return { userId: "invalid" };
}

it("rejects invalid input on every procedure without an audit record", async () => {
  for (const operation of OPERATIONS) {
    const input = getInvalidInput(operation);
    const { response, requestId } = await rawUserRequest(operation, input, actors.admin.cookie);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ json: { code: "BAD_REQUEST" } });
    expect(await readAudit(requestId)).toStrictEqual([]);
  }
});

it("creates a normalized pending user, returns only its ID, and records exact safe changes", async () => {
  const { client, requestId } = rpc();
  const email = `${crypto.randomUUID()}@example.test`;
  const created = await client.user.create({
    name: "  New member  ",
    email: ` ${email.toUpperCase()} `,
    password: PASSWORD,
  });
  expect(created).toStrictEqual({ userId: expect.any(String) });
  const signedIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password: PASSWORD },
      { "x-real-ip": "192.0.2.241" },
    ),
  );
  expect(signedIn.status).toBe(200);
  await expect(rpc(getSessionCookie(signedIn)).client.account.me()).resolves.toStrictEqual({
    id: created.userId,
    name: "New member",
    email,
    isSuperAdmin: false,
    isPasswordSetupRequired: true,
    locale: "en",
    preferences: preferencesSchema.parse({}),
    lastSignInAt: expect.any(String),
    permissions: [],
  });
  const records = await readAudit(requestId);
  expect(records).toHaveLength(1);
  const entry = records[0];
  if (!entry) {
    throw new Error("Expected the creation audit");
  }
  const { id, occurredAt, ...record } = entry;
  expect(id[14]).toBe("7");
  expect(occurredAt).toBeInstanceOf(Date);
  expect(record).toStrictEqual({
    actorId: actors.admin.id,
    action: "user.create",
    targetType: "user",
    targetId: created.userId,
    outcome: "success",
    errorCode: null,
    requestId,
    ipAddress: AUDIT_IP,
    userAgent: AUDIT_AGENT,
    details: {
      changes: {
        name: { from: null, to: "New member" },
        email: { from: null, to: email },
        passwordSetupRequired: { from: null, to: true },
      },
    },
  });
  expect(JSON.stringify(records).includes(PASSWORD)).toBe(false);
});

it("distinguishes active and deleted email owners without creating a second account", async () => {
  const owner = await createTarget();
  const taken = rpc();
  await expect(
    taken.client.user.create({
      name: "Duplicate",
      email: owner.email.toUpperCase(),
      password: PASSWORD,
    }),
  ).rejects.toMatchObject({ code: "EMAIL_TAKEN" });
  expect(await readAudit(taken.requestId)).toMatchObject([
    {
      outcome: "failure",
      errorCode: "EMAIL_TAKEN",
      targetId: null,
      details: { email: owner.email },
    },
  ]);
  await runtime.db
    .update(users)
    .set({ deletedAt: new Date(), updatedAt: sql`now()` })
    .where(eq(users.id, owner.id));
  const deleted = rpc();
  await expect(
    deleted.client.user.create({ name: "Duplicate", email: owner.email, password: PASSWORD }),
  ).rejects.toMatchObject({
    code: "EMAIL_BELONGS_TO_DELETED_USER",
    data: {
      tenon: {
        code: "EMAIL_BELONGS_TO_DELETED_USER",
        codeNumber: 21004,
        data: { userId: owner.id },
      },
    },
  });
  expect(await readAudit(deleted.requestId)).toMatchObject([
    {
      outcome: "failure",
      errorCode: "EMAIL_BELONGS_TO_DELETED_USER",
      targetId: null,
      details: { email: owner.email },
    },
  ]);
  expect(
    await runtime.db.query.users.findMany({ columns: { id: true }, where: { email: owner.email } }),
  ).toStrictEqual([{ id: owner.id }]);
});

const STATE_CASES = [
  {
    status: "active",
    isPasswordSetupRequired: false,
    disabledAt: null,
    deletedAt: null,
    allowed: ["update", "disable", "delete", "resetPassword"],
  },
  {
    status: "password-setup-required",
    isPasswordSetupRequired: true,
    disabledAt: null,
    deletedAt: null,
    allowed: ["update", "disable", "delete", "resetPassword"],
  },
  {
    status: "disabled",
    isPasswordSetupRequired: false,
    disabledAt: new Date("2026-10-01T00:00:00Z"),
    deletedAt: null,
    allowed: ["update", "enable", "delete", "resetPassword"],
  },
  {
    status: "deleted",
    isPasswordSetupRequired: true,
    disabledAt: new Date("2026-10-01T00:00:00Z"),
    deletedAt: new Date("2026-10-02T00:00:00Z"),
    allowed: ["restore"],
  },
] as const;

// Super-administrator protection takes precedence over the target state's allowed operations.
function getExpectedRejection(
  state: (typeof STATE_CASES)[number],
  isSuperAdmin: boolean,
  operation: (typeof TARGET_OPERATIONS)[number],
) {
  if (isSuperAdmin) {
    return "USER_PROTECTED";
  }
  return state.allowed.some((allowed) => allowed === operation) ? null : "USER_STATE_CONFLICT";
}

const MUTATION_CASES = STATE_CASES.flatMap((state) =>
  [false, true].flatMap((isSuperAdmin) =>
    TARGET_OPERATIONS.map((operation) => ({
      state,
      isSuperAdmin,
      operation,
      rejection: getExpectedRejection(state, isSuperAdmin, operation),
    })),
  ),
);
const ALLOWED_CASES = MUTATION_CASES.filter((value) => value.rejection === null);
const REJECTED_CASES = MUTATION_CASES.filter((value) => value.rejection !== null);

it("covers all 48 target state and super-administrator operation combinations", () => {
  expect(STATE_CASES).toHaveLength(4);
  expect(TARGET_OPERATIONS).toHaveLength(6);
  expect(MUTATION_CASES).toHaveLength(48);
  expect(ALLOWED_CASES).toHaveLength(13);
  expect(REJECTED_CASES).toHaveLength(35);
});

// Expected changes follow the approved action matrix, independently of the production helper.
function expectedChanges(operation: UserOperation, isPasswordSetupRequired: boolean) {
  const changes = {
    update: { name: { from: "Target", to: "Renamed" } },
    disable: { disabled: { from: false, to: true } },
    enable: { disabled: { from: true, to: false } },
    delete: { deleted: { from: false, to: true } },
    restore: { deleted: { from: true, to: false } },
    resetPassword: isPasswordSetupRequired
      ? {}
      : { passwordSetupRequired: { from: false, to: true } },
  };
  return changes[operation];
}

// One operation stamps a lifecycle column and its reverse clears it; any other operation keeps it.
function getExpectedStamp(
  operation: UserOperation,
  stampedBy: UserOperation,
  clearedBy: UserOperation,
  current: Date | null,
  timestamp: unknown,
) {
  if (operation === stampedBy) {
    return timestamp;
  }
  if (operation === clearedBy) {
    return null;
  }
  return current;
}

it.each(ALLOWED_CASES)(
  "applies $operation to $state.status with one precise success audit",
  async ({ state, operation }) => {
    const target = await createTarget({
      isPasswordSetupRequired: state.isPasswordSetupRequired,
      disabledAt: state.disabledAt,
      deletedAt: state.deletedAt,
      updatedAt: new Date(0),
    });
    const before = await runtime.db.query.users.findFirst({ where: { id: target.id } });
    const { response, requestId } = await rawUserRequest(
      operation,
      operationInput(operation, target.id),
      actors.admin.cookie,
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual({ json: { userId: target.id } });
    const after = await runtime.db.query.users.findFirst({ where: { id: target.id } });
    const timestamp = expect.any(Date);
    expect(after).toMatchObject({
      ...before,
      name: operation === "update" ? "Renamed" : "Target",
      isPasswordSetupRequired: operation === "resetPassword" ? true : state.isPasswordSetupRequired,
      disabledAt: getExpectedStamp(operation, "disable", "enable", state.disabledAt, timestamp),
      deletedAt: getExpectedStamp(operation, "delete", "restore", state.deletedAt, timestamp),
      updatedAt: expect.any(Date),
    });
    expect(after?.updatedAt.getTime()).toBeGreaterThan(0);
    const entries = await readAudit(requestId);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      actorId: actors.admin.id,
      action: `user.${operation}`,
      targetType: "user",
      targetId: target.id,
      outcome: "success",
      errorCode: null,
      requestId,
      ipAddress: AUDIT_IP,
      userAgent: AUDIT_AGENT,
    });
    expect(entries[0]?.details).toStrictEqual({
      changes: expectedChanges(operation, state.isPasswordSetupRequired),
      ...(operation === "resetPassword" && { twoFactorCleared: false, passkeysRemoved: 0 }),
    });
    expect(JSON.stringify(entries).includes(NEW_PASSWORD)).toBe(false);
  },
);

it.each(REJECTED_CASES)(
  "rejects $operation on $state.status / protected=$isSuperAdmin with $rejection",
  async ({ state, isSuperAdmin, operation, rejection }) => {
    const target = await createTarget({
      isPasswordSetupRequired: state.isPasswordSetupRequired,
      disabledAt: state.disabledAt,
      deletedAt: state.deletedAt,
      isSuperAdmin,
    });
    const before = await runtime.db.query.users.findFirst({ where: { id: target.id } });
    const credentialBefore = await runtime.db.query.accounts.findFirst({
      columns: { password: true },
      where: { userId: target.id },
    });
    const { response, requestId } = await rawUserRequest(
      operation,
      operationInput(operation, target.id),
      actors.admin.cookie,
    );
    await expect(response.json()).resolves.toMatchObject({ json: { code: rejection } });
    expect(await runtime.db.query.users.findFirst({ where: { id: target.id } })).toStrictEqual(
      before,
    );
    const credentialAfter = await runtime.db.query.accounts.findFirst({
      columns: { password: true },
      where: { userId: target.id },
    });
    expect(credentialAfter?.password === credentialBefore?.password).toBe(true);
    const entries = await readAudit(requestId);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      action: `user.${operation}`,
      targetId: target.id,
      outcome: "failure",
      errorCode: rejection,
    });
    expect(entries[0]?.details).toStrictEqual({});
  },
);

it.each(TARGET_OPERATIONS)("rejects %s on the actor and on an unknown UUID", async (operation) => {
  const self = await signInActor(true);
  const before = await runtime.db.query.users.findFirst({ where: { id: self.id } });
  const protectedCall = await rawUserRequest(
    operation,
    operationInput(operation, self.id),
    self.cookie,
  );
  await expect(protectedCall.response.json()).resolves.toMatchObject({
    json: { code: "USER_PROTECTED" },
  });
  expect(await runtime.db.query.users.findFirst({ where: { id: self.id } })).toStrictEqual(before);
  expect(await readAudit(protectedCall.requestId)).toMatchObject([
    { outcome: "failure", errorCode: "USER_PROTECTED" },
  ]);
  const userId = crypto.randomUUID();
  const missingCall = await rawUserRequest(
    operation,
    operationInput(operation, userId),
    actors.admin.cookie,
  );
  expect(missingCall.response.status).toBe(404);
  await expect(missingCall.response.json()).resolves.toMatchObject({ json: { code: "NOT_FOUND" } });
  expect(await readAudit(missingCall.requestId)).toMatchObject([
    { targetId: userId, outcome: "failure", errorCode: "NOT_FOUND", details: {} },
  ]);
});

it("allows exactly one concurrent disable and audits the later state conflict", async () => {
  const target = await createTarget();
  const first = rpc();
  const second = rpc();
  const results = await Promise.allSettled([
    first.client.user.disable({ userId: target.id }),
    second.client.user.disable({ userId: target.id }),
  ]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  const rejected = results.filter((result) => result.status === "rejected");
  expect(rejected).toHaveLength(1);
  expect(rejected[0]?.reason).toMatchObject({ code: "USER_STATE_CONFLICT" });
  const entries = [...(await readAudit(first.requestId)), ...(await readAudit(second.requestId))];
  expect(entries).toHaveLength(2);
  expect(entries.map((entry) => entry.outcome).sort()).toStrictEqual(["failure", "success"]);
});

it("lists exact public rows with state precedence, stable sorting and scoped pagination correction", async () => {
  const prefix = crypto.randomUUID();
  const sameTime = new Date("2026-10-01T00:00:00Z");
  const active = await createTarget({
    name: `${prefix} Alpha`,
    createdAt: sameTime,
    isSuperAdmin: true,
  });
  const pending = await createTarget({
    name: `${prefix} Beta`,
    createdAt: sameTime,
    isPasswordSetupRequired: true,
  });
  const disabled = await createTarget({
    name: `${prefix} Gamma`,
    createdAt: new Date("2026-10-02T00:00:00Z"),
    disabledAt: new Date(),
    isPasswordSetupRequired: true,
  });
  const deleted = await createTarget({
    name: `${prefix} Deleted`,
    createdAt: new Date("2026-10-03T00:00:00Z"),
    deletedAt: new Date(),
    disabledAt: new Date(),
    isPasswordSetupRequired: true,
  });
  const { client, requestId } = rpc();
  const first = userSearchConfig.offsetOutput.parse(
    await client.user.list({ q: prefix, pageSize: 2 }),
  );
  expect(first.items.map((item) => item.id)).toStrictEqual([disabled.id, pending.id]);
  expect(first.pagination).toStrictEqual({
    page: 1,
    pageSize: 2,
    total: 3,
    pageCount: 2,
    hasNextPage: true,
    hasPreviousPage: false,
  });
  const corrected = userSearchConfig.offsetOutput.parse(
    await client.user.list({ q: prefix, page: 999, pageSize: 2 }),
  );
  expect(corrected.items).toStrictEqual([
    {
      id: active.id,
      name: active.name,
      email: active.email,
      status: "active",
      isSuperAdmin: true,
      twoFactorEnabled: false,
      roles: [],
      createdAt: sameTime.toISOString(),
      lastSignInAt: null,
    },
  ]);
  expect(corrected.pagination).toStrictEqual({
    page: 2,
    pageSize: 2,
    total: 3,
    pageCount: 2,
    hasNextPage: false,
    hasPreviousPage: true,
  });
  const states = [
    { status: "active", id: active.id },
    { status: "password-setup-required", id: pending.id },
    { status: "disabled", id: disabled.id },
    { status: "deleted", id: deleted.id },
  ] as const;
  expect(states).toHaveLength(4);
  for (const { status, id } of states) {
    const page = userSearchConfig.offsetOutput.parse(
      await client.user.list({
        q: prefix,
        filter: { combinator: "and", rules: [{ field: "status", operator: "=", value: status }] },
        page: 999,
        pageSize: 1,
      }),
    );
    expect(page.items.map((item) => ({ id: item.id, status: item.status }))).toStrictEqual([
      { id, status },
    ]);
    expect(page.pagination).toStrictEqual({
      page: 1,
      pageSize: 1,
      total: 1,
      pageCount: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  }
  const empty = userSearchConfig.offsetOutput.parse(
    await client.user.list({ q: crypto.randomUUID(), page: 999, pageSize: 101 }),
  );
  expect(empty).toStrictEqual({
    items: [],
    pagination: {
      page: 1,
      pageSize: 100,
      total: 0,
      pageCount: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  });
  expect(await readAudit(requestId)).toStrictEqual([]);
});

// Follow the delivered link so acknowledging the send alone cannot satisfy mail coverage.
async function resetFromMessage(email: string) {
  const messages = mailLines.filter((line) => line.to === email);
  expect(messages).toHaveLength(1);
  expect(messages[0]?.subject).toBe("Set your Tenon password");
  const text = messages[0]?.text;
  if (typeof text !== "string") {
    throw new Error("Expected a password setup message");
  }
  expect(text.includes(PASSWORD)).toBe(false);
  expect(text.includes(NEW_PASSWORD)).toBe(false);
  const link = /https?:\/\/\S+/.exec(text)?.[0];
  if (!link) {
    throw new Error("Expected a password setup link");
  }
  const url = new URL(link);
  const opened = await mailRuntime.request(createAuthRequest(url.pathname + url.search));
  expect(opened.status).toBe(302);
  const redirect = new URL(opened.headers.get("location") ?? "");
  expect(redirect.pathname).toBe("/reset-password");
  const token = redirect.searchParams.get("token");
  expect(Boolean(token)).toBe(true);
  const password = crypto.randomUUID();
  const completed = await mailRuntime.request(
    createAuthRequest("/api/auth/reset-password", { token, newPassword: password }),
  );
  expect(completed.status).toBe(200);
  const signedIn = await mailRuntime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      { "x-real-ip": "203.0.113." + actorIp++ },
    ),
  );
  expect(signedIn.status).toBe(200);
  await expect(signedIn.json()).resolves.toMatchObject({
    user: { isPasswordSetupRequired: false },
  });
}

it("separates creation from its usable setup email request", async () => {
  const email = crypto.randomUUID() + "@example.test";
  const { client, requestId } = rpc(actors.admin.cookie, mailRuntime);
  const before = Date.now();
  const created = await client.user.create({
    name: "Mailed member",
    email,
    password: PASSWORD,
  });
  await client.user.sendSetupEmail({ userId: created.userId });
  const after = Date.now();
  const verification = await runtime.db.query.verifications.findFirst({
    columns: { expiresAt: true },
    where: { value: created.userId },
  });
  expect(verification?.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 3_600_000);
  expect(verification?.expiresAt.getTime()).toBeLessThanOrEqual(after + 3_600_000);
  expect(await readAudit(requestId)).toMatchObject([
    { action: "user.create", outcome: "success" },
    { action: "user.sendSetupEmail", outcome: "success", details: { setupEmailRequested: true } },
  ]);
  await resetFromMessage(email);
});

it("sends one usable setup email after resetting an existing account", async () => {
  const target = await createTarget();
  const { client, requestId } = rpc(actors.admin.cookie, mailRuntime);
  await expect(
    client.user.resetPassword({
      userId: target.id,
      newPassword: NEW_PASSWORD,
      sendSetupEmail: true,
    }),
  ).resolves.toStrictEqual({ userId: target.id });
  expect(await readAudit(requestId)).toMatchObject([
    { action: "user.resetPassword", outcome: "success" },
  ]);
  await resetFromMessage(target.email);
});

it("preserves a successful credential reset when its post-commit setup-mail SDK call fails", async () => {
  const target = await createTarget();
  const cause = new Error("Reset setup SDK diagnostic");
  const sdk = vi.spyOn(mailRuntime.auth.api, "requestPasswordReset").mockRejectedValueOnce(cause);
  const diagnostics = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const operation = rpc(actors.admin.cookie, mailRuntime);
    await expect(
      operation.client.user.resetPassword({
        userId: target.id,
        newPassword: NEW_PASSWORD,
        sendSetupEmail: true,
      }),
    ).resolves.toStrictEqual({ userId: target.id });
    const credential = await runtime.db.query.accounts.findFirst({
      columns: { password: true },
      where: { userId: target.id, providerId: "credential" },
    });
    expect(await verifyPassword(runtime.auth, credential?.password ?? "", NEW_PASSWORD)).toBe(true);
    expect(await readAudit(operation.requestId)).toMatchObject([
      {
        outcome: "success",
        errorCode: null,
        details: {
          changes: { passwordSetupRequired: { from: false, to: true } },
          twoFactorCleared: false,
          passkeysRemoved: 0,
        },
      },
    ]);
    expect(diagnostics).toHaveBeenCalledTimes(1);
    expect(String(diagnostics.mock.calls[0]?.[0])).toContain("Reset setup SDK diagnostic");
  } finally {
    sdk.mockRestore();
    diagnostics.mockRestore();
  }
});

it("audits unavailable setup-email requests without changing users, credentials or verifications", async () => {
  for (const isDisabled of [false, true]) {
    const target = await createTarget({ disabledAt: isDisabled ? new Date() : null });
    const before = await runtime.db.query.users.findFirst({ where: { id: target.id } });
    const credential = await runtime.db.query.accounts.findFirst({
      columns: { password: true },
      where: { userId: target.id },
    });
    const operation = rpc(actors.admin.cookie, isDisabled ? mailRuntime : runtime);
    await expect(
      operation.client.user.resetPassword({
        userId: target.id,
        newPassword: NEW_PASSWORD,
        sendSetupEmail: true,
      }),
    ).rejects.toMatchObject({ code: "SETUP_EMAIL_UNAVAILABLE" });
    expect(await runtime.db.query.users.findFirst({ where: { id: target.id } })).toStrictEqual(
      before,
    );
    const after = await runtime.db.query.accounts.findFirst({
      columns: { password: true },
      where: { userId: target.id },
    });
    expect(after?.password === credential?.password).toBe(true);
    expect(
      await runtime.db.query.verifications.findMany({
        columns: { id: true },
        where: { value: target.id },
      }),
    ).toStrictEqual([]);
    expect(mailLines.filter((line) => line.to === target.email)).toStrictEqual([]);
    expect(await readAudit(operation.requestId)).toMatchObject([
      { outcome: "failure", errorCode: "SETUP_EMAIL_UNAVAILABLE", details: {} },
    ]);
  }
});

// Sign in through auth and issue a real reset token before a management operation invalidates them.
async function createAccess(target: Awaited<ReturnType<typeof createTarget>>) {
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: target.email, password: target.password },
      { "x-real-ip": "203.0.113." + actorIp++ },
    ),
  );
  expect(response.status).toBe(200);
  await mailRuntime.auth.api.requestPasswordReset({
    body: { email: target.email, redirectTo: "/reset-password" },
  });
  const verification = await runtime.db.query.verifications.findFirst({
    columns: { identifier: true },
    where: { value: target.id },
  });
  if (!verification?.identifier.startsWith("reset-password:")) {
    throw new Error("Expected a reset verification");
  }
  return {
    cookie: getSessionCookie(response),
    token: verification.identifier.slice("reset-password:".length),
  };
}

const REVOKING_OPERATIONS = ["disable", "delete", "resetPassword"] as const;

it("retains all three revoking user operations", () => {
  expect(REVOKING_OPERATIONS).toHaveLength(3);
});

it.each(REVOKING_OPERATIONS)(
  "rejects an in-flight setup write after user.%s revokes its session",
  async (operation) => {
    const target = await createTarget({ isPasswordSetupRequired: true });
    const access = await createAccess(target);
    const oldRequestPassword = crypto.randomUUID();
    const hashing = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const password = (await runtime.auth.$context).password;
    const originalHash = password.hash;
    // Pause only the real self-service hash result, after request authorization and before its write.
    vi.spyOn(password, "hash").mockImplementation(async (value) => {
      const hash = await originalHash(value);
      if (value === oldRequestPassword) {
        hashing.resolve();
        await release.promise;
      }
      return hash;
    });
    const setupResult = Promise.allSettled([
      rpc(access.cookie).client.account.completePasswordSetup({ newPassword: oldRequestPassword }),
    ]);
    await hashing.promise;
    const management = rpc();
    let expectedUser;
    let expectedCredential;
    try {
      if (operation === "resetPassword") {
        await management.client.user.resetPassword({
          userId: target.id,
          newPassword: NEW_PASSWORD,
        });
      } else {
        await management.client.user[operation]({ userId: target.id });
      }
      await expect(rpc(access.cookie).client.account.me()).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
      expectedUser = await runtime.db.query.users.findFirst({ where: { id: target.id } });
      expectedCredential = await runtime.db.query.accounts.findFirst({
        columns: { password: true },
        where: { userId: target.id, providerId: "credential" },
      });
    } finally {
      release.resolve();
    }
    expect(await setupResult).toMatchObject([
      { status: "rejected", reason: { code: "UNAUTHORIZED" } },
    ]);
    expect(await runtime.db.query.users.findFirst({ where: { id: target.id } })).toStrictEqual(
      expectedUser,
    );
    const actualCredential = await runtime.db.query.accounts.findFirst({
      columns: { password: true },
      where: { userId: target.id, providerId: "credential" },
    });
    expect(actualCredential?.password === expectedCredential?.password).toBe(true);
    expect(await readAudit(management.requestId)).toMatchObject([
      { action: `user.${operation}`, outcome: "success" },
    ]);
    if (operation !== "resetPassword") {
      await management.client.user[operation === "disable" ? "enable" : "restore"]({
        userId: target.id,
      });
    }
    const keptPassword = operation === "resetPassword" ? NEW_PASSWORD : PASSWORD;
    const keptLogin = await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: target.email, password: keptPassword },
        { "x-real-ip": "203.0.113." + actorIp++ },
      ),
    );
    expect(keptLogin.status).toBe(200);
    const rejectedLogin = await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: target.email, password: oldRequestPassword },
        { "x-real-ip": "203.0.113." + actorIp++ },
      ),
    );
    expect(rejectedLogin.status).toBe(401);
  },
);

it("allows only one concurrent setup from the same session and keeps its winning password", async () => {
  const target = await createTarget({ isPasswordSetupRequired: true });
  const access = await createAccess(target);
  const passwords = [crypto.randomUUID(), crypto.randomUUID()];
  expect(passwords).toHaveLength(2);
  const client = rpc(access.cookie).client;
  const results = await Promise.allSettled(
    passwords.map((newPassword) => client.account.completePasswordSetup({ newPassword })),
  );
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((result) => result.status === "rejected")).toMatchObject([
    { reason: { code: "PASSWORD_SETUP_NOT_REQUIRED" } },
  ]);
  await expect(client.account.me()).resolves.toMatchObject({
    id: target.id,
    isPasswordSetupRequired: false,
  });
  for (const [index, password] of passwords.entries()) {
    const response = await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: target.email, password },
        { "x-real-ip": "203.0.113." + actorIp++ },
      ),
    );
    expect(response.status).toBe(results[index]?.status === "fulfilled" ? 200 : 401);
  }
});

it.each(REVOKING_OPERATIONS)(
  "invalidates every old session and reset token after user.%s",
  async (operation) => {
    const target = await createTarget();
    const access = await createAccess(target);
    const secondSession = await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: target.email, password: target.password },
        { "x-real-ip": "203.0.113." + actorIp++ },
      ),
    );
    expect(secondSession.status).toBe(200);
    const result = await rawUserRequest(
      operation,
      operationInput(operation, target.id),
      actors.admin.cookie,
    );
    expect(result.response.status).toBe(200);
    await expect(rpc(access.cookie).client.account.me()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(rpc(getSessionCookie(secondSession)).client.account.me()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(
      await runtime.db.query.sessions.findMany({
        columns: { id: true },
        where: { userId: target.id },
      }),
    ).toStrictEqual([]);
    expect(
      await runtime.db.query.verifications.findMany({
        columns: { id: true },
        where: { value: target.id },
      }),
    ).toStrictEqual([]);
    const reset = await runtime.request(
      createAuthRequest("/api/auth/reset-password", {
        token: access.token,
        newPassword: crypto.randomUUID(),
      }),
    );
    expect(reset.status).toBe(400);
    await expect(reset.json()).resolves.toMatchObject({ code: "INVALID_TOKEN" });
  },
);

it.each(["disable", "delete"] as const)(
  "does not revive sessions when reversing user.%s",
  async (operation) => {
    const target = await createTarget();
    const access = await createAccess(target);
    expect(
      (await rawUserRequest(operation, { userId: target.id }, actors.admin.cookie)).response.status,
    ).toBe(200);
    const reverse = operation === "disable" ? "enable" : "restore";
    expect(
      (await rawUserRequest(reverse, { userId: target.id }, actors.admin.cookie)).response.status,
    ).toBe(200);
    await expect(rpc(access.cookie).client.account.me()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    const reset = await runtime.request(
      createAuthRequest("/api/auth/reset-password", {
        token: access.token,
        newPassword: crypto.randomUUID(),
      }),
    );
    expect(reset.status).toBe(400);
  },
);

it("restores a deleted disabled account without clearing disabled or pending setup state", async () => {
  const target = await createTarget({ isPasswordSetupRequired: true });
  const { client } = rpc();
  await client.user.disable({ userId: target.id });
  const disabled = await runtime.db.query.users.findFirst({
    columns: { disabledAt: true },
    where: { id: target.id },
  });
  await client.user.delete({ userId: target.id });
  await client.user.restore({ userId: target.id });
  expect(
    await runtime.db.query.users.findFirst({
      columns: { disabledAt: true, deletedAt: true, isPasswordSetupRequired: true },
      where: { id: target.id },
    }),
  ).toStrictEqual({
    disabledAt: disabled?.disabledAt,
    deletedAt: null,
    isPasswordSetupRequired: true,
  });
  const denied = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: target.email, password: PASSWORD },
      { "x-real-ip": "203.0.113." + actorIp++ },
    ),
  );
  expect(denied.status).toBe(403);
  await expect(denied.json()).resolves.toMatchObject({ code: "ACCOUNT_DISABLED" });
});

it("replaces the initial password, retains disablement and permits the new password after enabling", async () => {
  const target = await createTarget({ disabledAt: new Date("2026-10-01T00:00:00Z") });
  const reset = rpc();
  await reset.client.user.resetPassword({ userId: target.id, newPassword: NEW_PASSWORD });
  expect(
    await runtime.db.query.users.findFirst({
      columns: { disabledAt: true, isPasswordSetupRequired: true },
      where: { id: target.id },
    }),
  ).toStrictEqual({ disabledAt: new Date("2026-10-01T00:00:00Z"), isPasswordSetupRequired: true });
  await reset.client.user.enable({ userId: target.id });
  const previous = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: target.email, password: PASSWORD },
      { "x-real-ip": "203.0.113." + actorIp++ },
    ),
  );
  expect(previous.status).toBe(401);
  const next = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: target.email, password: NEW_PASSWORD },
      { "x-real-ip": "203.0.113." + actorIp++ },
    ),
  );
  expect(next.status).toBe(200);
  await expect(rpc(getSessionCookie(next)).client.account.me()).resolves.toMatchObject({
    id: target.id,
    isPasswordSetupRequired: true,
  });
});

it.each(REVOKING_OPERATIONS)(
  "rolls back account, password, sessions and token changes when user.%s cannot insert its audit",
  async (operation) => {
    const diagnostic = vi.spyOn(console, "error").mockImplementation(() => {});
    const target = await createTarget();
    const access = await createAccess(target);
    const before = await runtime.db.query.users.findFirst({ where: { id: target.id } });
    const credential = await runtime.db.query.accounts.findFirst({
      columns: { password: true },
      where: { userId: target.id },
    });
    const sessionRows = await runtime.db.query.sessions.findMany({
      columns: { id: true },
      where: { userId: target.id },
    });
    const tokenRows = await runtime.db.query.verifications.findMany({
      columns: { id: true },
      where: { value: target.id },
    });
    await runtime.pool.query(
      "alter table audit_logs add constraint user_audit_test_reject_check check (action not in ('user.disable', 'user.delete', 'user.resetPassword')) not valid",
    );
    try {
      const result = await rawUserRequest(
        operation,
        operationInput(operation, target.id),
        actors.admin.cookie,
      );
      expect(result.response.status).toBe(500);
      await expect(result.response.json()).resolves.toMatchObject({
        json: { code: "INTERNAL_SERVER_ERROR" },
      });
      expect(await runtime.db.query.users.findFirst({ where: { id: target.id } })).toStrictEqual(
        before,
      );
      const after = await runtime.db.query.accounts.findFirst({
        columns: { password: true },
        where: { userId: target.id },
      });
      expect(after?.password === credential?.password).toBe(true);
      expect(
        await runtime.db.query.sessions.findMany({
          columns: { id: true },
          where: { userId: target.id },
        }),
      ).toStrictEqual(sessionRows);
      expect(
        await runtime.db.query.verifications.findMany({
          columns: { id: true },
          where: { value: target.id },
        }),
      ).toStrictEqual(tokenRows);
      expect(await readAudit(result.requestId)).toStrictEqual([]);
      await expect(rpc(access.cookie).client.account.me()).resolves.toMatchObject({
        id: target.id,
      });
      const reset = await runtime.request(
        createAuthRequest("/api/auth/reset-password", {
          token: access.token,
          newPassword: crypto.randomUUID(),
        }),
      );
      expect(reset.status).toBe(200);
      expect(diagnostic).toHaveBeenCalledTimes(1);
    } finally {
      await runtime.pool.query(
        "alter table audit_logs drop constraint user_audit_test_reject_check",
      );
    }
  },
);

it("rolls back a new credential user and sends no email when its creation audit cannot be inserted", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const email = crypto.randomUUID() + "@example.test";
  const operation = rpc(actors.admin.cookie, mailRuntime);
  await runtime.pool.query(
    "alter table audit_logs add constraint user_audit_test_reject_check check (false) not valid",
  );
  try {
    await expect(
      operation.client.user.create({
        name: "Rollback creation",
        email,
        password: PASSWORD,
      }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(await runtime.db.query.users.findFirst({ where: { email } })).toBeUndefined();
    expect(await readAudit(operation.requestId)).toStrictEqual([]);
    expect(mailLines.filter((line) => line.to === email)).toStrictEqual([]);
  } finally {
    await runtime.pool.query("alter table audit_logs drop constraint user_audit_test_reject_check");
  }
});

it("accepts the exact name and initial-password bounds through RPC and sign-in", async () => {
  const cases = [
    { name: "a", password: "x".repeat(8) },
    { name: "a".repeat(100), password: "x".repeat(128) },
  ];
  expect(cases).toHaveLength(2);
  for (const input of cases) {
    const email = crypto.randomUUID() + "@example.test";
    const created = await rpc().client.user.create({ ...input, email });
    const signedIn = await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email, password: input.password },
        { "x-real-ip": "203.0.113." + actorIp++ },
      ),
    );
    expect(signedIn.status).toBe(200);
    await expect(signedIn.json()).resolves.toMatchObject({
      user: { id: created.userId, name: input.name, isPasswordSetupRequired: true },
    });
  }
});

it("rejects creation bounds and undeclared fields before any user or audit insert", async () => {
  const invalid = [
    { name: " ", password: PASSWORD },
    { name: "a".repeat(101), password: PASSWORD },
    { name: "Member", password: "x".repeat(7) },
    { name: "Member", password: "x".repeat(129) },
    { name: "Member", password: PASSWORD, isSuperAdmin: true },
    { name: "Member", password: PASSWORD, sendSetupEmail: "true" },
  ];
  expect(invalid).toHaveLength(6);
  for (const input of invalid) {
    const email = crypto.randomUUID() + "@example.test";
    const result = await rawUserRequest("create", { ...input, email }, actors.admin.cookie);
    expect(result.response.status).toBe(400);
    await expect(result.response.json()).resolves.toMatchObject({ json: { code: "BAD_REQUEST" } });
    expect(await runtime.db.query.users.findFirst({ where: { email } })).toBeUndefined();
    expect(await readAudit(result.requestId)).toStrictEqual([]);
  }
});

it("rejects extra account-state input on every write without touching the target", async () => {
  const target = await createTarget();
  const before = await runtime.db.query.users.findFirst({ where: { id: target.id } });
  const writes = OPERATIONS.filter((operation) => operation !== "list");
  expect(writes).toHaveLength(7);
  for (const operation of writes) {
    const result = await rawUserRequest(
      operation,
      { ...operationInput(operation, target.id), isSuperAdmin: true },
      actors.admin.cookie,
    );
    expect(result.response.status).toBe(400);
    expect(await readAudit(result.requestId)).toStrictEqual([]);
  }
  expect(await runtime.db.query.users.findFirst({ where: { id: target.id } })).toStrictEqual(
    before,
  );
});

it("maps a concurrent email uniqueness collision to one creation and one audited EMAIL_TAKEN", async () => {
  const email = crypto.randomUUID() + "@example.test";
  const first = rpc();
  const second = rpc();
  const input = { name: "Concurrent member", email, password: PASSWORD };
  const results = await Promise.allSettled([
    first.client.user.create(input),
    second.client.user.create(input),
  ]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  const rejected = results.filter((result) => result.status === "rejected");
  expect(rejected).toHaveLength(1);
  expect(rejected[0]?.reason).toMatchObject({ code: "EMAIL_TAKEN" });
  expect(
    await runtime.db.query.users.findMany({ columns: { id: true }, where: { email } }),
  ).toHaveLength(1);
  const entries = [...(await readAudit(first.requestId)), ...(await readAudit(second.requestId))];
  expect(entries).toHaveLength(2);
  expect(entries.map((entry) => entry.outcome).sort()).toStrictEqual(["failure", "success"]);
  expect(entries.filter((entry) => entry.outcome === "failure")[0]?.details).toStrictEqual({
    email,
  });
});

it("keeps unchanged rename and pending reset fields out of audit changes", async () => {
  const target = await createTarget({ isPasswordSetupRequired: true });
  const rename = rpc();
  await rename.client.user.update({ userId: target.id, name: target.name });
  expect((await readAudit(rename.requestId))[0]?.details).toStrictEqual({ changes: {} });
  const reset = rpc();
  await reset.client.user.resetPassword({ userId: target.id, newPassword: NEW_PASSWORD });
  expect((await readAudit(reset.requestId))[0]?.details).toStrictEqual({
    changes: {},
    twoFactorCleared: false,
    passkeysRemoved: 0,
  });
});

it("removes every passkey of the reset target in the reset transaction and records the count", async () => {
  const target = await createTarget();
  const bystander = await createTarget();
  const passkey = (userId: string) => ({
    userId,
    name: "Seeded",
    publicKey: "public-key",
    credentialID: crypto.randomUUID(),
    counter: 0,
    deviceType: "multiDevice",
    backedUp: true,
  });
  await runtime.db
    .insert(passkeys)
    .values([passkey(target.id), passkey(target.id), passkey(bystander.id)]);
  const reset = rpc();
  await reset.client.user.resetPassword({ userId: target.id, newPassword: NEW_PASSWORD });
  expect(await runtime.db.$count(passkeys, eq(passkeys.userId, target.id))).toBe(0);
  expect(await runtime.db.$count(passkeys, eq(passkeys.userId, bystander.id))).toBe(1);
  expect((await readAudit(reset.requestId))[0]?.details).toMatchObject({ passkeysRemoved: 2 });
});

it("searches literal percent, underscore and backslash in names and case-insensitive email text", async () => {
  const prefix = crypto.randomUUID();
  const literal = await createTarget({ name: prefix + " 100%_\\Real" });
  await createTarget({ name: prefix + " 100 other" });
  const { client } = rpc();
  const byName = userSearchConfig.offsetOutput.parse(
    await client.user.list({ q: "  " + prefix.toUpperCase() + " 100%_\\  " }),
  );
  expect(byName.items.map((item) => item.id)).toStrictEqual([literal.id]);
  expect(byName.pagination.total).toBe(1);
  const byEmail = userSearchConfig.offsetOutput.parse(
    await client.user.list({ q: literal.email.toUpperCase() }),
  );
  expect(byEmail.items.map((item) => item.id)).toStrictEqual([literal.id]);
  expect(byEmail.pagination.total).toBe(1);
});

it("combines advanced text/date filters with the same unified condition scope in count and corrected rows", async () => {
  const prefix = crypto.randomUUID();
  const selected = await createTarget({
    name: prefix + " Alpha",
    createdAt: new Date("2026-10-01T00:00:00Z"),
  });
  await createTarget({ name: prefix + " Beta", createdAt: new Date("2026-10-02T00:00:00Z") });
  await createTarget({
    name: prefix + " Alpha deleted",
    createdAt: new Date("2026-10-01T00:00:00Z"),
    deletedAt: new Date(),
  });
  const { client } = rpc();
  const page = userSearchConfig.offsetOutput.parse(
    await client.user.list({
      q: prefix,
      page: 999,
      pageSize: 1,
      filter: {
        combinator: "and",
        rules: [
          { field: "status", operator: "=", value: "active" },
          { field: "email", operator: "=", value: selected.email.toUpperCase() },
          {
            combinator: "or",
            rules: [
              { field: "name", operator: "contains", value: "alpha" },
              {
                field: "createdAt",
                operator: "between",
                value: ["2026-10-01T00:00:00Z", "2026-10-02T00:00:00Z"],
              },
            ],
          },
        ],
      },
    }),
  );
  expect(page.items.map((item) => item.id)).toStrictEqual([selected.id]);
  expect(page.pagination).toStrictEqual({
    page: 1,
    pageSize: 1,
    total: 1,
    pageCount: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const byDate = userSearchConfig.offsetOutput.parse(
    await client.user.list({
      q: prefix,
      filter: {
        combinator: "and",
        rules: [
          {
            field: "createdAt",
            operator: "between",
            value: ["2026-10-01T00:00:00Z", "2026-10-02T00:00:00Z"],
          },
        ],
      },
    }),
  );
  expect(byDate.items.map((item) => item.id)).toStrictEqual([selected.id]);
  expect(byDate.pagination.total).toBe(1);
  const invalid = await rawUserRequest(
    "list",
    {
      filter: { combinator: "and", rules: [{ field: "isSuperAdmin", operator: "=", value: true }] },
    },
    actors.admin.cookie,
  );
  expect(invalid.response.status).toBe(400);
  expect(await readAudit(invalid.requestId)).toStrictEqual([]);
});

it("uses the ID as a stable tie-breaker when names match in either sort direction", async () => {
  const name = crypto.randomUUID() + " Same";
  const first = await createTarget({ name });
  const second = await createTarget({ name });
  const ids = [first.id, second.id].sort();
  const client = rpc().client;
  expect(
    userSearchConfig.offsetOutput
      .parse(await client.user.list({ q: name, sort: "name" }))
      .items.map((item) => item.id),
  ).toStrictEqual(ids);
  expect(
    userSearchConfig.offsetOutput
      .parse(await client.user.list({ q: name, sort: "-name" }))
      .items.map((item) => item.id),
  ).toStrictEqual([...ids].reverse());
});

it("applies the actual 100-row upper bound and retains scoped totals when correcting the last page", async () => {
  const prefix = crypto.randomUUID();
  await runtime.db.insert(users).values(
    Array.from({ length: 101 }, (_, index) => ({
      name: prefix + " " + index,
      email: crypto.randomUUID() + "@example.test",
    })),
  );
  const client = rpc().client;
  const first = userSearchConfig.offsetOutput.parse(
    await client.user.list({ q: prefix, pageSize: 101 }),
  );
  expect(first.items).toHaveLength(100);
  expect(first.pagination).toStrictEqual({
    page: 1,
    pageSize: 100,
    total: 101,
    pageCount: 2,
    hasNextPage: true,
    hasPreviousPage: false,
  });
  const last = userSearchConfig.offsetOutput.parse(
    await client.user.list({ q: prefix, pageSize: 101, page: 999 }),
  );
  expect(last.items).toHaveLength(1);
  expect(last.pagination).toStrictEqual({
    page: 2,
    pageSize: 100,
    total: 101,
    pageCount: 2,
    hasNextPage: false,
    hasPreviousPage: true,
  });
});

it("returns the four creation/target HTTP errors with independent wire numbers, kinds and status expectations", async () => {
  const active = await createTarget();
  const disabled = await createTarget({ disabledAt: new Date() });
  const deleted = await createTarget({ deletedAt: new Date() });
  const cases = [
    {
      operation: "update",
      input: { userId: actors.admin.id, name: "Protected" },
      code: "USER_PROTECTED",
      codeNumber: 21001,
      kind: "forbidden",
      status: 403,
    },
    {
      operation: "disable",
      input: { userId: disabled.id },
      code: "USER_STATE_CONFLICT",
      codeNumber: 21002,
      kind: "conflict",
      status: 409,
    },
    {
      operation: "create",
      input: { name: "Duplicate", email: active.email, password: PASSWORD },
      code: "EMAIL_TAKEN",
      codeNumber: 21003,
      kind: "conflict",
      status: 409,
    },
    {
      operation: "create",
      input: { name: "Deleted duplicate", email: deleted.email, password: PASSWORD },
      code: "EMAIL_BELONGS_TO_DELETED_USER",
      codeNumber: 21004,
      kind: "conflict",
      status: 409,
    },
  ];
  expect(cases).toHaveLength(4);
  for (const expected of cases) {
    const { response, requestId } = await rawUserRequest(
      expected.operation,
      expected.input,
      actors.admin.cookie,
    );
    expect.soft(response.status).toBe(expected.status);
    await expect(response.json()).resolves.toMatchObject({
      json: {
        code: expected.code,
        data: {
          tenon: {
            code: expected.code,
            codeNumber: expected.codeNumber,
            kind: expected.kind,
            requestId,
          },
        },
      },
    });
  }
});

it("applies the complete status expression after positive deleted opt-in in both pagination modes", async () => {
  const prefix = crypto.randomUUID();
  const active = await createTarget({ name: prefix + " Alice" });
  await createTarget({ name: prefix + " Bob" });
  const disabled = await createTarget({
    name: prefix + " Disabled",
    disabledAt: new Date(),
    isPasswordSetupRequired: true,
  });
  const deleted = await createTarget({
    name: prefix + " Deleted",
    deletedAt: new Date(),
    disabledAt: new Date(),
    isPasswordSetupRequired: true,
  });
  const { client } = rpc();
  const filter = userSearchConfig.input.parse({
    filter: {
      combinator: "or",
      rules: [
        { field: "status", operator: "=", value: "deleted" },
        { field: "name", operator: "contains", value: "Alice" },
      ],
    },
  }).filter;
  const offset = userSearchConfig.offsetOutput.parse(
    await client.user.list({ q: prefix, filter, page: 999, pageSize: 1, sort: "name" }),
  );
  expect(offset.pagination.total).toBe(2);
  expect(offset.items.map((item) => item.id)).toStrictEqual([deleted.id]);
  const first = userSearchConfig.cursorOutput.parse(
    await client.user.list({ pagination: "cursor", q: prefix, filter, pageSize: 1, sort: "name" }),
  );
  expect(first.items.map((item) => item.id)).toStrictEqual([active.id]);
  const next = userSearchConfig.cursorOutput.parse(
    await client.user.list({
      pagination: "cursor",
      q: prefix,
      filter,
      pageSize: 1,
      sort: "name",
      after: first.pagination.endCursor ?? undefined,
    }),
  );
  expect(next.items.map((item) => ({ id: item.id, status: item.status }))).toStrictEqual([
    { id: deleted.id, status: "deleted" },
  ]);
  expect(next.pagination.hasPreviousPage).toBe(true);
  const previous = userSearchConfig.cursorOutput.parse(
    await client.user.list({
      pagination: "cursor",
      q: prefix,
      filter,
      pageSize: 1,
      sort: "name",
      before: next.pagination.startCursor ?? undefined,
    }),
  );
  expect(previous.items.map((item) => item.id)).toStrictEqual([active.id]);
  const negative = userSearchConfig.offsetOutput.parse(
    await client.user.list({
      q: prefix,
      filter: {
        combinator: "and",
        rules: [{ field: "status", operator: "notIn", value: ["active"] }],
      },
    }),
  );
  expect(negative.items.map((item) => ({ id: item.id, status: item.status }))).toStrictEqual([
    { id: disabled.id, status: "disabled" },
  ]);
  const negativeEquality = userSearchConfig.offsetOutput.parse(
    await client.user.list({
      q: prefix,
      filter: { combinator: "and", rules: [{ field: "status", operator: "!=", value: "active" }] },
    }),
  );
  expect(negativeEquality.items.map((item) => item.id)).toStrictEqual([disabled.id]);
  const scopedCursor = userSearchConfig.cursorOutput.parse(
    await client.user.list({
      pagination: "cursor",
      q: prefix,
      sort: "name",
      after: first.pagination.endCursor ?? undefined,
      filter: {
        combinator: "and",
        rules: [
          { combinator: "or", rules: [{ field: "status", operator: "in", value: ["deleted"] }] },
        ],
      },
    }),
  );
  expect(scopedCursor.items.map((item) => item.id)).toStrictEqual([deleted.id]);
  expect(scopedCursor.pagination.hasPreviousPage).toBe(false);
  const emptyCursor = userSearchConfig.cursorOutput.parse(
    await client.user.list({
      pagination: "cursor",
      q: prefix,
      filter,
      sort: "name",
      after: next.pagination.endCursor ?? undefined,
    }),
  );
  expect(emptyCursor.items).toStrictEqual([]);
  expect(emptyCursor.pagination.startCursor).toBeNull();
  expect(emptyCursor.pagination.endCursor).toBeNull();
  expect(emptyCursor.pagination.hasPreviousPage).toBe(true);

  const restrictive = userSearchConfig.offsetOutput.parse(
    await client.user.list({
      q: prefix,
      filter: {
        combinator: "and",
        rules: [
          { field: "status", operator: "in", value: ["deleted", "disabled"] },
          { field: "name", operator: "contains", value: "Disabled" },
        ],
      },
    }),
  );
  expect(restrictive.items.map((item) => item.id)).toStrictEqual([disabled.id]);
});

const invalidListModes = [
  { after: "a" },
  { pagination: "offset", before: "b" },
  { pagination: "cursor", page: 1 },
  { pagination: "cursor", after: "a", before: "b" },
  { pagination: "unknown" },
];
it("retains five malformed endpoint pagination modes", () => {
  expect(invalidListModes).toHaveLength(5);
});
it.each(invalidListModes)("rejects mode misuse through the real endpoint %j", async (input) => {
  const result = await rawUserRequest("list", input, actors.admin.cookie);
  expect(result.response.status).toBe(400);
});

describe("role assignment and setup email", () => {
  let runtime: ReturnType<typeof createTestRuntime>;
  let mailRuntime: ReturnType<typeof createTestRuntime>;
  let passwordHash: string;
  const PASSWORD = crypto.randomUUID();
  const mailLines: { to?: unknown; subject?: unknown; text?: unknown }[] = [];
  const mailLog: Logger = {
    child: () => mailLog,
    error: () => {},
    warn: () => {},
    info: (_message, fields) => mailLines.push({ ...fields }),
    debug: () => {},
  };
  let actors: Record<
    "admin" | "ordinary" | "creator" | "pending" | "disabled" | "deleted",
    { id: string; cookie: string }
  >;
  let actorIp = 40;
  beforeAll(async () => {
    const database = await createTestDatabase(inject("databaseServerUrl"));
    runtime = createTestRuntime({ databaseUrl: database.url });
    mailRuntime = createTestRuntime({ databaseUrl: database.url, mailLog });
    passwordHash = await hashPassword(runtime.auth, PASSWORD);
    actors = {
      admin: await signIn(true),
      ordinary: await signIn(false),
      creator: await signIn(false),
      pending: await signIn(true, true),
      disabled: await signIn(true),
      deleted: await signIn(true),
    };
    await runtime.db
      .update(users)
      .set({ disabledAt: new Date() })
      .where(eq(users.id, actors.disabled.id));
    await runtime.db
      .update(users)
      .set({ deletedAt: new Date() })
      .where(eq(users.id, actors.deleted.id));
    const permissionRole = await seedRole([PERMISSION.USER.READ, PERMISSION.USER.CREATE]);
    await runtime.db
      .insert(userRoles)
      .values({ userId: actors.creator.id, roleId: permissionRole.id });
    return async () => {
      await runtime.pool.end();
      await mailRuntime.pool.end();
      await database.drop();
    };
  });
  // Actors sign in once; every RPC must re-read their current state and grants using the same cookie.
  async function signIn(isSuperAdmin: boolean, isPasswordSetupRequired = false) {
    const user = await target({ isSuperAdmin, isPasswordSetupRequired });
    const response = await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: user.email, password: PASSWORD },
        { "x-real-ip": `203.0.113.${actorIp++}` },
      ),
    );
    expect(response.status).toBe(200);
    return { id: user.id, cookie: getSessionCookie(response) };
  }
  // Credentials use the real shared hash and user rows carry each business state under test.
  async function target(fields: Partial<typeof users.$inferInsert> = {}) {
    const email = `${crypto.randomUUID()}@example.test`;
    const user = await runtime.db.transaction((tx) =>
      insertCredentialUser(tx, { name: "Assigned", email, passwordHash }),
    );
    await runtime.db
      .update(users)
      .set({ isPasswordSetupRequired: false, ...fields })
      .where(eq(users.id, user.id));
    return { ...user, email };
  }
  async function seedRole(permissions: readonly string[] = []) {
    const key = crypto.randomUUID();
    const [role] = await runtime.db
      .insert(roles)
      .values({ key, name: { en: key, "zh-CN": "中文" + key } })
      .returning();
    if (!role) {
      throw new Error("Missing role fixture");
    }
    if (permissions.length) {
      await runtime.db
        .insert(rolePermissions)
        .values(permissions.map((permission) => ({ roleId: role.id, permission })));
    }
    return role;
  }
  function rpc(withMail = false, cookie = actors.admin.cookie) {
    const requestId = crypto.randomUUID();
    return {
      requestId,
      client: createRpcClient((withMail ? mailRuntime : runtime).request, {
        cookie,
        "x-request-id": requestId,
      }),
    };
  }
  function audit(requestId: string) {
    return runtime.db.query.auditLogs.findMany({ where: { requestId } });
  }
  async function raw(
    operation: string,
    input: unknown,
    cookie = actors.admin.cookie,
    withMail = false,
  ) {
    const requestId = crypto.randomUUID();
    const response = await (withMail ? mailRuntime : runtime).request(
      new Request(`${TEST_ORIGIN}/api/rpc/user/${operation}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-request-id": requestId,
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify({ json: input }),
      }),
    );
    return { response, requestId };
  }
  it("enforces both new procedures' actor access and strict input before auditing", async () => {
    const denied = [
      ["", "UNAUTHORIZED", 401],
      [actors.ordinary.cookie, "FORBIDDEN", 403],
      [actors.pending.cookie, "PASSWORD_SETUP_REQUIRED", 403],
      [actors.disabled.cookie, "ACCOUNT_DISABLED", 403],
      [actors.deleted.cookie, "UNAUTHORIZED", 401],
    ] as const;
    expect(denied).toHaveLength(5);
    for (const operation of ["setRoles", "sendSetupEmail"] as const) {
      for (const [cookie, code, status] of denied) {
        const { response, requestId } = await raw(
          operation,
          { userId: crypto.randomUUID(), ...(operation === "setRoles" ? { roleIds: [] } : {}) },
          cookie,
        );
        expect(response.status).toBe(status);
        expect(await response.json()).toMatchObject({ json: { code } });
        expect(await audit(requestId)).toStrictEqual([]);
      }
      const invalid = await raw(operation, {
        userId: crypto.randomUUID(),
        ...(operation === "setRoles" ? { roleIds: [] } : { extra: true }),
        extra: true,
      });
      expect(invalid.response.status).toBe(400);
      expect(await audit(invalid.requestId)).toStrictEqual([]);
    }
    const duplicate = "019a17e4-3c4b-7000-8000-000000000001";
    const invalid = await raw("setRoles", {
      userId: crypto.randomUUID(),
      roleIds: [duplicate, duplicate.toUpperCase()],
    });
    expect(invalid.response.status).toBe(400);
    expect(await audit(invalid.requestId)).toStrictEqual([]);
    const creator = await raw(
      "setRoles",
      { userId: crypto.randomUUID(), roleIds: [] },
      actors.creator.cookie,
    );
    expect(creator.response.status).toBe(403);
  });
  it("replaces sorted role sets, refreshes grants and list members, and preserves disable/restore semantics", async () => {
    const member = await target();
    const first = await seedRole([PERMISSION.USER.READ]);
    const second = await seedRole([PERMISSION.ROLE.READ]);
    const signedIn = await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: member.email, password: PASSWORD },
        { "x-real-ip": "203.0.113.101" },
      ),
    );
    const memberClient = rpc(false, getSessionCookie(signedIn)).client;
    await expect(memberClient.user.list({ q: member.email })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    const assigned = rpc();
    await expect(
      assigned.client.user.setRoles({
        userId: member.id,
        roleIds: [second.id.toUpperCase(), first.id],
      }),
    ).resolves.toStrictEqual({ userId: member.id });
    const keys = [first.key, second.key].sort();
    expect((await audit(assigned.requestId))[0]).toMatchObject({
      action: "user.setRoles",
      targetType: "user",
      targetId: member.id,
      outcome: "success",
      details: { changes: { roles: { from: [], to: keys } } },
    });
    expect((await memberClient.account.me()).permissions).toStrictEqual(["user.read", "role.read"]);
    const list = await memberClient.user.list({ q: member.email });
    expect(list.items[0]?.roles).toStrictEqual(
      [first, second]
        .toSorted((a, b) => a.key.localeCompare(b.key))
        .map((role) => ({ id: role.id, key: role.key, name: role.name })),
    );
    const rolePage = userSearchConfig.offsetOutput.parse(
      await rpc().client.user.list({
        roles: first.id,
        page: 99,
        pageSize: 1,
        q: member.email,
      }),
    );
    expect(rolePage.pagination.total).toBe(1);
    expect(rolePage.pagination.page).toBe(1);
    expect(rolePage.items.map((item) => item.id)).toStrictEqual([member.id]);
    const noChange = rpc();
    await noChange.client.user.setRoles({ userId: member.id, roleIds: [first.id, second.id] });
    expect((await audit(noChange.requestId))[0]?.details).toStrictEqual({ changes: {} });
    await rpc().client.user.disable({ userId: member.id });
    expect(
      await runtime.db.query.userRoles.findMany({ where: { userId: member.id } }),
    ).toHaveLength(2);
    await rpc().client.user.enable({ userId: member.id });
    const deleted = rpc();
    await deleted.client.user.delete({ userId: member.id });
    expect((await audit(deleted.requestId))[0]?.details).toStrictEqual({
      changes: { deleted: { from: false, to: true }, roles: { from: keys, to: [] } },
    });
    expect(
      await runtime.db.query.userRoles.findMany({ where: { userId: member.id } }),
    ).toStrictEqual([]);
    await rpc().client.user.restore({ userId: member.id });
    expect((await rpc().client.user.list({ q: member.email })).items[0]?.roles).toStrictEqual([]);
  });
  it("records previous role keys when membership writes receive uppercase user UUIDs", async () => {
    const user = await target();
    const previous = await seedRole();
    const next = await seedRole();
    await runtime.db.insert(userRoles).values({ userId: user.id, roleId: previous.id });
    const replacement = rpc();
    await replacement.client.user.setRoles({
      userId: user.id.toUpperCase(),
      roleIds: [next.id.toUpperCase()],
    });
    expect((await audit(replacement.requestId))[0]?.details).toStrictEqual({
      changes: { roles: { from: [previous.key], to: [next.key] } },
    });
    const deletion = rpc();
    await deletion.client.user.delete({ userId: user.id.toUpperCase() });
    expect((await audit(deletion.requestId))[0]?.details).toStrictEqual({
      changes: { deleted: { from: false, to: true }, roles: { from: [next.key], to: [] } },
    });
    expect(await runtime.db.query.userRoles.findMany({ where: { userId: user.id } })).toStrictEqual(
      [],
    );
  });
  it("audits only assignments its delete actually removes after another transaction deletes a role", async () => {
    const operations = ["setRoles", "delete"] as const;
    expect(operations).toHaveLength(2);
    for (const operation of operations) {
      const user = await target();
      const previous = await seedRole();
      const next = await seedRole();
      await runtime.db.insert(userRoles).values({ userId: user.id, roleId: previous.id });
      const held = await runtime.pool.connect();
      await held.query("begin");
      const pid = (await held.query("select pg_backend_pid() as pid")).rows[0].pid;
      // SELECT can read the old keys, but the user's DELETE must wait for this fixture transaction.
      await held.query("select id from roles where id=$1 for update", [previous.id]);
      await held.query("lock table user_roles in share mode");
      const request = rpc();
      try {
        const pending =
          operation === "setRoles"
            ? request.client.user.setRoles({ userId: user.id, roleIds: [next.id] })
            : request.client.user.delete({ userId: user.id });
        await vi.waitFor(
          async () => {
            const waiting = await runtime.pool.query(
              "select pid from pg_stat_activity where $1=any(pg_blocking_pids(pid)) and query like 'delete from %user_roles%';",
              [pid],
            );
            expect(waiting.rowCount).toBe(1);
          },
          { timeout: 5000 },
        );
        // Model role deletion in the competing transaction without granting it the user's row lock.
        await held.query("delete from user_roles where role_id=$1", [previous.id]);
        await held.query("update roles set deleted_at=now() where id=$1", [previous.id]);
        await held.query("commit");
        await expect(pending).resolves.toStrictEqual({ userId: user.id });
        expect((await audit(request.requestId))[0]?.details).toStrictEqual({
          changes:
            operation === "setRoles"
              ? { roles: { from: [], to: [next.key] } }
              : { deleted: { from: false, to: true } },
        });
      } finally {
        await held.query("rollback");
        held.release();
      }
    }
  }, 15000);
  it("checks replacement and setup-mail state precedence for every target status and protection flag", async () => {
    const states = [
      { fields: {}, setCode: null, mailCode: "USER_STATE_CONFLICT", mailNumber: 21002 },
      {
        fields: { isPasswordSetupRequired: true },
        setCode: null,
        mailCode: null,
        mailNumber: null,
      },
      {
        fields: { disabledAt: new Date(), isPasswordSetupRequired: true },
        setCode: null,
        mailCode: "SETUP_EMAIL_UNAVAILABLE",
        mailNumber: 21005,
      },
      {
        fields: { deletedAt: new Date(), disabledAt: new Date(), isPasswordSetupRequired: true },
        setCode: "USER_STATE_CONFLICT",
        mailCode: "USER_STATE_CONFLICT",
        mailNumber: 21002,
      },
    ] as const;
    expect(states).toHaveLength(4);
    for (const isSuperAdmin of [false, true]) {
      for (const state of states) {
        const user = await target({ ...state.fields, isSuperAdmin });
        for (const operation of ["setRoles", "sendSetupEmail"] as const) {
          const { response, requestId } = await raw(
            operation,
            { userId: user.id, ...(operation === "setRoles" ? { roleIds: [] } : {}) },
            actors.admin.cookie,
            true,
          );
          let code: string | null = operation === "setRoles" ? state.setCode : state.mailCode;
          let codeNumber: number | null = operation === "setRoles" ? 21002 : state.mailNumber;
          if (isSuperAdmin) {
            code = "USER_PROTECTED";
            codeNumber = 21001;
          }
          let expectedStatus = 200;
          if (code) {
            expectedStatus = isSuperAdmin ? 403 : 409;
          }
          expect(response.status).toBe(expectedStatus);
          expect(await response.json()).toMatchObject(
            code
              ? { json: { code, data: { tenon: { codeNumber } } } }
              : { json: { userId: user.id } },
          );
          expect((await audit(requestId))[0]).toMatchObject(
            code
              ? { outcome: "failure", errorCode: code, details: {} }
              : { outcome: "success", errorCode: null },
          );
        }
      }
    }
    for (const operation of ["setRoles", "sendSetupEmail"] as const) {
      const { response, requestId } = await raw(operation, {
        userId: crypto.randomUUID(),
        ...(operation === "setRoles" ? { roleIds: [] } : {}),
      });
      expect(response.status).toBe(404);
      expect((await audit(requestId))[0]).toMatchObject({
        outcome: "failure",
        errorCode: "NOT_FOUND",
      });
    }
    const user = await target();
    const deleted = await seedRole();
    await runtime.db.update(roles).set({ deletedAt: new Date() }).where(eq(roles.id, deleted.id));
    for (const [roleId, code] of [
      [crypto.randomUUID(), "NOT_FOUND"],
      [deleted.id, "ROLE_STATE_CONFLICT"],
    ] as const) {
      const { response } = await raw("setRoles", { userId: user.id, roleIds: [roleId] });
      expect(response.status).toBe(code === "NOT_FOUND" ? 404 : 409);
      expect(await response.json()).toMatchObject({ json: { code } });
    }
  });
  it("rejects replacement targets before missing or deleted requested roles", async () => {
    const existingRole = await seedRole();
    const deletedRole = await seedRole();
    await runtime.db
      .update(roles)
      .set({ deletedAt: new Date() })
      .where(eq(roles.id, deletedRole.id));
    const cases = [
      { isSuperAdmin: false, code: "USER_STATE_CONFLICT", codeNumber: 21002, status: 409 },
      { isSuperAdmin: true, code: "USER_PROTECTED", codeNumber: 21001, status: 403 },
    ];
    expect(cases).toHaveLength(2);
    for (const item of cases) {
      const user = await target({
        isSuperAdmin: item.isSuperAdmin,
        deletedAt: new Date(),
        disabledAt: new Date(),
        isPasswordSetupRequired: true,
      });
      await runtime.db.insert(userRoles).values({ userId: user.id, roleId: existingRole.id });
      const before = await runtime.db.query.users.findFirst({ where: { id: user.id } });
      const memberships = await runtime.db.query.userRoles.findMany({ where: { userId: user.id } });
      for (const roleId of [crypto.randomUUID(), deletedRole.id]) {
        const { response, requestId } = await raw("setRoles", {
          userId: user.id,
          roleIds: [roleId],
        });
        expect(response.status).toBe(item.status);
        expect(await response.json()).toMatchObject({
          json: { code: item.code, data: { tenon: { codeNumber: item.codeNumber } } },
        });
        const records = await audit(requestId);
        expect(records.map((record) => record.details)).toStrictEqual([{}]);
        expect(records).toMatchObject([
          {
            actorId: actors.admin.id,
            action: "user.setRoles",
            targetType: "user",
            targetId: user.id,
            outcome: "failure",
            errorCode: item.code,
            details: {},
          },
        ]);
        expect(await runtime.db.query.users.findFirst({ where: { id: user.id } })).toStrictEqual(
          before,
        );
        expect(
          await runtime.db.query.userRoles.findMany({ where: { userId: user.id } }),
        ).toStrictEqual(memberships);
      }
    }
  });
  it("keeps setup-mail target rejection ahead of provider readiness without writes", async () => {
    const cases = [
      { fields: {}, code: "USER_STATE_CONFLICT", codeNumber: 21002, status: 409 },
      {
        fields: { deletedAt: new Date(), disabledAt: new Date(), isPasswordSetupRequired: true },
        code: "USER_STATE_CONFLICT",
        codeNumber: 21002,
        status: 409,
      },
      {
        fields: { isSuperAdmin: true, deletedAt: new Date(), disabledAt: new Date() },
        code: "USER_PROTECTED",
        codeNumber: 21001,
        status: 403,
      },
      {
        fields: { disabledAt: new Date(), isPasswordSetupRequired: true },
        code: "SETUP_EMAIL_UNAVAILABLE",
        codeNumber: 21005,
        status: 409,
      },
      {
        fields: { isPasswordSetupRequired: true },
        code: "SETUP_EMAIL_UNAVAILABLE",
        codeNumber: 21005,
        status: 409,
      },
    ];
    expect(cases).toHaveLength(5);
    for (const item of cases) {
      const user = await target(item.fields);
      const before = await runtime.db.query.users.findFirst({ where: { id: user.id } });
      const { response, requestId } = await raw("sendSetupEmail", { userId: user.id });
      expect(response.status).toBe(item.status);
      expect(await response.json()).toMatchObject({
        json: { code: item.code, data: { tenon: { codeNumber: item.codeNumber } } },
      });
      const records = await audit(requestId);
      expect(records.map((record) => record.details)).toStrictEqual([{}]);
      expect(records).toMatchObject([
        {
          actorId: actors.admin.id,
          action: "user.sendSetupEmail",
          targetType: "user",
          targetId: user.id,
          outcome: "failure",
          errorCode: item.code,
          details: {},
        },
      ]);
      expect(await runtime.db.query.users.findFirst({ where: { id: user.id } })).toStrictEqual(
        before,
      );
      expect(
        await runtime.db.query.verifications.findMany({ where: { value: user.id } }),
      ).toStrictEqual([]);
    }
  });
  it("sends a usable setup link for a pending account and audits the request without credentials", async () => {
    const user = await target({ isPasswordSetupRequired: true });
    const sent = rpc(true, actors.creator.cookie);
    await expect(sent.client.user.sendSetupEmail({ userId: user.id })).resolves.toStrictEqual({
      userId: user.id,
    });
    expect((await audit(sent.requestId))[0]?.details).toStrictEqual({
      changes: {},
      setupEmailRequested: true,
    });
    const message = mailLines.find((line) => line.to === user.email);
    expect(message?.subject).toBe("Set your Tenon password");
    expect(message?.text).not.toContain(PASSWORD);
    if (typeof message?.text !== "string") {
      throw new Error("Expected setup mail");
    }
    const link = message.text.match(/https?:\/\/[^\s]+/u)?.[0];
    if (!link) {
      throw new Error("Expected setup link");
    }
    const response = await mailRuntime.request(new Request(link));
    expect(response.status).toBe(302);
    const token = new URL(response.headers.get("location") ?? "", TEST_ORIGIN).searchParams.get(
      "token",
    );
    expect(token).toBeTruthy();
    const reset = await mailRuntime.request(
      createAuthRequest("/api/auth/reset-password", { token, newPassword: crypto.randomUUID() }),
    );
    expect(reset.status).toBe(200);
    expect(
      (await runtime.db.query.users.findFirst({ where: { id: user.id } }))?.isPasswordSetupRequired,
    ).toBe(false);
    const pending = await target({ isPasswordSetupRequired: true });
    const unavailable = await raw("sendSetupEmail", { userId: pending.id });
    expect(unavailable.response.status).toBe(409);
    expect((await audit(unavailable.requestId))[0]).toMatchObject({
      errorCode: "SETUP_EMAIL_UNAVAILABLE",
      outcome: "failure",
    });
  });
  it("reports a post-commit SDK failure once with its cause while preserving the accepted mail audit", async () => {
    const user = await target({ isPasswordSetupRequired: true });
    const cause = new Error("Setup SDK diagnostic");
    const sdk = vi.spyOn(mailRuntime.auth.api, "requestPasswordReset").mockRejectedValueOnce(cause);
    const diagnostics = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { response, requestId } = await raw(
        "sendSetupEmail",
        { userId: user.id },
        actors.admin.cookie,
        true,
      );
      expect(response.status).toBe(500);
      expect((await audit(requestId))[0]).toMatchObject({
        outcome: "success",
        details: { setupEmailRequested: true, changes: {} },
      });
      expect(diagnostics).toHaveBeenCalledTimes(1);
      expect(String(diagnostics.mock.calls[0]?.[0])).toContain("Setup SDK diagnostic");
    } finally {
      sdk.mockRestore();
      diagnostics.mockRestore();
    }
  });
  it("rolls back a replacement if its success audit fails", async () => {
    const user = await target();
    const previous = await seedRole();
    const next = await seedRole();
    await runtime.db.insert(userRoles).values({ userId: user.id, roleId: previous.id });
    await runtime.pool.query(
      "alter table audit_logs add constraint roles_replace_audit check(action <> 'user.setRoles') not valid",
    );
    const diagnostics = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const { response, requestId } = await raw("setRoles", {
        userId: user.id,
        roleIds: [next.id],
      });
      expect(response.status).toBe(500);
      expect(
        await runtime.db.query.userRoles.findMany({
          columns: { roleId: true },
          where: { userId: user.id },
        }),
      ).toStrictEqual([{ roleId: previous.id }]);
      expect(await audit(requestId)).toStrictEqual([]);
      expect(diagnostics).toHaveBeenCalledTimes(1);
    } finally {
      await runtime.pool.query("alter table audit_logs drop constraint roles_replace_audit");
      diagnostics.mockRestore();
    }
  });
  it("serializes both delete/assignment orders without surviving memberships or deadlock", async () => {
    const kinds = [
      "setRoles-roleDelete",
      "addMembers-roleDelete",
      "addMembers-userDelete",
    ] as const;
    const orders = ["assignment", "deletion"] as const;
    expect(kinds).toHaveLength(3);
    expect(orders).toHaveLength(2);
    for (const kind of kinds) {
      for (const first of orders) {
        const user = await target();
        const role = await seedRole();
        const held = await runtime.pool.connect();
        await held.query("begin");
        const pid = (await held.query("select pg_backend_pid() as pid")).rows[0].pid;
        await held.query(
          kind === "addMembers-userDelete"
            ? "select id from users where id=$1 for update"
            : "select id from roles where id=$1 for update",
          [kind === "addMembers-userDelete" ? user.id : role.id],
        );
        // Observe lock queues before starting the second request, making each winning order deterministic.
        async function waitForBlockedRequests(count: number) {
          await vi.waitFor(
            async () => {
              const waiting = await runtime.pool.query(
                "with recursive blocked(pid) as (select pid from pg_stat_activity where $1=any(pg_blocking_pids(pid)) union select a.pid from pg_stat_activity a join blocked b on b.pid=any(pg_blocking_pids(a.pid))) select pid from blocked",
                [pid],
              );
              expect(waiting.rowCount).toBeGreaterThanOrEqual(count);
            },
            { timeout: 5000 },
          );
        }
        // Both requests use real RPC and retain failures as outcomes until the held lock is released.
        function assign() {
          const operation =
            kind === "setRoles-roleDelete"
              ? rpc().client.user.setRoles({ userId: user.id, roleIds: [role.id] })
              : rpc().client.role.addMembers({ roleId: role.id, userIds: [user.id] });
          return operation.then(
            () => "success",
            (error: unknown) => (error instanceof Error && "code" in error ? error.code : error),
          );
        }
        // The competing deletion uses the same transaction and audit path as normal management.
        function remove() {
          const operation =
            kind === "addMembers-userDelete"
              ? rpc().client.user.delete({ userId: user.id })
              : rpc().client.role.delete({ roleId: role.id });
          return operation.then(
            () => "success",
            (error: unknown) => error,
          );
        }
        try {
          const firstPending = first === "assignment" ? assign() : remove();
          await waitForBlockedRequests(1);
          const secondPending = first === "assignment" ? remove() : assign();
          await waitForBlockedRequests(2);
          await held.query("commit");
          const outcomes = await Promise.all([firstPending, secondPending]);
          expect(outcomes).toStrictEqual(
            first === "assignment"
              ? ["success", "success"]
              : [
                  "success",
                  kind === "addMembers-userDelete" ? "USER_STATE_CONFLICT" : "ROLE_STATE_CONFLICT",
                ],
          );
          expect(
            await runtime.db.query.userRoles.findMany({
              where: { userId: user.id, roleId: role.id },
            }),
          ).toStrictEqual([]);
        } finally {
          await held.query("rollback");
          held.release();
        }
      }
    }
  }, 30000);
  it("preserves member scope through offset recovery and both cursor directions", async () => {
    const prefix = crypto.randomUUID();
    const first = await target({ name: prefix + " A" });
    const second = await target({ name: prefix + " B", disabledAt: new Date() });
    const deleted = await target({ name: prefix + " C", deletedAt: new Date() });
    await target({ name: prefix + " D" });
    const role = await seedRole();
    const otherRole = await seedRole();
    await runtime.db.insert(userRoles).values([
      { userId: first.id, roleId: role.id },
      { userId: first.id, roleId: otherRole.id },
      { userId: second.id, roleId: role.id },
      { userId: deleted.id, roleId: role.id },
    ]);
    const { client } = rpc();
    const common = { q: prefix, roles: role.id, sort: "name", pageSize: 1 } as const;
    const corrected = userSearchConfig.offsetOutput.parse(
      await client.user.list({ ...common, page: 99 }),
    );
    expect(corrected.pagination).toStrictEqual({
      page: 2,
      pageSize: 1,
      total: 2,
      pageCount: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });
    expect(corrected.items.map((item) => ({ id: item.id, status: item.status }))).toStrictEqual([
      { id: second.id, status: "disabled" },
    ]);
    const start = userSearchConfig.cursorOutput.parse(
      await client.user.list({ ...common, pagination: "cursor" }),
    );
    expect(start.items.map((item) => item.id)).toStrictEqual([first.id]);
    expect(start.items[0]?.roles).toStrictEqual(
      [role, otherRole]
        .toSorted((a, b) => a.key.localeCompare(b.key))
        .map(({ id, key, name }) => ({ id, key, name })),
    );
    expect(start.items[0]).not.toHaveProperty("cursorValue");
    expect(start.pagination.hasPreviousPage).toBe(false);
    expect(start.pagination.hasNextPage).toBe(true);
    const next = userSearchConfig.cursorOutput.parse(
      await client.user.list({
        ...common,
        pagination: "cursor",
        after: start.pagination.endCursor ?? undefined,
      }),
    );
    expect(next.items.map((item) => item.id)).toStrictEqual([second.id]);
    expect(next.items[0]?.roles.map((item) => item.id)).toStrictEqual([role.id]);
    expect(next.pagination.hasNextPage).toBe(false);
    expect(next.pagination.hasPreviousPage).toBe(true);
    const previous = userSearchConfig.cursorOutput.parse(
      await client.user.list({
        ...common,
        pagination: "cursor",
        before: next.pagination.startCursor ?? undefined,
      }),
    );
    expect(previous.items.map((item) => item.id)).toStrictEqual([first.id]);
    const empty = userSearchConfig.cursorOutput.parse(
      await client.user.list({
        ...common,
        pagination: "cursor",
        after: next.pagination.endCursor ?? undefined,
      }),
    );
    expect(empty.items).toStrictEqual([]);
    expect(empty.pagination).toStrictEqual({
      pageSize: 1,
      hasNextPage: false,
      hasPreviousPage: true,
      startCursor: null,
      endCursor: null,
    });
    const recovered = userSearchConfig.cursorOutput.parse(
      await client.user.list({ ...common, pagination: "cursor" }),
    );
    expect(recovered.items.map((item) => item.id)).toStrictEqual([first.id]);
    for (const pagination of ["offset", "cursor"] as const) {
      const scoped = await client.user.list({
        q: prefix,
        roles: role.id,
        pagination,
        filter: {
          combinator: "and",
          rules: [{ field: "status", operator: "=", value: "deleted" }],
        },
      });
      expect(scoped.items).toStrictEqual([]);
      expect(scoped.pagination.hasPreviousPage).toBe(false);
      expect(
        (await client.user.list({ q: prefix, roles: crypto.randomUUID(), pagination })).items,
      ).toStrictEqual([]);
    }
    const onlyOther = userSearchConfig.offsetOutput.parse(
      await client.user.list({ ...common, roles: otherRole.id }),
    );
    expect(onlyOther.items.map((item) => item.id)).toStrictEqual([first.id]);
    expect(onlyOther.pagination.total).toBe(1);
    const invalid = await raw("list", { roles: "invalid" });
    expect(invalid.response.status).toBe(400);
    expect(await audit(invalid.requestId)).toStrictEqual([]);
    await client.role.delete({ roleId: role.id });
    for (const pagination of ["offset", "cursor"] as const) {
      expect((await client.user.list({ ...common, pagination })).items).toStrictEqual([]);
    }
  });
  it("keeps reverse input orders safe and applies the role filter to corrected pages", async () => {
    const first = await target();
    const second = await target({ disabledAt: new Date() });
    const a = await seedRole();
    const b = await seedRole();
    await Promise.all([
      rpc().client.role.addMembers({ roleId: a.id, userIds: [second.id, first.id] }),
      rpc().client.role.addMembers({ roleId: b.id, userIds: [first.id, second.id] }),
    ]);
    const members = await rpc().client.user.list({ roles: a.id, page: 99, pageSize: 1 });
    expect(members.pagination).toMatchObject({ total: 2, page: 2, pageCount: 2 });
    expect(members.items).toHaveLength(1);
    await rpc().client.role.delete({ roleId: a.id });
    expect(await rpc().client.user.list({ roles: a.id, page: 99, pageSize: 1 })).toStrictEqual({
      items: [],
      pagination: {
        page: 1,
        pageSize: 1,
        total: 0,
        pageCount: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
  });
});

it("rejects the retired creation email flag before user writes or audits", async () => {
  const email = crypto.randomUUID() + "@example.test";
  const result = await rawUserRequest(
    "create",
    { name: "Rejected legacy input", email, password: PASSWORD, sendSetupEmail: true },
    actors.admin.cookie,
  );
  expect(result.response.status).toBe(400);
  expect(await readAudit(result.requestId)).toStrictEqual([]);
  expect(await runtime.db.query.users.findFirst({ where: { email } })).toBeUndefined();
});

it("signs out every ordinary target session only and appends its exact audit action", async () => {
  for (const isPasswordSetupRequired of [false, true]) {
    const target = await createTarget({ isPasswordSetupRequired });
    const access = await createAccess(target);
    const beforeUser = await runtime.db.query.users.findFirst({ where: { id: target.id } });
    const beforeCredentials = await runtime.db.query.accounts.findMany({
      where: { userId: target.id },
    });
    const beforeTokens = await runtime.db.query.verifications.findMany({
      where: { value: target.id },
    });
    const role = await runtime.db
      .insert(roles)
      .values({ key: `session-${crypto.randomUUID()}`, name: { en: crypto.randomUUID() } })
      .returning();
    if (!role[0]) {
      throw new Error("Expected role");
    }
    await runtime.db.insert(userRoles).values({ userId: target.id, roleId: role[0].id });
    const membership = await runtime.db.query.userRoles.findMany({ where: { userId: target.id } });
    await runtime.db
      .insert(sessions)
      .values({ userId: target.id, token: crypto.randomUUID(), expiresAt: new Date(0) });
    const operation = rpc();
    await expect(
      operation.client.user.revokeSessions({ userId: target.id }),
    ).resolves.toStrictEqual({ userId: target.id });
    expect(
      await runtime.db.query.sessions.findMany({ where: { userId: target.id } }),
    ).toStrictEqual([]);
    expect(await runtime.db.query.users.findFirst({ where: { id: target.id } })).toStrictEqual(
      beforeUser,
    );
    expect(
      await runtime.db.query.accounts.findMany({ where: { userId: target.id } }),
    ).toStrictEqual(beforeCredentials);
    expect(
      await runtime.db.query.verifications.findMany({ where: { value: target.id } }),
    ).toStrictEqual(beforeTokens);
    expect(
      await runtime.db.query.userRoles.findMany({ where: { userId: target.id } }),
    ).toStrictEqual(membership);
    expect(await readAudit(operation.requestId)).toMatchObject([
      {
        action: "user.revokeSessions",
        targetId: target.id,
        outcome: "success",
        details: { changes: {}, revokedSessionCount: 1 },
      },
    ]);
    const repeated = rpc();
    await repeated.client.user.revokeSessions({ userId: target.id });
    expect(await readAudit(repeated.requestId)).toMatchObject([
      { details: { changes: {}, revokedSessionCount: 0 } },
    ]);
    await expect(rpc(access.cookie).client.account.me()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  }
});

it("keeps administrative session-only sign-out behind permission and locked target rules", async () => {
  const eligible = await createTarget();
  for (const [cookie, code] of [
    ["", "UNAUTHORIZED"],
    [actors.ordinary.cookie, "FORBIDDEN"],
    [actors.pending.cookie, "PASSWORD_SETUP_REQUIRED"],
    [actors.disabled.cookie, "ACCOUNT_DISABLED"],
    [actors.deleted.cookie, "UNAUTHORIZED"],
  ] as const) {
    const operation = rpc(cookie);
    await expect(
      operation.client.user.revokeSessions({ userId: eligible.id }),
    ).rejects.toMatchObject({ code });
    expect(await readAudit(operation.requestId)).toStrictEqual([]);
  }
  const targets = [
    { id: actors.admin.id, code: "USER_PROTECTED" },
    { id: (await createTarget({ isSuperAdmin: true })).id, code: "USER_PROTECTED" },
    { id: (await createTarget({ disabledAt: new Date() })).id, code: "USER_STATE_CONFLICT" },
    { id: (await createTarget({ deletedAt: new Date() })).id, code: "USER_STATE_CONFLICT" },
    { id: crypto.randomUUID(), code: "NOT_FOUND" },
  ];
  expect(targets).toHaveLength(5);
  for (const { id, code } of targets) {
    const operation = rpc();
    await expect(operation.client.user.revokeSessions({ userId: id })).rejects.toMatchObject({
      code,
    });
    expect(await readAudit(operation.requestId)).toMatchObject([
      { action: "user.revokeSessions", outcome: "failure", errorCode: code, details: {} },
    ]);
  }
});

it("protects a granted ordinary actor's own sessions and accepts that same disable grant for another user", async () => {
  const actor = await createTarget();
  const access = await createAccess(actor);
  const [role] = await runtime.db
    .insert(roles)
    .values({ key: `session-${crypto.randomUUID()}`, name: { en: crypto.randomUUID() } })
    .returning();
  if (!role) {
    throw new Error("Expected role");
  }
  await runtime.db.insert(rolePermissions).values([
    { roleId: role.id, permission: PERMISSION.USER.READ },
    { roleId: role.id, permission: PERMISSION.USER.DISABLE },
  ]);
  await runtime.db.insert(userRoles).values({ roleId: role.id, userId: actor.id });
  const self = rpc(access.cookie);
  await expect(self.client.user.revokeSessions({ userId: actor.id })).rejects.toMatchObject({
    code: "USER_PROTECTED",
  });
  expect(await readAudit(self.requestId)).toMatchObject([
    { outcome: "failure", errorCode: "USER_PROTECTED" },
  ]);
  expect((await self.client.account.me()).id).toBe(actor.id);
  const target = await createTarget();
  const targetAccess = await createAccess(target);
  await expect(self.client.user.revokeSessions({ userId: target.id })).resolves.toStrictEqual({
    userId: target.id,
  });
  await expect(rpc(targetAccess.cookie).client.account.me()).rejects.toMatchObject({
    code: "UNAUTHORIZED",
  });
  const invalid = await rawUserRequest(
    "revokeSessions",
    { userId: target.id, count: 1 },
    access.cookie,
  );
  expect(invalid.response.status).toBe(400);
  expect(await readAudit(invalid.requestId)).toStrictEqual([]);
});

it("filters the required 2FA boolean in both list modes while retaining deleted scope", async () => {
  const prefix = crypto.randomUUID();
  const enabled = await createTarget({ name: `${prefix} enabled`, twoFactorEnabled: true });
  const off = await createTarget({ name: `${prefix} off` });
  await createTarget({ name: `${prefix} deleted`, twoFactorEnabled: true, deletedAt: new Date() });
  const client = rpc().client;
  for (const pagination of ["offset", "cursor"] as const) {
    for (const value of [true, false]) {
      const page = await client.user.list({
        pagination,
        q: prefix,
        filter: { combinator: "and", rules: [{ field: "twoFactorEnabled", operator: "=", value }] },
      });
      expect(page.items.map(({ id }) => id)).toStrictEqual([value ? enabled.id : off.id]);
      expect(page.items[0]?.twoFactorEnabled).toBe(value);
    }
  }
});
