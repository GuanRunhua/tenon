import { and, eq } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { idempotencyRecords } from "#/infra/db/schema/idempotency.table.ts";
import type { IdempotencyRequest } from "#/infra/idempotency/types/idempotency.types.ts";
import { TENON_ERRORS, TenonValidationException } from "@tenon/exceptions";

export class IdempotentReplay extends Error {
  readonly response: unknown;

  // The middleware or a special replay service returns this committed result after rollback.
  constructor(response: unknown) {
    super("Idempotent replay");
    this.response = response;
  }
}

// The primary-key wait resolves concurrent claims before this transaction reads the committed winner.
export async function claimIdempotencyRecord(
  tx: DbExecutor,
  request: IdempotencyRequest,
): Promise<void> {
  const [claimed] = await tx
    .insert(idempotencyRecords)
    .values(request)
    .onConflictDoNothing()
    .returning({ key: idempotencyRecords.key });
  if (claimed) {
    return;
  }
  const [winner] = await tx
    .select({ fingerprint: idempotencyRecords.fingerprint, response: idempotencyRecords.response })
    .from(idempotencyRecords)
    .where(
      and(
        eq(idempotencyRecords.actorId, request.actorId),
        eq(idempotencyRecords.procedure, request.procedure),
        eq(idempotencyRecords.key, request.key),
      ),
    );
  if (winner?.fingerprint !== request.fingerprint) {
    throw new TenonValidationException(TENON_ERRORS.IDEMPOTENCY_KEY_REUSED);
  }
  throw new IdempotentReplay(winner.response);
}

// Store only the public ACK in the transaction that owns the claim and business write.
export async function saveIdempotencyResponse(
  tx: DbExecutor,
  request: IdempotencyRequest,
  response: unknown,
): Promise<void> {
  await tx
    .update(idempotencyRecords)
    .set({ response: response ?? null })
    .where(
      and(
        eq(idempotencyRecords.actorId, request.actorId),
        eq(idempotencyRecords.procedure, request.procedure),
        eq(idempotencyRecords.key, request.key),
      ),
    );
}
