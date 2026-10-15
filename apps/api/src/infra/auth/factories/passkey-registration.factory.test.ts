import { and, eq, like, sql } from "drizzle-orm";
import { beforeAll, expect, it, vi } from "vite-plus/test";
import { z } from "zod";

import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import { sessions, users, verifications } from "#/infra/db/schema/auth.table.ts";
import {
  createPasskeyCredential,
  registerPasskey,
  requestPasskeyAuth,
  requestRegistrationOptions,
} from "#test/passkey.ts";
import { createAuthRequest, createTestRuntime, getSessionCookie } from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

async function signIn(account?: { email: string; password: string }) {
  const credentials = account ?? {
    email: `${crypto.randomUUID()}@example.test`,
    password: crypto.randomUUID(),
  };
  const created = account
    ? undefined
    : await runtime.auth.api.createUser({ body: { ...credentials, name: "Passkey test" } });
  const response = await requestPasskeyAuth(runtime.request, "/sign-in/email", credentials);
  expect(response.status).toBe(200);
  const user = await runtime.db.query.users.findFirst({
    columns: { id: true },
    where: { email: credentials.email },
  });
  if (!user || (created && created.user.id !== user.id)) {
    throw new Error("Expected the signed-in account");
  }
  return { userId: user.id, ...credentials, cookie: getSessionCookie(response) };
}

function confirmPassword(cookie: string, password: string) {
  return requestPasskeyAuth(
    runtime.request,
    "/tenon/passkey/confirm-password",
    { password },
    cookie,
  );
}

function countGrants(userId: string) {
  return runtime.db.$count(
    verifications,
    and(eq(verifications.value, userId), like(verifications.identifier, "passkey-registration:%")),
  );
}

it("issues registration options only for an unexpired password grant of the same session", async () => {
  const owner = await signIn();
  const otherDevice = await signIn(owner);
  const missing = await requestRegistrationOptions(runtime.request, owner.cookie);
  expect(missing.response.status).toBe(403);
  expect(await missing.response.json()).toMatchObject({ code: "PASSKEY_CONFIRMATION_REQUIRED" });

  const before = Date.now();
  const confirmed = await confirmPassword(otherDevice.cookie, owner.password);
  expect(confirmed.status).toBe(200);
  const { expiresAt } = z
    .strictObject({ expiresAt: z.iso.datetime() })
    .parse(await confirmed.json());
  expect(Date.parse(expiresAt) - before).toBeGreaterThan(4.9 * 60 * 1000);
  expect(Date.parse(expiresAt) - Date.now()).toBeLessThanOrEqual(5 * 60 * 1000);
  expect(getSessionCookie(confirmed)).toBe("");

  const sameAccountOtherSession = await requestRegistrationOptions(runtime.request, owner.cookie);
  expect(sameAccountOtherSession.response.status).toBe(403);
  // The label sent as the WebAuthn user name is replaced, so password managers show the email.
  const granted = await requestRegistrationOptions(
    runtime.request,
    otherDevice.cookie,
    "Safari · iOS",
  );
  expect(granted.options).toMatchObject({
    rp: { id: "localhost", name: "Tenon" },
    user: { name: owner.email },
  });
  // Options do not spend the grant: the browser prompt can be cancelled and retried.
  expect(
    (await requestRegistrationOptions(runtime.request, otherDevice.cookie)).options,
  ).toBeDefined();

  await runtime.db
    .update(verifications)
    .set({ expiresAt: sql`now() - interval '1 second'` })
    .where(eq(verifications.value, owner.userId));
  const expired = await requestRegistrationOptions(runtime.request, otherDevice.cookie);
  expect(expired.response.status).toBe(403);
  expect(await expired.response.json()).toMatchObject({ code: "PASSKEY_CONFIRMATION_REQUIRED" });
});

