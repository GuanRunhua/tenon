import { implement } from "@orpc/server";

import { getAccountState } from "#/infra/auth/utils/account-state.util.ts";
import type { AccountState } from "#/infra/auth/utils/account-state.util.ts";
import { orpcContract } from "@tenon/contracts";
import { getAccess } from "@tenon/contracts/permissions";
import type { Access } from "@tenon/contracts/permissions";

import type { RequestContext } from "./types/request-context.types.ts";

export type AccessDecision =
  | "allow"
  | "UNAUTHORIZED"
  | "ACCOUNT_DISABLED"
  | "PASSWORD_SETUP_REQUIRED"
  | "FORBIDDEN";

// state is null without a session. Permission keys and missing or unknown declarations are
// denied once the account checks pass: the permission catalog is empty.
export function decideAccess(
  access: Access | undefined,
  state: AccountState | null,
): AccessDecision {
  if (access === "public") {
    return "allow";
  }
  if (state === null || state === "deleted") {
    return "UNAUTHORIZED";
  }
  if (state === "disabled") {
    return "ACCOUNT_DISABLED";
  }
  if (access === "signed-in") {
    return "allow";
  }
  if (state === "password-setup-required") {
    return "PASSWORD_SETUP_REQUIRED";
  }
  if (access === "authenticated") {
    return "allow";
  }
  return "FORBIDDEN";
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
  .use(({ context, procedure, next, errors }) => {
    const decision = decideAccess(
      getAccess(procedure),
      context.actor ? getAccountState(context.actor) : null,
    );
    if (decision === "allow") {
      return next();
    }
    throw errors[decision]();
  });
