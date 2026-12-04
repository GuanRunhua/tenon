import type { EnumOptions } from "#/components/tenon/tenon-value/types/tenon-value.types.ts";
import { STATUS_ICONS } from "#/lib/constants/status-icon.constants.ts";
import type { AuditAction, AuditOutcome, AuditTargetType } from "@tenon/contracts";

// One presentation map per recorded enum serves cells, the Sheet and generated filter labels.
export const AUDIT_ACTION_OPTIONS = {
  "user.signIn": { label: "audit-log:actions.user.signIn" },
  "user.changePassword": { label: "audit-log:actions.user.changePassword" },
  "user.recoverPassword": { label: "audit-log:actions.user.recoverPassword" },
  "user.completePasswordSetup": { label: "audit-log:actions.user.completePasswordSetup" },
  "user.revokeSession": { label: "audit-log:actions.user.revokeSession" },
  "user.revokeOtherSessions": { label: "audit-log:actions.user.revokeOtherSessions" },
  "user.enableTwoFactor": { label: "audit-log:actions.user.enableTwoFactor" },
  "user.disableTwoFactor": { label: "audit-log:actions.user.disableTwoFactor" },
  "user.regenerateBackupCodes": { label: "audit-log:actions.user.regenerateBackupCodes" },
  "user.addAuthenticator": { label: "audit-log:actions.user.addAuthenticator" },
  "user.addPasskey": { label: "audit-log:actions.user.addPasskey" },
  "user.removePasskey": { label: "audit-log:actions.user.removePasskey" },
  "user.create": { label: "audit-log:actions.user.create" },
  "user.update": { label: "audit-log:actions.user.update" },
  "user.disable": { label: "audit-log:actions.user.disable" },
  "user.enable": { label: "audit-log:actions.user.enable" },
  "user.delete": { label: "audit-log:actions.user.delete" },
  "user.restore": { label: "audit-log:actions.user.restore" },
  "user.resetPassword": { label: "audit-log:actions.user.resetPassword" },
  "user.setRoles": { label: "audit-log:actions.user.setRoles" },
  "user.sendSetupEmail": { label: "audit-log:actions.user.sendSetupEmail" },
  "role.create": { label: "audit-log:actions.role.create" },
  "role.update": { label: "audit-log:actions.role.update" },
  "role.delete": { label: "audit-log:actions.role.delete" },
  "role.restore": { label: "audit-log:actions.role.restore" },
  "role.addMembers": { label: "audit-log:actions.role.addMembers" },
  "role.removeMember": { label: "audit-log:actions.role.removeMember" },
  "user.revokeSessions": { label: "audit-log:actions.user.revokeSessions" },
  "user.sendWelcomeEmail": { label: "audit-log:actions.user.sendWelcomeEmail" },
  "user.undoDelete": { label: "audit-log:actions.user.undoDelete" },
  "role.undoDelete": { label: "audit-log:actions.role.undoDelete" },
  "email.sendTest": { label: "audit-log:actions.email.sendTest" },
} as const satisfies EnumOptions<AuditAction>;

export const AUDIT_TARGET_TYPE_OPTIONS = {
  user: { label: "audit-log:targetTypes.user" },
  role: { label: "audit-log:targetTypes.role" },
  email: { label: "audit-log:targetTypes.email" },
} as const satisfies EnumOptions<AuditTargetType>;

// Failures carry the status red and an icon, so the outcome never relies on colour alone.
export const AUDIT_OUTCOME_OPTIONS = {
  success: { label: "audit-log:outcomes.success" },
  failure: { label: "audit-log:outcomes.failure", icon: STATUS_ICONS.error.line, tone: "error" },
} as const satisfies EnumOptions<AuditOutcome>;
