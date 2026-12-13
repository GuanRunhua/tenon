import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { walkProcedureContractsAsync } from "@orpc/server";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, expect, inject, test, vi } from "vite-plus/test";

import { app } from "#/app.ts";
import {
  DEMO_ACTOR_ID,
  DEMO_EMAIL,
  DEMO_PASSWORD,
} from "#/infra/auth/constants/demo-identity.constants.ts";
import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import { accounts, sessions, users } from "#/infra/db/schema/auth.table.ts";
import { emailEvents, emailMessages } from "#/infra/db/schema/email.table.ts";
import { idempotencyRecords } from "#/infra/db/schema/idempotency.table.ts";
import { roles, userRoles } from "#/infra/db/schema/role.table.ts";
import { requireLocalDemoDatabase, seedDemo } from "#/infra/db/seeds/demo.seed.ts";
import { DEMO_READ_PROCEDURES } from "#/infra/orpc/constants/demo-procedures.constants.ts";
import { orpcRouter } from "#/modules/orpc.router.ts";
import { createTestDatabase } from "#test/database.ts";
import { createDemoTestAuth, getDemoTestBindings, registerDemoTestTemplates } from "#test/demo.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { orpcContract } from "@tenon/contracts";
import { emailTemplates } from "@tenon/email-templates";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let standard: ReturnType<typeof createTestRuntime>;
let demo: ReturnType<typeof createDemoTestAuth>;

beforeAll(async () => {
  database = await createTestDatabase(inject("databaseServerUrl"));
  standard = createTestRuntime({ databaseUrl: database.url, passwordHasher: "scrypt" });
  demo = createDemoTestAuth(standard.db, database.url);
  await registerDemoTestTemplates(standard.db);
});

afterAll(async () => {
  await standard?.pool.end();
  await database?.drop();
});

function request(request: Request) {
  return Promise.resolve(app.fetch(request, { ...demo, db: standard.db, runtime: "node" }));
}

function login(email: string, password: string, visit: number) {
  return request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email, password },
      {
        "x-real-ip": `203.0.113.${visit}`,
        "user-agent": `private-visitor-${visit}`,
      },
    ),
  );
}

function readSession(cookie: string) {
  return request(createAuthRequest("/api/auth/get-session", undefined, { cookie }));
}

const DENIED_PROCEDURES = [
  "account.completePasswordSetup",
  "account.removePasskey",
  "account.renamePasskey",
  "account.revokeOtherSessions",
  "account.revokeSession",
  "account.updateLocale",
  "account.updatePreferences",
  "account.updateProfile",
  "email.sendTestEmail",
  "role.addMembers",
  "role.create",
  "role.delete",
  "role.removeMember",
  "role.restore",
  "role.undoDelete",
  "role.update",
  "user.create",
  "user.delete",
  "user.disable",
  "user.enable",
  "user.resetPassword",
  "user.restore",
  "user.revokeSessions",
  "user.sendWelcomeEmail",
  "user.setRoles",
  "user.undoDelete",
  "user.update",
];

test("every contracted and implemented operation is reviewed exactly once", async () => {
  const expected = [...DEMO_READ_PROCEDURES, ...DENIED_PROCEDURES].sort();
  expect(new Set(expected).size).toBe(41);
  const implemented: string[] = [];
  await walkProcedureContractsAsync(orpcRouter, (_procedure, path) => {
    implemented.push(path.join("."));
  });
  const contracted: string[] = [];
  await walkProcedureContractsAsync(orpcContract, (_procedure, path) => {
    contracted.push(path.join("."));
  });
  expect(implemented.sort()).toStrictEqual(expected);
  expect(contracted.sort()).toStrictEqual(expected);
});

test("the public Node entry fails closed without its actor binding or with a mail provider", () => {
  const { DEMO_ACTOR_ID: _actor, ...bindings } = getDemoTestBindings(database.url);
  const entry = fileURLToPath(new URL("./demo-node.ts", import.meta.url));
  for (const [env, field] of [
    [bindings, "DEMO_ACTOR_ID"],
    [{ ...bindings, DEMO_ACTOR_ID, EMAIL_PROVIDER: "log" }, "EMAIL_PROVIDER"],
  ] as const) {
    const child = spawnSync(process.execPath, [entry], {
      env: { ...env, PORT: "0" },
      encoding: "utf8",
      timeout: 10000,
    });
    expect(child.status).toBe(1);
    expect(child.stderr).toContain(field);
    expect(child.stdout).not.toContain("API listening");
  }
});

