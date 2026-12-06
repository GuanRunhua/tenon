import { generateKeyPairSync } from "node:crypto";

import { and, eq, like } from "drizzle-orm";
import { beforeAll, expect, inject, it, vi } from "vite-plus/test";

import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import { twoFactors, users, verifications, sessions } from "#/infra/db/schema/auth.table.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createPasskeyAssertion,
  createPasskeyCredential,
  registerPasskey,
  signInWithPasskey,
} from "#test/passkey.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";
import { createTotpCode } from "#test/two-factor.ts";
import { TENON_ERRORS } from "@tenon/exceptions";

let runtime: ReturnType<typeof createTestRuntime>;
let withoutEmail: ReturnType<typeof createTestRuntime>;
const messages: { requestId?: unknown; text?: unknown }[] = [];
const emailLog: Logger = {
  child: (context) => ({
    ...emailLog,
    info: (_message, fields) => messages.push({ ...fields, ...context }),
  }),
  error: () => {},
  warn: () => {},
  debug: () => {},
  info: (_message, fields) => {
    messages.push({ ...fields });
  },
};
beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url, emailLog });
  withoutEmail = createTestRuntime({ databaseUrl: database.url });
  const connectionsClosed: Promise<void>[] = [];
  for (const pool of [runtime.pool, withoutEmail.pool]) {
    pool.on("connect", (client) => {
      connectionsClosed.push(new Promise<void>((resolve) => client.once("end", () => resolve())));
    });
  }
  return async () => {
    await runtime.pool.end();
    await withoutEmail.pool.end();
    // Pool.end removes idle clients before their socket close; FORCE must wait for that close.
    await Promise.all(connectionsClosed);
    await database.drop();
  };
});
let nextIp = 1;
// Separate IPs exercise factor limits without accidentally testing the per-path limiter.
function request(path: string, body: unknown, cookie = "", target = runtime) {
  return target.request(
    createAuthRequest(`/api/auth${path}`, body, { cookie, "x-real-ip": `198.51.100.${nextIp++}` }),
  );
}
async function account() {
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email, password, name: "Factor test" },
  });
  const response = await request("/sign-in/email", { email, password });
  expect(response.status).toBe(200);
  return { userId: user.id, email, password, cookie: getSessionCookie(response) };
}
async function emailCode(email: string) {
  const deliveries = await runtime.db.query.emailMessages.findMany({
    columns: { requestId: true },
    where: { recipient: email, templateKey: "auth.two-factor-code" },
  });
  const message = messages.findLast(
    (message) =>
      typeof message.text === "string" &&
      deliveries.some((delivery) => delivery.requestId === message.requestId),
  );
  const code = typeof message?.text === "string" ? message.text.match(/\b\d{6}\b/)?.[0] : undefined;
  if (!code) {
    throw new Error("Missing emailed code");
  }
  return code;
}
async function enable(owner: Awaited<ReturnType<typeof account>>) {
  const response = await request(
    "/two-factor/enable",
    { password: owner.password, method: "totp" },
    owner.cookie,
  );
  expect(response.status).toBe(200);
  const data: { totpURI: string; backupCodes: string[] } = await response.json();
  expect(data.backupCodes).toHaveLength(10);
  return data;
}

it("rejects enabling an active email-only account without replacing credentials or invalidating backups", async () => {
  const owner = await account();
  const data = await enable(owner);
  expect((await request("/two-factor/send-otp", {}, owner.cookie)).status).toBe(200);
  const proof = await request(
    "/two-factor/verify-otp",
    { code: await emailCode(owner.email) },
    owner.cookie,
  );
  expect(proof.status).toBe(200);
  const cookie = getSessionCookie(proof);
  const beforeFactor = await runtime.db.query.twoFactors.findFirst({
    where: { userId: owner.userId },
  });
  expect(beforeFactor?.verified).toBe(false);
  const beforeUser = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  const beforeCredentials = await runtime.db.query.accounts.findMany({
    where: { userId: owner.userId },
  });
  const beforeSessions = await runtime.db.query.sessions.findMany({
    where: { userId: owner.userId },
    orderBy: { id: "asc" },
  });
  const beforeAudits = await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId));
  const passwords = [owner.password, "wrong-password"];
  expect(passwords).toHaveLength(2);
  for (const password of passwords) {
    const rejected = await request("/two-factor/enable", { password, method: "totp" }, cookie);
    expect.soft(rejected.status).toBe(400);
    const rejection: { code?: string } = await rejected.json();
    expect.soft(rejection.code).toBe("TOTP_ALREADY_ENABLED");
    expect(getSessionCookie(rejected)).toBe("");
  }
  const afterFactor = await runtime.db.query.twoFactors.findFirst({
    where: { userId: owner.userId },
  });
  // Boolean comparisons keep credential ciphertext and session tokens out of failure output.
  expect.soft(afterFactor?.secret === beforeFactor?.secret).toBe(true);
  expect.soft(afterFactor?.backupCodes === beforeFactor?.backupCodes).toBe(true);
  expect.soft(afterFactor?.id === beforeFactor?.id).toBe(true);
  expect
    .soft(
      JSON.stringify(await runtime.db.query.users.findFirst({ where: { id: owner.userId } })) ===
        JSON.stringify(beforeUser),
    )
    .toBe(true);
  expect
    .soft(
      JSON.stringify(
        await runtime.db.query.accounts.findMany({ where: { userId: owner.userId } }),
      ) === JSON.stringify(beforeCredentials),
    )
    .toBe(true);
  expect
    .soft(
      JSON.stringify(
        await runtime.db.query.sessions.findMany({
          where: { userId: owner.userId },
          orderBy: { id: "asc" },
        }),
      ) === JSON.stringify(beforeSessions),
    )
    .toBe(true);
  expect(await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId))).toBe(
    beforeAudits,
  );
  const challenge = await request("/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  expect(await challenge.json()).toStrictEqual({
    twoFactorRedirect: true,
    twoFactorMethods: ["otp"],
  });
  const backup = data.backupCodes[0];
  if (!backup) {
    throw new Error("Missing backup code");
  }
  const completed = await request(
    "/two-factor/verify-backup-code",
    { code: backup },
    getSessionCookie(challenge),
  );
  expect(completed.status).toBe(200);
  await expect(
    createRpcClient(runtime.request, {
      cookie: getSessionCookie(completed),
    }).account.getTwoFactorStatus(),
  ).resolves.toMatchObject({ hasAuthenticator: false, backupCodesRemaining: 9 });
});