it("saves a passkey under its confirmed name, spends the grant and audits the addition", async () => {
  const owner = await signIn();
  const passkey = await registerPasskey(runtime.request, owner, "Chrome · macOS");
  const rows = await runtime.db.query.passkeys.findMany({ where: { userId: owner.userId } });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    name: "Chrome · macOS",
    credentialID: passkey.credentialId.toString("base64url"),
    counter: 0,
    backedUp: true,
    deviceType: "multiDevice",
  });
  expect(rows[0]?.id[14]).toBe("7");
  expect(await countGrants(owner.userId)).toBe(0);
  const spent = await requestRegistrationOptions(runtime.request, owner.cookie);
  expect(spent.response.status).toBe(403);
  const audits = await runtime.db.query.auditLogs.findMany({
    columns: { actorId: true, outcome: true, errorCode: true, details: true },
    where: { targetId: owner.userId, action: "user.addPasskey" },
  });
  expect(audits).toStrictEqual([
    {
      actorId: owner.userId,
      outcome: "success",
      errorCode: null,
      details: { passkeyName: "Chrome · macOS" },
    },
  ]);
});

it("keeps the grant after a failed browser verification and rejects a save whose grant is gone", async () => {
  const owner = await signIn();
  expect((await confirmPassword(owner.cookie, owner.password)).status).toBe(200);
  const first = await requestRegistrationOptions(runtime.request, owner.cookie);
  if (!first.options) {
    throw new Error("Expected registration options");
  }
  const foreignOrigin = createPasskeyCredential(
    first.options.rp.id,
    first.options.challenge,
    "https://phishing.example",
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const failed = await requestPasskeyAuth(
      runtime.request,
      "/passkey/verify-registration",
      { response: foreignOrigin.response, name: "Key" },
      first.cookie,
    );
    expect(failed.status).toBe(500);
    expect(await failed.json()).toMatchObject({ code: "FAILED_TO_VERIFY_REGISTRATION" });
  } finally {
    log.mockRestore();
  }
  expect(await countGrants(owner.userId)).toBe(1);

  const retry = await requestRegistrationOptions(runtime.request, owner.cookie);
  if (!retry.options) {
    throw new Error("Expected retry options");
  }
  await runtime.db.delete(verifications).where(eq(verifications.value, owner.userId));
  const credential = createPasskeyCredential(retry.options.rp.id, retry.options.challenge);
  const withoutGrant = await requestPasskeyAuth(
    runtime.request,
    "/passkey/verify-registration",
    { response: credential.response, name: "Key" },
    retry.cookie,
  );
  expect(withoutGrant.status).toBe(403);
  expect(await withoutGrant.json()).toMatchObject({ code: "PASSKEY_CONFIRMATION_REQUIRED" });
  expect(
    await runtime.db.query.passkeys.findMany({ where: { userId: owner.userId } }),
  ).toStrictEqual([]);
  expect(
    await runtime.db.$count(
      auditLogs,
      and(eq(auditLogs.targetId, owner.userId), eq(auditLogs.action, "user.addPasskey")),
    ),
  ).toBe(0);
});

it("rejects invalid passkey names before verification, keeping the challenge and the grant", async () => {
  const owner = await signIn();
  expect((await confirmPassword(owner.cookie, owner.password)).status).toBe(200);
  const { options, cookie } = await requestRegistrationOptions(runtime.request, owner.cookie);
  if (!options) {
    throw new Error("Expected registration options");
  }
  const credential = createPasskeyCredential(options.rp.id, options.challenge);
  const invalidNames = [undefined, "", "   ", "a".repeat(65)];
  expect(invalidNames).toHaveLength(4);
  for (const name of invalidNames) {
    const rejected = await requestPasskeyAuth(
      runtime.request,
      "/passkey/verify-registration",
      { response: credential.response, name },
      cookie,
    );
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toMatchObject({ code: "VALIDATION_ERROR" });
  }
  const saved = await requestPasskeyAuth(
    runtime.request,
    "/passkey/verify-registration",
    { response: credential.response, name: `  ${"a".repeat(64)}  ` },
    cookie,
  );
  expect(saved.status).toBe(200);
  expect(
    (await runtime.db.query.passkeys.findMany({ where: { userId: owner.userId } })).map(
      ({ name }) => name,
    ),
  ).toStrictEqual(["a".repeat(64)]);
});

