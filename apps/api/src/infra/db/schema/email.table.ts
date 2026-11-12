import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTableCreator,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth.table.ts";

const pgTable = pgTableCreator((name) => name, "snake_case");

export const emailTemplateVersions = pgTable(
  "email_template_versions",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    templateKey: text().notNull(),
    contentHash: text().notNull().unique("email_template_versions_content_hash_key"),
    hashFormat: smallint().notNull(),
    content: jsonb().notNull(),
    variables: jsonb().notNull(),
    commitHash: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "email_template_versions_template_key_check",
      sql`coalesce(${table.templateKey} ~ '^[a-z0-9]+(-[a-z0-9]+)*\\.[a-z0-9]+(-[a-z0-9]+)*$' and length(${table.templateKey}) <= 64, false)`,
    ),
    check(
      "email_template_versions_content_hash_check",
      sql`coalesce(${table.contentHash} ~ '^[0-9a-f]{64}$', false)`,
    ),
    check(
      "email_template_versions_content_check",
      sql`coalesce(
        jsonb_typeof(${table.content}) = 'object'
        and jsonb_typeof(${table.content}->'en') = 'object'
        and jsonb_typeof(${table.content}->'zh-CN') = 'object'
        and jsonb_typeof(${table.content}#>'{en,subject}') = 'string'
        and jsonb_typeof(${table.content}#>'{en,html}') = 'string'
        and jsonb_typeof(${table.content}#>'{en,text}') = 'string'
        and jsonb_typeof(${table.content}#>'{zh-CN,subject}') = 'string'
        and jsonb_typeof(${table.content}#>'{zh-CN,html}') = 'string'
        and jsonb_typeof(${table.content}#>'{zh-CN,text}') = 'string'
        and length(${table.content}#>>'{en,subject}') > 0
        and length(${table.content}#>>'{en,html}') > 0
        and length(${table.content}#>>'{en,text}') > 0
        and length(${table.content}#>>'{zh-CN,subject}') > 0
        and length(${table.content}#>>'{zh-CN,html}') > 0
        and length(${table.content}#>>'{zh-CN,text}') > 0
        and octet_length(${table.content}::text) <= 1048576,
        false
      )`,
    ),
    check(
      "email_template_versions_variables_check",
      sql`coalesce(jsonb_typeof(${table.variables}) = 'object', false)`,
    ),
    check(
      "email_template_versions_commit_hash_check",
      sql`coalesce(${table.commitHash} is null or ${table.commitHash} ~ '^[0-9a-f]{40}$', false)`,
    ),
    index("email_template_versions_template_key_created_at_id_idx").on(
      table.templateKey,
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
  ],
);

export const emailMessages = pgTable(
  "email_messages",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    idempotencyKey: text().notNull().unique("email_messages_idempotency_key_key"),
    templateKey: text().notNull(),
    templateContentHash: text().notNull(),
    locale: text({ enum: ["en", "zh-CN"] }).notNull(),
    userId: uuid(),
    recipient: text().notNull(),
    status: text({ enum: ["sending", "sent", "failed"] }).notNull(),
    failureKind: text({ enum: ["transient", "rate-limited", "quota", "rejected"] }),
    failureCode: text(),
    attempts: smallint().notNull().default(0),
    providerMessageId: text(),
    commitHash: text().notNull(),
    requestId: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: "email_messages_template_content_hash_fkey",
      columns: [table.templateContentHash],
      foreignColumns: [emailTemplateVersions.contentHash],
    }).onDelete("restrict"),
    foreignKey({
      name: "email_messages_user_id_fkey",
      columns: [table.userId],
      foreignColumns: [users.id],
    }).onDelete("set null"),
    check(
      "email_messages_idempotency_key_check",
      sql`coalesce(length(${table.idempotencyKey}) <= 256, false)`,
    ),
    check("email_messages_locale_check", sql`coalesce(${table.locale} in ('en', 'zh-CN'), false)`),
    check(
      "email_messages_status_check",
      sql`coalesce(${table.status} in ('sending', 'sent', 'failed'), false)`,
    ),
    check(
      "email_messages_failure_kind_check",
      sql`coalesce(${table.failureKind} is null or ${table.failureKind} in ('transient', 'rate-limited', 'quota', 'rejected'), false)`,
    ),
    index("email_messages_user_id_template_key_created_at_idx").on(
      table.userId,
      table.templateKey,
      table.createdAt.desc().nullsFirst(),
    ),
    index("email_messages_template_content_hash_status_idx").on(
      table.templateContentHash,
      table.status,
    ),
    index("email_messages_created_at_id_idx").on(
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    index("email_messages_provider_message_id_idx").on(table.providerMessageId),
  ],
);

// One row per delivery event a provider reports. Events never change their message's status and
// leave with it; the reason columns hold the provider's own words, never message content.
export const emailEvents = pgTable(
  "email_events",
  {
    id: uuid()
      .primaryKey()
      .default(sql`uuidv7()`),
    emailMessageId: uuid().notNull(),
    providerEventId: text().notNull().unique("email_events_provider_event_id_key"),
    type: text({
      enum: [
        "sent",
        "delivered",
        "delivery-delayed",
        "bounced",
        "complained",
        "delivery-failed",
        "suppressed",
      ],
    }).notNull(),
    occurredAt: timestamp({ withTimezone: true }).notNull(),
    reasonType: text(),
    reasonSubType: text(),
    reason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "email_events_email_message_id_fkey",
      columns: [table.emailMessageId],
      foreignColumns: [emailMessages.id],
    }).onDelete("cascade"),
    check(
      "email_events_provider_event_id_check",
      sql`coalesce(length(${table.providerEventId}) <= 256, false)`,
    ),
    check(
      "email_events_type_check",
      sql`coalesce(${table.type} in ('sent', 'delivered', 'delivery-delayed', 'bounced', 'complained', 'delivery-failed', 'suppressed'), false)`,
    ),
    check(
      "email_events_reason_type_check",
      sql`coalesce(${table.reasonType} is null or length(${table.reasonType}) <= 64, false)`,
    ),
    check(
      "email_events_reason_sub_type_check",
      sql`coalesce(${table.reasonSubType} is null or length(${table.reasonSubType}) <= 64, false)`,
    ),
    check(
      "email_events_reason_check",
      sql`coalesce(${table.reason} is null or length(${table.reason}) <= 1000, false)`,
    ),
    index("email_events_email_message_id_occurred_at_id_idx").on(
      table.emailMessageId,
      table.occurredAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
  ],
);
