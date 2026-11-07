import { eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import { app } from "#/app.ts";
import { verifyPassword } from "#/infra/auth/utils/password.util.ts";
import { userPreferences } from "#/infra/db/schema/account.table.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import type { SendEmail } from "#/infra/email/types/email.types.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let cookie: string;
const lines: { requestId?: unknown; text?: unknown }[] = [];
const emailLog: Logger = {
  child: (context) => ({
    ...emailLog,
    info: (_message, fields) => lines.push({ ...fields, ...context }),
  }),
  error: () => {},
  warn: () => {},
  debug: () => {},
  info: (_message, fields) => lines.push({ ...fields }),
};

beforeAll(async () => {
  runtime = createTestRuntime({ emailLog });
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      email: `${crypto.randomUUID()}@admin-email.test`,
      password,
      name: "Email administrator",
      data: { isSuperAdmin: true },
    },
  });
  const signedIn = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      {
        email: user.email,
        password,
      },
      { "x-real-ip": "198.19.81.1" },
    ),
  );
  if (signedIn.status !== 200) {
    throw new Error("Expected the administrator fixture to sign in");
  }
  cookie = getSessionCookie(signedIn);
  return () => runtime.pool.end();
});

async function createTarget() {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      email: `${crypto.randomUUID()}@recipient.test`,
      password,
      name: "Email recipient",
      data: { isPasswordSetupRequired: true },
    },
  });
  return { ...user, password };
}

function rpc(target = runtime, sendEmail: SendEmail | undefined = target.sendEmail) {
  const requestId = crypto.randomUUID();
  const statuses: number[] = [];
  const client = createRpcClient(
    async (request) => {
      const response = await app.fetch(request, { ...target, sendEmail });
      statuses.push(response.status);
      return response;
    },
    { cookie, "x-request-id": requestId },
  );
  return { client, requestId, statuses };
}

it("delivers a localized welcome email with a committed 72-hour link and accepted-request audit", async () => {
  const target = await createTarget();
  await runtime.db.insert(userPreferences).values({ userId: target.id, locale: "zh-CN" });
  const operation = rpc();
  const before = Date.now();
  await expect(
    operation.client.user.sendWelcomeEmail({ userId: target.id }),
  ).resolves.toStrictEqual({ userId: target.id });
  const after = Date.now();
  expect(
    await runtime.db.query.emailMessages.findMany({
      columns: { templateKey: true, locale: true, recipient: true, status: true },
      where: { requestId: operation.requestId },
    }),
  ).toStrictEqual([
    { templateKey: "user.welcome", locale: "zh-CN", recipient: target.email, status: "sent" },
  ]);
  const token = await runtime.db.query.verifications.findFirst({
    columns: { expiresAt: true },
    where: { value: target.id },
  });
  expect(token?.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 72 * 3_600_000);
  expect(token?.expiresAt.getTime()).toBeLessThanOrEqual(after + 72 * 3_600_000);
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { action: true, outcome: true, errorCode: true, details: true },
      where: { requestId: operation.requestId },
    }),
  ).toStrictEqual([
    {
      action: "user.sendWelcomeEmail",
      outcome: "success",
      errorCode: null,
      details: { welcomeEmailRequested: true, changes: {} },
    },
  ]);
});

it.each(["transient", "rate-limited", "quota", "rejected"] as const)(
  "returns welcome delivery failure %s as 502 while preserving its committed link and accepted audit",
  async (kind) => {
    const target = await createTarget();
    const sendEmail: SendEmail = async () => {
      expect(
        await runtime.db.query.auditLogs.findMany({
          columns: { outcome: true },
          where: { targetId: target.id, action: "user.sendWelcomeEmail" },
        }),
      ).toStrictEqual([{ outcome: "success" }]);
      expect(
        await runtime.db.query.verifications.findMany({
          columns: { value: true },
          where: { value: target.id },
        }),
      ).toStrictEqual([{ value: target.id }]);
      return { status: "failed", kind, idempotencyKey: "test-failure", recordId: null };
    };
    const operation = rpc(runtime, sendEmail);
    await expect(
      operation.client.user.sendWelcomeEmail({ userId: target.id }),
    ).rejects.toMatchObject({
      code: "EMAIL_DELIVERY_FAILED",
      data: { tenon: { data: { kind }, requestId: operation.requestId } },
    });
    expect(operation.statuses).toStrictEqual([502]);
    expect(
      await runtime.db.query.verifications.findMany({
        columns: { value: true },
        where: { value: target.id },
      }),
    ).toStrictEqual([{ value: target.id }]);
    expect(
      await runtime.db.query.auditLogs.findMany({
        columns: { action: true, outcome: true, errorCode: true, details: true },
        where: { requestId: operation.requestId },
      }),
    ).toStrictEqual([
      {
        action: "user.sendWelcomeEmail",
        outcome: "success",
        errorCode: null,
        details: { welcomeEmailRequested: true, changes: {} },
      },
    ]);
  },
);