test("sample records seed repeatably, with stable values and one login credential", async () => {
  expect(() => requireLocalDemoDatabase(database.url)).toThrow("local tenon_demo");
  expect(() => requireLocalDemoDatabase("postgresql://remote.example.test/tenon_demo")).toThrow(
    "local tenon_demo",
  );
  expect(() =>
    requireLocalDemoDatabase("postgresql://localhost/tenon_demo?host=other.example.test"),
  ).toThrow("local tenon_demo");
  expect(() => requireLocalDemoDatabase("postgresql://localhost/tenon_demo")).not.toThrow();
  const password = (await demo.auth.$context).password;
  expect(await seedDemo(standard.db, password)).toBe(true);
  const before = await Promise.all([
    standard.db.query.users.findMany({ orderBy: { id: "asc" } }),
    standard.db.query.roles.findMany({
      orderBy: { id: "asc" },
      with: { permissions: { orderBy: { permission: "asc" } } },
    }),
    standard.db.query.userRoles.findMany({ orderBy: { userId: "asc", roleId: "asc" } }),
    standard.db.query.auditLogs.findMany({ orderBy: { id: "asc" } }),
    standard.db.query.emailMessages.findMany({ orderBy: { id: "asc" }, with: { events: true } }),
    standard.db.query.accounts.findMany(),
  ]);
  expect(before[0]).toHaveLength(65);
  expect(before[5]).toMatchObject([{ userId: DEMO_ACTOR_ID, providerId: "credential" }]);
  expect(await seedDemo(standard.db, password)).toBe(false);
  expect(
    await Promise.all([
      standard.db.query.users.findMany({ orderBy: { id: "asc" } }),
      standard.db.query.roles.findMany({
        orderBy: { id: "asc" },
        with: { permissions: { orderBy: { permission: "asc" } } },
      }),
      standard.db.query.userRoles.findMany({ orderBy: { userId: "asc", roleId: "asc" } }),
      standard.db.query.auditLogs.findMany({ orderBy: { id: "asc" } }),
      standard.db.query.emailMessages.findMany({ orderBy: { id: "asc" }, with: { events: true } }),
      standard.db.query.accounts.findMany(),
    ]),
  ).toStrictEqual(before);

  const [message] = before[4];
  if (!message) {
    throw new Error("Expected a sample message");
  }
  const recipient = "unexpected@example.test";
  const match = eq(emailMessages.id, message.id);
  await standard.db.update(emailMessages).set({ recipient }).where(match);
  try {
    await expect(seedDemo(standard.db, password)).rejects.toThrow("incomplete or altered");
    expect(
      await standard.db.query.emailMessages.findFirst({ where: { id: message.id } }),
    ).toMatchObject({ recipient });
  } finally {
    await standard.db.update(emailMessages).set({ recipient: message.recipient }).where(match);
  }
});

