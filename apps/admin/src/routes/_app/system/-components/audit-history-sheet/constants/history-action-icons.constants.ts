import {
  RiAddLine,
  RiArrowGoBackLine,
  RiDeleteBinLine,
  RiEditLine,
  RiForbidLine,
  RiLockLine,
  RiRestartLine,
  RiTeamLine,
} from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";

import type { AuditAction } from "@tenon/contracts";

// The node identifies the action; the outcome is shown separately only on failure.
export const HISTORY_ACTION_ICONS: Readonly<Record<AuditAction, RemixiconComponentType>> = {
  "user.create": RiAddLine,
  "user.update": RiEditLine,
  "user.disable": RiForbidLine,
  "user.enable": RiRestartLine,
  "user.delete": RiDeleteBinLine,
  "user.undoDelete": RiArrowGoBackLine,
  "user.restore": RiArrowGoBackLine,
  "user.resetPassword": RiLockLine,
  "user.setRoles": RiTeamLine,
  "user.sendSetupEmail": RiLockLine,
  "user.sendWelcomeEmail": RiLockLine,
  "user.revokeSessions": RiLockLine,
  "user.signIn": RiLockLine,
  "user.changePassword": RiLockLine,
  "user.recoverPassword": RiLockLine,
  "user.completePasswordSetup": RiLockLine,
  "user.revokeSession": RiLockLine,
  "user.revokeOtherSessions": RiLockLine,
  "user.enableTwoFactor": RiLockLine,
  "user.disableTwoFactor": RiLockLine,
  "user.regenerateBackupCodes": RiLockLine,
  "user.addAuthenticator": RiLockLine,
  "user.addPasskey": RiLockLine,
  "user.removePasskey": RiLockLine,
  "role.create": RiAddLine,
  "role.update": RiEditLine,
  "role.delete": RiDeleteBinLine,
  "role.undoDelete": RiArrowGoBackLine,
  "role.restore": RiArrowGoBackLine,
  "role.addMembers": RiTeamLine,
  "role.removeMember": RiTeamLine,
  // A test send has no target record, so no history shows it.
  "email.sendTest": RiEditLine,
};
