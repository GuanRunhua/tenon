import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { emailTemplateVersions } from "#/infra/db/schema/email.table.ts";
import { emailTemplateContentSchema } from "#/modules/email/schemas/email-template-version.schema.ts";

type EmailTemplateVersionInput = Pick<
  typeof emailTemplateVersions.$inferInsert,
  "templateKey" | "contentHash" | "hashFormat" | "content" | "variables"
>;

export async function registerEmailTemplateVersions(
  db: DbExecutor,
  versions: readonly EmailTemplateVersionInput[],
  commitHash: string,
): Promise<number> {
  const inserted = await db
    .insert(emailTemplateVersions)
    .values(
      versions.map((version) => ({
        ...version,
        content: emailTemplateContentSchema.parse(version.content),
        commitHash,
      })),
    )
    .onConflictDoNothing({ target: emailTemplateVersions.contentHash })
    .returning({ id: emailTemplateVersions.id });
  const registered = await db.query.emailTemplateVersions.findMany({
    columns: { contentHash: true },
    where: { contentHash: { in: versions.map((version) => version.contentHash) } },
  });
  const registeredHashes = new Set(registered.map((version) => version.contentHash));
  if (versions.some((version) => !registeredHashes.has(version.contentHash))) {
    throw new Error("Email template version registration is incomplete");
  }
  return inserted.length;
}

export async function ensureEmailTemplateVersion(
  db: DbExecutor,
  version: EmailTemplateVersionInput,
): Promise<boolean> {
  const inserted = await db
    .insert(emailTemplateVersions)
    .values({
      ...version,
      content: emailTemplateContentSchema.parse(version.content),
      commitHash: null,
    })
    .onConflictDoNothing({ target: emailTemplateVersions.contentHash })
    .returning({ id: emailTemplateVersions.id });
  return inserted.length > 0;
}