it.each(["sent", "failed"] as const)(
  "keeps the credential reset committed when reset email is %s",
  async (status) => {
    const target = await createTarget();
    await runtime.db
      .update(users)
      .set({ isPasswordSetupRequired: false })
      .where(eq(users.id, target.id));
    await runtime.db.insert(userPreferences).values({ userId: target.id, locale: "zh-CN" });
    const signedIn = await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        {
          email: target.email,
          password: target.password,
        },
        { "x-real-ip": "198.19.81.2" },
      ),
    );
    expect(signedIn.status).toBe(200);
    const sendEmail: SendEmail | undefined =
      status === "failed"
        ? async () => ({
            status: "failed",
            kind: "quota",
            idempotencyKey: "reset-failure",
            recordId: null,
          })
        : runtime.sendEmail;
    const operation = rpc(runtime, sendEmail);
    const newPassword = crypto.randomUUID();
    const before = Date.now();
    await expect(
      operation.client.user.resetPassword({
        userId: target.id,
        newPassword,
        sendPasswordResetEmail: true,
      }),
    ).resolves.toStrictEqual({ userId: target.id, passwordResetEmail: status });
    const after = Date.now();
    const credential = await runtime.db.query.accounts.findFirst({
      columns: { password: true },
      where: { userId: target.id, providerId: "credential" },
    });
    expect(await verifyPassword(runtime.auth, credential?.password ?? "", newPassword)).toBe(true);
    expect(
      await runtime.db.query.sessions.findMany({
        columns: { id: true },
        where: { userId: target.id },
      }),
    ).toStrictEqual([]);
    expect(
      (
        await runtime.db.query.users.findFirst({
          columns: { isPasswordSetupRequired: true },
          where: { id: target.id },
        })
      )?.isPasswordSetupRequired,
    ).toBe(true);
    const token = await runtime.db.query.verifications.findFirst({
      columns: { expiresAt: true },
      where: { value: target.id },
    });
    expect(token?.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 24 * 3_600_000);
    expect(token?.expiresAt.getTime()).toBeLessThanOrEqual(after + 24 * 3_600_000);
    expect(
      await runtime.db.query.auditLogs.findMany({
        columns: { action: true, outcome: true, errorCode: true, details: true },
        where: { requestId: operation.requestId },
      }),
    ).toStrictEqual([
      {
        action: "user.resetPassword",
        outcome: "success",
        errorCode: null,
        details: {
          changes: { passwordSetupRequired: { from: false, to: true } },
          twoFactorCleared: false,
          passkeysRemoved: 0,
          passwordResetEmailRequested: true,
        },
      },
    ]);
    const records = await runtime.db.query.emailMessages.findMany({
      columns: { templateKey: true, locale: true, recipient: true, status: true },
      where: { requestId: operation.requestId },
    });
    expect(records).toStrictEqual(
      status === "failed"
        ? []
        : [
            {
              templateKey: "user.password-reset",
              locale: "zh-CN",
              recipient: target.email,
              status: "sent",
            },
          ],
    );
  },
);

it.each([
  { fields: { disabledAt: new Date() }, code: "SETUP_EMAIL_UNAVAILABLE" },
  { fields: { isSuperAdmin: true }, code: "USER_PROTECTED" },
  { fields: { lastSignInAt: new Date() }, code: "USER_STATE_CONFLICT" },
])("audits welcome target rejection $code before issuing a link", async (item) => {
  const target = await createTarget();
  await runtime.db.update(users).set(item.fields).where(eq(users.id, target.id));
  const operation = rpc();
  await expect(operation.client.user.sendWelcomeEmail({ userId: target.id })).rejects.toMatchObject(
    { code: item.code },
  );
  expect(
    await runtime.db.query.verifications.findMany({
      columns: { id: true },
      where: { value: target.id },
    }),
  ).toStrictEqual([]);
  expect(
    await runtime.db.query.emailMessages.findMany({
      columns: { id: true },
      where: { requestId: operation.requestId },
    }),
  ).toStrictEqual([]);
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { action: true, outcome: true, errorCode: true, details: true },
      where: { requestId: operation.requestId },
    }),
  ).toStrictEqual([
    { action: "user.sendWelcomeEmail", outcome: "failure", errorCode: item.code, details: {} },
  ]);
});

