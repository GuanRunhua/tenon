import { desc, eq, sql } from "drizzle-orm";
import { QueryBuilder } from "drizzle-orm/pg-core";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { emailEvents, emailMessages } from "#/infra/db/schema/email.table.ts";
import { createListQuery } from "#/infra/list-query/list-query.base.ts";
import { emailMessageSchema, emailMessageSearchConfig, VALUE_TYPES } from "@tenon/contracts";
import type { ListEmailMessagesInput } from "@tenon/contracts";

const EMAIL_MESSAGE_LIST = createListQuery(emailMessageSearchConfig, emailMessages, (table) => ({
  id: table.id,
  createdAt: table.createdAt,
  templateKey: table.templateKey,
  recipient: table.recipient,
  status: { type: VALUE_TYPES.ENUM, expression: getEmailMessageDisplayStatus(table) },
}));

// What a reader sees: the latest delivery event by the event's own time; without one, the send
// status, where a record still sending after a minute has lost its outcome. The status filter,
// each row's value and the template version counts share this one expression, so a row always
// matches the filter that found it and the counts match the delivery log.
export function getEmailMessageDisplayStatus(table: typeof emailMessages) {
  const latestEvent = new QueryBuilder()
    .select({ type: emailEvents.type })
    .from(emailEvents)
    .where(eq(emailEvents.emailMessageId, table.id))
    .orderBy(desc(emailEvents.occurredAt), desc(emailEvents.id))
    .limit(1);
  return sql<string>`coalesce(${latestEvent}, case ${table.status} when 'sent' then 'submitted' when 'failed' then 'send-failed' else case when ${table.createdAt} > statement_timestamp() - interval '1 minute' then 'sending' else 'unknown' end end)`;
}

// Reading the delivery log changes nothing and names the user by current values, like the operation log.
export async function listEmailMessages(db: DbExecutor, input: ListEmailMessagesInput) {
  return await EMAIL_MESSAGE_LIST.paginateCursor(input, {
    scope: () => undefined,
    rows: async ({ where, orderBy, limit, cursorValue }) => {
      const rows = await db.query.emailMessages.findMany({
        with: {
          user: { columns: { name: true, deletedAt: true } },
          events: {
            columns: {
              type: true,
              occurredAt: true,
              reasonType: true,
              reasonSubType: true,
              reason: true,
            },
            orderBy: { occurredAt: "asc", id: "asc" },
          },
        },
        // The extra cannot be named `status`: it would replace the stored send status.
        extras: { cursorValue, displayStatus: getEmailMessageDisplayStatus },
        where: { RAW: where },
        orderBy,
        limit,
      });
      return rows.map((row) => ({
        item: {
          id: row.id,
          createdAt: row.createdAt.toISOString(),
          finishedAt: row.finishedAt?.toISOString() ?? null,
          recipient: row.recipient,
          userId: row.userId,
          userName: row.user?.name ?? null,
          isUserDeleted: row.user !== null && row.user.deletedAt !== null,
          // Stored text is validated once, so an unknown key or status is an internal error.
          templateKey: emailMessageSchema.shape.templateKey.parse(row.templateKey),
          templateContentHash: row.templateContentHash,
          locale: row.locale,
          status: emailMessageSchema.shape.status.parse(row.displayStatus),
          sendStatus: row.status,
          failureKind: row.failureKind,
          failureCode: row.failureCode,
          attempts: row.attempts,
          providerMessageId: row.providerMessageId,
          requestId: row.requestId,
          commitHash: row.commitHash,
          idempotencyKey: row.idempotencyKey,
          events: row.events.map((event) => ({
            ...event,
            occurredAt: event.occurredAt.toISOString(),
          })),
        },
        cursorValue: row.cursorValue,
      }));
    },
    exists: async (where) =>
      (
        await db
          .select({ id: emailMessages.id })
          .from(emailMessages)
          .where(where(emailMessages))
          .limit(1)
      ).length > 0,
  });
}
