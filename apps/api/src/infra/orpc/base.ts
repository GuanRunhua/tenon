import { implement } from "@orpc/server";

import { contract } from "@tenon/contracts";
import { getAccess } from "@tenon/contracts/permissions";

import type { RequestContext } from "./request-context.ts";

export const implementer = implement(contract).$context<RequestContext>();

export const os = implementer
  .use(async ({ context, next }) => {
    const session = await context.auth.api.getSession({
      headers: context.headers,
      returnHeaders: true,
    });
    for (const cookie of session.headers.getSetCookie()) {
      context.resHeaders?.append("set-cookie", cookie);
    }
    return next({ context: { actor: session.response?.user ?? null } });
  })
  .use(({ context, procedure, next, errors }) => {
    const access = getAccess(procedure);
    if (access === "public") {
      return next();
    }
    if (access === "authenticated") {
      if (!context.actor) {
        throw errors.UNAUTHORIZED();
      }
      return next();
    }
    // The permission catalog is empty; missing or unknown declarations fail closed.
    throw errors.FORBIDDEN();
  });
