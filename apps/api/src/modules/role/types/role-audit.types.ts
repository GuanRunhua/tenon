import type {
  AuditChange,
  AuditOperationMetadata,
  AuditedOperationResult,
} from "#/modules/audit-log/types/audit-log.types.ts";
export type RoleAuditChanges = Partial<{
  key: AuditChange<string>;
  nameEn: AuditChange<string>;
  nameZh: AuditChange<string | null>;
  permissions: AuditChange<string[]>;
  deleted: AuditChange<boolean>;
}>;
export type RoleAuditOperationMetadata = AuditOperationMetadata<{ key: string }>;
export type RoleAuditedOperationResult<Result> = AuditedOperationResult<
  Result,
  RoleAuditChanges,
  { addedUserIds?: string[]; removedUserIds?: string[] }
>;
