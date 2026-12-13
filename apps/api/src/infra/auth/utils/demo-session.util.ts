import { createAuthMiddleware } from "better-auth/api";
import { z } from "zod";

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

const sessionUserSchema = z.object({
  user: z.looseObject({
    id: z.string(),
    email: z.string(),
    disabledAt: z.date().nullable().optional(),
    deletedAt: z.date().nullable().optional(),
  }),
});

// Only the Demo runtime creates prefixed tokens, so other sessions are hidden before Better Auth can
// renew or delete their rows. The visitor's identity is checked on the user that Better Auth already
// loaded, which keeps each request to one session read; anything unexpected reads as signed out.
export function createDemoSessionHooks(actorId: string) {
  return {
    before: createAuthMiddleware(async (context) => {
      if (context.path !== "/get-session" && context.path !== "/sign-out") {
        return;
      }
      const token = await context.getSignedCookie(
        context.context.authCookies.sessionToken.name,
        context.context.secret,
      );
      if (token && !token.startsWith(DEMO_SESSION_TOKEN_PREFIX)) {
        return { context: { headers: new Headers({ cookie: "" }) } };
      }
    }),
    after: createAuthMiddleware(async (context) => {
      const returned = context.context.returned;
      if (context.path !== "/get-session" || !returned || returned instanceof Error) {
        return;
      }
      const current = sessionUserSchema.safeParse(returned);
      if (!current.success || !isDemoActor(current.data.user, actorId)) {
        return context.json(null);
      }
    }),
  };
}
