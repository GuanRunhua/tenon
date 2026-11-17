import { count, eq, max, sql } from "drizzle-orm";

import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { emailMessages, emailTemplateVersions } from "#/infra/db/schema/email.table.ts";
import { emailTemplateContentSchema } from "#/modules/email/schemas/email-template-version.schema.ts";
import { getEmailMessageStatus } from "#/modules/email/services/email-message-list.service.ts";
import { EMAIL_TEMPLATE_KEYS } from "@tenon/contracts";
import type {
  EmailTemplateKey,
  GetEmailTemplateContentInput,
  GetEmailTemplateInput,
  ListEmailTemplatesInput,
} from "@tenon/contracts";
import { emailTemplates } from "@tenon/email-templates";
import { TENON_ERRORS, TenonNotFoundException } from "@tenon/exceptions";

// Previews show these in place of a send's own values, so no real link or code is ever displayed.
const EMAIL_SAMPLE_VALUES = new Map([
  ["url", "https://example.com/link"],
  ["code", "123456"],
  ["sentAt", "2026-01-01 09:00 UTC"],
  ["senderName", "Tenon"],
]);
const NO_SENDS = { sent: 0, delivered: 0, bouncedOrComplained: 0, failed: 0 };

// The code's current version of a template; a retired key, listed but gone from the code, has none.
function getCurrentVersion(templateKey: EmailTemplateKey) {
  const templates: Partial<typeof emailTemplates> = emailTemplates;
  return templates[templateKey];
}

// Any text may name a template; only a listed key can have versions.
function findTemplateKey(value: string) {
  return EMAIL_TEMPLATE_KEYS.find((key) => key === value);
}

// Every listed key with a version, stored or current, sorted by key and paged in memory: there is
// one row per template, so the list never grows beyond the key list.
export async function listEmailTemplates(
  db: DbExecutor,
  config: Config,
  input: ListEmailTemplatesInput,
) {
  const [versions, sends] = await Promise.all([
    db
      .select({
        templateKey: emailTemplateVersions.templateKey,
        contentHash: emailTemplateVersions.contentHash,
      })
      .from(emailTemplateVersions),
    db
      .select({ templateKey: emailMessages.templateKey, lastSentAt: max(emailMessages.createdAt) })
      .from(emailMessages)
      .groupBy(emailMessages.templateKey),
  ]);
  const items = EMAIL_TEMPLATE_KEYS.map((templateKey) => {
    const current = getCurrentVersion(templateKey);
    const stored = versions.filter((version) => version.templateKey === templateKey);
    const currentRegistered = stored.some(
      (version) => version.contentHash === current?.contentHash,
    );
    const lastSentAt = sends.find((send) => send.templateKey === templateKey)?.lastSentAt;
    return {
      id: templateKey,
      templateKey,
      status: current ? ("active" as const) : ("retired" as const),
      currentContentHash: current?.contentHash ?? null,
      currentRegistered,
      versionCount: stored.length + (current && !currentRegistered ? 1 : 0),
      lastSentAt: lastSentAt?.toISOString() ?? null,
    };
  })
    .filter((item) => item.versionCount > 0)
    .toSorted((left, right) => left.templateKey.localeCompare(right.templateKey));
  const sorted = input.sort === "templateKey" ? items : items.toReversed();
  // No field takes a keyword, so one matches nothing, as in the shared list query.
  const matched = input.q === undefined ? sorted : [];
  const total = matched.length;
  const pageCount = Math.ceil(total / input.pageSize);
  // Like the shared offset pagination: an empty list reads page 1, a page past the end the last.
  const page = Math.min(input.page, Math.max(pageCount, 1));
  return {
    items: matched.slice((page - 1) * input.pageSize, page * input.pageSize),
    pagination: {
      page,
      pageSize: input.pageSize,
      total,
      pageCount,
      hasNextPage: page < pageCount,
      hasPreviousPage: page > 1,
    },
    provider: config.EMAIL_PROVIDER ?? null,
  };
}

