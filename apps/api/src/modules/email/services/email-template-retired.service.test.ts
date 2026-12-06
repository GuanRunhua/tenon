import { afterAll, beforeAll, expect, inject, it, vi } from "vite-plus/test";

import { emailTemplateVersions } from "#/infra/db/schema/email.table.ts";
import { createTestDatabase } from "#test/database.ts";
import { createTestRuntime } from "#test/runtime.ts";
import { emailTemplateSearchConfig } from "@tenon/contracts";
import type * as EmailTemplatesModule from "@tenon/email-templates";

import {
  getEmailTemplate,
  getEmailTemplatePreview,
  listEmailTemplates,
} from "./email-template.service.ts";

// Two listed keys leave the code: one keeps a stored version, the other never had one.
vi.mock("@tenon/email-templates", async (importOriginal) => {
  const original = await importOriginal<typeof EmailTemplatesModule>();
  const {
    "user.password-reset": _retired,
    "auth.two-factor-code": _retiredWithoutVersions,
    ...emailTemplates
  } = original.emailTemplates;
  return { ...original, emailTemplates };
});

// The list reads whole tables, so this file owns its database.
let runtime: ReturnType<typeof createTestRuntime>;
let dropDatabase: () => Promise<void>;

beforeAll(async () => {
  const database = await createTestDatabase(inject("databaseServerUrl"));
  dropDatabase = database.drop;
  runtime = createTestRuntime({ databaseUrl: database.url });
});

afterAll(async () => {
  try {
    await runtime.pool.end();
  } finally {
    await dropDatabase();
  }
});

it("lists a retired key with its stored versions and no current version", async () => {
  const { emailTemplates } =
    await vi.importActual<typeof EmailTemplatesModule>("@tenon/email-templates");
  const retired = emailTemplates["user.password-reset"];
  const [stored] = await runtime.db
    .insert(emailTemplateVersions)
    .values({
      templateKey: "user.password-reset",
      contentHash: crypto.randomUUID().replaceAll("-", "").repeat(2),
      hashFormat: 1,
      content: retired.content,
      variables: {},
    })
    .returning();
  if (!stored) {
    throw new Error("Expected a template version");
  }
  const page = await listEmailTemplates(
    runtime.db,
    runtime.config,
    emailTemplateSearchConfig.offsetInput.parse({}),
  );
  expect(page.items.map((item) => item.templateKey)).toStrictEqual([
    "auth.password-reset",
    "email.test",
    "user.password-reset",
    "user.welcome",
  ]);
  expect(page.items.find((item) => item.templateKey === "user.password-reset")).toStrictEqual({
    id: "user.password-reset",
    templateKey: "user.password-reset",
    status: "retired",
    currentContentHash: null,
    isCurrentVersionRegistered: false,
    versionCount: 1,
    lastSentAt: null,
  });
  await expect(
    getEmailTemplate(runtime.db, { templateKey: "user.password-reset" }),
  ).resolves.toStrictEqual({
    templateKey: "user.password-reset",
    status: "retired",
    currentContentHash: null,
    lastSentAt: null,
    versions: [
      {
        contentHash: stored.contentHash,
        registeredAt: stored.createdAt.toISOString(),
        commitHash: null,
        isCurrent: false,
        counts: { sent: 0, delivered: 0, bouncedOrComplained: 0, failed: 0 },
      },
    ],
  });
  await expect(
    getEmailTemplate(runtime.db, { templateKey: "auth.two-factor-code" }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
  const contentInput = { templateKey: "user.password-reset", locale: "en" } as const;
  await expect(
    getEmailTemplatePreview(runtime.db, runtime.config, {
      ...contentInput,
      contentHash: stored.contentHash,
    }),
  ).resolves.toMatchObject({ subject: retired.content.en.subject });
  await expect(
    getEmailTemplatePreview(runtime.db, runtime.config, {
      ...contentInput,
      contentHash: retired.contentHash,
    }),
  ).rejects.toMatchObject({ code: "NOT_FOUND" });
});
