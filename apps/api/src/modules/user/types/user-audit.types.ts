import type {
  AuditChange,
  AuditOperationMetadata,
  AuditedOperationResult,
} from "#/modules/audit-log/types/audit-log.types.ts";

export type UserAuditChanges = Partial<{
  name: AuditChange<string>;
  email: AuditChange<string>;
  disabled: AuditChange<boolean>;
  deleted: AuditChange<boolean>;
  passwordSetupRequired: AuditChange<boolean>;
  roles: AuditChange<string[]>;
}>;

export type UserAuditOperationMetadata = AuditOperationMetadata<{ email: string }>;

export type UserAuditedOperationResult<Result> = AuditedOperationResult<
  Result,
  UserAuditChanges,
  {
    isWelcomeEmailRequested?: boolean;
    isPasswordResetEmailRequested?: boolean;
    isTwoFactorCleared?: boolean;
    removedPasskeyCount?: number;
    revokedSessionCount?: number;
    undoneAuditId?: string;
  }
>;
