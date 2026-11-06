import { execFileSync } from "node:child_process";

import { Pool } from "pg";
import { z } from "zod";

import { createDb } from "#/infra/db/db.factory.ts";
import { createLogger } from "#/infra/log/logger.factory.ts";
import { registerEmailTemplateVersions } from "#/modules/email/services/email-template-version.service.ts";
import { emailTemplates } from "@tenon/email-templates";

const log = createLogger({
  requestId: "register-email-templates",
  level: "info",
  service: "tenon-api",
  runtime: "node",
});
const databaseUrl = z.url({ protocol: /^postgres(ql)?$/ }).safeParse(process.env.DATABASE_URL);
if (!databaseUrl.success) {
  log.error("Invalid DATABASE_URL");
  process.exit(1);
}

const pool = new Pool({ connectionString: databaseUrl.data });
try {
  const commitHash = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const versions = Object.entries(emailTemplates).map(([templateKey, template]) => ({
    templateKey,
    contentHash: template.contentHash,
    hashFormat: template.hashFormat,
    content: template.content,
    variables: template.jsonSchema,
  }));
  const db = createDb(pool);
  const registered = await db.transaction((tx) =>
    registerEmailTemplateVersions(tx, versions, commitHash),
  );
  log.info("Email templates registered and verified", {
    registered,
    templates: versions.length,
    commit: commitHash,
  });
} catch (error) {
  log.error("Email template registration failed", { error });
  process.exitCode = 1;
} finally {
  await pool.end();
}
