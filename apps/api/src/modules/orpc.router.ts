import { implementer } from "#/infra/orpc/orpc.base.ts";

import { accountRouter } from "./account/account.router.ts";
import { auditLogRouter } from "./audit-log/audit-log.router.ts";
import { roleRouter } from "./role/role.router.ts";
import { userRouter } from "./user/user.router.ts";

// The raw implementer composes the module routers, so session and access middleware run once.
export const orpcRouter = implementer.router({
  account: accountRouter,
  user: userRouter,
  role: roleRouter,
  auditLog: auditLogRouter,
});
