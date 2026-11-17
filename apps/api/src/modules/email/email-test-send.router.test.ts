import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import { app } from "#/app.ts";
import { emailEvents, emailMessages } from "#/infra/db/schema/email.table.ts";
import type { SendEmail } from "#/infra/email/types/email.types.ts";
import { createEmailIdempotencyKey } from "#/infra/email/utils/email-idempotency.util.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let cookie: string;
let actorId: string;
const ACTOR_NAME = "Test send administrator";
// Messages the log provider delivered, by request ID.
const deliveries: { requestId: unknown; text: unknown }[] = [];
const emailLog: Logger = {
  child: (context) => ({
    ...emailLog,
    info: (message, fields) => {
      if (message === "Email message") {
        deliveries.push({ requestId: context.requestId, text: fields?.text });
      }
    },
  }),
  error: () => {},
  warn: () => {},
  info: () => {},
  debug: () => {},
};

beforeAll(async () => {
  runtime = createTestRuntime({ emailLog });
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      name: ACTOR_NAME,
      email: `${crypto.randomUUID()}@example.test`,
      password,
      data: { isSuperAdmin: true },
    },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "203.0.116.1" },
    ),
  );
  if (response.status !== 200) {
    throw new Error("Expected the test send administrator to sign in");
  }
  cookie = getSessionCookie(response);
  actorId = user.id;
  return () => runtime.pool.end();
});

// One request ID and write key per call, with the HTTP statuses it received.
function rpc(target = runtime, sendEmail: SendEmail | undefined = target.sendEmail) {
  const requestId = crypto.randomUUID();
  const idempotencyKey = crypto.randomUUID();
  const statuses: number[] = [];
  const client = createRpcClient(
    async (request) => {
      const response = await app.fetch(request, { ...target, sendEmail });
      statuses.push(response.status);
      return response;
    },
    { cookie, "x-request-id": requestId, "idempotency-key": idempotencyKey },
  );
  return { client, requestId, idempotencyKey, statuses };
}
function createRecipient() {
  return `${crypto.randomUUID()}@example.test`;
}
async function readAudits(requestId: string) {
  return await runtime.db.query.auditLogs.findMany({
    columns: {
      action: true,
      targetType: true,
      targetId: true,
      outcome: true,
      errorCode: true,
      details: true,
    },
    where: { requestId },
  });
}

it("sends the test email through the provider and records it in both logs", async () => {
  const recipient = createRecipient();
  const operation = rpc();
  await expect(
    operation.client.email.sendTestEmail({ recipient, locale: "en" }),
  ).resolves.toBeUndefined();
  expect(
    await runtime.db.query.emailMessages.findMany({
      columns: { templateKey: true, locale: true, recipient: true, userId: true, status: true },
      where: { requestId: operation.requestId },
    }),
  ).toStrictEqual([
    { templateKey: "email.test", locale: "en", recipient, userId: null, status: "sent" },
  ]);
  const [delivery] = deliveries.filter(({ requestId }) => requestId === operation.requestId);
  expect(delivery?.text).toMatch(
    new RegExp(`Sent at \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} UTC by ${ACTOR_NAME}\\.`),
  );
  expect(await readAudits(operation.requestId)).toStrictEqual([
    {
      action: "email.sendTest",
      targetType: "email",
      targetId: null,
      outcome: "success",
      errorCode: null,
      details: { recipient, locale: "en", changes: {} },
    },
  ]);
  // The operation log keeps the recipient and language when it reads the record back.
  const page = await operation.client.auditLog.list({
    pagination: "cursor",
    filter: {
      combinator: "and",
      rules: [{ field: "actorId", operator: "in", value: [actorId] }],
    },
  });
  expect(page.items.find((item) => item.requestId === operation.requestId)).toMatchObject({
    action: "email.sendTest",
    targetType: "email",
    target: null,
    details: { recipient, locale: "en", changes: {} },
  });
});

