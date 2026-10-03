import { os } from "#/infra/orpc/procedure.base.ts";

import {
  completePasswordSetup,
  getCurrentAccount,
  getSignInOptions,
} from "./services/account.service.ts";

export const accountRouter = {
  me: os.account.me.handler(({ context }) => getCurrentAccount(context.db, context.actor)),
  completePasswordSetup: os.account.completePasswordSetup.handler(({ context, input }) =>
    completePasswordSetup(context.db, context.auth, context.actor, context.sessionId, input),
  ),
  signInOptions: os.account.signInOptions.handler(({ context }) =>
    getSignInOptions(context.config),
  ),
};
