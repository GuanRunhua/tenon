import type { AuditAction } from "./audit-actions.constants.ts";

// One presentation catalog keeps every append-only action in its business group.
export const AUDIT_ACTION_GROUPS = {
  security: [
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
  ],
  user: [
    "user.create",
    "user.update",
    "user.disable",
    "user.enable",
    "user.delete",
    "user.undoDelete",
    "user.restore",
    "user.resetPassword",
    "user.setRoles",
    "user.sendSetupEmail",
    "user.sendWelcomeEmail",
    "user.revokeSessions",
  ],
  role: [
    "role.create",
    "role.update",
    "role.delete",
    "role.undoDelete",
    "role.restore",
    "role.addMembers",
    "role.removeMember",
  ],
  email: ["email.sendTest"],
} as const satisfies Record<string, readonly AuditAction[]>;

// Administrators' credential/access changes belong in the affected owner's history too.
export const SECURITY_ACTIVITY_ACTIONS = [
  ...AUDIT_ACTION_GROUPS.security,
  "user.resetPassword",
  "user.revokeSessions",
  "user.disable",
  "user.enable",
] as const satisfies readonly AuditAction[];