// A template's versions newest first, the code's unregistered current version on top, each with
// all-time send counts by the delivery log's status.
export async function getEmailTemplate(db: DbExecutor, input: GetEmailTemplateInput) {
  const templateKey = findTemplateKey(input.templateKey);
  if (templateKey === undefined) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  const current = getCurrentVersion(templateKey);
  const status = getEmailMessageStatus(emailMessages);
  const [stored, sends] = await Promise.all([
    db.query.emailTemplateVersions.findMany({
      columns: { contentHash: true, commitHash: true, createdAt: true },
      where: { templateKey },
      orderBy: { createdAt: "desc", id: "desc" },
    }),
    db
      .select({
        contentHash: emailMessages.templateContentHash,
        sent: count(),
        delivered: sql<number>`count(*) filter (where ${status} = 'delivered')`.mapWith(Number),
        bouncedOrComplained:
          sql<number>`count(*) filter (where ${status} in ('bounced', 'complained'))`.mapWith(
            Number,
          ),
        failed:
          sql<number>`count(*) filter (where ${status} in ('send-failed', 'delivery-failed'))`.mapWith(
            Number,
          ),
        lastSentAt: max(emailMessages.createdAt),
      })
      .from(emailMessages)
      .where(eq(emailMessages.templateKey, templateKey))
      .groupBy(emailMessages.templateContentHash),
  ]);
  const unregistered =
    current && !stored.some((version) => version.contentHash === current.contentHash)
      ? [{ contentHash: current.contentHash, registeredAt: null, commitHash: null }]
      : [];
  const versions = [
    ...unregistered,
    ...stored.map((version) => ({
      contentHash: version.contentHash,
      registeredAt: version.createdAt.toISOString(),
      commitHash: version.commitHash,
    })),
  ];
  if (versions.length === 0) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  const lastSentAt = sends
    .flatMap((send) => (send.lastSentAt ? [send.lastSentAt] : []))
    .reduce<Date | null>((latest, sentAt) => (latest && latest > sentAt ? latest : sentAt), null);
  return {
    templateKey,
    status: current ? ("active" as const) : ("retired" as const),
    currentContentHash: current?.contentHash ?? null,
    lastSentAt: lastSentAt?.toISOString() ?? null,
    versions: versions.map((version) => {
      const send = sends.find((row) => row.contentHash === version.contentHash);
      return {
        ...version,
        isCurrent: version.contentHash === current?.contentHash,
        counts: send
          ? {
              sent: send.sent,
              delivered: send.delivered,
              bouncedOrComplained: send.bouncedOrComplained,
              failed: send.failed,
            }
          : NO_SENDS,
      };
    }),
  };
}

// One version's content in one language, with today's asset base URL and sample values filled in.
export async function getEmailTemplateContent(
  db: DbExecutor,
  config: Config,
  input: GetEmailTemplateContentInput,
) {
  const templateKey = findTemplateKey(input.templateKey);
  if (templateKey === undefined) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  const content = await loadVersionContent(db, templateKey, input.contentHash);
  const { subject, html, text } = content[input.locale];
  const fill = (value: string, format: (sample: string) => string = (sample) => sample) =>
    value.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) => {
      const sample =
        name === "assetBaseUrl" ? config.EMAIL_ASSET_BASE_URL : EMAIL_SAMPLE_VALUES.get(name);
      return sample === undefined ? placeholder : format(sample);
    });
  return { subject: fill(subject), html: fill(html, escapeHtml), text: fill(text) };
}

// The code serves its current version, registered or not; older versions come from their rows.
async function loadVersionContent(
  db: DbExecutor,
  templateKey: EmailTemplateKey,
  contentHash: string,
) {
  const current = getCurrentVersion(templateKey);
  if (current?.contentHash === contentHash) {
    return current.content;
  }
  const stored = await db.query.emailTemplateVersions.findFirst({
    columns: { content: true },
    where: { templateKey, contentHash },
  });
  if (!stored) {
    throw new TenonNotFoundException(TENON_ERRORS.NOT_FOUND);
  }
  return emailTemplateContentSchema.parse(stored.content);
}

// Matches the sender's escaping, so a sample reads in the preview as it would in a sent email.
function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;");
}
