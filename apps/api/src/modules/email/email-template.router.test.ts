import { beforeAll, expect, inject, it } from "vite-plus/test";

import {
  emailEvents,
  emailMessages,
  emailTemplateVersions,
} from "#/infra/db/schema/email.table.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import { createTestDatabase } from "#test/database.ts";
import {
  createAuthRequest,
  createRpcClient,
  createTestRuntime,
  getSessionCookie,
  TEST_ORIGIN,
} from "#test/runtime.ts";
import { emailTemplateSearchConfig } from "@tenon/contracts";
import type { EmailTemplateKey } from "@tenon/contracts";
import { emailTemplates } from "@tenon/email-templates";

import { getEmailTemplatePreview, listEmailTemplates } from "./services/email-template.service.ts";

// Version counts and the unregistered state read whole tables, so this file owns its database and
// its tests run in order on it: the first one sees no registered version.
let runtime: ReturnType<typeof createTestRuntime>;
let cookie: string;
const SORTED_KEYS = [
  "auth.password-reset",
  "auth.two-factor-code",
  "email.test",
  "user.password-reset",
  "user.welcome",
] as const;
const NO_SENDS = { sent: 0, delivered: 0, bouncedOrComplained: 0, failed: 0 };
const silentLog: Logger = {
  child: () => silentLog,
  error: () => {},
  warn: () => {},
  info: () => {},
  debug: () => {},
};

beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  runtime = createTestRuntime({ databaseUrl: database.url });
  const password = crypto.randomUUID();
  const { user } = await runtime.auth.api.createUser({
    body: {
      name: "Template reader",
      email: `${crypto.randomUUID()}@example.test`,
      password,
      data: { isSuperAdmin: true },
    },
  });
  const response = await runtime.request(
    createAuthRequest(
      "/api/auth/sign-in/email",
      { email: user.email, password },
      { "x-real-ip": "203.0.115.1" },
    ),
  );
  if (response.status !== 200) {
    throw new Error("Expected the template reader to sign in");
  }
  cookie = getSessionCookie(response);
  return async () => {
    try {
      await runtime.pool.end();
    } finally {
      await database.drop();
    }
  };
});

function rpc(target = runtime) {
  return createRpcClient(target.request, { cookie }).email;
}
// Raw requests exercise the wire status and code independently of the client.
async function raw(operation: string, input: unknown) {
  const response = await runtime.request(
    new Request(`${TEST_ORIGIN}/api/rpc/email/${operation}`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ json: input }),
    }),
  );
  return { status: response.status, body: await response.json() };
}
function createHash() {
  return crypto.randomUUID().replaceAll("-", "").repeat(2);
}
async function insertVersion(
  templateKey: EmailTemplateKey,
  values: Partial<typeof emailTemplateVersions.$inferInsert> = {},
) {
  const [version] = await runtime.db
    .insert(emailTemplateVersions)
    .values({
      templateKey,
      contentHash: createHash(),
      hashFormat: 1,
      content: emailTemplates["user.welcome"].content,
      variables: {},
      ...values,
    })
    .returning();
  if (!version) {
    throw new Error("Expected a template version");
  }
  return version;
}
async function insertSend(
  templateContentHash: string,
  values: Partial<typeof emailMessages.$inferInsert> = {},
  eventTypes: (typeof emailEvents.$inferInsert)["type"][] = [],
) {
  const [message] = await runtime.db
    .insert(emailMessages)
    .values({
      idempotencyKey: crypto.randomUUID(),
      templateKey: "user.welcome",
      templateContentHash,
      locale: "en",
      recipient: "person@example.test",
      status: "sent",
      attempts: 1,
      commitHash: "test",
      ...values,
    })
    .returning();
  if (!message) {
    throw new Error("Expected an email message");
  }
  for (const [index, type] of eventTypes.entries()) {
    await runtime.db.insert(emailEvents).values({
      emailMessageId: message.id,
      providerEventId: `msg_${crypto.randomUUID()}`,
      type,
      occurredAt: new Date(Date.UTC(2026, 10, 1, 0, 0, index)),
    });
  }
  return message;
}

