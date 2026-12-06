import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { emailMessages } from "#/infra/db/schema/email.table.ts";
import { ensureEmailTemplateVersion } from "#/modules/email/services/email-template-version.service.ts";
import type { EmailTemplateKey } from "@tenon/contracts";
import { emailTemplates } from "@tenon/email-templates";

// Inserts one delivery log entry under a template version of its own, so test files that run in parallel
// never share a version row. `values` replace the defaults of a message the provider accepted.
export async function seedEmailMessage(
  db: DbExecutor,
  values: Partial<typeof emailMessages.$inferInsert> & { templateKey?: EmailTemplateKey } = {},
) {
  const templateKey = values.templateKey ?? "user.welcome";
  const template = emailTemplates[templateKey];
  const templateContentHash = crypto.randomUUID().replaceAll("-", "").repeat(2);
  await ensureEmailTemplateVersion(db, {
    templateKey,
    contentHash: templateContentHash,
    hashFormat: template.hashFormat,
    content: template.content,
    variables: template.jsonSchema,
  });
  const [message] = await db
    .insert(emailMessages)
    .values({
      idempotencyKey: crypto.randomUUID(),
      templateKey,
      templateContentHash,
      locale: "en",
      recipient: "person@example.test",
      status: "sent",
      attempts: 1,
      providerMessageId: crypto.randomUUID(),
      commitHash: "test",
      finishedAt: new Date(),
      ...values,
    })
    .returning();
  if (!message) {
    throw new Error("Expected an email message");
  }
  return message;
}
