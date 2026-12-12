import { os } from "#/infra/orpc/orpc.base.ts";
import { listUserSecurityActivity } from "#/modules/audit-log/services/security-activity.service.ts";
import { createAuditRequest } from "#/modules/audit-log/utils/audit-request.util.ts";

import { DEMO_DEVICES } from "./constants/demo-devices.constants.ts";
import {
  completePasswordSetup,
  getCurrentAccount,
  getSignInOptions,
  listAccountPasskeys,
  getTwoFactorStatus,
  removeAccountPasskey,
  renameAccountPasskey,
  updateLocale,
  updatePreferences,
  updateProfile,
  listAccountSessions,
  revokeAccountSession,
  revokeOtherAccountSessions,
} from "./services/account.service.ts";

export const accountRouter = {
  me: os.account.me.handler(({ context }) => getCurrentAccount(context.db, context.actor)),
  updateLocale: os.account.updateLocale.handler(({ context, input }) =>
    updateLocale(context.db, context.actor, input, context.idempotency),
  ),
  updatePreferences: os.account.updatePreferences.handler(({ context, input }) =>
    updatePreferences(context.db, context.actor, input, context.idempotency),
  ),
  completePasswordSetup: os.account.completePasswordSetup.handler(({ context, input }) =>
    completePasswordSetup(
      context.db,
      context.auth,
      context.actor,
      context.sessionId,
      createAuditRequest(context),
      input,
    ),
  ),
  getSignInOptions: os.account.getSignInOptions.handler(({ context }) =>
    getSignInOptions(context.config),
  ),
  getTwoFactorStatus: os.account.getTwoFactorStatus.handler(({ context }) =>
    getTwoFactorStatus(context.db, context.auth, context.actor),
  ),
  updateProfile: os.account.updateProfile.handler(({ context, input }) =>
    updateProfile(context.db, context.actor, context.sessionId, createAuditRequest(context), input),
  ),
  listSecurityActivity: os.account.listSecurityActivity.handler(({ context, input }) =>
    listUserSecurityActivity(
      context.db,
      createAuditRequest(context).actorId,
      input,
      Boolean(context.config.DEMO_ACTOR_ID),
    ),
  ),
  listSessions: os.account.listSessions.handler(({ context }) =>
    context.config.DEMO_ACTOR_ID
      ? DEMO_DEVICES
      : listAccountSessions(context.db, context.actor, context.sessionId),
  ),
  revokeSession: os.account.revokeSession.handler(({ context, input }) =>
    revokeAccountSession(
      context.db,
      context.actor,
      context.sessionId,
      createAuditRequest(context),
      input,
    ),
  ),
  revokeOtherSessions: os.account.revokeOtherSessions.handler(({ context }) =>
    revokeOtherAccountSessions(
      context.db,
      context.actor,
      context.sessionId,
      createAuditRequest(context),
    ),
  ),
  listPasskeys: os.account.listPasskeys.handler(({ context }) =>
    context.config.DEMO_ACTOR_ID ? { items: [] } : listAccountPasskeys(context.db, context.actor),
  ),
  renamePasskey: os.account.renamePasskey.handler(({ context, input }) =>
    renameAccountPasskey(context.db, context.actor, context.sessionId, input, context.idempotency),
  ),
  removePasskey: os.account.removePasskey.handler(({ context, input }) =>
    removeAccountPasskey(
      context.db,
      context.actor,
      context.sessionId,
      createAuditRequest(context),
      input,
    ),
  ),
};