it("keeps TOTP off until proof, defers login stamps/audits to the second step, and consumes backup codes once", async () => {
  const owner = await account();
  const data = await enable(owner);
  expect(new URL(data.totpURI).searchParams.get("issuer")).toBe("Tenon");
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.twoFactorEnabled,
  ).toBe(false);
  const proof = await request(
    "/two-factor/verify-totp",
    { code: createTotpCode(data.totpURI) },
    owner.cookie,
  );
  expect(proof.status).toBe(200);
  const enabledCookie = getSessionCookie(proof);
  const client = createRpcClient(runtime.request, { cookie: enabledCookie });
  await expect(client.account.getTwoFactorStatus()).resolves.toStrictEqual({
    twoFactorEnabled: true,
    hasAuthenticator: true,
    backupCodesRemaining: 10,
  });
  const previous = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  const before = await runtime.db.$count(
    auditLogs,
    and(eq(auditLogs.targetId, owner.userId), eq(auditLogs.action, "user.signIn")),
  );
  const challenge = await request("/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  expect(await challenge.json()).toStrictEqual({
    twoFactorRedirect: true,
    twoFactorMethods: ["totp", "otp"],
  });
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.lastSignInAt,
  ).toStrictEqual(previous?.lastSignInAt);
  expect(
    await runtime.db.$count(
      auditLogs,
      and(eq(auditLogs.targetId, owner.userId), eq(auditLogs.action, "user.signIn")),
    ),
  ).toBe(before);
  const completed = await request(
    "/two-factor/verify-totp",
    { code: createTotpCode(data.totpURI) },
    getSessionCookie(challenge),
  );
  expect(completed.status).toBe(200);
  const stamped = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  expect(stamped?.lastSignInAt?.getTime()).toBeGreaterThan(previous?.lastSignInAt?.getTime() ?? 0);
  const events = await runtime.db.query.auditLogs.findMany({
    where: { targetId: owner.userId, action: "user.signIn" },
  });
  expect(events).toHaveLength(before + 1);
  const backup = data.backupCodes[0];
  if (!backup) {
    throw new Error("Missing backup code");
  }
  const next = await request("/sign-in/email", { email: owner.email, password: owner.password });
  const backupResponse = await request(
    "/two-factor/verify-backup-code",
    { code: backup },
    getSessionCookie(next),
  );
  expect(backupResponse.status).toBe(200);
  await expect(
    createRpcClient(runtime.request, {
      cookie: getSessionCookie(backupResponse),
    }).account.getTwoFactorStatus(),
  ).resolves.toMatchObject({ backupCodesRemaining: 9 });
  const reuse = await request("/sign-in/email", { email: owner.email, password: owner.password });
  const denied = await request(
    "/two-factor/verify-backup-code",
    { code: backup },
    getSessionCookie(reuse),
  );
  expect(denied.status).toBe(401);
  expect(await denied.json()).toMatchObject({ code: "INVALID_BACKUP_CODE" });
  expect(
    await runtime.db.query.auditLogs.findMany({
      where: { targetId: owner.userId, action: "user.signIn", outcome: "failure" },
    }),
  ).toMatchObject([{ actorId: null, errorCode: "INVALID_BACKUP_CODE", details: {} }]);
});

it("records a challenge completed after the account was disabled as a failed sign-in", async () => {
  const owner = await account();
  const data = await enable(owner);
  const proof = await request(
    "/two-factor/verify-totp",
    { code: createTotpCode(data.totpURI) },
    owner.cookie,
  );
  expect(proof.status).toBe(200);
  const challenge = await request("/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  expect(await challenge.json()).toMatchObject({ twoFactorRedirect: true });
  await runtime.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, owner.userId));
  const denied = await request(
    "/two-factor/verify-totp",
    { code: createTotpCode(data.totpURI) },
    getSessionCookie(challenge),
  );
  expect(denied.status).toBe(403);
  expect(await denied.json()).toMatchObject({ code: "ACCOUNT_DISABLED" });
  expect(
    await runtime.db.query.auditLogs.findMany({
      where: { targetId: owner.userId, action: "user.signIn", outcome: "failure" },
    }),
  ).toMatchObject([{ actorId: null, errorCode: "ACCOUNT_DISABLED", details: {} }]);
});

