import { eq } from "drizzle-orm";
import { beforeAll, expect, inject, it, vi } from "vite-plus/test";
import { z } from "zod";

import { app } from "#/app.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import { passkeys, rateLimits, users } from "#/infra/db/schema/auth.table.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import { recordSecurityAudit } from "#/modules/audit-log/services/security-audit.service.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";

import { createAuth } from "./auth.factory.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let emailRuntime: ReturnType<typeof createTestRuntime>;

type EmailLine = { msg: string; requestId?: unknown; text?: unknown };
const emailLines: EmailLine[] = [];
const emailLog: Logger = {
  child: (context) => ({
    ...emailLog,
    info: (msg, fields) => emailLines.push({ ...fields, ...context, msg }),
  }),
  error: () => {},
  warn: () => {},
  info: (msg, fields) => {
    emailLines.push({ msg, ...fields });
  },
  debug: () => {},
};

beforeAll(() => {
  runtime = createTestRuntime();
  emailRuntime = createTestRuntime({ emailLog });
  return async () => {
    await runtime.pool.end();
    await emailRuntime.pool.end();
  };
});

it("persists numeric rate-limit windows as timestamptz and enforces resets and increments", async () => {
  const ip = "192.0.2.201";
  const key = `${ip}|/get-session`;
  const request = () =>
    runtime.request(createAuthRequest("/api/auth/get-session", undefined, { "x-real-ip": ip }));
  expect((await request()).status).toBe(200);
  const initial = await runtime.db.query.rateLimits.findFirst({ where: { key } });
  expect(initial).toBeDefined();
  expect(typeof initial?.lastRequest).toBe("number");
  expect(initial?.id[14]).toBe("7");

  await runtime.db
    .update(rateLimits)
    .set({ count: 1000, lastRequest: Date.now() })
    .where(eq(rateLimits.key, key));
  const denied = await request();
  expect(denied.status).toBe(429);
  expect(Number(denied.headers.get("x-retry-after"))).toBeGreaterThan(0);

  await runtime.db
    .update(rateLimits)
    .set({ lastRequest: Date.now() - 3600000 })
    .where(eq(rateLimits.key, key));
  expect((await request()).status).toBe(200);
  expect((await runtime.db.query.rateLimits.findFirst({ where: { key } }))?.count).toBe(1);
  expect((await request()).status).toBe(200);
  expect((await runtime.db.query.rateLimits.findFirst({ where: { key } }))?.count).toBe(2);
});

it("migrates UUIDv7 primary keys, real foreign keys and timezone-aware auth dates", async () => {
  const ids = await runtime.pool.query<{
    table_name: string;
    data_type: string;
    column_default: string;
  }>(
    "select table_name, data_type, column_default from information_schema.columns where table_schema='public' and column_name='id' order by table_name",
  );
  expect(ids.rows.map((row) => row.table_name)).toStrictEqual([
    "accounts",
    "audit_logs",
    "email_events",
    "email_messages",
    "email_template_versions",
    "passkeys",
    "rate_limits",
    "roles",
    "sessions",
    "two_factors",
    "user_preferences",
    "users",
    "verifications",
  ]);
  for (const row of ids.rows) {
    expect(row.data_type).toBe("uuid");
    expect(row.column_default).toBe("uuidv7()");
  }
  const dates = await runtime.pool.query<{ data_type: string }>(
    "select data_type from information_schema.columns where table_schema='public' and (right(column_name, 3) = '_at' or column_name in ('last_request','ban_expires'))",
  );
  expect(dates.rows.length).toBeGreaterThan(0);
  expect(dates.rows.every((row) => row.data_type === "timestamp with time zone")).toBe(true);
  const foreignKeys = await runtime.pool.query(
    "select 1 from information_schema.table_constraints where constraint_schema='public' and constraint_type='FOREIGN KEY'",
  );
  expect(foreignKeys.rows).toHaveLength(13);
  const passkeyConstraints = await runtime.pool.query<{ constraint_name: string }>(
    "select constraint_name from information_schema.table_constraints where constraint_schema='public' and table_name='passkeys' and constraint_type in ('UNIQUE','FOREIGN KEY') order by constraint_name",
  );
  expect(passkeyConstraints.rows.map((row) => row.constraint_name)).toStrictEqual([
    "passkeys_credential_id_key",
    "passkeys_user_id_fkey",
  ]);
  const naming = await runtime.pool.query<{ column_name: string }>(
    "select column_name from information_schema.columns where table_schema='public' and table_name='users' and column_name='email_verified'",
  );
  expect(naming.rows).toStrictEqual([{ column_name: "email_verified" }]);
});

