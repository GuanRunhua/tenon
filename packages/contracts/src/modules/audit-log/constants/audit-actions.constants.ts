// Every audited management write names one of these actions; writers cannot record an unlisted one.
export const AUDIT_ACTIONS = [
  "user.create",
  "user.update",
  "user.disable",
  "user.enable",
  "user.delete",
  "user.restore",
  "user.resetPassword",
  "user.setRoles",
  "user.sendSetupEmail",
  "role.create",
  "role.update",
  "role.delete",
  "role.restore",
  "role.addMembers",
  "role.removeMember",
] as const;
export const AUDIT_TARGET_TYPES = ["user", "role"] as const;
export const AUDIT_OUTCOMES = ["success", "failure"] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number];
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];