it("enrols email alone with hashed delivery, enables an authenticator later without replacing codes, and disables with password", async () => {
  const owner = await account();
  const data = await enable(owner);
  const sent = await request("/two-factor/send-otp", {}, owner.cookie);
  expect(sent.status).toBe(200);
  const code = await emailCode(owner.email);
  const stored = await runtime.db.query.verifications.findMany({
    where: { RAW: (table) => like(table.identifier, `2fa-otp-${owner.userId}!%`) },
  });
  expect(stored).toHaveLength(1);
  expect(stored.every((row) => !row.value.includes(code))).toBe(true);
  const proof = await request("/two-factor/verify-otp", { code }, owner.cookie);
  expect(proof.status).toBe(200);
  const cookie = getSessionCookie(proof);
  await expect(
    createRpcClient(runtime.request, { cookie }).account.getTwoFactorStatus(),
  ).resolves.toStrictEqual({
    twoFactorEnabled: true,
    hasAuthenticator: false,
    backupCodesRemaining: 10,
  });
  const challenge = await request("/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  expect(await challenge.json()).toStrictEqual({
    twoFactorRedirect: true,
    twoFactorMethods: ["otp"],
  });
  const challengeCookie = getSessionCookie(challenge);
  expect((await request("/two-factor/send-otp", {}, challengeCookie)).status).toBe(200);
  const completed = await request(
    "/two-factor/verify-otp",
    { code: await emailCode(owner.email) },
    challengeCookie,
  );
  expect(completed.status).toBe(200);
  const signedCookie = getSessionCookie(completed);
  expect(
    (await request("/two-factor/get-totp-uri", { password: "wrong-password" }, signedCookie))
      .status,
  ).toBe(400);
  const beforeAddition = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  const beforeSignIns = await runtime.db.$count(
    auditLogs,
    and(eq(auditLogs.targetId, owner.userId), eq(auditLogs.action, "user.signIn")),
  );
  const beforeFactor = await runtime.db.query.twoFactors.findFirst({
    where: { userId: owner.userId },
  });
  const uriResponse = await request(
    "/two-factor/get-totp-uri",
    { password: owner.password },
    signedCookie,
  );
  expect(uriResponse.status).toBe(200);
  const uri: { totpURI: string } = await uriResponse.json();
  expect(uri.totpURI === data.totpURI).toBe(true);
  expect(
    (await request("/two-factor/verify-totp", { code: "wrong-code" }, signedCookie)).status,
  ).toBe(401);
  const added = await request(
    "/two-factor/verify-totp",
    { code: createTotpCode(uri.totpURI) },
    signedCookie,
  );
  expect(added.status).toBe(200);
  expect(getSessionCookie(added)).toBe("");
  const repeated = await request(
    "/two-factor/verify-totp",
    { code: createTotpCode(uri.totpURI) },
    signedCookie,
  );
  expect(repeated.status).toBe(200);
  expect(getSessionCookie(repeated)).toBe("");
  const afterAddition = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  expect(afterAddition?.lastSignInAt).toStrictEqual(beforeAddition?.lastSignInAt);
  expect(
    await runtime.db.$count(
      auditLogs,
      and(eq(auditLogs.targetId, owner.userId), eq(auditLogs.action, "user.signIn")),
    ),
  ).toBe(beforeSignIns);
  const afterFactor = await runtime.db.query.twoFactors.findFirst({
    where: { userId: owner.userId },
  });
  expect(afterFactor?.secret === beforeFactor?.secret).toBe(true);
  expect(afterFactor?.backupCodes === beforeFactor?.backupCodes).toBe(true);
  await expect(
    createRpcClient(runtime.request, { cookie: signedCookie }).account.getTwoFactorStatus(),
  ).resolves.toStrictEqual({
    twoFactorEnabled: true,
    hasAuthenticator: true,
    backupCodesRemaining: 10,
  });
  const addedEvent = await runtime.db.query.auditLogs.findFirst({
    where: { targetId: owner.userId, action: "user.addAuthenticator", outcome: "success" },
  });
  expect(addedEvent).toMatchObject({
    actorId: owner.userId,
    targetType: "user",
    errorCode: null,
    details: {},
  });
  const activity = await createRpcClient(runtime.request, {
    cookie: signedCookie,
  }).account.listSecurityActivity({});
  expect(activity.items.filter((item) => item.action === "user.addAuthenticator")).toHaveLength(2);
  expect(
    (await request("/two-factor/disable", { password: "wrong-password" }, signedCookie)).status,
  ).toBe(400);
  const disabled = await request("/two-factor/disable", { password: owner.password }, signedCookie);
  expect(disabled.status).toBe(200);
  expect(
    await runtime.db.query.twoFactors.findFirst({ where: { userId: owner.userId } }),
  ).toBeUndefined();
  await expect(
    createRpcClient(runtime.request, {
      cookie: getSessionCookie(disabled),
    }).account.getTwoFactorStatus(),
  ).resolves.toStrictEqual({
    twoFactorEnabled: false,
    hasAuthenticator: false,
    backupCodesRemaining: 0,
  });
  const events = await runtime.db.query.auditLogs.findMany({
    where: {
      targetId: owner.userId,
      action: { in: ["user.enableTwoFactor", "user.disableTwoFactor", "user.addAuthenticator"] },
    },
    orderBy: { occurredAt: "asc", id: "asc" },
  });
  expect(events.map(({ action, outcome }) => ({ action, outcome }))).toStrictEqual([
    { action: "user.enableTwoFactor", outcome: "success" },
    { action: "user.addAuthenticator", outcome: "failure" },
    { action: "user.addAuthenticator", outcome: "success" },
    { action: "user.disableTwoFactor", outcome: "failure" },
    { action: "user.disableTwoFactor", outcome: "success" },
  ]);
});

