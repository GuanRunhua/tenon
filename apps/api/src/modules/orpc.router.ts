import { ImplementedProcedure } from "@orpc/server";

import { idempotencyMiddleware } from "#/infra/orpc/middlewares/idempotency.middleware.ts";
import { implementer } from "#/infra/orpc/orpc.base.ts";

import { accountRouter } from "./account/account.router.ts";
import { auditLogRouter } from "./audit-log/audit-log.router.ts";
import { emailRouter } from "./email/email.router.ts";
import { roleRouter } from "./role/role.router.ts";
import { userRouter } from "./user/user.router.ts";

// The raw implementer composes the module routers, so session and access middleware run once.
export const orpcRouter = implementer.router(
  appendIdempotency({
    account: accountRouter,
    user: userRouter,
    role: roleRouter,
    auditLog: auditLogRouter,
    email: emailRouter,
  }),
);

// Each existing leaf keeps its schemas and access chain before the replay middleware is appended.
function appendIdempotency<Router extends object>(router: Router): Router {
  const entries: [string, object][] = Object.entries(router);
  return Object.assign(
    {},
    router,
    Object.fromEntries(
      entries.map(([key, child]) => [
        key,
        child instanceof ImplementedProcedure
          ? child.use<object>(idempotencyMiddleware)
          : appendIdempotency(child),
      ]),
    ),
  );
}
