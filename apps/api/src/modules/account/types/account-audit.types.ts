import type {
  AuditChange,
  AuditedOperationResult,
} from "#/modules/audit-log/types/audit-log.types.ts";

export type AccountAuditedOperationResult<Result = void> = AuditedOperationResult<
  Result,
  { passwordSetupRequired?: AuditChange<boolean> },
  { revokedSessionCount?: number; affectedUserAgent?: string | null; passkeyName?: string }
>;