it("preserves completed authenticator addition when its best-effort audit cannot be stored", async () => {
  const owner = await account();
  const data = await enable(owner);
  expect((await request("/two-factor/send-otp", {}, owner.cookie)).status).toBe(200);
  const proof = await request(
    "/two-factor/verify-otp",
    { code: await emailCode(owner.email) },
    owner.cookie,
  );
  const cookie = getSessionCookie(proof);
  const before = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  await runtime.pool.query(
    "alter table audit_logs add constraint reject_authenticator_addition check (action <> 'user.addAuthenticator') not valid",
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await request(
      "/two-factor/verify-totp",
      { code: createTotpCode(data.totpURI) },
      cookie,
    );
    expect(response.status).toBe(200);
    expect(getSessionCookie(response)).toBe("");
    await expect(
      createRpcClient(runtime.request, { cookie }).account.getTwoFactorStatus(),
    ).resolves.toStrictEqual({
      twoFactorEnabled: true,
      hasAuthenticator: true,
      backupCodesRemaining: 10,
    });
    expect(
      (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.lastSignInAt,
    ).toStrictEqual(before?.lastSignInAt);
    expect(
      await runtime.db.query.auditLogs.findMany({
        where: { targetId: owner.userId, action: "user.addAuthenticator" },
      }),
    ).toStrictEqual([]);
    expect(log).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0]?.[0])).toContain("user.addAuthenticator");
  } finally {
    log.mockRestore();
    await runtime.pool.query(
      "alter table audit_logs drop constraint reject_authenticator_addition",
    );
  }
});

it("rejects unconfirmed email setup, stale verification, trusted devices, and absent-provider OTP", async () => {
  const owner = await account();
  for (const [path, body] of [
    ["/two-factor/enable", { password: owner.password, method: "otp" }],
    ["/two-factor/send-otp", {}],
    ["/two-factor/verify-otp", { code: "123456" }],
    ["/two-factor/verify-totp", { code: "123456", trustDevice: true }],
  ] as const) {
    expect((await request(path, body, owner.cookie)).status).toBe(400);
  }
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.twoFactorEnabled,
  ).toBe(false);
  await enable(owner);
  expect((await request("/two-factor/send-otp", {}, owner.cookie, withoutEmail)).status).toBe(400);
  expect((await request("/two-factor/send-otp", {}, owner.cookie)).status).toBe(200);
  const code = await emailCode(owner.email);
  await runtime.db.delete(twoFactors).where(eq(twoFactors.userId, owner.userId));
  expect((await request("/two-factor/verify-otp", { code }, owner.cookie)).status).toBe(400);
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.twoFactorEnabled,
  ).toBe(false);
  await expect(
    createRpcClient(withoutEmail.request).account.getSignInOptions(),
  ).resolves.toStrictEqual({ canResetPassword: false, canUseEmailCode: false });
});

it("retains identity after challenge exhaustion and locks the account after ten bad TOTP codes", async () => {
  const owner = await account();
  const data = await enable(owner);
  expect(
    (await request("/two-factor/verify-totp", { code: createTotpCode(data.totpURI) }, owner.cookie))
      .status,
  ).toBe(200);
  for (let round = 0; round < 2; round++) {
    const challenge = await request("/sign-in/email", {
      email: owner.email,
      password: owner.password,
    });
    const cookie = getSessionCookie(challenge);
    for (let attempt = 0; attempt < 5; attempt++) {
      expect(
        (await request("/two-factor/verify-totp", { code: "incorrect-code" }, cookie)).status,
      ).toBe(401);
    }
    const exhausted = await request("/two-factor/verify-totp", { code: "incorrect-code" }, cookie);
    expect(exhausted.status).toBe(round === 0 ? 400 : 429);
    expect(await exhausted.json()).toMatchObject({
      code: round === 0 ? "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" : "ACCOUNT_TEMPORARILY_LOCKED",
    });
  }
  const failures = await runtime.db.query.auditLogs.findMany({
    where: { targetId: owner.userId, action: "user.signIn", outcome: "failure" },
  });
  expect(failures).toHaveLength(12);
  expect(
    failures.every((event) => event.actorId === null && JSON.stringify(event.details) === "{}"),
  ).toBe(true);
  const factor = await runtime.db.query.twoFactors.findFirst({ where: { userId: owner.userId } });
  expect(factor?.failedVerificationCount).toBe(10);
  expect(factor?.lockedUntil?.getTime()).toBeGreaterThan(Date.now());
});

