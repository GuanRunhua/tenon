import type { BetterAuthPlugin } from "better-auth";
import { BASE_ERROR_CODES } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
  sessionMiddleware,
} from "better-auth/api";
import { z } from "zod";

import { requireActiveAccount } from "#/infra/auth/utils/native-account-state.util.ts";
import {
  createPasskeyConfirmationRequired,
  hasPasskeyGrant,
  issuePasskeyGrant,
} from "#/infra/auth/utils/passkey-grant.util.ts";
import { passkeyNameSchema } from "@tenon/contracts/schemas";

const CONFIRM_PASSKEY_PASSWORD_PATH = "/tenon/passkey/confirm-password";

// Current-password checks stay native, so passkey confirmation shares Better Auth's rate limiting.
export function createPasskeyRegistration() {
  return {
    id: "tenon-passkey-registration",
    endpoints: {
      confirmPasskeyPassword: createAuthEndpoint(
        CONFIRM_PASSKEY_PASSWORD_PATH,
        {
          method: "POST",
          body: z.object({ password: z.string() }),
          use: [sessionMiddleware],
        },
        async (context) => {
          const { session, user } = context.context.session;
          requireActiveAccount(user);
          const account = await context.context.internalAdapter.findCredentialAccount(user.id);
          if (
            !account?.password ||
            !(await context.context.password.verify({
              hash: account.password,
              password: context.body.password,
            }))
          ) {
            throw APIError.from("BAD_REQUEST", BASE_ERROR_CODES.INVALID_PASSWORD);
          }
          return context.json(await issuePasskeyGrant(context, session.id, user.id));
        },
      ),
    },
    hooks: {
      before: [
        {
          matcher: (context) =>
            context.path === "/passkey/generate-register-options" ||
            context.path === "/passkey/verify-registration",
          handler: createAuthMiddleware(async (context) => {
            const session = await getSessionFromCtx(context);
            // Without a session the native endpoint answers its own 401.
            if (!session) {
              return;
            }
            requireActiveAccount(session.user);
            if (context.path === "/passkey/verify-registration") {
              // Rejected before verification, so the challenge and the grant both survive.
              // Every session starts on an audited sign-in path, never from registration.
              if (context.body?.createSession === true) {
                throw APIError.from("BAD_REQUEST", {
                  code: "VALIDATION_ERROR",
                  message: "Registration cannot create a session",
                });
              }
              if (!passkeyNameSchema.safeParse(context.body?.name).success) {
                throw APIError.from("BAD_REQUEST", {
                  code: "VALIDATION_ERROR",
                  message: "Invalid passkey name",
                });
              }
              return;
            }
            if (!(await hasPasskeyGrant(context, session.session.id, session.user.id))) {
              throw createPasskeyConfirmationRequired();
            }
            // addPasskey({ name }) sends the label as the WebAuthn user name; password managers
            // must show the account email instead.
            return { context: { query: { ...context.query, name: session.user.email } } };
          }),
        },
      ],
    },
    rateLimit: [
      {
        pathMatcher: (path) => path === CONFIRM_PASSKEY_PASSWORD_PATH,
        window: 10,
        max: 3,
      },
    ],
  } satisfies BetterAuthPlugin;
}
