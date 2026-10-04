import { implement } from "@orpc/server";

import { getAccountState } from "#/infra/auth/utils/account-state.util.ts";
import type { AccountState } from "#/infra/auth/utils/account-state.util.ts";
import { orpcContract } from "@tenon/contracts";
import { getAccess } from "@tenon/contracts/permissions";
import type { Access } from "@tenon/contracts/permissions";
import {
  TENON_ERRORS,
  TenonUnauthorizedException,
  TenonForbiddenException,
} from "@tenon/exceptions";

import type { RequestContext } from "./types/request-context.types.ts";

export type AccessDecision = ReturnType<typeof decideAccess>;

// state is null without a session. Permission keys and missing or unknown declarations are
// denied once the account checks pass: the permission catalog is empty.
export function decideAccess(access: Access | undefined, state: AccountState | null) {
  if (access === "public") {
    return "allow" as const;
  }
  if (state === null || state === "deleted") {
    return TENON_ERRORS.UNAUTHORIZED.code;
  }
  if (state === "disabled") {
    return TENON_ERRORS.ACCOUNT_DISABLED.code;
  }
  if (access === "signed-in") {
    return "allow" as const;
  }
  if (state === "password-setup-required") {
    return TENON_ERRORS.PASSWORD_SETUP_REQUIRED.code;
  }
  if (access === "authenticated") {
    return "allow" as const;
  }
  return TENON_ERRORS.FORBIDDEN.code;
}

export const implementer = implement(orpcContract).$context<RequestContext>();

export const os = implementer
  .use(async ({ context, next }) => {
    const session = await context.auth.api.getSession({
      headers: context.headers,
      returnHeaders: true,
    });
    for (const cookie of session.headers.getSetCookie()) {
      context.resHeaders?.append("set-cookie", cookie);
    }
    // Better Auth's session lookup ignores Tenon state; a soft-deleted account is signed out.
    const current =
      session.response && getAccountState(session.response.user) !== "deleted"
        ? session.response
        : null;
    return next({
      context: { actor: current?.user ?? null, sessionId: current?.session.id ?? null },
    });
  })
  .use(({ context, procedure, next }) => {
    const decision = decideAccess(
      getAccess(procedure),
      context.actor ? getAccountState(context.actor) : null,
    );
    if (decision === "allow") {
      return next();
    }
    if (decision === TENON_ERRORS.UNAUTHORIZED.code) {
      throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
    }
    throw new TenonForbiddenException(TENON_ERRORS[decision]);
  });