const INVALID_CREDENTIALS = {
  code: "INVALID_EMAIL_OR_PASSWORD",
  message: "Invalid email or password",
};

type AccountStateFields = Partial<
  Pick<
    typeof users.$inferInsert,
    "isSuperAdmin" | "isPasswordSetupRequired" | "disabledAt" | "deletedAt"
  >
>;

let nextIpSuffix = 1;

function nextIp() {
  return `203.0.113.${nextIpSuffix++}`;
}

async function createAccount(state: AccountStateFields = {}) {
  const email = `${crypto.randomUUID()}@example.test`;
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { email, password, name: "Sign-in test" },
  });
  if (Object.keys(state).length > 0) {
    await runtime.db.update(users).set(state).where(eq(users.id, user.id));
  }
  return { id: user.id, email, password };
}

function signIn(email: string, password: string) {
  return runtime.request(
    createAuthRequest("/api/auth/sign-in/email", { email, password }, { "x-real-ip": nextIp() }),
  );
}

const resetRequestIds = new Map<string, string[]>();

function requestPasswordReset(email: string, target = emailRuntime) {
  const requestId = crypto.randomUUID();
  resetRequestIds.set(email, [...(resetRequestIds.get(email) ?? []), requestId]);
  return target.request(
    createAuthRequest(
      "/api/auth/request-password-reset",
      { email, redirectTo: "/reset-password" },
      { "x-real-ip": nextIp(), "x-request-id": requestId },
    ),
  );
}

function getEmailTo(email: string) {
  return emailLines.filter(
    (line) =>
      line.msg === "Email message" && resetRequestIds.get(email)?.includes(String(line.requestId)),
  );
}

async function countSessions(userId: string) {
  return (await runtime.db.query.sessions.findMany({ columns: { id: true }, where: { userId } }))
    .length;
}

it("answers every wrong password, and an unknown email, with the same 401", async () => {
  const unknown = await signIn(`${crypto.randomUUID()}@example.test`, crypto.randomUUID());
  expect(unknown.status).toBe(401);
  await expect(unknown.json()).resolves.toStrictEqual(INVALID_CREDENTIALS);

  const states: AccountStateFields[] = [
    {},
    { isPasswordSetupRequired: true },
    { disabledAt: new Date() },
    { deletedAt: new Date() },
    { deletedAt: new Date(), disabledAt: new Date() },
  ];
  expect(states).toHaveLength(5);
  for (const state of states) {
    const account = await createAccount(state);
    const response = await signIn(account.email, "incorrect-password");
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toStrictEqual(INVALID_CREDENTIALS);
    expect(await countSessions(account.id)).toBe(0);
  }
});

it("creates a session for active and pending accounts and reports pending setup", async () => {
  for (const isPasswordSetupRequired of [false, true]) {
    const account = await createAccount({ isPasswordSetupRequired });
    const response = await signIn(account.email, account.password);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      user: { id: account.id, isPasswordSetupRequired },
    });
    expect(await countSessions(account.id)).toBe(1);
  }
});

it("rejects the correct password of disabled and soft-deleted accounts without a session", async () => {
  const cases = [
    {
      state: { disabledAt: new Date() },
      status: 403,
      body: { code: "ACCOUNT_DISABLED", message: "This account is disabled." },
    },
    { state: { deletedAt: new Date() }, status: 401, body: INVALID_CREDENTIALS },
    {
      state: { deletedAt: new Date(), disabledAt: new Date() },
      status: 401,
      body: INVALID_CREDENTIALS,
    },
  ];
  expect(cases).toHaveLength(3);
  for (const { state, status, body } of cases) {
    const account = await createAccount(state);
    const response = await signIn(account.email, account.password);
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toStrictEqual(body);
    expect(response.headers.getSetCookie()).toStrictEqual([]);
    expect(await countSessions(account.id)).toBe(0);
  }
});

