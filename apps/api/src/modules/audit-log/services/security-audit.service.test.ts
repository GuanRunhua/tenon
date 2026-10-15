import { eq, sql } from "drizzle-orm";
import { beforeAll, expect, inject, it, vi } from "vite-plus/test";

import { app } from "#/app.ts";
import { createAuth } from "#/infra/auth/auth.factory.ts";
import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import { sessions, users, verifications } from "#/infra/db/schema/auth.table.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";

import { recordSecurityAudit } from "./security-audit.service.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let ip = 1;
beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  return async () => {
    await runtime.pool.end();
    await database.drop();
  };
});
async function createUser(pending = false) {
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      email: `${crypto.randomUUID()}@example.test`,
      password,
      name: "Security member",
      data: { isPasswordSetupRequired: pending },
    },
  });
  return { user, password };
}
function request(
  path: string,
  body: unknown,
  cookie?: string,
  requestId: string = crypto.randomUUID(),
) {
  return runtime.request(
    createAuthRequest(`/api/auth/${path}`, body, {
      "x-real-ip": `192.0.2.${ip++}`,
      "x-request-id": requestId,
      "user-agent": "Initiating Chrome",
      ...(cookie ? { cookie } : {}),
    }),
  );
}
async function signIn(account: Awaited<ReturnType<typeof createUser>>) {
  const response = await request("sign-in/email", {
    email: account.user.email,
    password: account.password,
  });
  expect(response.status).toBe(200);
  return getSessionCookie(response);
}
async function history(userId: string) {
  return runtime.db.query.auditLogs.findMany({
    where: { targetId: userId },
    orderBy: { occurredAt: "asc" },
  });
}
async function resetToken(userId: string) {
  const token = crypto.randomUUID();
  await runtime.db.insert(verifications).values({
    identifier: `reset-password:${token}`,
    value: userId,
    expiresAt: new Date(Date.now() + 60000),
  });
  return token;
}
it("records authenticator additions and exposes them through management and safe self history", async () => {
  const account = await createUser();
  const cookie = await signIn(account);
  const before = await runtime.db.query.users.findFirst({ where: { id: account.user.id } });
  const requestId = crypto.randomUUID();
  await recordSecurityAudit(
    runtime.db,
    { requestId, ipAddress: "192.0.2.99", userAgent: "Authenticator owner" },
    { action: "user.addAuthenticator", outcome: "success", userId: account.user.id },
  );
  const stored = await runtime.db.query.auditLogs.findFirst({ where: { requestId } });
  expect(stored).toMatchObject({
    actorId: account.user.id,
    targetId: account.user.id,
    targetType: "user",
    action: "user.addAuthenticator",
    outcome: "success",
    errorCode: null,
    details: {},
  });
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: account.user.id } }))?.lastSignInAt,
  ).toStrictEqual(before?.lastSignInAt);
  const activity = await createRpcClient(runtime.request, { cookie }).account.listSecurityActivity(
    {},
  );
  const item = activity.items.find((item) => item.id === stored?.id);
  expect(item).toStrictEqual({
    id: stored?.id,
    occurredAt: stored?.occurredAt.toISOString(),
    action: "user.addAuthenticator",
    outcome: "success",
    errorCode: null,
    ipAddress: "192.0.2.99",
    userAgent: "Authenticator owner",
    administratorName: null,
    revokedSessionCount: null,
    affectedUserAgent: null,
    passkeyName: null,
  });
  const administrator = await createUser();
  await runtime.db
    .update(users)
    .set({ isSuperAdmin: true })
    .where(eq(users.id, administrator.user.id));
  const administratorCookie = await signIn(administrator);
  const management = await createRpcClient(runtime.request, {
    cookie: administratorCookie,
  }).auditLog.list({
    pagination: "cursor",
    targetId: account.user.id,
    filter: {
      combinator: "and",
      rules: [{ field: "action", operator: "=", value: "user.addAuthenticator" }],
    },
  });
  expect(management.items).toHaveLength(1);
  expect(management.items[0]).toMatchObject({
    id: stored?.id,
    action: "user.addAuthenticator",
    actorId: account.user.id,
    actorName: account.user.name,
    target: { type: "user", name: account.user.name, email: account.user.email, deleted: false },
    details: {},
  });
});
it("records known-account failures anonymously without retaining attempted email, and awaits sign-in stamp", async () => {
  const account = await createUser(true);
  const unknown = await request(
    "sign-in/email",
    { email: `${crypto.randomUUID()}@example.test`, password: "incorrect-password" },
    undefined,
    "unknown-security-account",
  );
  expect(unknown.status).toBe(401);
  const failed = await request(
    "sign-in/email",
    { email: account.user.email, password: "incorrect-password" },
    undefined,
    "invalid request id",
  );
  expect(failed.status).toBe(401);
  const before = await runtime.db.query.users.findFirst({ where: { id: account.user.id } });
  await signIn(account);
  const rows = await history(account.user.id);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    actorId: null,
    action: "user.signIn",
    outcome: "failure",
    errorCode: "INVALID_EMAIL_OR_PASSWORD",
    userAgent: "Initiating Chrome",
    details: {},
  });
  expect(rows[0]?.requestId).not.toBe("invalid request id");
  expect(rows[1]).toMatchObject({
    actorId: account.user.id,
    outcome: "success",
    errorCode: null,
    details: {},
  });
  expect(JSON.stringify(rows)).not.toContain(account.user.email);
  const after = await runtime.db.query.users.findFirst({ where: { id: account.user.id } });
  expect(after?.lastSignInAt).toBeInstanceOf(Date);
  expect(after?.updatedAt).toStrictEqual(before?.updatedAt);
  expect(
    await runtime.db.query.auditLogs.findMany({ where: { requestId: "unknown-security-account" } }),
  ).toStrictEqual([]);
});
it.each(["disabled", "deleted"] as const)(
  "captures %s-account failures with null actor",
  async (state) => {
    const account = await createUser();
    await runtime.db
      .update(users)
      .set(state === "disabled" ? { disabledAt: new Date() } : { deletedAt: new Date() })
      .where(eq(users.id, account.user.id));
    const response = await request("sign-in/email", {
      email: account.user.email,
      password: account.password,
    });
    expect(response.status).toBe(state === "disabled" ? 403 : 401);
    expect(await history(account.user.id)).toMatchObject([
      {
        actorId: null,
        outcome: "failure",
        errorCode: state === "disabled" ? "ACCOUNT_DISABLED" : "INVALID_EMAIL_OR_PASSWORD",
      },
    ]);
  },
);
it("excludes malformed and rate-limited requests", async () => {
  const account = await createUser();
  expect((await request("sign-in/email", { email: account.user.email })).status).toBe(400);
  const fixed = "198.51.100.247";
  for (let index = 0; index < 3; index++) {
    await runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: account.user.email, password: "incorrect-password" },
        { "x-real-ip": fixed },
      ),
    );
  }
  const limited = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: account.user.email, password: account.password },
      { "x-real-ip": fixed },
    ),
  );
  expect(limited.status).toBe(429);
  expect(await history(account.user.id)).toHaveLength(3);
});
it.each([false, true])(
  "fails closed on audit insert and retains no cookie even when session compensation fails=%s",
  async (rejectDeletion) => {
    const account = await createUser();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await runtime.pool.query(
      "alter table audit_logs add constraint reject_sign_in check(action <> 'user.signIn') not valid",
    );
    if (rejectDeletion) {
      await runtime.pool.query(
        "create function reject_session_deletion() returns trigger language plpgsql as $$ begin raise exception 'session compensation fixture'; end $$",
      );
      await runtime.pool.query(
        "create trigger reject_session_deletion before delete on sessions for each row execute function reject_session_deletion()",
      );
    }
    try {
      const response = await request("sign-in/email", {
        email: account.user.email,
        password: account.password,
      });
      expect(response.status).toBe(500);
      expect(getSessionCookie(response)).toBe("");
      expect(await history(account.user.id)).toStrictEqual([]);
      const stored = await runtime.db.query.sessions.findMany({
        where: { userId: account.user.id },
      });
      expect(stored).toHaveLength(rejectDeletion ? 1 : 0);
      expect(
        (await runtime.db.query.users.findFirst({ where: { id: account.user.id } }))?.lastSignInAt,
      ).toBeNull();
      expect(log).toHaveBeenCalledOnce();
      expect(
        String(log.mock.calls[0]?.[0]).includes(stored[0]?.token ?? "absent-session-fixture"),
      ).toBe(false);
      expect(String(log.mock.calls[0]?.[0]).includes("session compensation fixture")).toBe(
        rejectDeletion,
      );
    } finally {
      await runtime.pool.query("alter table audit_logs drop constraint reject_sign_in");
      if (rejectDeletion) {
        await runtime.pool.query("drop trigger reject_session_deletion on sessions");
        await runtime.pool.query("drop function reject_session_deletion()");
      }
      log.mockRestore();
    }
  },
);
it("records wrong current password and native complete success without treating rotation as sign-in", async () => {
  const account = await createUser();
  const cookie = await signIn(account);
  const body = {
    currentPassword: "incorrect-password",
    newPassword: crypto.randomUUID(),
    revokeOtherSessions: true,
  };
  expect((await request("change-password", body, cookie)).status).toBe(400);
  const changed = await request(
    "change-password",
    { ...body, currentPassword: account.password },
    cookie,
  );
  expect(changed.status).toBe(200);
  expect(
    (await history(account.user.id)).map(({ action, outcome, errorCode }) => ({
      action,
      outcome,
      errorCode,
    })),
  ).toStrictEqual([
    { action: "user.signIn", outcome: "success", errorCode: null },
    { action: "user.changePassword", outcome: "failure", errorCode: "INVALID_PASSWORD" },
    { action: "user.changePassword", outcome: "success", errorCode: null },
  ]);
});
it.each([false, true])(
  "records reset as recovery or first setup for pending=%s",
  async (pending) => {
    const account = await createUser(pending);
    const response = await request("reset-password", {
      token: await resetToken(account.user.id),
      newPassword: crypto.randomUUID(),
    });
    expect(response.status).toBe(200);
    expect(await history(account.user.id)).toMatchObject([
      {
        actorId: account.user.id,
        action: pending ? "user.completePasswordSetup" : "user.recoverPassword",
        outcome: "success",
        details: {},
      },
    ]);
  },
);
it("keeps native success when its audit insert fails, and emits no complete event after partial native cleanup failure", async () => {
  const account = await createUser();
  const cookie = await signIn(account);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await runtime.pool.query(
    "alter table audit_logs add constraint reject_native_password check(action <> 'user.changePassword') not valid",
  );
  try {
    const changed = await request(
      "change-password",
      {
        currentPassword: account.password,
        newPassword: crypto.randomUUID(),
        revokeOtherSessions: true,
      },
      cookie,
    );
    expect(changed.status).toBe(200);
    expect(getSessionCookie(changed)).not.toBe("");
    expect(log).toHaveBeenCalledOnce();
    expect(await history(account.user.id)).toHaveLength(1);
  } finally {
    await runtime.pool.query("alter table audit_logs drop constraint reject_native_password");
    log.mockRestore();
  }
  const partial = await createUser(true);
  await signIn(partial);
  await runtime.pool.query(
    "create function reject_reset_cleanup() returns trigger language plpgsql as $$ begin raise exception 'reset cleanup fixture'; end $$",
  );
  await runtime.pool.query(
    "create trigger reject_reset_cleanup before delete on sessions for each row execute function reject_reset_cleanup()",
  );
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await request("reset-password", {
      token: await resetToken(partial.user.id),
      newPassword: crypto.randomUUID(),
    });
    expect(response.status).toBe(500);
    expect(await history(partial.user.id)).toHaveLength(1);
    expect(
      (await runtime.db.query.users.findFirst({ where: { id: partial.user.id } }))
        ?.isPasswordSetupRequired,
    ).toBe(false);
  } finally {
    await runtime.pool.query("drop trigger reject_reset_cleanup on sessions");
    await runtime.pool.query("drop function reject_reset_cleanup()");
    quiet.mockRestore();
  }
});
it("counts valid revoked rows, deletes expired rows, retains affected UA and records repeated zero", async () => {
  const account = await createUser();
  const cookie = await signIn(account);
  const client = createRpcClient(runtime.request, { cookie, "user-agent": "Initiating device" });
  const [other] = await runtime.db
    .insert(sessions)
    .values({
      userId: account.user.id,
      token: crypto.randomUUID(),
      expiresAt: new Date(Date.now() + 60000),
      userAgent: "Affected device",
    })
    .returning();
  if (!other) {
    throw new Error("Expected other session");
  }
  await client.account.revokeSession({ sessionId: other.id });
  await runtime.db.insert(sessions).values([
    { userId: account.user.id, token: crypto.randomUUID(), expiresAt: new Date(0) },
    {
      userId: account.user.id,
      token: crypto.randomUUID(),
      expiresAt: new Date(Date.now() + 60000),
    },
  ]);
  await client.account.revokeOtherSessions();
  await client.account.revokeOtherSessions();
  expect((await history(account.user.id)).slice(1)).toMatchObject([
    {
      action: "user.revokeSession",
      userAgent: "Initiating device",
      details: { changes: {}, revokedSessionCount: 1, affectedUserAgent: "Affected device" },
    },
    { action: "user.revokeOtherSessions", details: { changes: {}, revokedSessionCount: 1 } },
    { action: "user.revokeOtherSessions", details: { changes: {}, revokedSessionCount: 0 } },
  ]);
  expect(
    await runtime.db.query.sessions.findMany({ where: { userId: account.user.id } }),
  ).toHaveLength(1);
});
it("rolls setup and own revocation back when their success record cannot commit", async () => {
  const pending = await createUser(true);
  const cookie = await signIn(pending);
  const account = await createUser();
  const ordinaryCookie = await signIn(account);
  const [other] = await runtime.db
    .insert(sessions)
    .values({
      userId: account.user.id,
      token: crypto.randomUUID(),
      expiresAt: new Date(Date.now() + 60000),
    })
    .returning();
  if (!other) {
    throw new Error("Expected other session");
  }
  await runtime.pool.query(
    "alter table audit_logs add constraint reject_own_security check(action not in ('user.completePasswordSetup', 'user.revokeSession', 'user.revokeOtherSessions')) not valid",
  );
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await expect(
      createRpcClient(runtime.request, { cookie }).account.completePasswordSetup({
        newPassword: crypto.randomUUID(),
      }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    const client = createRpcClient(runtime.request, { cookie: ordinaryCookie });
    await expect(client.account.revokeSession({ sessionId: other.id })).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
    await expect(client.account.revokeOtherSessions()).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
    expect(
      (await runtime.db.query.users.findFirst({ where: { id: pending.user.id } }))
        ?.isPasswordSetupRequired,
    ).toBe(true);
    expect(await runtime.db.query.sessions.findFirst({ where: { id: other.id } })).toBeDefined();
  } finally {
    await runtime.pool.query("alter table audit_logs drop constraint reject_own_security");
    quiet.mockRestore();
  }
});
it("reuses raw microsecond cursor positions under fixed self scope with no audit-read grant", async () => {
  const account = await createUser();
  const cookie = await signIn(account);
  const administrator = await createUser();
  const values = Array.from({ length: 42 }, (_, index) => ({
    actorId: index === 0 ? administrator.user.id : null,
    action: index === 0 ? "user.resetPassword" : "user.signIn",
    targetType: "user",
    targetId: account.user.id,
    requestId: crypto.randomUUID(),
    outcome: "success" as const,
    occurredAt: sql`('2030-01-01T00:00:00Z'::timestamptz + ${index + 1} * interval '1 microsecond')`,
  }));
  const seeded = await runtime.db.insert(auditLogs).values(values).returning({ id: auditLogs.id });
  await runtime.db.insert(auditLogs).values({
    actorId: account.user.id,
    action: "user.update",
    targetType: "user",
    targetId: account.user.id,
    requestId: crypto.randomUUID(),
    outcome: "success",
  });
  const client = createRpcClient(runtime.request, { cookie });
  await expect(client.auditLog.list({ pagination: "cursor" })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(
    createRpcClient(runtime.request).account.listSecurityActivity({}),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  const first = await client.account.listSecurityActivity({});
  expect(first.items).toHaveLength(20);
  const second = await client.account.listSecurityActivity({
    after: first.pagination.endCursor ?? undefined,
  });
  expect(second.items).toHaveLength(20);
  const third = await client.account.listSecurityActivity({
    after: second.pagination.endCursor ?? undefined,
  });
  expect(third.items).toHaveLength(3);
  expect(third.pagination.hasNextPage).toBe(false);
  const items = [...first.items, ...second.items, ...third.items];
  expect(new Set(items.map((row) => row.id)).size).toBe(43);
  expect(items.slice(0, 42).map((row) => row.id)).toStrictEqual(
    seeded.map((row) => row.id).reverse(),
  );
  expect(items.find((row) => row.action === "user.resetPassword")?.administratorName).toBe(
    administrator.user.name,
  );
  expect(items.every((row) => row.action !== "user.update")).toBe(true);
  expect(items[0]).not.toHaveProperty("requestId");
  expect(items[0]).toMatchObject({ revokedSessionCount: null, affectedUserAgent: null });
});

it("records count zero for an existing expired single session and preserves its deleted metadata", async () => {
  const account = await createUser();
  const cookie = await signIn(account);
  const [expired] = await runtime.db
    .insert(sessions)
    .values({
      userId: account.user.id,
      token: crypto.randomUUID(),
      expiresAt: new Date(0),
      userAgent: "Expired device",
    })
    .returning();
  if (!expired) {
    throw new Error("Expected expired session");
  }
  await createRpcClient(runtime.request, { cookie }).account.revokeSession({
    sessionId: expired.id,
  });
  expect((await history(account.user.id)).at(-1)?.details).toStrictEqual({
    changes: {},
    revokedSessionCount: 0,
    affectedUserAgent: "Expired device",
  });
  expect(await runtime.db.query.sessions.findFirst({ where: { id: expired.id } })).toBeUndefined();
});
it.each([false, true])(
  "keeps complete native reset success after audit failure for pending=%s",
  async (pending) => {
    const account = await createUser(pending);
    await signIn(account);
    await runtime.pool.query(
      "alter table audit_logs add constraint reject_reset_record check(action not in ('user.recoverPassword', 'user.completePasswordSetup')) not valid",
    );
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await request("reset-password", {
        token: await resetToken(account.user.id),
        newPassword: crypto.randomUUID(),
      });
      expect(response.status).toBe(200);
      expect(
        await runtime.db.query.sessions.findMany({ where: { userId: account.user.id } }),
      ).toStrictEqual([]);
      expect(
        (await runtime.db.query.users.findFirst({ where: { id: account.user.id } }))
          ?.isPasswordSetupRequired,
      ).toBe(false);
      expect(await history(account.user.id)).toHaveLength(1);
      expect(quiet).toHaveBeenCalledOnce();
    } finally {
      await runtime.pool.query("alter table audit_logs drop constraint reject_reset_record");
      quiet.mockRestore();
    }
  },
);
it("denies pending security reads and still preserves original failed credentials when recording fails", async () => {
  const pending = await createUser(true);
  const cookie = await signIn(pending);
  await expect(
    createRpcClient(runtime.request, { cookie }).account.listSecurityActivity({}),
  ).rejects.toMatchObject({ code: "PASSWORD_SETUP_REQUIRED" });
  await runtime.pool.query(
    "alter table audit_logs add constraint reject_failure_record check(outcome <> 'failure') not valid",
  );
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(
      (
        await request("sign-in/email", {
          email: pending.user.email,
          password: "incorrect-password",
        })
      ).status,
    ).toBe(401);
    expect(await history(pending.user.id)).toHaveLength(1);
    expect(quiet).toHaveBeenCalledOnce();
  } finally {
    await runtime.pool.query("alter table audit_logs drop constraint reject_failure_record");
    quiet.mockRestore();
  }
});

it("keeps a lookup storage fault correlated without serializing the bound attempted value", async () => {
  const attemptedValue = `${crypto.randomUUID()}@mistyped-secret.test`;
  const auth = createAuth(runtime.db, runtime.config, undefined, async (identity, event) => {
    // The native credential check is complete; only the real recorder lookup sees this SQL fault.
    await runtime.pool.query("alter table users rename column id to held_security_identity");
    try {
      await recordSecurityAudit(runtime.db, identity, event);
    } finally {
      await runtime.pool.query("alter table users rename column held_security_identity to id");
    }
  });
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await app.fetch(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: attemptedValue, password: "incorrect-password" },
        { "x-real-ip": "192.0.2.248", "x-request-id": "security-lookup-storage-fault" },
      ),
      { config: runtime.config, db: runtime.db, auth, runtime: "node" },
    );
    expect(response.status).toBe(401);
    expect(quiet).toHaveBeenCalledOnce();
    const diagnostic = String(quiet.mock.calls[0]?.[0]);
    expect(diagnostic.includes(attemptedValue)).toBe(false);
    expect(diagnostic.includes("security-lookup-storage-fault")).toBe(true);
    expect(diagnostic.includes("user.signIn")).toBe(true);
    expect(diagnostic.includes("DatabaseError")).toBe(true);
    expect(diagnostic.includes("does not exist")).toBe(true);
    expect(
      await runtime.db.query.auditLogs.findMany({
        where: { requestId: "security-lookup-storage-fault" },
      }),
    ).toStrictEqual([]);
  } finally {
    quiet.mockRestore();
  }
});