it("clears factors, sessions and pending challenge codes atomically during administrative credential reset", async () => {
  const owner = await account();
  const data = await enable(owner);
  const proof = await request(
    "/two-factor/verify-totp",
    { code: createTotpCode(data.totpURI) },
    owner.cookie,
  );
  const passkey = await registerPasskey(
    runtime.request,
    { cookie: getSessionCookie(proof), password: owner.password },
    "Reset passkey",
  );
  const challenge = await request("/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  const challengeCookie = getSessionCookie(challenge);
  expect((await request("/two-factor/send-otp", {}, challengeCookie)).status).toBe(200);
  const code = await emailCode(owner.email);
  const admin = await account();
  await runtime.db.update(users).set({ isSuperAdmin: true }).where(eq(users.id, admin.userId));
  const client = createRpcClient(runtime.request, { cookie: admin.cookie });
  const newPassword = crypto.randomUUID();
  await runtime.pool.query(
    "alter table audit_logs add constraint reject_factor_reset check (action <> 'user.resetPassword') not valid",
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await expect(
      client.user.resetPassword({ userId: owner.userId, newPassword }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    expect(
      (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.twoFactorEnabled,
    ).toBe(true);
    expect(
      await runtime.db.query.twoFactors.findFirst({ where: { userId: owner.userId } }),
    ).toBeDefined();
    expect(await runtime.db.$count(sessions, eq(sessions.userId, owner.userId))).toBeGreaterThan(0);
    expect(
      await runtime.db.query.passkeys.findMany({ where: { userId: owner.userId } }),
    ).toHaveLength(1);
  } finally {
    log.mockRestore();
    await runtime.pool.query("alter table audit_logs drop constraint reject_factor_reset");
  }
  await client.user.resetPassword({ userId: owner.userId, newPassword });
  expect(
    await runtime.db.query.twoFactors.findFirst({ where: { userId: owner.userId } }),
  ).toBeUndefined();
  expect(await runtime.db.$count(sessions, eq(sessions.userId, owner.userId))).toBe(0);
  expect(await runtime.db.$count(verifications, eq(verifications.value, owner.userId))).toBe(0);
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.twoFactorEnabled,
  ).toBe(false);
  const stale = await request("/two-factor/verify-otp", { code }, challengeCookie);
  expect(stale.status).toBe(401);
  expect(
    (
      await request(
        "/two-factor/verify-totp",
        { code: createTotpCode(data.totpURI) },
        getSessionCookie(proof),
      )
    ).status,
  ).toBe(401);
  const event = await runtime.db.query.auditLogs.findFirst({
    where: { targetId: owner.userId, action: "user.resetPassword" },
  });
  expect(event?.details).toStrictEqual({
    changes: { passwordSetupRequired: { from: false, to: true } },
    isTwoFactorCleared: true,
    removedPasskeyCount: 1,
  });
  expect(
    await runtime.db.query.passkeys.findMany({ where: { userId: owner.userId } }),
  ).toStrictEqual([]);
  const removedPasskey = await signInWithPasskey(runtime.request, passkey);
  expect(removedPasskey.status).toBe(401);
  expect(await removedPasskey.json()).toMatchObject({ code: "PASSKEY_NOT_FOUND" });
  const login = await request("/sign-in/email", { email: owner.email, password: newPassword });
  expect(login.status).toBe(200);
  expect(await login.json()).not.toHaveProperty("twoFactorRedirect");
});

it("refuses native password change before first-password setup, without changing or auditing", async () => {
  const owner = await account();
  await runtime.db
    .update(users)
    .set({ isPasswordSetupRequired: true })
    .where(eq(users.id, owner.userId));
  const readPassword = async () =>
    (
      await runtime.db.query.accounts.findFirst({
        columns: { password: true },
        where: { userId: owner.userId, providerId: "credential" },
      })
    )?.password;
  const before = await readPassword();
  const auditsBefore = await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId));
  const denied = await request(
    "/change-password",
    { currentPassword: owner.password, newPassword: crypto.randomUUID() },
    owner.cookie,
  );
  expect(denied.status).toBe(403);
  expect(await denied.json()).toMatchObject({
    code: "PASSWORD_SETUP_REQUIRED",
    message: TENON_ERRORS.PASSWORD_SETUP_REQUIRED.message,
  });
  // Boolean comparison keeps the password hash out of failure output.
  expect((await readPassword()) === before).toBe(true);
  expect(await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId))).toBe(
    auditsBefore,
  );
});

// The account access table owns the factor-status RPC's denials; this keeps the native gate.
it("applies lifecycle rules before active-factor guards on native two-factor enable", async () => {
  const lifecycleCases = [
    [{ isPasswordSetupRequired: true }, "PASSWORD_SETUP_REQUIRED", 403],
    [{ disabledAt: new Date() }, "ACCOUNT_DISABLED", 403],
    [{ deletedAt: new Date() }, "UNAUTHORIZED", 401],
  ] as const;
  const enabledStates = [false, true];
  expect(lifecycleCases).toHaveLength(3);
  expect(enabledStates).toHaveLength(2);
  for (const [fields, code, status] of lifecycleCases) {
    for (const twoFactorEnabled of enabledStates) {
      const owner = await account();
      if (twoFactorEnabled) {
        await enable(owner);
      }
      // Seed valid email-only state before lifecycle denial; its factor stays unverified.
      await runtime.db
        .update(users)
        .set({ ...fields, twoFactorEnabled })
        .where(eq(users.id, owner.userId));
      const factorBefore = await runtime.db.query.twoFactors.findFirst({
        where: { userId: owner.userId },
      });
      const auditsBefore = await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId));
      const denied = await request(
        "/two-factor/enable",
        { password: owner.password },
        owner.cookie,
      );
      expect(denied.status).toBe(status);
      // Native rejections carry the registry message that RPCs return for the same code.
      expect(await denied.json()).toMatchObject({ code, message: TENON_ERRORS[code].message });
      expect(getSessionCookie(denied)).toBe("");
      expect(
        JSON.stringify(
          await runtime.db.query.twoFactors.findFirst({ where: { userId: owner.userId } }),
        ) === JSON.stringify(factorBefore),
      ).toBe(true);
      expect(await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId))).toBe(
        auditsBefore,
      );
    }
  }
});

