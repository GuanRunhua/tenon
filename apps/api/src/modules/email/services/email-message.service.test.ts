import { eq, sql } from "drizzle-orm";
import { Pool } from "pg";
import { beforeAll, expect, inject, it } from "vite-plus/test";

import { createDb } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { emailMessages } from "#/infra/db/schema/email.table.ts";
import { createTestRuntime } from "#test/runtime.ts";
import { emailTemplates } from "@tenon/email-templates";

import { beginEmailMessage, finishEmailMessage } from "./email-message.service.ts";
import { ensureEmailTemplateVersion } from "./email-template-version.service.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

it("returns duplicate without changing the first record and propagates unrelated insert failures", async () => {
  const input = await createMessageInput();
  const first = await beginEmailMessage(runtime.db, input);
  expect(first).toStrictEqual({ status: "sending", id: expect.any(String) });
  expect(
    await beginEmailMessage(runtime.db, { ...input, recipient: "second@example.test" }),
  ).toStrictEqual({ status: "skipped", reason: "duplicate" });
  const rows = await runtime.db.query.emailMessages.findMany({
    where: { idempotencyKey: input.idempotencyKey },
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ recipient: input.recipient });
  await expect(
    beginEmailMessage(runtime.db, {
      ...input,
      idempotencyKey: crypto.randomUUID(),
      templateContentHash: "f".repeat(64),
    }),
  ).rejects.toMatchObject({
    cause: { code: "23503", constraint: "email_messages_template_content_hash_fkey" },
  });
});

it("finishes successful and failed records with database completion time and delivery metadata", async () => {
  const outcomes = [
    {
      status: "sent",
      failureKind: null,
      failureCode: null,
      attempts: 1,
      providerMessageId: "provider-message",
    },
    {
      status: "failed",
      failureKind: "quota",
      failureCode: "daily_quota_exceeded",
      attempts: 2,
      providerMessageId: null,
    },
  ] as const;
  expect(outcomes).toHaveLength(2);
  const completed = await Promise.all(
    outcomes.map(async (outcome) => {
      const input = await createMessageInput();
      const result = await beginEmailMessage(runtime.db, input);
      if (result.status !== "sending") {
        throw new Error("Expected a sending message");
      }
      await finishEmailMessage(runtime.db, result.id, outcome);
      return { id: result.id, ...outcome };
    }),
  );
  for (const outcome of completed) {
    const row = await runtime.db.query.emailMessages.findFirst({ where: { id: outcome.id } });
    expect(row).toMatchObject({ ...outcome, finishedAt: expect.any(Date) });
  }
});

it("counts every configured window and scopes reservations by the recipient and template", async () => {
  const input = await createMessageInput();
  const userId = await createRecipient();
  const prior = await beginEmailMessage(runtime.db, { ...input, userId });
  if (prior.status !== "sending") {
    throw new Error("Expected a sending message");
  }
  await runtime.db
    .update(emailMessages)
    .set({ createdAt: sql`now() - interval '2 minutes'`, status: "failed" })
    .where(eq(emailMessages.id, prior.id));
  const throttle = [
    { withinSeconds: 60, limit: 1 },
    { withinSeconds: 3600, limit: 1 },
  ];
  expect(
    await beginEmailMessage(runtime.db, {
      ...input,
      userId,
      idempotencyKey: crypto.randomUUID(),
      throttle,
    }),
  ).toStrictEqual({ status: "skipped", reason: "throttled" });
  expect(
    await beginEmailMessage(runtime.db, {
      ...input,
      userId,
      templateKey: "user.password-reset",
      idempotencyKey: crypto.randomUUID(),
      throttle,
    }),
  ).toStrictEqual({ status: "sending", id: expect.any(String) });
  expect(
    await beginEmailMessage(runtime.db, {
      ...input,
      userId: await createRecipient(),
      idempotencyKey: crypto.randomUUID(),
      throttle,
    }),
  ).toStrictEqual({ status: "sending", id: expect.any(String) });
  await runtime.db
    .update(emailMessages)
    .set({ createdAt: sql`now() - interval '2 hours'` })
    .where(eq(emailMessages.id, prior.id));
  expect(
    await beginEmailMessage(runtime.db, {
      ...input,
      userId,
      idempotencyKey: crypto.randomUUID(),
      throttle,
    }),
  ).toStrictEqual({ status: "sending", id: expect.any(String) });
});

it("serializes throttled reservations on independent connections without exceeding the limit", async () => {
  const input = await createMessageInput();
  const userId = await createRecipient();
  const pools = Array.from(
    { length: 6 },
    () => new Pool({ connectionString: inject("databaseUrl"), max: 1 }),
  );
  try {
    const results = await Promise.all(
      pools.map((pool) =>
        beginEmailMessage(createDb(pool), {
          ...input,
          userId,
          idempotencyKey: crypto.randomUUID(),
          throttle: [{ withinSeconds: 60, limit: 2 }],
        }),
      ),
    );
    expect(results.filter((result) => result.status === "sending")).toHaveLength(2);
    expect(
      results.filter((result) => result.status === "skipped" && result.reason === "throttled"),
    ).toHaveLength(4);
    const rows = await runtime.db.query.emailMessages.findMany({
      where: { userId, templateKey: input.templateKey },
    });
    expect(rows).toHaveLength(2);
  } finally {
    await Promise.all(pools.map((pool) => pool.end()));
  }
});

async function createMessageInput() {
  const template = emailTemplates["user.welcome"];
  const contentHash = crypto.randomUUID().replaceAll("-", "").repeat(2);
  await ensureEmailTemplateVersion(runtime.db, {
    templateKey: "user.welcome",
    contentHash,
    hashFormat: template.hashFormat,
    content: template.content,
    variables: template.jsonSchema,
  });
  return {
    idempotencyKey: crypto.randomUUID(),
    templateKey: "user.welcome",
    templateContentHash: contentHash,
    locale: "en" as const,
    recipient: "person@example.test",
    commitHash: "development",
  };
}

async function createRecipient() {
  const [user] = await runtime.db
    .insert(users)
    .values({ name: "Email recipient", email: `${crypto.randomUUID()}@example.test` })
    .returning({ id: users.id });
  if (!user) {
    throw new Error("Expected an email recipient");
  }
  return user.id;
}

it("records a send after runtime registration of a version absent from the archive", async () => {
  const template = emailTemplates["user.welcome"];
  const version = {
    templateKey: "user.welcome",
    contentHash: crypto.randomUUID().replaceAll("-", "").repeat(2),
    hashFormat: template.hashFormat,
    content: template.content,
    variables: template.jsonSchema,
  };
  expect(await ensureEmailTemplateVersion(runtime.db, version)).toBe(true);
  expect(await ensureEmailTemplateVersion(runtime.db, version)).toBe(false);
  const input = {
    idempotencyKey: crypto.randomUUID(),
    templateKey: version.templateKey,
    templateContentHash: version.contentHash,
    locale: "en" as const,
    recipient: "person@example.test",
    commitHash: "development",
    requestId: "email-request",
  };
  expect(await beginEmailMessage(runtime.db, input)).toStrictEqual({
    status: "sending",
    id: expect.any(String),
  });
  const row = await runtime.db.query.emailMessages.findFirst({
    where: { idempotencyKey: input.idempotencyKey },
    with: { templateVersion: true },
  });
  expect(row).toMatchObject({
    ...input,
    status: "sending",
    attempts: 0,
    failureKind: null,
    finishedAt: null,
    templateVersion: { commitHash: null },
  });
});
