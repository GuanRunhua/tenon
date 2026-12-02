import { and, desc, eq } from "drizzle-orm";

import type { DbExecutor } from "#/infra/db/db.factory.ts";
import { auditLogs } from "#/infra/db/schema/audit-log.table.ts";
import {
  claimIdempotencyRecord,
  saveIdempotencyResponse,
} from "#/infra/idempotency/utils/idempotency-record.util.ts";
import type {
  AuditChange,
  AuditOperationMetadata,
  AuditRequest,
  AuditedOperationResult,
} from "#/modules/audit-log/types/audit-log.types.ts";
import type { AuditAction } from "@tenon/contracts";
import { toTenonException } from "@tenon/exceptions";

// Undo reads the write it reverses: the target's latest success of that action. Records never
// change after commit, so the read takes no lock; the caller's row lock and version check prove
// that no later write followed it. Details stay unparsed JSON for the owning module to read.
export async function findLatestSuccessAudit(
  db: DbExecutor,
  action: AuditAction,
  targetId: string,
) {
  const [record] = await db
    .select({ id: auditLogs.id, actorId: auditLogs.actorId, details: auditLogs.details })
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.targetId, targetId),
        eq(auditLogs.action, action),
        eq(auditLogs.outcome, "success"),
      ),
    )
    .orderBy(desc(auditLogs.occurredAt), desc(auditLogs.id))
    .limit(1);
  return record;
}

// Claim, business write, audit and replay ACK commit together; business rejections are recorded after rollback.
export async function runAuditedOperation<
  Result,
  Changes extends Record<string, AuditChange<unknown>> = Record<string, AuditChange<unknown>>,
  Details extends Record<string, unknown> = Record<string, unknown>,
  FailureDetails extends Record<string, unknown> = Record<string, unknown>,
>(
  db: DbExecutor,
  request: AuditRequest,
  metadata: AuditOperationMetadata<FailureDetails>,
  operation: (tx: DbExecutor) => Promise<AuditedOperationResult<Result, Changes, Details>>,
) {
  const identity = {
    actorId: request.actorId,
    action: metadata.action,
    targetType: metadata.targetType,
    requestId: request.requestId,
    ipAddress: request.ipAddress,
    userAgent: request.userAgent,
  };
  try {
    return await db.transaction(async (tx) => {
      if (request.idempotency) {
        await claimIdempotencyRecord(tx, request.idempotency);
      }
      const completed = await operation(tx);
      await tx.insert(auditLogs).values({
        ...identity,
        targetId: completed.targetId ?? metadata.targetId ?? null,
        outcome: "success",
        details: { ...completed.details, changes: completed.changes },
      });
      if (request.idempotency) {
        await saveIdempotencyResponse(
          tx,
          request.idempotency,
          "ack" in completed ? completed.ack : completed.result,
        );
      }
      return completed.result;
    });
  } catch (error) {
    const exception = toTenonException(error);
    if (
      exception.kind === "not_found" ||
      exception.kind === "forbidden" ||
      exception.kind === "conflict" ||
      exception.kind === "business"
    ) {
      try {
        await db.insert(auditLogs).values({
          ...identity,
          targetId: metadata.targetId ?? null,
          outcome: "failure",
          errorCode: exception.code,
          details: metadata.failureDetails ?? {},
        });
      } catch (auditError) {
        // A diagnostic must not replace the business rejection already observed by the caller.
        request.log.error("Failed to record audit rejection", {
          error: auditError,
          action: metadata.action,
        });
      }
    }
    throw error;
  }
}