it("answers a fourth sign-in within 10 seconds from one IP with 429, even with the right password", async () => {
  const account = await createAccount();
  // No other test signs in from this address, so the window starts empty.
  const attempt = (password: string) =>
    runtime.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email: account.email, password },
        { "x-real-ip": "198.51.100.77" },
      ),
    );
  for (let index = 0; index < 3; index += 1) {
    expect((await attempt("incorrect-password")).status).toBe(401);
  }
  const limited = await attempt(account.password);
  expect(limited.status).toBe(429);
  const retryAfter = Number(limited.headers.get("x-retry-after"));
  expect(retryAfter).toBeGreaterThan(0);
  expect(retryAfter).toBeLessThanOrEqual(10);
  expect(limited.headers.getSetCookie()).toStrictEqual([]);
  expect(await countSessions(account.id)).toBe(0);
});

it("keeps account-state fields out of self-service user updates", async () => {
  const account = await createAccount();
  const signedIn = await signIn(account.email, account.password);
  expect(signedIn.status).toBe(200);
  const headers = { cookie: getSessionCookie(signedIn), "x-real-ip": "203.0.113.250" };
  const readState = () =>
    runtime.db.query.users.findFirst({
      columns: {
        name: true,
        isSuperAdmin: true,
        isPasswordSetupRequired: true,
        disabledAt: true,
        deletedAt: true,
      },
      where: { id: account.id },
    });
  const initial = await readState();

  const attempts = [
    { isSuperAdmin: true },
    { isPasswordSetupRequired: true },
    { disabledAt: new Date().toISOString() },
    { deletedAt: new Date().toISOString() },
  ];
  expect(attempts).toHaveLength(4);
  for (const attempt of attempts) {
    const response = await runtime.request(
      createAuthRequest("/api/auth/update-user", attempt, headers),
    );
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ code: "NOT_FOUND" });
  }
  await expect(readState()).resolves.toStrictEqual(initial);

  // Better Auth's own session check ignores Tenon state, so the session outlives these writes.
  const state = {
    isSuperAdmin: true,
    isPasswordSetupRequired: true,
    disabledAt: new Date(),
    deletedAt: new Date(),
  };
  await runtime.db.update(users).set(state).where(eq(users.id, account.id));
  const cleared = await runtime.request(
    createAuthRequest(
      "/api/auth/update-user",
      {
        name: "Renamed",
        isSuperAdmin: false,
        isPasswordSetupRequired: false,
        disabledAt: null,
        deletedAt: null,
      },
      headers,
    ),
  );
  expect(cleared.status).toBe(404);
  await expect(readState()).resolves.toStrictEqual({ name: initial?.name, ...state });
});

const RESET_REQUESTED = {
  status: true,
  message: "If this email exists in our system, check your email for the reset link",
};

it("emails a working reset link that sets the password, revokes sessions and clears setup", async () => {
  const account = await createAccount({ isPasswordSetupRequired: true });
  const first = await signIn(account.email, account.password);
  expect(first.status).toBe(200);
  expect((await signIn(account.email, account.password)).status).toBe(200);
  expect(await countSessions(account.id)).toBe(2);

  const requestedFrom = Date.now();
  const requested = await requestPasswordReset(account.email);
  const requestedUntil = Date.now();
  expect(requested.status).toBe(200);
  await expect(requested.json()).resolves.toStrictEqual(RESET_REQUESTED);
  // The message promises one hour, which is Better Auth's default token lifetime.
  const verification = await runtime.db.query.verifications.findFirst({
    columns: { expiresAt: true },
    where: { value: account.id },
  });
  const expiresAt = verification?.expiresAt.getTime() ?? 0;
  expect(expiresAt).toBeGreaterThanOrEqual(requestedFrom + 3_600_000);
  expect(expiresAt).toBeLessThanOrEqual(requestedUntil + 3_600_000);
  const sent = getEmailTo(account.email);
  expect(sent).toHaveLength(1);
  const records = await emailRuntime.db.query.emailMessages.findMany({
    where: { userId: account.id, templateKey: "auth.password-reset" },
  });
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    recipient: account.email,
    locale: "en",
    status: "sent",
    attempts: 1,
    requestId: requested.headers.get("x-request-id"),
    commitHash: "test",
  });
  expect(sent[0]?.requestId).toBe(requested.headers.get("x-request-id"));
  const text = sent[0]?.text;
  if (typeof text !== "string") {
    throw new Error("Expected a logged message body");
  }
  expect(sent[0]?.msg).toBe("Email message");
  expect(text).toContain("RESET YOUR PASSWORD");
  expect(text.includes("expires in one hour")).toBe(true);
  expect(text.includes(account.password)).toBe(false);
  const link = /https?:\/\/\S+/.exec(text)?.[0];
  if (!link) {
    throw new Error("Expected a reset link");
  }

  const url = new URL(link);
  const opened = await emailRuntime.request(createAuthRequest(`${url.pathname}${url.search}`));
  expect(opened.status).toBe(302);
  const redirect = new URL(opened.headers.get("location") ?? "");
  expect(redirect.pathname).toBe("/reset-password");
  const token = redirect.searchParams.get("token");
  expect(token).toBeTruthy();

  await runtime.db
    .update(users)
    .set({ updatedAt: new Date(0) })
    .where(eq(users.id, account.id));
  const newPassword = crypto.randomUUID();
  const reset = await emailRuntime.request(
    createAuthRequest("/api/auth/reset-password", { newPassword, token }),
  );
  expect(reset.status).toBe(200);
  expect(await countSessions(account.id)).toBe(0);
  await expect(
    createRpcClient(emailRuntime.request, { cookie: getSessionCookie(first) }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  const stored = await runtime.db.query.users.findFirst({
    columns: { isPasswordSetupRequired: true, updatedAt: true },
    where: { id: account.id },
  });
  expect(stored).toStrictEqual({ isPasswordSetupRequired: false, updatedAt: expect.any(Date) });
  expect(stored?.updatedAt.getTime()).toBeGreaterThan(0);
  expect((await signIn(account.email, account.password)).status).toBe(401);
  expect((await signIn(account.email, newPassword)).status).toBe(200);

  const reused = await emailRuntime.request(
    createAuthRequest("/api/auth/reset-password", { newPassword: crypto.randomUUID(), token }),
  );
  expect(reused.status).toBe(400);
  await expect(reused.json()).resolves.toMatchObject({ code: "INVALID_TOKEN" });
});