test("real private sessions cannot revoke each other or change business rows", async () => {
  const first = await login(DEMO_EMAIL, DEMO_PASSWORD, 10);
  const second = await login(DEMO_EMAIL, DEMO_PASSWORD, 11);
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  const cookieA = getSessionCookie(first);
  const cookieB = getSessionCookie(second);
  expect(cookieA).not.toBe(cookieB);
  const nativeA = await readSession(cookieA);
  const nativeB = await readSession(cookieB);
  expect(nativeA.headers.get("cache-control")).toBe("private, no-store");
  expect(await nativeA.json()).toMatchObject({ user: { id: DEMO_ACTOR_ID, isSuperAdmin: false } });
  const sessionB = await nativeB.json();
  expect(sessionB).toMatchObject({
    user: { id: DEMO_ACTOR_ID },
    session: { ipAddress: null, userAgent: null },
  });
  const clientA = createRpcClient(request, { cookie: cookieA });
  const clientB = createRpcClient(request, { cookie: cookieB });
  expect(await clientA.account.me()).toMatchObject({
    id: DEMO_ACTOR_ID,
    isSuperAdmin: false,
    lastSignInAt: null,
    permissions: ["user.read", "role.read", "auditLog.read", "email.read"],
  });
  expect(await clientA.account.listSessions()).toStrictEqual(await clientB.account.listSessions());
  expect(JSON.stringify(await clientA.account.listSessions())).not.toContain(sessionB.session.id);
  for (const procedure of DENIED_PROCEDURES) {
    const response = await request(
      createAuthRequest(
        `/api/rpc/${procedure.replace(".", "/")}`,
        { json: null },
        { cookie: cookieA, "idempotency-key": "not-a-uuid" },
      ),
    );
    expect({ procedure, status: response.status }).toStrictEqual({ procedure, status: 403 });
  }
  const initialAudits = await standard.db.$count(auditLogs);
  const initialEmails = await standard.db.$count(emailMessages);
  await expect(clientA.account.updateProfile({ name: "Must not write" })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(clientA.account.updateLocale({ locale: "zh-CN" })).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  await expect(
    clientA.account.revokeSession({ sessionId: sessionB.session.id }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(clientA.account.revokeOtherSessions()).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(
    clientA.email.sendTestEmail({ recipient: "sample@example.test", locale: "en" }),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  for (const path of [
    "/api/auth/change-password",
    "/api/auth/revoke-sessions",
    "/api/auth/revoke-session",
    "/api/auth/revoke-other-sessions",
    "/api/auth/request-password-reset",
    "/api/auth/reset-password",
    "/api/auth/passkey/verify-registration",
    "/api/auth/two-factor/enable",
    "/api/auth/sign-up/email",
    "/api/auth/%72evoke-session",
    "/api/auth/sign-out/",
    "/api/webhooks/resend",
    "/api/new-endpoint",
    "/api/rpc/account/newOperation",
  ]) {
    expect(
      (
        await request(
          createAuthRequest(path, { token: sessionB.session.token }, { cookie: cookieA }),
        )
      ).status,
    ).toBe(404);
  }
  const logout = await request(
    createAuthRequest("/api/auth/sign-out", { token: sessionB.session.token }, { cookie: cookieA }),
  );
  expect(logout.status).toBe(200);
  expect(await (await readSession(cookieA)).json()).toBeNull();
  expect(await (await readSession(cookieB)).json()).toStrictEqual(sessionB);
  const relogin = await login(DEMO_EMAIL, DEMO_PASSWORD, 12);
  expect(relogin.status).toBe(200);
  expect(await (await readSession(cookieB)).json()).toStrictEqual(sessionB);
  expect(await clientB.account.me()).toMatchObject({
    name: "Demo Visitor",
    locale: "en",
    lastSignInAt: null,
  });
  expect(await standard.db.$count(auditLogs)).toBe(initialAudits);
  expect(await standard.db.$count(emailMessages)).toBe(initialEmails);
  expect(await standard.db.$count(idempotencyRecords)).toBe(0);
});

test("other users, old sessions and non-active demo actors are refused, and private rows are not discoverable", async () => {
  const privateEmail = "privacy-marker@example.test";
  const { user: other } = await standard.auth.api.createUser({
    body: {
      email: privateEmail,
      name: "privacy-marker",
      password: DEMO_PASSWORD,
      data: { isSuperAdmin: true },
    },
  });
  const ordinary = await standard.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: other.email, password: DEMO_PASSWORD },
      { "x-real-ip": "203.0.113.22" },
    ),
  );
  const oldCookie = getSessionCookie(ordinary);
  expect(ordinary.status).toBe(200);
  expect(await (await readSession(oldCookie)).json()).toBeNull();
  const denied = await login(other.email, DEMO_PASSWORD, 23);
  expect(denied.status).toBe(401);
  expect(await denied.json()).toMatchObject({ code: "INVALID_EMAIL_OR_PASSWORD" });
  const legacy = await standard.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: DEMO_EMAIL, password: DEMO_PASSWORD },
      { "x-real-ip": "203.0.113.24" },
    ),
  );
  expect(legacy.status).toBe(200);
  const legacyCookie = getSessionCookie(legacy).replace(
    "better-auth.session_token=",
    "tenon-demo-3000.session_token=",
  );
  expect(legacyCookie).toContain("tenon-demo-3000.session_token=");
  expect(await (await readSession(legacyCookie)).json()).toBeNull();
  await expect(
    createRpcClient(request, { cookie: legacyCookie }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  expect(
    (await request(createAuthRequest("/api/auth/sign-out", {}, { cookie: legacyCookie }))).status,
  ).toBe(200);
  expect(
    await (
      await standard.request(
        createAuthRequest("/api/auth/get-session", undefined, { cookie: getSessionCookie(legacy) }),
      )
    ).json(),
  ).not.toBeNull();
  await standard.db.update(users).set({ lastSignInAt: null }).where(eq(users.id, DEMO_ACTOR_ID));
  const valid = await login(DEMO_EMAIL, DEMO_PASSWORD, 25);
  expect(valid.status).toBe(200);
  const cookie = getSessionCookie(valid);
  for (const [index, state] of [
    { disabledAt: new Date() },
    { isSuperAdmin: true },
    { isPasswordSetupRequired: true },
    { deletedAt: new Date() },
  ].entries()) {
    await standard.db.update(users).set(state).where(eq(users.id, DEMO_ACTOR_ID));
    expect(await (await readSession(cookie)).json()).toBeNull();
    expect((await login(DEMO_EMAIL, DEMO_PASSWORD, 26 + index)).status).toBe(401);
    await standard.db
      .update(users)
      .set({
        disabledAt: null,
        isSuperAdmin: false,
        isPasswordSetupRequired: false,
        deletedAt: null,
      })
      .where(eq(users.id, DEMO_ACTOR_ID));
  }
  await standard.db.insert(auditLogs).values({
    actorId: other.id,
    targetId: DEMO_ACTOR_ID,
    targetType: "user",
    action: "user.signIn",
    outcome: "success",
    requestId: "privacy-marker",
    ipAddress: "203.0.113.99",
    userAgent: "privacy-marker",
  });
  const [privateRole] = await standard.db
    .insert(roles)
    .values({ key: "privacy-marker", name: { en: "privacy-marker" } })
    .returning({ id: roles.id });
  if (!privateRole) {
    throw new Error("Expected a non-demo role");
  }
  await standard.db.insert(userRoles).values({ userId: DEMO_ACTOR_ID, roleId: privateRole.id });
  const { contentHash } = emailTemplates["email.test"];
  await standard.db.insert(emailMessages).values({
    templateKey: "email.test",
    templateContentHash: contentHash,
    recipient: privateEmail,
    idempotencyKey: "privacy-marker",
    status: "sent",
    locale: "en",
    commitHash: "privacy-marker",
    createdAt: new Date("2099-12-12"),
  });
  const fixture = await standard.db.query.emailMessages.findFirst({
    where: { recipient: { ne: privateEmail } },
  });
  if (!fixture) {
    throw new Error("Expected a demo fixture email");
  }
  await standard.db.insert(emailEvents).values({
    emailMessageId: fixture.id,
    type: "complained",
    providerEventId: "privacy-marker",
    occurredAt: new Date("2099-12-12"),
    reason: "privacy-marker",
  });
  const client = createRpcClient(request, { cookie });
  // An unexpected assignment must neither appear on the user nor select that user by role.
  const [visitorRole] = (await client.role.list({ q: "demo-visitor" })).items;
  if (!visitorRole) {
    throw new Error("Expected the public visitor role");
  }
  for (const pagination of ["offset", "cursor"] as const) {
    const visible = await client.user.list({ pagination, q: DEMO_EMAIL, roleId: visitorRole.id });
    expect(visible.items).toMatchObject([{ id: DEMO_ACTOR_ID, roles: [{ key: "demo-visitor" }] }]);
    const hidden = await client.user.list({ pagination, roleId: privateRole.id, pageSize: 1 });
    expect(hidden.items).toStrictEqual([]);
    expect(hidden.pagination).toMatchObject({
      hasNextPage: false,
      hasPreviousPage: false,
      ...(pagination === "offset" ? { total: 0 } : { startCursor: null, endCursor: null }),
    });
  }
  for (const result of await Promise.all([
    client.user.list({ q: "privacy-marker" }),
    client.role.list({ q: "privacy-marker" }),
    client.email.listMessages({ pagination: "cursor", q: "privacy-marker" }),
    client.auditLog.list({ pagination: "cursor", q: "privacy-marker", targetId: DEMO_ACTOR_ID }),
  ])) {
    expect(result.items).toStrictEqual([]);
    expect(result.pagination.hasNextPage).toBe(false);
  }
  expect(await client.auditLog.getTarget({ targetId: other.id })).toBeNull();
  for (const result of await Promise.all([
    client.account.listSecurityActivity({}),
    client.auditLog.list({ pagination: "cursor", targetId: DEMO_ACTOR_ID }),
    client.email.listMessages({ pagination: "cursor", q: fixture.recipient }),
    client.email.getTemplate({ templateKey: "email.test" }),
    client.email.listTemplates({}),
  ])) {
    expect(JSON.stringify(result)).not.toMatch(/privacy-marker|203\.0\.113\.99|2099-12-12/);
  }
  expect(
    await client.email.getTemplatePreview({ templateKey: "email.test", contentHash, locale: "en" }),
  ).toMatchObject({ subject: expect.any(String), html: expect.any(String) });
  const password = (await demo.auth.$context).password;
  await expect(seedDemo(standard.db, password)).rejects.toThrow("non-demo data");
  expect(await standard.db.$count(accounts)).toBe(2);
  expect(await standard.db.$count(sessions)).toBeGreaterThan(2);
  expect((await request(new Request(`${TEST_ORIGIN}/api/health`))).status).toBe(200);
});

