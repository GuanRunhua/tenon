import { eq, sql } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import { userPreferences } from "#/infra/db/schema/account.table.ts";
import { users, verifications } from "#/infra/db/schema/auth.table.ts";
import { emailMessages } from "#/infra/db/schema/email.table.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import { createAuthRequest, createTestRuntime, getSessionCookie } from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;
const messages: { msg: string; requestId?: unknown; text?: unknown }[] = [];
const emailLog: Logger = {
  child: (context) => ({
    ...emailLog,
    info: (msg, fields) => messages.push({ ...fields, ...context, msg }),
  }),
  error: () => {},
  warn: () => {},
  debug: () => {},
  info: (msg, fields) => messages.push({ ...fields, msg }),
};

beforeAll(() => {
  runtime = createTestRuntime({ emailLog });
  return () => runtime.pool.end();
});

let nextIp = 1;
function request(path: string, body?: unknown, cookie = "") {
  return runtime.request(
    createAuthRequest(`/api/auth${path}`, body, {
      cookie,
      "x-real-ip": `198.19.71.${nextIp++}`,
      "x-request-id": crypto.randomUUID(),
    }),
  );
}

async function createAccount() {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email: `${crypto.randomUUID()}@auth-email.test`, password, name: "Auth email" },
  });
  return { user, password };
}

function deliveredText(response: Response) {
  const message = messages.find(
    (line) =>
      line.msg === "Email message" && line.requestId === response.headers.get("x-request-id"),
  );
  if (typeof message?.text !== "string") {
    throw new Error("Expected delivered email text for this request");
  }
  return message.text;
}

it.each(["en", "zh-CN"] as const)(
  "delivers reset and second-factor emails in %s",
  async (locale) => {
    const account = await createAccount();
    if (locale === "zh-CN") {
      await runtime.db.insert(userPreferences).values({ userId: account.user.id, locale });
    }
    const reset = await request("/request-password-reset", { email: account.user.email });
    expect(reset.status).toBe(200);
    expect(deliveredText(reset)).toContain(
      locale === "en"
        ? "Choose a new password for your Tenon account."
        : "为您的 Tenon 账户设置新密码。",
    );
    const signedIn = await request("/sign-in/email", {
      email: account.user.email,
      password: account.password,
    });
    expect(signedIn.status).toBe(200);
    const cookie = getSessionCookie(signedIn);
    const enabled = await request(
      "/two-factor/enable",
      { password: account.password, method: "totp" },
      cookie,
    );
    expect(enabled.status).toBe(200);
    const code = await request("/two-factor/send-otp", {}, cookie);
    expect(code.status).toBe(200);
    expect(deliveredText(code)).toContain(
      locale === "en" ? "Enter this code to continue:" : "请输入此验证码以继续：",
    );
    expect(
      await runtime.db.query.emailMessages.findMany({
        columns: { templateKey: true, locale: true, recipient: true, status: true },
        where: { userId: account.user.id },
        orderBy: { templateKey: "asc" },
      }),
    ).toStrictEqual([
      { templateKey: "auth.password-reset", locale, recipient: account.user.email, status: "sent" },
      {
        templateKey: "auth.two-factor-code",
        locale,
        recipient: account.user.email,
        status: "sent",
      },
    ]);
  },
);

async function ageResetMessages(userId: string) {
  await runtime.db
    .update(emailMessages)
    .set({ createdAt: sql`${emailMessages.createdAt} - interval '61 seconds'` })
    .where(eq(emailMessages.userId, userId));
}

function resetLink(response: Response) {
  const link = /https?:\/\/\S+/.exec(deliveredText(response))?.[0];
  if (!link) {
    throw new Error("Expected a delivered password-reset link");
  }
  return new URL(link);
}

it("invalidates older reset links after a successful reset without touching other verifications", async () => {
  const account = await createAccount();
  const other = await createAccount();
  const first = await request("/request-password-reset", {
    email: account.user.email,
    redirectTo: "/reset-password",
  });
  expect(first.status).toBe(200);
  const older = resetLink(first);
  await ageResetMessages(account.user.id);
  const second = await request("/request-password-reset", {
    email: account.user.email,
    redirectTo: "/reset-password",
  });
  expect(second.status).toBe(200);
  const latest = resetLink(second);
  const keepIdentifier = `email-verification:${crypto.randomUUID()}`;
  const otherIdentifier = `reset-password:${crypto.randomUUID()}`;
  await runtime.db.insert(verifications).values([
    {
      identifier: keepIdentifier,
      value: account.user.id,
      expiresAt: new Date(Date.now() + 3_600_000),
    },
    {
      identifier: otherIdentifier,
      value: other.user.id,
      expiresAt: new Date(Date.now() + 3_600_000),
    },
  ]);
  const completed = await request("/reset-password", {
    newPassword: crypto.randomUUID(),
    token: latest.pathname.split("/").at(-1),
  });
  expect(completed.status).toBe(200);
  const rejected = await request("/reset-password", {
    newPassword: crypto.randomUUID(),
    token: older.pathname.split("/").at(-1),
  });
  expect(rejected.status).toBe(400);
  await expect(rejected.json()).resolves.toMatchObject({ code: "INVALID_TOKEN" });
  const opened = await request(`${older.pathname.slice("/api/auth".length)}${older.search}`);
  expect(opened.status).toBe(302);
  expect(new URL(opened.headers.get("location") ?? "").searchParams.get("error")).toBe(
    "INVALID_TOKEN",
  );
  expect(
    await runtime.db.query.verifications.findMany({
      columns: { identifier: true },
      where: { value: account.user.id },
    }),
  ).toStrictEqual([{ identifier: keepIdentifier }]);
  expect(
    await runtime.db.query.verifications.findFirst({
      columns: { identifier: true },
      where: { identifier: otherIdentifier },
    }),
  ).toStrictEqual({ identifier: otherIdentifier });
});

