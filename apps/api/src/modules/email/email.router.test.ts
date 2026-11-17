import { beforeAll, expect, it } from "vite-plus/test";
import type { z } from "zod";

import { users } from "#/infra/db/schema/auth.table.ts";
import { emailEvents } from "#/infra/db/schema/email.table.ts";
import { rolePermissions, roles, userRoles } from "#/infra/db/schema/role.table.ts";
import { createEmailMessage } from "#test/email-message.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { orpcContract } from "@tenon/contracts";
import type { emailMessageSearchConfig } from "@tenon/contracts";
import { PERMISSION } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";

let runtime: ReturnType<typeof createTestRuntime>;
let cookies: Record<"admin" | "reader" | "otherReader", string>;
let actorIp = 1;

beforeAll(async () => {
  runtime = createTestRuntime();
  cookies = {
    admin: await signIn(true),
    reader: await signIn(false, [PERMISSION.EMAIL.READ]),
    otherReader: await signIn(false, [PERMISSION.AUDIT_LOG.READ, PERMISSION.USER.READ]),
  };
  return () => runtime.pool.end();
});

async function signIn(isSuperAdmin: boolean, permissions: Permission[] = []) {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      name: "Delivery log reader",
      email: `${crypto.randomUUID()}@example.test`,
      password,
      data: { isSuperAdmin },
    },
  });
  if (permissions.length > 0) {
    const key = crypto.randomUUID();
    const [role] = await runtime.db
      .insert(roles)
      .values({ key, name: { en: key } })
      .returning({ id: roles.id });
    if (!role) {
      throw new Error("Missing role fixture");
    }
    await runtime.db
      .insert(rolePermissions)
      .values(permissions.map((permission) => ({ roleId: role.id, permission })));
    await runtime.db.insert(userRoles).values({ userId: user.id, roleId: role.id });
  }
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": `203.0.114.${actorIp++}` },
    ),
  );
  expect(response.status).toBe(200);
  return getSessionCookie(response);
}