it("uses password-reset copy for accounts that have completed setup", async () => {
  const account = await createAccount();
  const response = await requestPasswordReset(account.email);
  expect(response.status).toBe(200);
  const sent = getEmailTo(account.email);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.text).toContain("RESET YOUR PASSWORD");
});

it("answers reset requests for disabled and soft-deleted accounts like any other, without email", async () => {
  const unknown = await requestPasswordReset(`${crypto.randomUUID()}@example.test`);
  expect(unknown.status).toBe(200);
  await expect(unknown.json()).resolves.toStrictEqual(RESET_REQUESTED);

  const states: AccountStateFields[] = [
    { disabledAt: new Date() },
    { deletedAt: new Date() },
    { deletedAt: new Date(), disabledAt: new Date() },
  ];
  expect(states).toHaveLength(3);
  for (const state of states) {
    const account = await createAccount(state);
    const response = await requestPasswordReset(account.email);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toStrictEqual(RESET_REQUESTED);
    expect(getEmailTo(account.email)).toStrictEqual([]);
  }
});

async function issueResetToken(email: string) {
  await requestPasswordReset(email);
  const link = /https?:\/\/\S+/.exec(String(getEmailTo(email).at(-1)?.text))?.[0] ?? "";
  const url = new URL(link);
  const opened = await emailRuntime.request(createAuthRequest(`${url.pathname}${url.search}`));
  return new URL(opened.headers.get("location") ?? "").searchParams.get("token");
}