it("keeps forgot-password responses identical across account states", async () => {
  const unknown = await request("/request-password-reset", {
    email: `${crypto.randomUUID()}@missing.test`,
  });
  expect(unknown.status).toBe(200);
  const body = await unknown.json();
  expect(body).toStrictEqual({
    status: true,
    message: "If this email exists in our system, check your email for the reset link",
  });
  const states = [
    {},
    { isPasswordSetupRequired: true },
    { disabledAt: new Date() },
    { deletedAt: new Date() },
  ];
  for (const state of states) {
    const account = await createAccount();
    if (Object.keys(state).length > 0) {
      await runtime.db.update(users).set(state).where(eq(users.id, account.user.id));
    }
    const response = await request("/request-password-reset", { email: account.user.email });
    expect(response.status).toBe(unknown.status);
    expect(response.headers.get("content-type")).toBe(unknown.headers.get("content-type"));
    expect(response.headers.getSetCookie()).toStrictEqual([]);
    await expect(response.json()).resolves.toStrictEqual(body);
    const rows = await runtime.db.query.emailMessages.findMany({
      columns: { templateKey: true },
      where: { userId: account.user.id },
    });
    expect(rows).toStrictEqual(
      "disabledAt" in state || "deletedAt" in state ? [] : [{ templateKey: "auth.password-reset" }],
    );
  }
});

it("silently skips the second reset email within a minute and the sixth within an hour", async () => {
  const account = await createAccount();
  const first = await request("/request-password-reset", { email: account.user.email });
  const second = await request("/request-password-reset", { email: account.user.email });
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  await expect(second.json()).resolves.toStrictEqual(await first.json());
  expect(await runtime.db.$count(emailMessages, eq(emailMessages.userId, account.user.id))).toBe(1);
  expect(
    messages.filter(
      (line) =>
        line.msg === "Email message" && line.requestId === second.headers.get("x-request-id"),
    ),
  ).toStrictEqual([]);
  for (const _ of Array.from({ length: 4 })) {
    await ageResetMessages(account.user.id);
    expect((await request("/request-password-reset", { email: account.user.email })).status).toBe(
      200,
    );
  }
  await ageResetMessages(account.user.id);
  const sixth = await request("/request-password-reset", { email: account.user.email });
  expect(sixth.status).toBe(200);
  expect(await runtime.db.$count(emailMessages, eq(emailMessages.userId, account.user.id))).toBe(5);
  expect(
    messages.filter(
      (line) =>
        line.msg === "Email message" && line.requestId === sixth.headers.get("x-request-id"),
    ),
  ).toStrictEqual([]);
});

it("reserves the per-account reset limits atomically under concurrent forgot-password requests", async () => {
  const account = await createAccount();
  const pair = await Promise.all(
    Array.from({ length: 2 }, () =>
      request("/request-password-reset", { email: account.user.email }),
    ),
  );
  for (const response of pair) {
    expect(response.status).toBe(200);
  }
  expect(await runtime.db.$count(emailMessages, eq(emailMessages.userId, account.user.id))).toBe(1);
  for (const _ of Array.from({ length: 4 })) {
    await ageResetMessages(account.user.id);
    expect((await request("/request-password-reset", { email: account.user.email })).status).toBe(
      200,
    );
  }
  await ageResetMessages(account.user.id);
  const limited = await Promise.all(
    Array.from({ length: 2 }, () =>
      request("/request-password-reset", { email: account.user.email }),
    ),
  );
  for (const response of limited) {
    expect(response.status).toBe(200);
    expect(
      messages.filter(
        (line) =>
          line.msg === "Email message" && line.requestId === response.headers.get("x-request-id"),
      ),
    ).toStrictEqual([]);
  }
  expect(await runtime.db.$count(emailMessages, eq(emailMessages.userId, account.user.id))).toBe(5);
});
