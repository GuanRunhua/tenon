import { implement } from "@orpc/server";

import { getAccountState } from "#/infra/auth/utils/account-state.util.ts";
import type { AccountState } from "#/infra/auth/utils/account-state.util.ts";
import { loadActorPermissions } from "#/infra/auth/utils/permission.util.ts";
import { orpcContract } from "@tenon/contracts";
import { defineAbilityFor, getAccess, PERMISSIONS } from "@tenon/contracts/permissions";
import type { Permission } from "@tenon/contracts/permissions";
import {
  TENON_ERRORS,
  TenonUnauthorizedException,
  TenonForbiddenException,
} from "@tenon/exceptions";

import type { RequestContext } from "./types/request-context.types.ts";

export type AccessDecision = ReturnType<typeof decideAccess>;

// Account state wins over permission grants. Metadata from outside typed contracts still fails
// closed unless it names a supported access level or a permission in the catalog.
export function decideAccess(
  access: unknown,
  state: AccountState | null,
  grants: { permissions: readonly Permission[]; isSuperAdmin: boolean },
) {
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
  if (access === "super-admin") {
    return grants.isSuperAdmin ? ("allow" as const) : TENON_ERRORS.FORBIDDEN.code;
  }
  const permission = PERMISSIONS.find((candidate) => candidate === access);
  if (!permission) {
    return TENON_ERRORS.FORBIDDEN.code;
  }
  const separator = permission.indexOf(".");
  return defineAbilityFor(grants.permissions).can(
    permission.slice(separator + 1),
    permission.slice(0, separator),
  )
    ? ("allow" as const)
    : TENON_ERRORS.FORBIDDEN.code;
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
      context: {
        actor: current?.user ?? null,
        sessionId: current?.session.id ?? null,
        permissions: await loadActorPermissions(context.db, current?.user ?? null),
      },
    });
  })
  .use(({ context, procedure, next }) => {
    const decision = decideAccess(
      getAccess(procedure),
      context.actor ? getAccountState(context.actor) : null,
      { permissions: context.permissions, isSuperAdmin: context.actor?.isSuperAdmin ?? false },
    );
    if (decision === "allow") {
      return next();
    }
    if (decision === TENON_ERRORS.UNAUTHORIZED.code) {
      throw new TenonUnauthorizedException(TENON_ERRORS.UNAUTHORIZED);
    }
    throw new TenonForbiddenException(TENON_ERRORS[decision]);
  });