async function readSessionId(auth: typeof demo.auth, cookie: string) {
  const current = await auth.api.getSession({ headers: new Headers({ cookie }) });
  if (!current) {
    throw new Error("Expected a signed-in session");
  }
  return current.session.id;
}

test("a demo sign-in removes expired demo sessions and keeps active and non-demo ones", async () => {
  const active = getSessionCookie(await login(DEMO_EMAIL, DEMO_PASSWORD, 50));
  const activeId = await readSessionId(demo.auth, active);
  const expiredId = await readSessionId(
    demo.auth,
    getSessionCookie(await login(DEMO_EMAIL, DEMO_PASSWORD, 51)),
  );
  const standardSignIn = await standard.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: DEMO_EMAIL, password: DEMO_PASSWORD },
      { "x-real-ip": "203.0.113.52" },
    ),
  );
  const nonDemoId = await readSessionId(standard.auth, getSessionCookie(standardSignIn));
  await standard.db
    .update(sessions)
    .set({ expiresAt: new Date(Date.now() - 60_000) })
    .where(inArray(sessions.id, [expiredId, nonDemoId]));

  expect((await login(DEMO_EMAIL, DEMO_PASSWORD, 53)).status).toBe(200);
  expect(await standard.db.$count(sessions, eq(sessions.id, expiredId))).toBe(0);
  expect(await standard.db.$count(sessions, eq(sessions.id, nonDemoId))).toBe(1);
  expect(await standard.db.$count(sessions, eq(sessions.id, activeId))).toBe(1);
  expect(await (await readSession(active)).json()).toMatchObject({ session: { id: activeId } });
});

test("each signed-in request reads its session once", async () => {
  const cookie = getSessionCookie(await login(DEMO_EMAIL, DEMO_PASSWORD, 54));
  const findSession = vi.spyOn((await demo.auth.$context).internalAdapter, "findSession");
  try {
    expect(await (await readSession(cookie)).json()).toMatchObject({
      user: { id: DEMO_ACTOR_ID },
    });
    expect(findSession).toHaveBeenCalledOnce();
    findSession.mockClear();
    expect(await createRpcClient(request, { cookie }).account.me()).toMatchObject({
      id: DEMO_ACTOR_ID,
    });
    expect(findSession).toHaveBeenCalledOnce();
  } finally {
    findSession.mockRestore();
  }
});
