import { os } from "#infra/orpc/base.ts";

import { getCurrentAccount } from "./services/account.service.ts";

export const accountRouter = {
  me: os.account.me.handler(({ context }) => getCurrentAccount(context.db, context.actor)),
};
