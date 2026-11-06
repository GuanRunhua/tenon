import { beforeAll, expect, it } from "vite-plus/test";

import { createTestRuntime } from "#test/runtime.ts";
import { emailTemplates } from "@tenon/email-templates";

import {
  ensureEmailTemplateVersion,
  registerEmailTemplateVersions,
} from "./email-template-version.service.ts";

let runtime: ReturnType<typeof createTestRuntime>;

beforeAll(() => {
  runtime = createTestRuntime();
  return () => runtime.pool.end();
});

it("keeps runtime provenance null when a later release registers the same version", async () => {
  const template = emailTemplates["auth.password-reset"];
  const version = {
    templateKey: "auth.password-reset",
    contentHash: crypto.randomUUID().replaceAll("-", "").repeat(2),
    hashFormat: template.hashFormat,
    content: template.content,
    variables: template.jsonSchema,
  };
  expect(await ensureEmailTemplateVersion(runtime.db, version)).toBe(true);
  expect(await registerEmailTemplateVersions(runtime.db, [version], "a".repeat(40))).toBe(0);
  const row = await runtime.db.query.emailTemplateVersions.findFirst({
    where: { contentHash: version.contentHash },
  });
  expect(row).toMatchObject({ ...version, commitHash: null });
});

it("validates both locales and every content part before writing any versions", async () => {
  const template = emailTemplates["user.welcome"];
  const valid = {
    templateKey: "user.welcome",
    contentHash: crypto.randomUUID().replaceAll("-", "").repeat(2),
    hashFormat: template.hashFormat,
    content: template.content,
    variables: template.jsonSchema,
  };
  const invalid = [
    null,
    { en: template.content.en },
    { ...template.content, en: null },
    { ...template.content, "zh-CN": { ...template.content["zh-CN"], html: "" } },
    { ...template.content, en: { ...template.content.en, subject: 42 } },
  ];
  expect(invalid).toHaveLength(5);
  for (const content of invalid) {
    const version = {
      ...valid,
      contentHash: crypto.randomUUID().replaceAll("-", "").repeat(2),
      content,
    };
    await expect(
      registerEmailTemplateVersions(runtime.db, [valid, version], "a".repeat(40)),
    ).rejects.toMatchObject({ name: "ZodError" });
    await expect(ensureEmailTemplateVersion(runtime.db, version)).rejects.toMatchObject({
      name: "ZodError",
    });
    expect(
      await runtime.db.query.emailTemplateVersions.findFirst({
        where: { contentHash: version.contentHash },
      }),
    ).toBeUndefined();
  }
  expect(
    await runtime.db.query.emailTemplateVersions.findFirst({
      where: { contentHash: valid.contentHash },
    }),
  ).toBeUndefined();
});

it("registers release versions and leaves the first registration unchanged on repeat", async () => {
  const template = emailTemplates["user.welcome"];
  const version = {
    templateKey: "user.welcome",
    contentHash: crypto.randomUUID().replaceAll("-", "").repeat(2),
    hashFormat: template.hashFormat,
    content: template.content,
    variables: template.jsonSchema,
  };
  expect(await registerEmailTemplateVersions(runtime.db, [version], "a".repeat(40))).toBe(1);
  expect(
    await registerEmailTemplateVersions(
      runtime.db,
      [
        {
          ...version,
          content: {
            ...template.content,
            en: { ...template.content.en, subject: "Revised subject" },
          },
          variables: { type: "object" },
        },
      ],
      "b".repeat(40),
    ),
  ).toBe(0);
  const rows = await runtime.db.query.emailTemplateVersions.findMany({
    where: { contentHash: version.contentHash },
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ ...version, commitHash: "a".repeat(40) });
});
