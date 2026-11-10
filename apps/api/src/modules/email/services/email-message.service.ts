import { and, eq, or, sql } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { users } from "#/infra/db/schema/auth.table.ts";
import { emailMessages } from "#/infra/db/schema/email.table.ts";

type NewEmailMessage = Omit<
  typeof emailMessages.$inferInsert,
  | "id"
  | "status"
  | "failureKind"
  | "failureCode"
  | "attempts"
  | "providerMessageId"
  | "createdAt"
  | "finishedAt"
>;

export async function beginEmailMessage(
  db: DbExecutor,
  input: NewEmailMessage &
    (
      | { userId: string; throttle: readonly { withinSeconds: number; limit: number }[] }
      | { throttle?: undefined }
    ),
): Promise<
  { status: "sending"; id: string } | { status: "skipped"; reason: "duplicate" | "throttled" }
> {
  if (!input.throttle) {
    return insertEmailMessage(db, input);
  }
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, input.userId)).for("update");
    // HAVING checks every window in one query and returns a row only when a limit is reached.
    const limited = await tx
      .select({ limitReached: sql<boolean>`true` })
      .from(emailMessages)
      .where(
        and(
          eq(emailMessages.userId, input.userId),
          eq(emailMessages.templateKey, input.templateKey),
        ),
      )
      .having(
        or(
          ...input.throttle.map(
            (window) =>
              sql`count(*) filter (where ${emailMessages.createdAt} > statement_timestamp() - ${window.withinSeconds} * interval '1 second') >= ${window.limit}`,
          ),
        ),
      );
    if (limited.length > 0) {
      return { status: "skipped", reason: "throttled" };
    }
    return insertEmailMessage(tx, input);
  });
}

export async function finishEmailMessage(
  db: DbExecutor,
  id: string,
  input: Pick<
    typeof emailMessages.$inferSelect,
    "failureKind" | "failureCode" | "attempts" | "providerMessageId"
  > & { status: Exclude<typeof emailMessages.$inferSelect.status, "sending"> },
): Promise<void> {
  await db
    .update(emailMessages)
    .set({ ...input, finishedAt: sql`now()` })
    .where(eq(emailMessages.id, id));
}

// Replays need only the original delivery outcome, never the message content or a new send.
export async function getEmailMessageOutcome(db: DbExecutor, idempotencyKey: string) {
  const [outcome] = await db
    .select({ status: emailMessages.status, failureKind: emailMessages.failureKind })
    .from(emailMessages)
    .where(eq(emailMessages.idempotencyKey, idempotencyKey));
  return outcome;
}

async function insertEmailMessage(db: DbExecutor, input: NewEmailMessage) {
  const [message] = await db
    .insert(emailMessages)
    .values({
      idempotencyKey: input.idempotencyKey,
      templateKey: input.templateKey,
      templateContentHash: input.templateContentHash,
      locale: input.locale,
      userId: input.userId,
      recipient: input.recipient,
      commitHash: input.commitHash,
      requestId: input.requestId,
      status: "sending",
    })
    .onConflictDoNothing({ target: emailMessages.idempotencyKey })
    .returning({ id: emailMessages.id });
  if (!message) {
    return { status: "skipped", reason: "duplicate" } as const;
  }
  return { status: "sending", id: message.id } as const;
}
