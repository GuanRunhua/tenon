// Every audited management write, self-service security event and test send names one of these
// actions; writers cannot record an unlisted one.
// Append-only, like the target types: stored records keep their keys and reads reject unknown
// ones, so a rename adds the new key and keeps the old.
export const AUDIT_ACTIONS = [
  "user.create",
  "user.update",
  "user.disable",
  "user.enable",
  "user.delete",
  "user.restore",
  "user.resetPassword",
  "user.setRoles",
  "role.create",
  "role.update",
  "role.delete",
  "role.restore",
  "role.addMembers",
  "role.removeMember",
  "user.revokeSessions",
  "user.signIn",
  "user.changePassword",
  "user.recoverPassword",
  "user.completePasswordSetup",
  "user.revokeSession",
  "user.revokeOtherSessions",
  "user.enableTwoFactor",
  "user.disableTwoFactor",
  "user.regenerateBackupCodes",
  "user.addAuthenticator",
  "user.addPasskey",
  "user.removePasskey",
  "user.sendWelcomeEmail",
  "email.sendTest",
  "user.undoDelete",
  "role.undoDelete",
] as const;
export const AUDIT_TARGET_TYPES = ["user", "role", "email"] as const;
export const AUDIT_OUTCOMES = ["success", "failure"] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];
export type AuditTargetType = (typeof AUDIT_TARGET_TYPES)[number];
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];