it("refuses to create a session from registration, keeping the challenge and the grant", async () => {
  const owner = await signIn();
  expect((await confirmPassword(owner.cookie, owner.password)).status).toBe(200);
  const { options, cookie } = await requestRegistrationOptions(runtime.request, owner.cookie);
  if (!options) {
    throw new Error("Expected registration options");
  }
  const credential = createPasskeyCredential(options.rp.id, options.challenge);
  const sessionsBefore = await runtime.db.$count(sessions, eq(sessions.userId, owner.userId));
  const rejected = await requestPasskeyAuth(
    runtime.request,
    "/passkey/verify-registration",
    { response: credential.response, name: "Key", createSession: true },
    cookie,
  );
  expect(rejected.status).toBe(400);
  expect(await rejected.json()).toMatchObject({ code: "VALIDATION_ERROR" });
  expect(rejected.headers.getSetCookie()).toStrictEqual([]);
  expect(await runtime.db.$count(sessions, eq(sessions.userId, owner.userId))).toBe(sessionsBefore);
  expect(await countGrants(owner.userId)).toBe(1);
  const saved = await requestPasskeyAuth(
    runtime.request,
    "/passkey/verify-registration",
    { response: credential.response, name: "Key" },
    cookie,
  );
  expect(saved.status).toBe(200);
  expect(await runtime.db.$count(sessions, eq(sessions.userId, owner.userId))).toBe(sessionsBefore);
});

it("rejects and audits a wrong confirmation password and limits confirmations to three per ten seconds", async () => {
  const owner = await signIn();
  const wrong = await confirmPassword(owner.cookie, "wrong-password");
  expect(wrong.status).toBe(400);
  expect(await wrong.json()).toMatchObject({ code: "INVALID_PASSWORD" });
  expect(await countGrants(owner.userId)).toBe(0);
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { actorId: true, outcome: true, errorCode: true, details: true },
      where: { targetId: owner.userId, action: "user.addPasskey" },
    }),
  ).toStrictEqual([
    { actorId: owner.userId, outcome: "failure", errorCode: "INVALID_PASSWORD", details: {} },
  ]);

  const responses: Response[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    responses.push(
      await runtime.request(
        createAuthRequest(
          "/api/auth/tenon/passkey/confirm-password",
          { password: owner.password },
          { cookie: owner.cookie, "x-real-ip": "192.0.2.250" },
        ),
      ),
    );
  }
  expect(responses.map(({ status }) => status)).toStrictEqual([200, 200, 200, 429]);
  expect(Number(responses[3]?.headers.get("x-retry-after"))).toBeGreaterThan(0);
});

it("applies account lifecycle to confirmation and options, and ignores session age", async () => {
  expect(
    (
      await requestPasskeyAuth(runtime.request, "/tenon/passkey/confirm-password", {
        password: "x",
      })
    ).status,
  ).toBe(401);
  const lifecycleCases = [
    [{ isPasswordSetupRequired: true }, "PASSWORD_SETUP_REQUIRED", 403],
    [{ disabledAt: new Date() }, "ACCOUNT_DISABLED", 403],
    [{ deletedAt: new Date() }, "UNAUTHORIZED", 401],
  ] as const;
  expect(lifecycleCases).toHaveLength(3);
  for (const [fields, code, status] of lifecycleCases) {
    const owner = await signIn();
    // A grant issued while active must not survive into a later lifecycle state.
    expect((await confirmPassword(owner.cookie, owner.password)).status).toBe(200);
    await runtime.db.update(users).set(fields).where(eq(users.id, owner.userId));
    const confirmation = await confirmPassword(owner.cookie, owner.password);
    expect(confirmation.status).toBe(status);
    expect(await confirmation.json()).toMatchObject({ code });
    const options = await requestRegistrationOptions(runtime.request, owner.cookie);
    expect(options.response.status).toBe(status);
    expect(await options.response.json()).toMatchObject({ code });
    expect(
      await runtime.db.$count(
        auditLogs,
        and(eq(auditLogs.targetId, owner.userId), eq(auditLogs.action, "user.addPasskey")),
      ),
    ).toBe(0);
  }

  // Better Auth's 24-hour freshness check would otherwise reject a long-lived session.
  const longLived = await signIn();
  await runtime.db
    .update(sessions)
    .set({ createdAt: sql`now() - interval '2 days'` })
    .where(eq(sessions.userId, longLived.userId));
  await registerPasskey(runtime.request, longLived, "Long-lived session");
  expect(
    await runtime.db.$count(
      auditLogs,
      and(eq(auditLogs.targetId, longLived.userId), eq(auditLogs.action, "user.addPasskey")),
    ),
  ).toBe(1);
});