it("revokes sessions and clears setup when a link from before the provider was removed is used", async () => {
  const account = await createAccount({ isPasswordSetupRequired: true });
  const session = await signIn(account.email, account.password);
  const token = await issueResetToken(account.email);
  expect(token).toBeTruthy();

  const reset = await runtime.request(
    createAuthRequest("/api/auth/reset-password", { newPassword: crypto.randomUUID(), token }),
  );
  expect(reset.status).toBe(200);
  expect(await countSessions(account.id)).toBe(0);
  await expect(
    createRpcClient(runtime.request, { cookie: getSessionCookie(session) }).account.me(),
  ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  await expect(
    runtime.db.query.users.findFirst({
      columns: { isPasswordSetupRequired: true },
      where: { id: account.id },
    }),
  ).resolves.toStrictEqual({ isPasswordSetupRequired: false });
});

it("keeps password reset unavailable without an email provider", async () => {
  const account = await createAccount();
  const response = await requestPasswordReset(account.email, runtime);
  expect(response.status).toBe(400);
  await expect(response.json()).resolves.toMatchObject({ code: "RESET_PASSWORD_DISABLED" });
  await expect(
    runtime.db.query.verifications.findMany({
      columns: { id: true },
      where: { value: account.id },
    }),
  ).resolves.toStrictEqual([]);
  expect(getEmailTo(account.email)).toStrictEqual([]);
});

// Use actual development origins and independent databases; the common secret matches concurrent local checkouts.
function createDevelopmentRuntime(databaseUrl: string, origin: string) {
  return { ...createTestRuntime({ databaseUrl, origin, appEnv: "development" }), origin };
}

// A failed assertion still closes every pool and drops every disposable database.
async function withDevelopmentOrigins(
  origins: readonly string[],
  run: (targets: ReturnType<typeof createDevelopmentRuntime>[]) => Promise<void>,
) {
  const databases: Awaited<ReturnType<typeof createTestDatabase>>[] = [];
  const targets: ReturnType<typeof createDevelopmentRuntime>[] = [];
  try {
    for (const origin of origins) {
      const database = await createTestDatabase(inject("databaseServerUrl"));
      databases.push(database);
      targets.push(createDevelopmentRuntime(database.url, origin));
    }
    await run(targets);
  } finally {
    try {
      await Promise.all(targets.map((target) => target.pool.end()));
    } finally {
      await Promise.all(databases.map((database) => database.drop()));
    }
  }
}

// Browser cookies are keyed by host, path and name; a different port does not create a separate cookie slot.
function createHostCookieJar() {
  const cookies = new Map<string, { host: string; path: string; pair: string }>();
  return async (
    target: ReturnType<typeof createDevelopmentRuntime>,
    path: string,
    body?: unknown,
    method = body === undefined ? "GET" : "POST",
  ) => {
    const url = new URL(path, target.origin);
    const headers = new Headers({ origin: target.origin, "x-real-ip": "192.0.2.212" });
    headers.set(
      "cookie",
      [...cookies.values()]
        .filter(
          (cookie) =>
            cookie.host === url.hostname &&
            (url.pathname === cookie.path ||
              url.pathname.startsWith(cookie.path.endsWith("/") ? cookie.path : `${cookie.path}/`)),
        )
        .map((cookie) => cookie.pair)
        .join("; "),
    );
    if (body !== undefined) {
      headers.set("content-type", "application/json");
    }
    const response = await app.fetch(
      new Request(url, {
        method,
        headers,
        ...(method !== "GET" && body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
      target,
    );
    for (const setCookie of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = setCookie.split(";");
      const name = pair.slice(0, pair.indexOf("="));
      const cookiePath =
        attributes
          .find((attribute) => attribute.trim().toLowerCase().startsWith("path="))
          ?.trim()
          .slice(5) ?? "/";
      const key = `${url.hostname}|${cookiePath}|${name}`;
      if (attributes.some((attribute) => attribute.trim().toLowerCase() === "max-age=0")) {
        cookies.delete(key);
      } else {
        cookies.set(key, { host: url.hostname, path: cookiePath, pair });
      }
    }
    return response;
  };
}

// Reuse the real SDK serializer, including bodyless void calls, then route its request through the shared jar.
function createDevelopmentClient(
  target: ReturnType<typeof createDevelopmentRuntime>,
  send: ReturnType<typeof createHostCookieJar>,
) {
  return createRpcClient(async (request) => {
    const body = await request.text();
    const url = new URL(request.url);
    return send(
      target,
      `${url.pathname}${url.search}`,
      body ? JSON.parse(body) : undefined,
      request.method,
    );
  });
}
const cookieErrorResponseSchema = z.object({ json: z.object({ code: z.string() }) });
const cookieSessionResponseSchema = z.object({ session: z.object({ id: z.uuid() }) }).nullable();

it("persists a brand change through a fresh login at one development origin", async () => {
  await withDevelopmentOrigins(["http://localhost:16000"], async ([main]) => {
    if (!main) {
      throw new Error("Expected the development runtime");
    }
    const email = `${crypto.randomUUID()}@example.test`;
    const password = crypto.randomUUID();
    const { user } = await main.auth.api.createUser({
      body: { email, password, name: "Origin control" },
    });
    const send = createHostCookieJar();
    const client = createDevelopmentClient(main, send);
    expect((await send(main, "/api/auth/sign-in/email", { email, password })).status).toBe(200);
    const before = await client.account.me();
    expect(before.id).toBe(user.id);
    expect(before.preferences.tokens.colors.primary).toBe("#245fd4");
    expect(
      (
        await send(main, "/api/rpc/account/updatePreferences", {
          json: { tokens: { colors: { primary: "#ce2854" } } },
        })
      ).status,
    ).toBe(200);
    expect((await send(main, "/api/auth/sign-in/email", { email, password })).status).toBe(200);
    const after = await client.account.me();
    expect(after.id).toBe(user.id);
    expect(after.preferences.tokens.colors.primary).toBe("#ce2854");
  });
});

it("keeps the first development origin signed in and persists its brand after a second localhost port signs in", async () => {
  await withDevelopmentOrigins(
    ["http://localhost:16000", "http://localhost:16002"],
    async ([main, secondary]) => {
      if (!main || !secondary) {
        throw new Error("Expected two development runtimes");
      }
      const email = `${crypto.randomUUID()}@example.test`;
      const password = crypto.randomUUID();
      const [first, second] = await Promise.all(
        [main, secondary].map((target) =>
          target.auth.api.createUser({ body: { email, password, name: "Origin isolation" } }),
        ),
      );
      if (!first || !second) {
        throw new Error("Expected both fixture accounts");
      }
      const send = createHostCookieJar();
      const client = createDevelopmentClient(main, send);
      const secondaryClient = createDevelopmentClient(secondary, send);
      expect((await send(main, "/api/auth/sign-in/email", { email, password })).status).toBe(200);
      const before = await client.account.me();
      expect(before.id).toBe(first.user.id);
      expect(before.preferences.tokens.colors.primary).toBe("#245fd4");
      const originalSession = cookieSessionResponseSchema.parse(
        await (await send(main, "/api/auth/get-session")).json(),
      );
      expect(originalSession).not.toBeNull();
      expect((await send(secondary, "/api/auth/sign-in/email", { email, password })).status).toBe(
        200,
      );
      const secondaryAccount = await secondaryClient.account.me();
      expect(secondaryAccount.id).toBe(second.user.id);
      const saved = await send(main, "/api/rpc/account/updatePreferences", {
        json: { tokens: { colors: { primary: "#ce2854" } } },
      });
      const saveError = cookieErrorResponseSchema.safeParse(await saved.json());
      const currentSession = cookieSessionResponseSchema.parse(
        await (await send(main, "/api/auth/get-session")).json(),
      );
      expect((await send(secondary, "/api/auth/sign-out", {})).status).toBe(200);
      await expect(secondaryClient.account.me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      const sessionAfterSecondarySignOut = cookieSessionResponseSchema.parse(
        await (await send(main, "/api/auth/get-session")).json(),
      );
      // Observe fresh-login readback before asserting the write, so a failure reports the actual lost value too.
      expect((await send(main, "/api/auth/sign-in/email", { email, password })).status).toBe(200);
      const after = await client.account.me();
      expect({
        status: saved.status,
        code: saveError.success ? saveError.data.json.code : "success",
        sessionPreserved: currentSession?.session.id === originalSession?.session.id,
        sessionAfterSecondarySignOutPreserved:
          sessionAfterSecondarySignOut?.session.id === originalSession?.session.id,
        sameAccount: after.id === first.user.id,
        brandAfterLogin: after.preferences.tokens.colors.primary,
      }).toStrictEqual({
        status: 200,
        code: "success",
        sessionPreserved: true,
        sessionAfterSecondarySignOutPreserved: true,
        sameAccount: true,
        brandAfterLogin: "#ce2854",
      });
    },
  );
});

const DEFAULT_COOKIE_ENVIRONMENTS = ["test", "production"] as const;

it("uses canonical development ports and preserves HTTPS secure cookie prefixes", async () => {
  const cases = [
    ["http://localhost", "tenon-dev-default.session_token", false],
    ["http://localhost:80", "tenon-dev-default.session_token", false],
    ["https://localhost", "__Secure-tenon-dev-default.session_token", true],
    ["https://localhost:443", "__Secure-tenon-dev-default.session_token", true],
    ["https://localhost:16000", "__Secure-tenon-dev-16000.session_token", true],
  ] as const;
  expect(cases).toHaveLength(5);
  for (const [origin, name, isSecure] of cases) {
    const auth = createAuth(
      runtime.db,
      loadConfig({ ...runtime.config, APP_ENV: "development", BETTER_AUTH_URL: origin }),
      undefined,
    );
    const context = await auth.$context;
    expect(context.authCookies.sessionToken).toMatchObject({
      name,
      attributes: { secure: isSecure },
    });
  }
});

it.each(DEFAULT_COOKIE_ENVIRONMENTS)(
  "retains Better Auth's default cookie names in %s",
  async (environment) => {
    expect(DEFAULT_COOKIE_ENVIRONMENTS).toHaveLength(2);
    const config = loadConfig({ ...runtime.config, APP_ENV: environment });
    const auth = createAuth(runtime.db, config, undefined, (request, event) =>
      recordSecurityAudit(runtime.db, request, event),
    );
    const email = `${crypto.randomUUID()}@example.test`;
    const password = crypto.randomUUID();
    await auth.api.createUser({ body: { email, password, name: "Default cookie control" } });
    const response = await app.fetch(
      createAuthRequest("/api/auth/sign-in/email", { email, password }, { "x-real-ip": nextIp() }),
      { config, db: runtime.db, auth, runtime: "node" },
    );
    expect(response.status).toBe(200);
    const cookieNames = response.headers
      .getSetCookie()
      .map((cookie) => cookie.slice(0, cookie.indexOf("=")));
    expect(cookieNames).toContain("better-auth.session_token");
    expect(cookieNames.some((name) => name.startsWith("tenon-dev-"))).toBe(false);
  },
);

it("blocks every replaced native profile/device/passkey endpoint, the server-only password check and normalized variants without writes", async () => {
  const account = await createAccount();
  const signedIn = await signIn(account.email, account.password);
  const cookie = getSessionCookie(signedIn);
  const current = await runtime.db.query.sessions.findFirst({ where: { userId: account.id } });
  if (!current) {
    throw new Error("Expected session");
  }
  const before = await runtime.db.query.users.findFirst({ where: { id: account.id } });
  const [passkey] = await runtime.db
    .insert(passkeys)
    .values({
      userId: account.id,
      name: "Before bypass",
      publicKey: "public-key",
      credentialID: crypto.randomUUID(),
      counter: 0,
      deviceType: "multiDevice",
      backedUp: true,
    })
    .returning();
  if (!passkey) {
    throw new Error("Expected passkey");
  }
  const endpoints = [
    "update-user",
    "list-sessions",
    "revoke-session",
    "revoke-sessions",
    "revoke-other-sessions",
    "passkey/list-user-passkeys",
    "passkey/update-passkey",
    "passkey/delete-passkey",
    "verify-password",
  ];
  expect(endpoints).toHaveLength(9);
  for (const endpoint of endpoints) {
    const variants = [
      `/api/auth/${endpoint}`,
      `/api/auth/${endpoint}/`,
      `/api/auth//${endpoint}`,
      `/api/auth/%${endpoint.charCodeAt(0).toString(16)}${endpoint.slice(1)}`,
    ];
    expect(variants).toHaveLength(4);
    for (const path of variants) {
      for (const method of ["GET", "POST", "PUT", "DELETE"]) {
        const response = await runtime.request(
          new Request(`http://localhost:3000${path}`, {
            method,
            headers: {
              cookie,
              origin: "http://localhost:3000",
              "content-type": "application/json",
            },
            ...(method === "GET"
              ? {}
              : {
                  body: JSON.stringify({
                    id: passkey.id,
                    name: "Native bypass",
                    token: current.token,
                  }),
                }),
          }),
        );
        expect(response.status).toBe(404);
      }
    }
  }
  expect(await runtime.db.query.users.findFirst({ where: { id: account.id } })).toStrictEqual(
    before,
  );
  expect(await runtime.db.query.passkeys.findMany({ where: { userId: account.id } })).toStrictEqual(
    [passkey],
  );
  expect(
    (await runtime.db.query.sessions.findMany({ where: { userId: account.id } })).map(
      ({ id }) => id,
    ),
  ).toStrictEqual([current.id]);
  expect((await createRpcClient(runtime.request, { cookie }).account.me()).id).toBe(account.id);
});

it("stamps email authentication only without changing updatedAt or password-rotation history", async () => {
  const account = await createAccount();
  const before = await runtime.db.query.users.findFirst({ where: { id: account.id } });
  expect(before?.lastSignInAt).toBeNull();
  const start = Date.now();
  const first = await signIn(account.email, account.password);
  expect(first.status).toBe(200);
  const stamped = await runtime.db.query.users.findFirst({ where: { id: account.id } });
  expect(stamped?.lastSignInAt?.getTime()).toBeGreaterThanOrEqual(start);
  expect(stamped?.updatedAt).toStrictEqual(before?.updatedAt);
  const cookie = getSessionCookie(first);
  const second = await signIn(account.email, account.password);
  expect(second.status).toBe(200);
  const beforeRotation = await runtime.db.query.users.findFirst({ where: { id: account.id } });
  const wrong = await runtime.request(
    createAuthRequest(
      "/api/auth/change-password",
      {
        currentPassword: "wrong-password",
        newPassword: "replacement-password",
        revokeOtherSessions: true,
      },
      { cookie, "x-real-ip": nextIp() },
    ),
  );
  expect(wrong.status).toBe(400);
  expect(await wrong.json()).toMatchObject({ code: "INVALID_PASSWORD" });
  const rotated = await runtime.request(
    createAuthRequest(
      "/api/auth/change-password",
      {
        currentPassword: account.password,
        newPassword: "replacement-password",
        revokeOtherSessions: true,
      },
      { cookie, "x-real-ip": nextIp() },
    ),
  );
  expect(rotated.status).toBe(200);
  const replacementCookie = getSessionCookie(rotated);
  expect(replacementCookie).not.toBe(cookie);
  expect(
    (await createRpcClient(runtime.request, { cookie: replacementCookie }).account.me()).id,
  ).toBe(account.id);
  for (const oldCookie of [cookie, getSessionCookie(second)]) {
    await expect(
      createRpcClient(runtime.request, { cookie: oldCookie }).account.me(),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  }
  const afterRotation = await runtime.db.query.users.findFirst({ where: { id: account.id } });
  expect(afterRotation?.lastSignInAt).toStrictEqual(beforeRotation?.lastSignInAt);
  expect(afterRotation?.updatedAt).toStrictEqual(beforeRotation?.updatedAt);
  expect((await signIn(account.email, "wrong-password")).status).toBe(401);
  expect(
    (await runtime.db.query.users.findFirst({ where: { id: account.id } }))?.lastSignInAt,
  ).toStrictEqual(beforeRotation?.lastSignInAt);
  expect((await signIn(account.email, "replacement-password")).status).toBe(200);
});

it("rejects email authentication and removes its session after an isolated stamp failure", async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  const isolated = createTestRuntime({ databaseUrl: database.url });
  const lines: string[] = [];
  const log = vi.spyOn(console, "error").mockImplementation((line) => lines.push(String(line)));
  try {
    const email = `${crypto.randomUUID()}@stamp-failure.test`;
    const password = crypto.randomUUID();
    const { user } = await isolated.auth.api.createUser({
      body: { email, password, name: "Stamp failure" },
    });
    await isolated.pool.query(
      "alter table users add constraint stamp_fixture check(last_sign_in_at is null)",
    );
    const response = await isolated.request(
      createAuthRequest(
        "/api/auth/sign-in/email",
        { email, password },
        { "x-request-id": "stamp-failure" },
      ),
    );
    expect(response.status).toBe(500);
    expect(getSessionCookie(response)).toBe("");
    expect(await isolated.db.query.sessions.findMany({ where: { userId: user.id } })).toStrictEqual(
      [],
    );
    expect(
      await isolated.db.query.auditLogs.findMany({ where: { targetId: user.id } }),
    ).toStrictEqual([]);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({
      requestId: "stamp-failure",
      phase: "auth.handler",
      error: { type: "DrizzleQueryError" },
    });
    expect(lines[0]).toContain("stamp_fixture");
  } finally {
    log.mockRestore();
    await isolated.pool.end();
    await database.drop();
  }
});

it("retains native change-password's three-per-ten-second rate limit", async () => {
  const account = await createAccount();
  const cookie = getSessionCookie(await signIn(account.email, account.password));
  const headers = { cookie, "x-real-ip": nextIp() };
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await runtime.request(
      createAuthRequest(
        "/api/auth/change-password",
        {
          currentPassword: "wrong-password",
          newPassword: "new-password",
          revokeOtherSessions: true,
        },
        headers,
      ),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "INVALID_PASSWORD" });
  }
  const limited = await runtime.request(
    createAuthRequest(
      "/api/auth/change-password",
      { currentPassword: account.password, newPassword: "new-password", revokeOtherSessions: true },
      headers,
    ),
  );
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get("x-retry-after"))).toBeGreaterThan(0);
  expect(limited.headers.getSetCookie()).toStrictEqual([]);
  expect((await createRpcClient(runtime.request, { cookie }).account.me()).id).toBe(account.id);
});
