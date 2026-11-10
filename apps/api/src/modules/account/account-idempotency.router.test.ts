import { and, eq } from "drizzle-orm";
import { beforeAll, expect, it } from "vite-plus/test";

import { idempotencyRecords } from "#/infra/db/schema/idempotency.table.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
} from "#test/runtime.ts";

let runtime: ReturnType<typeof createTestRuntime>;
let cookie: string;
let actorId: string;

beforeAll(async () => {
  runtime = createTestRuntime();
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: { name: "Account replay", email: `${crypto.randomUUID()}@example.test`, password },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "198.19.83.1" },
    ),
  );
  if (response.status !== 200) {
    throw new Error("Expected the account replay fixture to sign in");
  }
  cookie = getSessionCookie(response);
  actorId = user.id;
  return () => runtime.pool.end();
});

it("replays preference and locale writes as current account reads without rewriting the row", async () => {
  const key = crypto.randomUUID();
  const original = createRpcClient(runtime.request, { cookie, "idempotency-key": key });
  await original.account.updatePreferences({ themeMode: "dark" });
  await original.account.updateLocale({ locale: "zh-CN" });
  const current = createRpcClient(runtime.request, { cookie });
  await current.account.updatePreferences({ themeMode: "light" });
  const expected = await current.account.updateLocale({ locale: "en" });
  const preference = await runtime.db.query.userPreferences.findFirst({
    where: { userId: actorId },
  });

  await expect(original.account.updatePreferences({ themeMode: "dark" })).resolves.toStrictEqual(
    expected,
  );
  await expect(original.account.updateLocale({ locale: "zh-CN" })).resolves.toStrictEqual(expected);
  expect(await current.account.me()).toStrictEqual(expected);
  expect(
    await runtime.db.query.userPreferences.findFirst({ where: { userId: actorId } }),
  ).toStrictEqual(preference);
  expect(
    await runtime.db
      .select({ procedure: idempotencyRecords.procedure, response: idempotencyRecords.response })
      .from(idempotencyRecords)
      .where(and(eq(idempotencyRecords.actorId, actorId), eq(idempotencyRecords.key, key)))
      .orderBy(idempotencyRecords.procedure),
  ).toStrictEqual([
    { procedure: "account.updateLocale", response: null },
    { procedure: "account.updatePreferences", response: null },
  ]);
});

it("replays profile updates with the current account and no second audit", async () => {
  const key = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const original = createRpcClient(runtime.request, {
    cookie,
    "idempotency-key": key,
    "x-request-id": requestId,
  });
  await original.account.updateProfile({ name: "Earlier profile" });
  const current = createRpcClient(runtime.request, { cookie });
  const expected = await current.account.updateProfile({ name: "Current profile" });

  await expect(original.account.updateProfile({ name: "Earlier profile" })).resolves.toStrictEqual(
    expected,
  );
  expect(await current.account.me()).toStrictEqual(expected);
  expect(
    await runtime.db.query.auditLogs.findMany({
      columns: { outcome: true },
      where: { requestId, action: "user.update" },
    }),
  ).toStrictEqual([{ outcome: "success" }]);
  expect(
    await runtime.db
      .select({ response: idempotencyRecords.response })
      .from(idempotencyRecords)
      .where(eq(idempotencyRecords.key, key)),
  ).toStrictEqual([{ response: null }]);
});
