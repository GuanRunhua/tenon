import { eq } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vite-plus/test";

import { emailEvents, emailMessages } from "#/infra/db/schema/email.table.ts";
import { idempotencyRecords } from "#/infra/db/schema/idempotency.table.ts";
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
const deliveries: unknown[] = [];
const emailLog: Logger = {
  child: (context) => ({
    ...emailLog,
    info: (message) => {
      if (message === "Email message") {
        deliveries.push(context.requestId);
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
      name: "Email replay administrator",
      email: `${crypto.randomUUID()}@example.test`,
      password,
      data: { isSuperAdmin: true },
    },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "198.19.83.2" },
    ),
  );
  if (response.status !== 200) {
    throw new Error("Expected the email replay administrator to sign in");
  }
  cookie = getSessionCookie(response);
  actorId = user.id;
  return () => runtime.pool.end();
});

// Each replay owns a pending recipient, so its issued link and delivery rows are isolated.
async function createTarget() {
  const { user } = await runtime.auth.api.createUser({
    body: {
      name: "Email replay recipient",
      email: `${crypto.randomUUID()}@example.test`,
      password: crypto.randomUUID(),
      data: { isPasswordSetupRequired: true },
    },
  });
  return user;
}

it.each([
  { state: "sent", httpStatus: 200 },
  { state: "failed", httpStatus: 200 },
  { state: "sending", httpStatus: 409 },
  { state: "missing", httpStatus: 409 },
] as const)(
  "replays a $state reset-email outcome with the full ACK and no new reset",
  async ({ state, httpStatus }) => {
    const target = await createTarget();
    const key = crypto.randomUUID();
    const requestId = crypto.randomUUID();
    const statuses: number[] = [];
    const client = createRpcClient(
      async (request) => {
        const response = await runtime.request(request);
        statuses.push(response.status);
        return response;
      },
      { cookie, "idempotency-key": key, "x-request-id": requestId },
    );
    const input = {
      userId: target.id.toUpperCase(),
      newPassword: crypto.randomUUID(),
      isPasswordResetEmailRequested: true,
    };
    await expect(client.user.resetPassword(input)).resolves.toStrictEqual({
      userId: target.id,
      passwordResetEmailStatus: "sent",
    });
    const message = await runtime.db.query.emailMessages.findFirst({
      columns: { id: true, idempotencyKey: true },
      where: { requestId },
    });
    if (!message) {
      throw new Error("Expected the first reset delivery record");
    }
    expect(message.idempotencyKey).toBe(
      await createEmailIdempotencyKey(
        { templateKey: "user.password-reset", recipient: target.id },
        { idempotencyKey: key, actor: { id: actorId, procedure: "user.resetPassword" } },
      ),
    );
    const links = await runtime.db.query.verifications.findMany({ where: { value: target.id } });
    expect(links).toHaveLength(1);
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

    const replay = await Promise.allSettled([client.user.resetPassword(input)]);
    const unconfirmed = {
      status: "rejected",
      reason: expect.objectContaining({ code: "EMAIL_OUTCOME_UNCONFIRMED" }),
    };
    const expected =
      state === "sent" || state === "failed"
        ? { status: "fulfilled", value: { userId: target.id, passwordResetEmailStatus: state } }
        : unconfirmed;
    expect(replay).toStrictEqual([expected]);
    expect(statuses).toStrictEqual([200, httpStatus]);
    expect(deliveries.filter((id) => id === requestId)).toStrictEqual([requestId]);
    expect(
      await runtime.db.query.verifications.findMany({ where: { value: target.id } }),
    ).toStrictEqual(links);
    expect(
      await runtime.db.query.auditLogs.findMany({
        columns: { outcome: true },
        where: { requestId },
      }),
    ).toStrictEqual([{ outcome: "success" }]);
    expect(
      await runtime.db
        .select({ response: idempotencyRecords.response })
        .from(idempotencyRecords)
        .where(eq(idempotencyRecords.key, key)),
    ).toStrictEqual([{ response: null }]);
  },
);

it("replays a reset without email as only userId without reading email outcomes", async () => {
  const emailService = await import("#/modules/email/services/email-message.service.ts");
  const outcomeRead = vi.spyOn(emailService, "findEmailMessageOutcome");
  const target = await createTarget();
  const key = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const client = createRpcClient(runtime.request, {
    cookie,
    "idempotency-key": key,
    "x-request-id": requestId,
  });
  const input = { userId: target.id.toUpperCase(), newPassword: crypto.randomUUID() };
  await expect(client.user.resetPassword(input)).resolves.toStrictEqual({ userId: target.id });
  const credential = await runtime.db.query.accounts.findFirst({
    columns: { password: true },
    where: { userId: target.id, providerId: "credential" },
  });

  await expect(client.user.resetPassword(input)).resolves.toStrictEqual({ userId: target.id });
  expect(outcomeRead).not.toHaveBeenCalled();
  expect(
    await runtime.db.query.accounts.findFirst({
      columns: { password: true },
      where: { userId: target.id, providerId: "credential" },
    }),
  ).toStrictEqual(credential);
  expect(await runtime.db.query.emailMessages.findMany({ where: { requestId } })).toStrictEqual([]);
  expect(
    await runtime.db.query.verifications.findMany({ where: { value: target.id } }),
  ).toStrictEqual([]);
  expect(deliveries.filter((id) => id === requestId)).toStrictEqual([]);
  expect(
    await runtime.db.query.auditLogs.findMany({ columns: { outcome: true }, where: { requestId } }),
  ).toStrictEqual([{ outcome: "success" }]);
  expect(
    await runtime.db
      .select({ response: idempotencyRecords.response })
      .from(idempotencyRecords)
      .where(eq(idempotencyRecords.key, key)),
  ).toStrictEqual([{ response: null }]);
});