it("rejects an invalid recipient", async () => {
  const operation = rpc();
  await expect(
    operation.client.email.sendTestEmail({ recipient: "not-an-address", locale: "en" }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  expect(operation.statuses).toStrictEqual([400]);
});

it("audits a test send without a configured provider as EMAIL_UNAVAILABLE", async () => {
  const withoutEmail = createTestRuntime({ databaseUrl: runtime.config.DATABASE_URL });
  try {
    const recipient = createRecipient();
    const operation = rpc(withoutEmail);
    await expect(
      operation.client.email.sendTestEmail({ recipient, locale: "zh-CN" }),
    ).rejects.toMatchObject({ code: "EMAIL_UNAVAILABLE" });
    expect(operation.statuses).toStrictEqual([409]);
    expect(await readAudits(operation.requestId)).toStrictEqual([
      {
        action: "email.sendTest",
        targetType: "email",
        targetId: null,
        outcome: "failure",
        errorCode: "EMAIL_UNAVAILABLE",
        details: { recipient, locale: "zh-CN" },
      },
    ]);
    expect(
      await runtime.db.query.emailMessages.findMany({ where: { requestId: operation.requestId } }),
    ).toStrictEqual([]);
  } finally {
    await withoutEmail.pool.end();
  }
});

it("reports a delivery failure with its kind, and a new write key sends again", async () => {
  const recipient = createRecipient();
  const failing: SendEmail = async () => ({
    status: "failed",
    kind: "rejected",
    idempotencyKey: "test-send-failure",
    recordId: null,
  });
  const failed = rpc(runtime, failing);
  await expect(
    failed.client.email.sendTestEmail({ recipient, locale: "en" }),
  ).rejects.toMatchObject({
    code: "EMAIL_DELIVERY_FAILED",
    data: { tenon: { data: { kind: "rejected" }, requestId: failed.requestId } },
  });
  expect(failed.statuses).toStrictEqual([502]);
  expect(await readAudits(failed.requestId)).toMatchObject([{ outcome: "success" }]);

  const retried = rpc();
  await expect(
    retried.client.email.sendTestEmail({ recipient, locale: "en" }),
  ).resolves.toBeUndefined();
  expect(deliveries.filter(({ requestId }) => requestId === retried.requestId)).toHaveLength(1);
});

it.each([
  { state: "sent", httpStatus: 200 },
  { state: "failed", httpStatus: 502 },
  { state: "sending", httpStatus: 409 },
  { state: "missing", httpStatus: 409 },
] as const)("replays a $state outcome without sending again", async ({ state, httpStatus }) => {
  const recipient = createRecipient();
  const operation = rpc();
  const input = { recipient, locale: "en" } as const;
  await operation.client.email.sendTestEmail(input);
  const message = await runtime.db.query.emailMessages.findFirst({
    columns: { id: true, idempotencyKey: true },
    where: { requestId: operation.requestId },
  });
  if (!message) {
    throw new Error("Expected the first test send record");
  }
  expect(message.idempotencyKey).toBe(
    await createEmailIdempotencyKey(
      { templateKey: "email.test", recipient },
      {
        idempotencyKey: operation.idempotencyKey,
        actor: { id: actorId, procedure: "email.sendTestEmail" },
      },
    ),
  );
  if (state === "failed") {
    await runtime.db
      .update(emailMessages)
      .set({ status: "failed", failureKind: "quota" })
      .where(eq(emailMessages.id, message.id));
  }
  if (state === "sending") {
    await runtime.db
      .update(emailMessages)
      .set({ status: "sending", finishedAt: null })
      .where(eq(emailMessages.id, message.id));
  }
  if (state === "missing") {
    await runtime.db.delete(emailMessages).where(eq(emailMessages.id, message.id));
  }

  const replay = await Promise.allSettled([operation.client.email.sendTestEmail(input)]);
  const failed = expect.objectContaining({
    code: "EMAIL_DELIVERY_FAILED",
    data: expect.objectContaining({
      tenon: expect.objectContaining({ data: { kind: "quota" } }),
    }),
  });
  const unconfirmed = expect.objectContaining({ code: "EMAIL_OUTCOME_UNCONFIRMED" });
  const expected =
    state === "sent"
      ? { status: "fulfilled", value: undefined }
      : { status: "rejected", reason: state === "failed" ? failed : unconfirmed };
  expect(replay).toStrictEqual([expected]);
  expect(operation.statuses).toStrictEqual([200, httpStatus]);
  expect(deliveries.filter(({ requestId }) => requestId === operation.requestId)).toHaveLength(1);
  expect(await readAudits(operation.requestId)).toMatchObject([{ outcome: "success" }]);
});

// A delivery event proves the provider accepted the message, whatever the sender recorded.
it.each(["sending", "failed"] as const)(
  "replays a %s record with a delivery event as sent",
  async (status) => {
    const operation = rpc();
    const input = { recipient: createRecipient(), locale: "en" } as const;
    await operation.client.email.sendTestEmail(input);
    const message = await runtime.db.query.emailMessages.findFirst({
      columns: { id: true },
      where: { requestId: operation.requestId },
    });
    if (!message) {
      throw new Error("Expected the first test send record");
    }
    await runtime.db
      .update(emailMessages)
      .set(status === "sending" ? { status, finishedAt: null } : { status, failureKind: "quota" })
      .where(eq(emailMessages.id, message.id));
    await runtime.db.insert(emailEvents).values({
      emailMessageId: message.id,
      providerEventId: `msg_${crypto.randomUUID()}`,
      type: "delivered",
      occurredAt: new Date(),
    });

    await expect(operation.client.email.sendTestEmail(input)).resolves.toBeUndefined();
    expect(deliveries.filter(({ requestId }) => requestId === operation.requestId)).toHaveLength(1);
  },
);
