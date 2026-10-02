import { implementer } from "#infra/orpc/base.ts";

import { accountRouter } from "./account/account.router.ts";

export const router = implementer.router({ account: accountRouter });