it("audits missing welcome delivery capability before issuing a link", async () => {
  const withoutEmail = createTestRuntime({ databaseUrl: runtime.config.DATABASE_URL });
  try {
    const target = await createTarget();
    const operation = rpc(withoutEmail);
    await expect(
      operation.client.user.sendWelcomeEmail({ userId: target.id }),
    ).rejects.toMatchObject({ code: "SETUP_EMAIL_UNAVAILABLE" });
    expect(
      await runtime.db.query.verifications.findMany({
        columns: { id: true },
        where: { value: target.id },
      }),
    ).toStrictEqual([]);
    expect(
      await runtime.db.query.auditLogs.findMany({
        columns: { outcome: true, errorCode: true },
        where: { requestId: operation.requestId },
      }),
    ).toStrictEqual([{ outcome: "failure", errorCode: "SETUP_EMAIL_UNAVAILABLE" }]);
  } finally {
    await withoutEmail.pool.end();
  }
});

it("resets credentials without creating a link or email outcome when delivery is not requested", async () => {
  const target = await createTarget();
  const operation = rpc();
  const newPassword = crypto.randomUUID();
  await expect(
    operation.client.user.resetPassword({ userId: target.id, newPassword }),
  ).resolves.toStrictEqual({ userId: target.id });
  const credential = await runtime.db.query.accounts.findFirst({
    columns: { password: true },
    where: { userId: target.id, providerId: "credential" },
  });
  expect(await verifyPassword(runtime.auth, credential?.password ?? "", newPassword)).toBe(true);
  expect(
    await runtime.db.query.verifications.findMany({
      columns: { id: true },
      where: { value: target.id },
    }),
  ).toStrictEqual([]);
  expect(
    await runtime.db.query.emailMessages.findMany({
      columns: { id: true },
      where: { requestId: operation.requestId },
    }),
  ).toStrictEqual([]);
});

it.each(["welcome", "reset"] as const)(
  "delivers a usable administrator %s link with a trailing-slash public base URL",
  async (kind) => {
    const trailing = createTestRuntime({
      databaseUrl: runtime.config.DATABASE_URL,
      emailLog,
      origin: `${runtime.config.BETTER_AUTH_URL}/`,
    });
    try {
      const target = await createTarget();
      const operation = rpc(trailing);
      await (kind === "welcome"
        ? operation.client.user.sendWelcomeEmail({ userId: target.id })
        : operation.client.user.resetPassword({
            userId: target.id,
            newPassword: crypto.randomUUID(),
            sendPasswordResetEmail: true,
          }));
      const message = lines.find(
        (line) => line.requestId === operation.requestId && typeof line.text === "string",
      );
      if (typeof message?.text !== "string") {
        throw new Error("Expected the delivered administrator message");
      }
      const link = /https?:\/\/\S+/.exec(message.text)?.[0];
      if (!link) {
        throw new Error("Expected a delivered password link");
      }
      const url = new URL(link);
      expect(url.pathname).toMatch(/^\/api\/auth\/reset-password\/[^/]+$/);
      const opened = await trailing.request(new Request(url));
      expect(opened.status).toBe(302);
      const redirect = new URL(opened.headers.get("location") ?? "");
      expect(redirect.pathname).toBe("/reset-password");
      const newPassword = crypto.randomUUID();
      const reset = await trailing.request(
        createAuthRequest("/api/auth/reset-password", {
          token: redirect.searchParams.get("token"),
          newPassword,
        }),
      );
      expect(reset.status).toBe(200);
      const credential = await runtime.db.query.accounts.findFirst({
        columns: { password: true },
        where: { userId: target.id, providerId: "credential" },
      });
      expect(await verifyPassword(runtime.auth, credential?.password ?? "", newPassword)).toBe(
        true,
      );
      expect(
        (
          await runtime.db.query.users.findFirst({
            columns: { isPasswordSetupRequired: true },
            where: { id: target.id },
          })
        )?.isPasswordSetupRequired,
      ).toBe(false);
    } finally {
      await trailing.pool.end();
    }
  },
);
