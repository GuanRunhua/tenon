import type {
  AuditChange,
  AuditedOperationResult,
} from "#/modules/audit-log/types/audit-log.types.ts";

export type AccountAuditedOperationResult = AuditedOperationResult<
  void,
  { passwordSetupRequired?: AuditChange<boolean> },
  { revokedSessionCount?: number; affectedUserAgent?: string | null }
>;