it.each([
  { state: "sent", httpStatus: 200 },
  { state: "failed", httpStatus: 502 },
  { state: "sending", httpStatus: 409 },
  { state: "missing", httpStatus: 409 },
] as const)(
  "replays a $state welcome outcome without issuing another link or email",
  async ({ state, httpStatus }) => {
    const target = await createTarget();
    const key = crypto.randomUUID();
    const requestId = crypto.randomUUID();
    const statuses: number[] = [];
    const client = createRpcClient(
      async (request) => {
        const response = await runtime.request(request);
        statuses.push(response.status);
        return response;
      },
      { cookie, "idempotency-key": key, "x-request-id": requestId },
    );
    const input = { userId: target.id.toUpperCase() };
    await expect(client.user.sendWelcomeEmail(input)).resolves.toStrictEqual({ userId: target.id });
    const message = await runtime.db.query.emailMessages.findFirst({
      columns: { id: true, idempotencyKey: true },
      where: { requestId },
    });
    if (!message) {
      throw new Error("Expected the first welcome delivery record");
    }
    expect(message.idempotencyKey).toBe(
      await createEmailIdempotencyKey(
        { templateKey: "user.welcome", recipient: target.id },
        { idempotencyKey: key, actor: { id: actorId, procedure: "user.sendWelcomeEmail" } },
      ),
    );
    const links = await runtime.db.query.verifications.findMany({ where: { value: target.id } });
    expect(links).toHaveLength(1);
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

    const replay = await Promise.allSettled([client.user.sendWelcomeEmail(input)]);
    const failed = expect.objectContaining({
      code: "EMAIL_SEND_FAILED",
      data: expect.objectContaining({
        tenon: expect.objectContaining({ data: { kind: "quota" } }),
      }),
    });
    const unconfirmed = expect.objectContaining({ code: "EMAIL_OUTCOME_UNCONFIRMED" });
    const rejection = { status: "rejected", reason: state === "failed" ? failed : unconfirmed };
    const expected =
      state === "sent" ? { status: "fulfilled", value: { userId: target.id } } : rejection;
    expect(replay).toStrictEqual([expected]);
    expect(statuses).toStrictEqual([200, httpStatus]);
    expect(deliveries.filter((id) => id === requestId)).toStrictEqual([requestId]);
    expect(
      await runtime.db.query.verifications.findMany({ where: { value: target.id } }),
    ).toStrictEqual(links);
    expect(
      await runtime.db.query.auditLogs.findMany({
        columns: { outcome: true },
        where: { requestId },
      }),
    ).toStrictEqual([{ outcome: "success" }]);
    expect(
      await runtime.db
        .select({ response: idempotencyRecords.response })
        .from(idempotencyRecords)
        .where(eq(idempotencyRecords.key, key)),
    ).toStrictEqual([{ response: null }]);
  },
);

// A delivery event proves the provider accepted the message, so the sender's own record no longer
// decides the replay.
it.each(["sending", "failed"] as const)(
  "replays a %s reset and welcome record as sent once it has a delivery event",
  async (status) => {
    for (const procedure of ["resetPassword", "sendWelcomeEmail"] as const) {
      const target = await createTarget();
      const requestId = crypto.randomUUID();
      const client = createRpcClient(runtime.request, {
        cookie,
        "idempotency-key": crypto.randomUUID(),
        "x-request-id": requestId,
      });
      const resetInput = {
        userId: target.id,
        newPassword: crypto.randomUUID(),
        isPasswordResetEmailRequested: true,
      };
      const send = async () =>
        procedure === "resetPassword"
          ? await client.user.resetPassword(resetInput)
          : await client.user.sendWelcomeEmail({ userId: target.id });
      const first = await send();
      const message = await runtime.db.query.emailMessages.findFirst({
        columns: { id: true },
        where: { requestId },
      });
      if (!message) {
        throw new Error("Expected the first delivery record");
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

      await expect(send()).resolves.toStrictEqual(first);
      expect(deliveries.filter((id) => id === requestId)).toStrictEqual([requestId]);
    }
  },
);
