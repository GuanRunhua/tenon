import { eq } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { emailEvents, emailMessages } from "#/infra/db/schema/email.table.ts";
import type { EmailEventInput } from "#/infra/email/types/email.types.ts";

// Stores one delivery event under its delivery log entry and never touches the entry itself. The
// provider retries its webhooks, so a repeated event is answered without a second row.
export async function recordEmailEvent(
  db: DbExecutor,
  event: EmailEventInput,
): Promise<"recorded" | "duplicate" | "unmatched"> {
  const message = await findEventMessage(db, event);
  if (!message) {
    return "unmatched";
  }
  const inserted = await db
    .insert(emailEvents)
    .values({
      emailMessageId: message.id,
      providerEventId: event.providerEventId,
      type: event.type,
      occurredAt: event.occurredAt,
      reasonType: event.reasonType,
      reasonSubType: event.reasonSubType,
      reason: event.reason,
    })
    .onConflictDoNothing({ target: emailEvents.providerEventId })
    .returning({ id: emailEvents.id });
  return inserted.length > 0 ? "recorded" : "duplicate";
}

// The record the sender named in the message's tag wins; the provider's own message ID finds the
// record when an event arrives without that tag.
async function findEventMessage(db: DbExecutor, event: EmailEventInput) {
  if (event.emailMessageId !== undefined) {
    const [tagged] = await db
      .select({ id: emailMessages.id })
      .from(emailMessages)
      .where(eq(emailMessages.id, event.emailMessageId));
    if (tagged) {
      return tagged;
    }
  }
  const [sent] = await db
    .select({ id: emailMessages.id })
    .from(emailMessages)
    .where(eq(emailMessages.providerMessageId, event.providerMessageId))
    .limit(1);
  return sent;
}
