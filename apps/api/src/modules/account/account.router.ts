import { os } from "#/infra/orpc/procedure.base.ts";

import {
  completePasswordSetup,
  getCurrentAccount,
  getSignInOptions,
  updateLocale,
  updatePreferences,
} from "./services/account.service.ts";

export const accountRouter = {
  me: os.account.me.handler(({ context }) => getCurrentAccount(context.db, context.actor)),
  updateLocale: os.account.updateLocale.handler(({ context, input }) =>
    updateLocale(context.db, context.actor, input),
  ),
  updatePreferences: os.account.updatePreferences.handler(({ context, input }) =>
    updatePreferences(context.db, context.actor, input),
  ),
  completePasswordSetup: os.account.completePasswordSetup.handler(({ context, input }) =>
    completePasswordSetup(context.db, context.auth, context.actor, context.sessionId, input),
  ),
  signInOptions: os.account.signInOptions.handler(({ context }) =>
    getSignInOptions(context.config),
  ),
};