// Raw requests exercise the wire status and code independently of the client.
async function raw(operation: string, input: unknown, cookie?: string) {
  return await runtime.request(
    new Request(`${TEST_ORIGIN}/api/rpc/email/${operation}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ json: input }),
    }),
  );
}

type ListInput = Omit<z.input<typeof emailMessageSearchConfig.cursorInput>, "pagination">;
// Other files send email into the same table, so each test lists only its own recipients.
async function list(token: string, input: ListInput = {}) {
  return await createRpcClient(runtime.request, { cookie: cookies.admin }).email.listMessages({
    q: token,
    ...input,
    pagination: "cursor",
  });
}
function createToken() {
  return crypto.randomUUID().slice(0, 13);
}
async function addEvent(emailMessageId: string, values: Partial<typeof emailEvents.$inferInsert>) {
  await runtime.db.insert(emailEvents).values({
    emailMessageId,
    providerEventId: `msg_${crypto.randomUUID()}`,
    type: "delivered",
    occurredAt: new Date(),
    ...values,
  });
}

const OPERATIONS = [
  "listMessages",
  "listTemplates",
  "getTemplate",
  "getTemplateContent",
  "sendTestEmail",
] as const;
// Valid input for each procedure, so a refusal can only come from access.
const INPUTS: Record<(typeof OPERATIONS)[number], unknown> = {
  listMessages: { pagination: "cursor" },
  listTemplates: {},
  getTemplate: { templateKey: "user.welcome" },
  getTemplateContent: { templateKey: "user.welcome", contentHash: "unknown", locale: "en" },
  sendTestEmail: { recipient: "delivered@example.test", locale: "en" },
};
it("admits delivery-log readers to the reads and only super administrators to a test send", async () => {
  expect([...OPERATIONS].sort()).toStrictEqual(Object.keys(orpcContract.email).sort());
  const refusals = [
    [undefined, "UNAUTHORIZED", 401, OPERATIONS],
    [cookies.otherReader, "FORBIDDEN", 403, OPERATIONS],
    [cookies.reader, "FORBIDDEN", 403, ["sendTestEmail"]],
  ] as const;
  expect(refusals).toHaveLength(3);
  for (const [cookie, code, status, operations] of refusals) {
    for (const operation of operations) {
      const response = await raw(operation, INPUTS[operation], cookie);
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ json: { code, data: { tenon: { code } } } });
    }
  }
  for (const cookie of [cookies.reader, cookies.admin]) {
    const response = await raw("listMessages", { pagination: "cursor", pageSize: 1 }, cookie);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      json: { items: expect.any(Array), pagination: { pageSize: 1 } },
    });
    const templates = await raw("listTemplates", {}, cookie);
    expect(templates.status).toBe(200);
    expect(await templates.json()).toMatchObject({ json: { provider: null } });
  }
});

// Contracts tests own the other schema rejections; cursor-only paging is this endpoint's own rule.
it("rejects offset paging", async () => {
  const response = await raw("listMessages", { pagination: "offset" }, cookies.admin);
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ json: { code: "BAD_REQUEST" } });
});

it("shows the send status until a delivery event exists, then the event with the latest own time", async () => {
  const token = createToken();
  const recipient = `${token}@example.test`;
  const pending = { providerMessageId: null, finishedAt: null, attempts: 0 };
  const submitted = await createEmailMessage(runtime.db, { recipient });
  const sendFailed = await createEmailMessage(runtime.db, {
    recipient,
    status: "failed",
    failureKind: "quota",
    providerMessageId: null,
  });
  const sending = await createEmailMessage(runtime.db, {
    recipient,
    status: "sending",
    ...pending,
  });
  const interrupted = await createEmailMessage(runtime.db, {
    recipient,
    status: "sending",
    createdAt: new Date(Date.now() - 2 * 60 * 1000),
    ...pending,
  });
  const delivered = await createEmailMessage(runtime.db, { recipient });
  // The later event arrives first: arrival order must not decide.
  await addEvent(delivered.id, { type: "delivered", occurredAt: new Date("2026-11-11T08:00:02Z") });
  await addEvent(delivered.id, { type: "sent", occurredAt: new Date("2026-11-11T08:00:01Z") });
  const bounced = await createEmailMessage(runtime.db, {
    recipient,
    status: "failed",
    failureKind: "transient",
    providerMessageId: null,
  });
  await addEvent(bounced.id, { type: "bounced" });

  const page = await list(token);
  expect(
    Object.fromEntries(page.items.map((item) => [item.id, [item.status, item.sendStatus]])),
  ).toStrictEqual({
    [submitted.id]: ["submitted", "sent"],
    [sendFailed.id]: ["send-failed", "failed"],
    [sending.id]: ["sending", "sending"],
    [interrupted.id]: ["unknown", "sending"],
    [delivered.id]: ["delivered", "sent"],
    [bounced.id]: ["bounced", "failed"],
  });
  expect(
    page.items.find((item) => item.id === delivered.id)?.events.map((event) => event.type),
  ).toStrictEqual(["sent", "delivered"]);

  // The filter reads the same derived status as the rows.
  const filtered = await list(token, {
    filter: {
      combinator: "and",
      rules: [{ field: "status", operator: "in", value: ["unknown", "delivered", "send-failed"] }],
    },
  });
  expect(filtered.items.map((item) => item.id).sort()).toStrictEqual(
    [interrupted.id, delivered.id, sendFailed.id].sort(),
  );
});

it("returns the stored record, its user by current values and its events, without a message body", async () => {
  const token = createToken();
  const [user] = await runtime.db
    .insert(users)
    .values({
      name: "Removed recipient",
      email: `${crypto.randomUUID()}@example.test`,
      disabledAt: new Date(),
      deletedAt: new Date(),
    })
    .returning({ id: users.id });
  if (!user) {
    throw new Error("Missing user fixture");
  }
  const message = await createEmailMessage(runtime.db, {
    recipient: `${token}@example.test`,
    templateKey: "auth.password-reset",
    locale: "zh-CN",
    userId: user.id,
    requestId: "delivery-log-request",
    createdAt: new Date("2026-11-10T01:02:03.004Z"),
    finishedAt: new Date("2026-11-10T01:02:04.005Z"),
  });
  await addEvent(message.id, {
    type: "bounced",
    occurredAt: new Date("2026-11-10T01:02:09.000Z"),
    reasonType: "Permanent",
    reasonSubType: "General",
    reason: "Mailbox does not exist",
  });
  await createEmailMessage(runtime.db, { recipient: `${token}@example.test` });

  const page = await list(token, {
    filter: {
      combinator: "and",
      rules: [{ field: "templateKey", operator: "in", value: ["auth.password-reset"] }],
    },
  });
  expect(page.items).toStrictEqual([
    {
      id: message.id,
      createdAt: "2026-11-10T01:02:03.004Z",
      finishedAt: "2026-11-10T01:02:04.005Z",
      recipient: `${token}@example.test`,
      userId: user.id,
      userName: "Removed recipient",
      userDeleted: true,
      templateKey: "auth.password-reset",
      templateContentHash: message.templateContentHash,
      locale: "zh-CN",
      status: "bounced",
      sendStatus: "sent",
      failureKind: null,
      failureCode: null,
      attempts: 1,
      providerMessageId: message.providerMessageId,
      requestId: "delivery-log-request",
      commitHash: "test",
      idempotencyKey: message.idempotencyKey,
      events: [
        {
          type: "bounced",
          occurredAt: "2026-11-10T01:02:09.000Z",
          reasonType: "Permanent",
          reasonSubType: "General",
          reason: "Mailbox does not exist",
        },
      ],
    },
  ]);
});

it("matches the keyword against the recipient and pages newest first with id tie-breaking", async () => {
  const token = createToken();
  const ids = [];
  for (const createdAt of [
    "2026-01-01T00:00:00Z",
    "2026-01-02T00:00:00Z",
    "2026-01-02T00:00:00Z",
    "2026-01-03T00:00:00Z",
  ]) {
    const message = await createEmailMessage(runtime.db, {
      recipient: `Person.${token}@example.test`,
      createdAt: new Date(createdAt),
    });
    ids.push(message.id);
  }
  const [oldest, tiedFirst, tiedSecond, newest] = ids;
  await createEmailMessage(runtime.db, { recipient: `${createToken()}@example.test` });

  const first = await list(token, { pageSize: 3 });
  expect(first.items.map((item) => item.id)).toStrictEqual([newest, tiedSecond, tiedFirst]);
  expect(first.pagination).toMatchObject({ hasNextPage: true, hasPreviousPage: false });
  const last = await list(token, { pageSize: 3, after: first.pagination.endCursor ?? "" });
  expect(last.items.map((item) => item.id)).toStrictEqual([oldest]);
  expect(last.pagination).toMatchObject({ hasNextPage: false, hasPreviousPage: true });
  const back = await list(token, { pageSize: 3, before: last.pagination.startCursor ?? "" });
  expect(back.items.map((item) => item.id)).toStrictEqual([newest, tiedSecond, tiedFirst]);
});
