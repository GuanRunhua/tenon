import { inject } from "vite-plus/test";

import { createAuth } from "#/infra/auth/auth.factory.ts";
import { DEMO_ACTOR_ID } from "#/infra/auth/constants/demo-identity.constants.ts";
import { loadConfig } from "#/infra/config/config.loader.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { registerEmailTemplateVersions } from "#/modules/email/services/email-template-version.service.ts";
import { emailTemplates } from "@tenon/email-templates";

import { TEST_ORIGIN } from "./runtime.ts";

// Use the same public input and seed prerequisites in app and Worker tests.
export function getDemoTestBindings(databaseUrl: string) {
  return {
    DATABASE_URL: databaseUrl,
    BETTER_AUTH_URL: TEST_ORIGIN,
    BETTER_AUTH_SECRET: inject("authSecret"),
    APP_ENV: "test",
    APP_VERSION: "demo-test",
    APP_COMMIT: "demo-commit",
    TRUSTED_IP_HEADER: "x-real-ip",
    LOG_LEVEL: "error",
    DEMO_ACTOR_ID,
  };
}

// Register the templates by their code hashes, as the operator command does.
export async function registerDemoTestTemplates(db: DbExecutor) {
  await registerEmailTemplateVersions(
    db,
    Object.entries(emailTemplates).map(([templateKey, template]) => ({
      templateKey,
      contentHash: template.contentHash,
      hashFormat: template.hashFormat,
      content: template.content,
      variables: template.jsonSchema,
    })),
    "1".repeat(40),
  );
}

// Tests use the real password format and strict configuration without starting a listener.
export function createDemoTestAuth(db: Parameters<typeof createAuth>[0], databaseUrl: string) {
  const config = loadConfig(getDemoTestBindings(databaseUrl), "demo");
  return { config, auth: createAuth(db, config, undefined) };
}