it("retains native per-path rate limits and regenerates codes only with the current password", async () => {
  const owner = await account();
  const data = await enable(owner);
  const proof = await request(
    "/two-factor/verify-totp",
    { code: createTotpCode(data.totpURI) },
    owner.cookie,
  );
  const cookie = getSessionCookie(proof);
  expect(
    (await request("/two-factor/generate-backup-codes", { password: "wrong-password" }, cookie))
      .status,
  ).toBe(400);
  const regenerated = await request(
    "/two-factor/generate-backup-codes",
    { password: owner.password },
    cookie,
  );
  expect(regenerated.status).toBe(200);
  const result: { backupCodes: string[] } = await regenerated.json();
  expect(result.backupCodes).toHaveLength(10);
  expect(result.backupCodes.some((code) => data.backupCodes.includes(code))).toBe(false);
  const failures = await runtime.db.query.auditLogs.findMany({
    where: { targetId: owner.userId, action: "user.regenerateBackupCodes" },
    orderBy: { occurredAt: "asc" },
  });
  expect(failures.map(({ outcome }) => outcome)).toStrictEqual(["failure", "success"]);
  const responses: Response[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    responses.push(
      await runtime.request(
        createAuthRequest(
          "/api/auth/two-factor/verify-totp",
          { code: "wrong-code" },
          { cookie, "x-real-ip": "192.0.2.254" },
        ),
      ),
    );
  }
  expect(responses.map(({ status }) => status)).toStrictEqual([401, 401, 401, 429]);
  expect(Number(responses[3]?.headers.get("x-retry-after"))).toBeGreaterThan(0);
});

it("compensates the completed second-factor session when its sign-in audit fails", async () => {
  const owner = await account();
  const data = await enable(owner);
  expect(
    (await request("/two-factor/verify-totp", { code: createTotpCode(data.totpURI) }, owner.cookie))
      .status,
  ).toBe(200);
  const before = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  const sessionsBefore = await runtime.db.$count(sessions, eq(sessions.userId, owner.userId));
  const challenge = await request("/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  await runtime.pool.query(
    "alter table audit_logs add constraint reject_completed_factor_signin check (action <> 'user.signIn') not valid",
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await request(
      "/two-factor/verify-totp",
      { code: createTotpCode(data.totpURI) },
      getSessionCookie(challenge),
    );
    expect(response.status).toBe(500);
    expect(response.headers.getSetCookie()).toStrictEqual([]);
    expect(await runtime.db.$count(sessions, eq(sessions.userId, owner.userId))).toBe(
      sessionsBefore,
    );
    expect(
      (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.lastSignInAt,
    ).toStrictEqual(before?.lastSignInAt);
    expect(log).toHaveBeenCalledTimes(1);
  } finally {
    log.mockRestore();
    await runtime.pool.query(
      "alter table audit_logs drop constraint reject_completed_factor_signin",
    );
  }
});

it("consumes a backup code once when separate valid challenges race", async () => {
  const owner = await account();
  const data = await enable(owner);
  expect(
    (await request("/two-factor/verify-totp", { code: createTotpCode(data.totpURI) }, owner.cookie))
      .status,
  ).toBe(200);
  const first = await request("/sign-in/email", { email: owner.email, password: owner.password });
  const second = await request("/sign-in/email", { email: owner.email, password: owner.password });
  const code = data.backupCodes[0];
  if (!code) {
    throw new Error("Missing backup code");
  }
  const responses = await Promise.all([
    request("/two-factor/verify-backup-code", { code }, getSessionCookie(first)),
    request("/two-factor/verify-backup-code", { code }, getSessionCookie(second)),
  ]);
  expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
  expect(
    responses.filter((response) => response.status === 401 || response.status === 409),
  ).toHaveLength(1);
  const accepted = responses.find((response) => response.status === 200);
  if (!accepted) {
    throw new Error("No successful verification");
  }
  await expect(
    createRpcClient(runtime.request, {
      cookie: getSessionCookie(accepted),
    }).account.getTwoFactorStatus(),
  ).resolves.toMatchObject({ backupCodesRemaining: 9 });
});

it.each(["session", "sign-in"] as const)(
  "rejects stored OTP hashes after provider removal in %s mode without credential effects",
  async (mode) => {
    const owner = await account();
    await enable(owner);
    let cookie = owner.cookie;
    let identifier: string;
    if (mode === "sign-in") {
      const sent = await request("/two-factor/send-otp", {}, cookie);
      const proof = await request(
        "/two-factor/verify-otp",
        { code: await emailCode(owner.email) },
        cookie,
      );
      if (sent.status !== 200 || proof.status !== 200) {
        throw new Error("Unable to enrol the sign-in fixture");
      }
      const challenge = await request("/sign-in/email", {
        email: owner.email,
        password: owner.password,
      });
      cookie = getSessionCookie(challenge);
      const pending = await runtime.db.query.verifications.findFirst({
        where: { value: owner.userId, RAW: (table) => like(table.identifier, "2fa-%") },
      });
      if (!pending) {
        throw new Error("Missing factor challenge");
      }
      identifier = `2fa-otp-${pending.identifier}`;
    } else {
      const session = await runtime.db.query.sessions.findFirst({
        where: { userId: owner.userId },
      });
      if (!session) {
        throw new Error("Missing enrolment session");
      }
      identifier = `2fa-otp-${owner.userId}!${session.id}`;
    }
    expect((await request("/two-factor/send-otp", {}, cookie)).status).toBe(200);
    const stored = await runtime.db.query.verifications.findFirst({ where: { identifier } });
    const storedHash = stored?.value.split(":")[0];
    if (!stored || !storedHash) {
      throw new Error("Missing stored email code");
    }
    const before = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
    const sessionCount = await runtime.db.$count(sessions, eq(sessions.userId, owner.userId));
    const eventCount = await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId));
    // Without the provider, the native default is plain storage; a stored hash must never become a code.
    for (const code of [storedHash, await emailCode(owner.email)]) {
      const rejected = await request("/two-factor/verify-otp", { code }, cookie, withoutEmail);
      expect(rejected.status).toBe(400);
      expect(await rejected.json()).toMatchObject({ code: "OTP_NOT_CONFIGURED" });
      expect(rejected.headers.getSetCookie()).toStrictEqual([]);
    }
    const after = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
    expect(after?.twoFactorEnabled).toBe(before?.twoFactorEnabled);
    expect(after?.lastSignInAt).toStrictEqual(before?.lastSignInAt);
    expect(await runtime.db.$count(sessions, eq(sessions.userId, owner.userId))).toBe(sessionCount);
    expect(await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId))).toBe(
      eventCount,
    );
    expect(
      await runtime.db.query.verifications.findFirst({ where: { id: stored.id } }),
    ).toBeDefined();
  },
);

