import { createAuthMiddleware } from "better-auth/api";

import { DEMO_EMAIL } from "#/infra/auth/constants/demo-identity.constants.ts";
import { USER_STATUS } from "@tenon/contracts/schemas";

import { getAccountState } from "./account-state.util.ts";

export const DEMO_SESSION_TOKEN_PREFIX = "tenon_demo_";

// A matching email alone cannot authorize a session, including after the account is disabled.
export function isDemoActor(
  actor: Omit<Parameters<typeof getAccountState>[0], "isPasswordSetupRequired"> & {
    id: string;
    email: string;
    isSuperAdmin?: unknown;
    isPasswordSetupRequired?: unknown;
    twoFactorEnabled?: unknown;
  },
  actorId: string,
) {
  return (
    actor.id === actorId &&
    actor.email === DEMO_EMAIL &&
    actor.isSuperAdmin === false &&
    actor.twoFactorEnabled === false &&
    actor.isPasswordSetupRequired === false &&
    getAccountState({ ...actor, isPasswordSetupRequired: actor.isPasswordSetupRequired }) ===
      USER_STATUS.ACTIVE
  );
}

// Check the signed cookie before Better Auth can renew or delete its row. Treat other sessions as absent.
export function createDemoSessionGuard(actorId: string) {
  return createAuthMiddleware(async (context) => {
    if (context.path !== "/get-session" && context.path !== "/sign-out") {
      return;
    }
    const token = await context.getSignedCookie(
      context.context.authCookies.sessionToken.name,
      context.context.secret,
    );
    if (!token) {
      return;
    }
    const current = token.startsWith(DEMO_SESSION_TOKEN_PREFIX)
      ? await context.context.internalAdapter.findSession(token)
      : null;
    if (!current || !isDemoActor(current.user, actorId)) {
      return { context: { headers: new Headers({ cookie: "" }) } };
    }
  });
}
