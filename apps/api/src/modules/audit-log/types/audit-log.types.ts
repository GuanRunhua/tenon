import type { Logger } from "#/infra/log/logger.factory.ts";

export type AuditChange<Value> = { from: Value | null; to: Value };

export type AuditRequest = {
  actorId: string;
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
  log: Logger;
};

export type AuditOperationMetadata<
  FailureDetails extends Record<string, unknown> = Record<string, unknown>,
> = {
  action: string;
  targetType: string;
  targetId?: string;
  failureDetails?: FailureDetails;
};

export type AuditedOperationResult<
  Result,
  Changes extends Record<string, AuditChange<unknown>> = Record<string, AuditChange<unknown>>,
  Details extends Record<string, unknown> = Record<string, unknown>,
> = {
  result: Result;
  targetId?: string;
  changes: Changes;
  details?: Details;
};