it("rejects expired email codes, expired challenges and malformed challenge cookies without completing authentication", async () => {
  const owner = await account();
  await enable(owner);
  expect((await request("/two-factor/send-otp", {}, owner.cookie)).status).toBe(200);
  const enrolmentCode = await emailCode(owner.email);
  await runtime.db
    .update(verifications)
    .set({ expiresAt: new Date(0) })
    .where(like(verifications.identifier, `2fa-otp-${owner.userId}!%`));
  const expiredEnrolment = await request(
    "/two-factor/verify-otp",
    { code: enrolmentCode },
    owner.cookie,
  );
  expect(expiredEnrolment.status).toBe(400);
  expect(await expiredEnrolment.json()).toMatchObject({ code: "OTP_HAS_EXPIRED" });
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.twoFactorEnabled,
  ).toBe(false);
  expect((await request("/two-factor/send-otp", {}, owner.cookie)).status).toBe(200);
  const proof = await request(
    "/two-factor/verify-otp",
    { code: await emailCode(owner.email) },
    owner.cookie,
  );
  expect(proof.status).toBe(200);
  const before = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  const sessionCount = await runtime.db.$count(sessions, eq(sessions.userId, owner.userId));
  const eventCount = await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId));
  const challenge = await request("/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  const cookie = getSessionCookie(challenge);
  const pending = await runtime.db.query.verifications.findFirst({
    where: { value: owner.userId, RAW: (table) => like(table.identifier, "2fa-%") },
  });
  if (!pending) {
    throw new Error("Missing factor challenge");
  }
  expect((await request("/two-factor/send-otp", {}, cookie)).status).toBe(200);
  const expiredCode = await emailCode(owner.email);
  await runtime.db
    .update(verifications)
    .set({ expiresAt: new Date(0) })
    .where(eq(verifications.identifier, `2fa-otp-${pending.identifier}`));
  const expiredOtp = await request("/two-factor/verify-otp", { code: expiredCode }, cookie);
  expect(expiredOtp.status).toBe(400);
  expect(await expiredOtp.json()).toMatchObject({ code: "OTP_HAS_EXPIRED" });
  expect(expiredOtp.headers.getSetCookie()).toStrictEqual([]);
  expect((await request("/two-factor/send-otp", {}, cookie)).status).toBe(200);
  const freshCode = await emailCode(owner.email);
  await runtime.db
    .update(verifications)
    .set({ expiresAt: new Date(0) })
    .where(eq(verifications.id, pending.id));
  const expiredChallenge = await request("/two-factor/verify-otp", { code: freshCode }, cookie);
  expect(expiredChallenge.status).toBe(401);
  expect(await expiredChallenge.json()).toMatchObject({ code: "INVALID_TWO_FACTOR_COOKIE" });
  expect(expiredChallenge.headers.getSetCookie()).toStrictEqual([]);
  const malformedCookie = cookie.replace(/(\.two_factor=)[^;]+/, "$1invalid-signature");
  expect(malformedCookie !== cookie).toBe(true);
  const malformed = await request("/two-factor/verify-otp", { code: freshCode }, malformedCookie);
  expect(malformed.status).toBe(401);
  expect(await malformed.json()).toMatchObject({ code: "INVALID_TWO_FACTOR_COOKIE" });
  expect(malformed.headers.getSetCookie()).toStrictEqual([]);
  const after = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  expect(after?.lastSignInAt).toStrictEqual(before?.lastSignInAt);
  expect(await runtime.db.$count(sessions, eq(sessions.userId, owner.userId))).toBe(sessionCount);
  expect(await runtime.db.$count(auditLogs, eq(auditLogs.targetId, owner.userId))).toBe(eventCount);
});

