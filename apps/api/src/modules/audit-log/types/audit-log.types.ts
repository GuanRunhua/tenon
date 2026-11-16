import type { IdempotencyRequest } from "#/infra/idempotency/types/idempotency.types.ts";
import type { Logger } from "#/infra/log/logger.factory.ts";
import type { AuditAction, AuditTargetType } from "@tenon/contracts";

export type AuditChange<Value> = { from: Value | null; to: Value };

export type AuditRequest = {
  actorId: string;
  requestId: string;
  traceId: string;
  ipAddress: string | null;
  userAgent: string | null;
  log: Logger;
  idempotency?: IdempotencyRequest;
};

// Contracts list every action and target type, so readers can filter and label each recorded value.
export type AuditOperationMetadata<
  FailureDetails extends Record<string, unknown> = Record<string, unknown>,
> = {
  action: AuditAction;
  targetType: AuditTargetType;
  targetId?: string;
  failureDetails?: FailureDetails;
};

export type AuditedOperationResult<
  Result,
  Changes extends Record<string, AuditChange<unknown>> = Record<string, AuditChange<unknown>>,
  Details extends Record<string, unknown> = Record<string, unknown>,
> = {
  result: Result;
  ack?: unknown;
  targetId?: string;
  changes: Changes;
  details?: Details;
};