it("lists every current version as unregistered before registration and previews it from the code", async () => {
  await expect(rpc().listTemplates({})).resolves.toStrictEqual({
    items: SORTED_KEYS.map((key) => ({
      id: key,
      templateKey: key,
      status: "active",
      currentContentHash: emailTemplates[key].contentHash,
      isCurrentVersionRegistered: false,
      versionCount: 1,
      lastSentAt: null,
    })),
    pagination: {
      page: 1,
      pageSize: 20,
      total: 5,
      pageCount: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
    provider: null,
  });
  const contentHash = emailTemplates["auth.two-factor-code"].contentHash;
  await expect(rpc().getTemplate({ templateKey: "auth.two-factor-code" })).resolves.toStrictEqual({
    templateKey: "auth.two-factor-code",
    status: "active",
    currentContentHash: contentHash,
    lastSentAt: null,
    versions: [
      { contentHash, registeredAt: null, commitHash: null, isCurrent: true, counts: NO_SENDS },
    ],
  });
  const content = await rpc().getTemplatePreview({
    templateKey: "auth.two-factor-code",
    contentHash,
    locale: "zh-CN",
  });
  expect(content.subject).toBe("您的 Tenon 验证码");
  expect(content.html).toContain(
    `src="${runtime.config.EMAIL_ASSET_BASE_URL}/brand/email/logo.v2.png"`,
  );
  expect(content.html).toContain("123456");
  expect(content.text).toContain("123456");
  expect(`${content.html}${content.text}`).not.toMatch(/\{\{\w+\}\}/);
  // Reading never registers a version.
  expect(await runtime.db.select().from(emailTemplateVersions)).toStrictEqual([]);
});

it("names the configured provider kind", async () => {
  const withLog = createTestRuntime({
    databaseUrl: runtime.config.DATABASE_URL,
    emailLog: silentLog,
  });
  try {
    expect((await rpc(withLog).listTemplates({})).provider).toBe("log");
  } finally {
    await withLog.pool.end();
  }
  const resend = {
    ...runtime.config,
    EMAIL_PROVIDER: "resend" as const,
    RESEND_API_KEY: "re_test",
    EMAIL_FROM: "Tenon <no-reply@example.test>",
  };
  const page = await listEmailTemplates(
    runtime.db,
    resend,
    emailTemplateSearchConfig.offsetInput.parse({}),
  );
  expect(page.provider).toBe("resend");
});

it("pages the templates in memory by key, correcting a page past the end", async () => {
  const read = async (input: Parameters<ReturnType<typeof rpc>["listTemplates"]>[0]) => {
    const page = await rpc().listTemplates(input);
    return { keys: page.items.map((item) => item.templateKey), pagination: page.pagination };
  };
  await expect(read({ pageSize: 2 })).resolves.toStrictEqual({
    keys: ["auth.password-reset", "auth.two-factor-code"],
    pagination: {
      page: 1,
      pageSize: 2,
      total: 5,
      pageCount: 3,
      hasNextPage: true,
      hasPreviousPage: false,
    },
  });
  await expect(read({ pageSize: 2, page: 3 })).resolves.toStrictEqual({
    keys: ["user.welcome"],
    pagination: {
      page: 3,
      pageSize: 2,
      total: 5,
      pageCount: 3,
      hasNextPage: false,
      hasPreviousPage: true,
    },
  });
  await expect(read({ page: 2 })).resolves.toMatchObject({
    keys: SORTED_KEYS,
    pagination: { page: 1, pageCount: 1 },
  });
  await expect(read({ sort: "-templateKey", pageSize: 2 })).resolves.toMatchObject({
    keys: ["user.welcome", "user.password-reset"],
  });
  // No field takes a keyword, so a keyword matches nothing.
  await expect(read({ q: "welcome" })).resolves.toStrictEqual({
    keys: [],
    pagination: {
      page: 1,
      pageSize: 20,
      total: 0,
      pageCount: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  });
  const cursor = await raw("listTemplates", { pagination: "cursor" });
  expect(cursor.status).toBe(400);
  expect(cursor.body).toMatchObject({ json: { code: "BAD_REQUEST" } });
});

it("counts each version's sends by the delivery log's status and lists versions newest first", async () => {
  const current = emailTemplates["user.welcome"];
  const older = await insertVersion("user.welcome", {
    commitHash: "b".repeat(40),
    createdAt: new Date("2026-10-01T00:00:00Z"),
  });
  await insertVersion("user.welcome", {
    contentHash: current.contentHash,
    commitHash: "c".repeat(40),
    createdAt: new Date("2026-11-01T00:00:00Z"),
  });
  const failed = { status: "failed", failureKind: "quota" } as const;
  await insertSend(older.contentHash);
  await insertSend(older.contentHash, {}, ["sent", "delivered"]);
  await insertSend(older.contentHash, {}, ["bounced"]);
  await insertSend(older.contentHash, {}, ["delivered", "complained"]);
  await insertSend(older.contentHash, failed);
  await insertSend(older.contentHash, failed, ["delivery-failed"]);
  await insertSend(current.contentHash, {}, ["delivered"]);
  // Still sending only within its first minute, so it is also the latest send.
  const sending = await insertSend(older.contentHash, { status: "sending" });
  const lastSentAt = sending.createdAt.toISOString();

  await expect(rpc().getTemplate({ templateKey: "user.welcome" })).resolves.toStrictEqual({
    templateKey: "user.welcome",
    status: "active",
    currentContentHash: current.contentHash,
    lastSentAt,
    versions: [
      {
        contentHash: current.contentHash,
        registeredAt: "2026-11-01T00:00:00.000Z",
        commitHash: "c".repeat(40),
        isCurrent: true,
        counts: { sent: 1, delivered: 1, bouncedOrComplained: 0, failed: 0 },
      },
      {
        contentHash: older.contentHash,
        registeredAt: "2026-10-01T00:00:00.000Z",
        commitHash: "b".repeat(40),
        isCurrent: false,
        counts: { sent: 7, delivered: 1, bouncedOrComplained: 2, failed: 2 },
      },
    ],
  });
  const page = await rpc().listTemplates({});
  expect(page.items.find((item) => item.templateKey === "user.welcome")).toStrictEqual({
    id: "user.welcome",
    templateKey: "user.welcome",
    status: "active",
    currentContentHash: current.contentHash,
    isCurrentVersionRegistered: true,
    versionCount: 2,
    lastSentAt,
  });
});

it("previews a stored version with sample values, today's asset base URL and escaped HTML", async () => {
  const placeholders = {
    subject: "Old {{url}}",
    html: '<img src="{{assetBaseUrl}}/logo.png"><a href="{{url}}">{{code}}</a> {{unknownName}}',
    text: "Old {{url}} {{code}} {{assetBaseUrl}} {{unknownName}}",
  };
  const older = await insertVersion("auth.password-reset", {
    content: { en: placeholders, "zh-CN": placeholders },
  });
  const input = {
    templateKey: "auth.password-reset",
    contentHash: older.contentHash,
    locale: "en",
  } as const;
  const assetBaseUrl = runtime.config.EMAIL_ASSET_BASE_URL;
  await expect(rpc().getTemplatePreview(input)).resolves.toStrictEqual({
    subject: "Old https://example.com/link",
    html: `<img src="${assetBaseUrl}/logo.png"><a href="https://example.com/link">123456</a> {{unknownName}}`,
    text: `Old https://example.com/link 123456 ${assetBaseUrl} {{unknownName}}`,
  });
  const escaped = await getEmailTemplatePreview(
    runtime.db,
    { ...runtime.config, EMAIL_ASSET_BASE_URL: "https://cdn.example.test/a&b" },
    input,
  );
  expect(escaped.html).toContain('src="https://cdn.example.test/a&amp;b/logo.png"');
  expect(escaped.text).toContain("https://cdn.example.test/a&b {{unknownName}}");

  const testEmail = await rpc().getTemplatePreview({
    templateKey: "email.test",
    contentHash: emailTemplates["email.test"].contentHash,
    locale: "en",
  });
  expect(testEmail.subject).toBe("Tenon test email");
  expect(testEmail.text).toContain("Sent at 2026-01-01 09:00 UTC by Tenon.");

  const missing = [
    { ...input, contentHash: emailTemplates["user.welcome"].contentHash },
    { ...input, contentHash: "0".repeat(64) },
    { ...input, templateKey: "user.unknown" },
  ];
  expect(missing).toHaveLength(3);
  for (const item of missing) {
    const response = await raw("getTemplatePreview", item);
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ json: { code: "NOT_FOUND" } });
  }
  expect(await raw("getTemplate", { templateKey: "user.unknown" })).toMatchObject({
    status: 404,
    body: { json: { code: "NOT_FOUND" } },
  });
  expect(await raw("getTemplatePreview", { ...input, locale: "fr" })).toMatchObject({
    status: 400,
    body: { json: { code: "BAD_REQUEST" } },
  });
  expect(await raw("getTemplate", {})).toMatchObject({
    status: 400,
    body: { json: { code: "BAD_REQUEST" } },
  });
});