it("signs a two-factor account in with a passkey without the second step and stamps one sign-in", async () => {
  const owner = await account();
  const data = await enable(owner);
  const proof = await request(
    "/two-factor/verify-totp",
    { code: createTotpCode(data.totpURI) },
    owner.cookie,
  );
  expect(proof.status).toBe(200);
  const passkey = await registerPasskey(
    runtime.request,
    { cookie: getSessionCookie(proof), password: owner.password },
    "Synced passkey",
  );
  const before = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  const signInsBefore = await runtime.db.query.auditLogs.findMany({
    columns: { id: true },
    where: { targetId: owner.userId, action: "user.signIn" },
  });
  const response = await signInWithPasskey(runtime.request, passkey);
  expect(response.status).toBe(200);
  const body: { twoFactorRedirect?: boolean; user?: { id?: string } } = await response.json();
  expect(body.twoFactorRedirect).toBeUndefined();
  expect(body.user?.id).toBe(owner.userId);
  const client = createRpcClient(runtime.request, { cookie: getSessionCookie(response) });
  expect((await client.account.me()).id).toBe(owner.userId);
  const after = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  expect(after?.lastSignInAt?.getTime()).toBeGreaterThan(before?.lastSignInAt?.getTime() ?? 0);
  expect(after?.updatedAt).toStrictEqual(before?.updatedAt);
  const signIns = await runtime.db.query.auditLogs.findMany({
    columns: { id: true, actorId: true, outcome: true, errorCode: true, details: true },
    where: { targetId: owner.userId, action: "user.signIn" },
  });
  expect(
    signIns.filter(({ id }) => !signInsBefore.some((previous) => previous.id === id)),
  ).toMatchObject([{ actorId: owner.userId, outcome: "success", errorCode: null, details: {} }]);
});

it("records rejected passkey sign-ins on existing accounts and answers deleted accounts as unregistered", async () => {
  const owner = await account();
  const passkey = await registerPasskey(runtime.request, owner, "Phone");
  const sessionsBefore = await runtime.db.$count(sessions, eq(sessions.userId, owner.userId));
  const auditsBefore = await runtime.db.$count(auditLogs);
  // A signature from another key fails verification for this registered credential.
  const otherKey = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
  const tampered = await signInWithPasskey(runtime.request, passkey, (key, challenge) =>
    createPasskeyAssertion({ ...key, privateKey: otherKey }, challenge),
  );
  expect(tampered.status).toBe(401);
  expect(await tampered.json()).toMatchObject({ code: "AUTHENTICATION_FAILED" });
  expect(tampered.headers.getSetCookie()).toStrictEqual([]);

  const unregistered = await signInWithPasskey(
    runtime.request,
    createPasskeyCredential("localhost", "unused").passkey,
  );
  expect(unregistered.status).toBe(401);
  const unregisteredBody: unknown = await unregistered.json();
  expect(unregisteredBody).toMatchObject({ code: "PASSKEY_NOT_FOUND" });
  expect(await runtime.db.$count(auditLogs)).toBe(auditsBefore + 1);

  await runtime.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, owner.userId));
  const disabled = await signInWithPasskey(runtime.request, passkey);
  expect(disabled.status).toBe(403);
  expect(await disabled.json()).toMatchObject({ code: "ACCOUNT_DISABLED" });
  expect(disabled.headers.getSetCookie()).toStrictEqual([]);

  await runtime.db.update(users).set({ deletedAt: new Date() }).where(eq(users.id, owner.userId));
  const deleted = await signInWithPasskey(runtime.request, passkey);
  expect(deleted.status).toBe(401);
  expect(await deleted.json()).toStrictEqual(unregisteredBody);
  expect(deleted.headers.getSetCookie()).toStrictEqual([]);

  expect(await runtime.db.$count(sessions, eq(sessions.userId, owner.userId))).toBe(sessionsBefore);
  const failures = await runtime.db.query.auditLogs.findMany({
    columns: { actorId: true, outcome: true, errorCode: true, details: true },
    where: { targetId: owner.userId, action: "user.signIn", outcome: "failure" },
    orderBy: { occurredAt: "asc" },
  });
  expect(failures).toStrictEqual(
    ["AUTHENTICATION_FAILED", "ACCOUNT_DISABLED", "PASSKEY_NOT_FOUND"].map((errorCode) => ({
      actorId: null,
      outcome: "failure",
      errorCode,
      details: {},
    })),
  );
  expect(await runtime.db.$count(auditLogs)).toBe(auditsBefore + 3);
});

it("compensates the passkey session when its sign-in audit fails", async () => {
  const owner = await account();
  const passkey = await registerPasskey(runtime.request, owner, "Laptop");
  const before = await runtime.db.query.users.findFirst({ where: { id: owner.userId } });
  const sessionsBefore = await runtime.db.$count(sessions, eq(sessions.userId, owner.userId));
  await runtime.pool.query(
    "alter table audit_logs add constraint reject_passkey_signin check (action <> 'user.signIn') not valid",
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await signInWithPasskey(runtime.request, passkey);
    expect(response.status).toBe(500);
    expect(response.headers.getSetCookie()).toStrictEqual([]);
    expect(await runtime.db.$count(sessions, eq(sessions.userId, owner.userId))).toBe(
      sessionsBefore,
    );
    expect(
      (await runtime.db.query.users.findFirst({ where: { id: owner.userId } }))?.lastSignInAt,
    ).toStrictEqual(before?.lastSignInAt);
    expect(log).toHaveBeenCalledTimes(1);
  } finally {
    log.mockRestore();
    await runtime.pool.query("alter table audit_logs drop constraint reject_passkey_signin");
  }
});
