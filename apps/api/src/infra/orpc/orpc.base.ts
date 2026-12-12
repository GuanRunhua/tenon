import { implement } from "@orpc/server";
import { tryGetContext } from "hono/context-storage";

import { ACCESS_ALLOWED, checkAccess } from "#/infra/auth/utils/access.util.ts";
import { getAccountState } from "#/infra/auth/utils/account-state.util.ts";
import { loadActorPermissions } from "#/infra/auth/utils/permission.util.ts";
import { readIdempotencyKey } from "#/infra/idempotency/utils/idempotency-request.util.ts";
import type { TenonRequestVariables } from "#/infra/orpc/types/request-variables.types.ts";
import { getAccess, getIdempotency, orpcContract } from "@tenon/contracts";
import { USER_STATUS } from "@tenon/contracts/schemas";
import {
  TENON_ERRORS,
  TenonUnauthorizedException,
  TenonForbiddenException,
} from "@tenon/exceptions";

import { DEMO_READ_PROCEDURES } from "./constants/demo-procedures.constants.ts";
import type { RequestContext } from "./types/request-context.types.ts";

export const implementer = implement(orpcContract).$context<RequestContext>();

export const os = implementer
  .use(async ({ context, path, next }) => {
    // The HTTP access line names the procedure and its actor; Hono's request context carries them.
    const request = tryGetContext<{ Variables: TenonRequestVariables }>();
    request?.set("operation", path.join("."));
    const session = await context.auth.api.getSession({
      headers: context.headers,
      returnHeaders: true,
    });
    for (const cookie of session.headers.getSetCookie()) {
      context.resHeaders?.append("set-cookie", cookie);
    }
    // Better Auth's session lookup ignores Tenon state; a soft-deleted account is signed out.
    const current =
      session.response && getAccountState(session.response.user) !== USER_STATUS.DELETED
        ? session.response
        : null;
    request?.set("actorId", current?.user.id);
    return next({
      context: {
        actor: current?.user ?? null,
        sessionId: current?.session.id ?? null,
        permissions: await loadActorPermissions(context.db, current?.user ?? null),
      },
    });
  })
  .use(({ context, path, procedure, next }) => {
    const decision = checkAccess(getAccess(procedure), {
      state: context.actor ? getAccountState(context.actor) : null,
      permissions: context.permissions,
      isSuperAdmin: context.actor?.isSuperAdmin ?? false,
    });
    if (decision === ACCESS_ALLOWED) {
      if (context.config.DEMO_ACTOR_ID && !DEMO_READ_PROCEDURES.has(path.join("."))) {
        throw new TenonForbiddenException(TENON_ERRORS.FORBIDDEN);
      }
      return next();
    }
    if (decision === TENON_ERRORS.UNAUTHORIZED.code) {
      throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
    }
    throw new TenonForbiddenException(TENON_ERRORS[decision]);
  })
  .use(({ context, procedure, next }) =>
    next({
      context: {
        idempotencyKey: readIdempotencyKey(
          context.headers,
          getIdempotency(procedure) === "required",
        ),
      },
    }),
  );
