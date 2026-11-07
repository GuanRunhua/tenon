import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { PASSKEY_ERROR_CODES, passkey } from "@better-auth/passkey";
import { APIError, BASE_ERROR_CODES, betterAuth } from "better-auth";
import { admin, twoFactor } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { tryGetContext } from "hono/context-storage";

import type { createBackgroundTasks } from "#/infra/background/background-tasks.factory.ts";
import type { Config } from "#/infra/config/schemas/config.schema.ts";
import type { Db } from "#/infra/db/db.factory.ts";
import * as schema from "#/infra/db/schema/auth.table.ts";
import type { SendEmail } from "#/infra/email/types/email.types.ts";
import { createEmailMessage } from "#/infra/email/utils/email-message.util.ts";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@tenon/contracts";
import { USER_STATUS } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { createPasskeyRegistration } from "./factories/passkey-registration.factory.ts";
import { createSecurityAudit } from "./factories/security-audit.factory.ts";
import type { AuthObservationVariables } from "./types/auth-observation.types.ts";
import type { RecordSecurityAudit } from "./types/security-audit.types.ts";
import { revokePasswordResetTokens } from "./utils/account-access.util.ts";
import { getAccountState } from "./utils/account-state.util.ts";
import { keepAuthLibraryError, observeAuthError } from "./utils/auth-error.util.ts";
import { consumePasskeyGrant } from "./utils/passkey-grant.util.ts";
import { runEmailCallback } from "./utils/run-email-callback.util.ts";

// Authentication hooks read the latest account state instead of trusting session snapshots.
async function readAccountState(db: Db, userId: string) {
  const user = await db.query.users.findFirst({
    columns: { isPasswordSetupRequired: true, disabledAt: true, deletedAt: true },
    where: { id: userId },
  });
  return user ? getAccountState(user) : USER_STATUS.DELETED;
}

// Without sendEmail no reset link can be requested; one issued earlier works until it expires.
export function createAuth(
  db: Db,
  config: Config,
  sendEmail: SendEmail | undefined,
  recordSecurityAudit?: RecordSecurityAudit,
  tasks?: ReturnType<typeof createBackgroundTasks>,
) {
  return betterAuth({
    appName: "Tenon",
    baseURL: config.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: config.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema, usePlural: true }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      ...(sendEmail && {
        // Disabled and soft-deleted accounts get the same response as any other request, but
        // no message. Better Auth still stores a token for them that is never delivered.
        sendResetPassword: ({ user, url }) =>
          runEmailCallback("auth.password-reset", user.id, async (requestId) => {
            const state = await readAccountState(db, user.id);
            if (state === USER_STATUS.DELETED || state === USER_STATUS.DISABLED) {
              return;
            }
            await sendEmail(
              createEmailMessage("auth.password-reset", {
                locale: await readEmailLocale(db, user.id),
                assetBaseUrl: config.EMAIL_ASSET_BASE_URL,
                to: user.email,
                userId: user.id,
                url,
              }),
              { requestId },
            );
          }),
      }),
      // Kept without a provider too: a link issued before the provider was removed still resets
      // the password, and that reset must still sign out every session and complete setup.
      onPasswordReset: async ({ user }) => {
        tryGetContext<{ Variables: AuthObservationVariables }>()?.set("passwordResetIdentity", {
          userId: user.id,
          wasPasswordSetupRequired:
            "isPasswordSetupRequired" in user && user.isPasswordSetupRequired === true,
        });
        await db
          .update(schema.users)
          .set({ isPasswordSetupRequired: false })
          .where(eq(schema.users.id, user.id));
        await revokePasswordResetTokens(db, user.id);
      },
      revokeSessionsOnPasswordReset: true,
    },
    user: {
      // Tenon-owned account state. input: false keeps /update-user from setting or clearing it;
      // the admin plugin's role and ban columns stay unused.
      additionalFields: {
        isSuperAdmin: { type: "boolean", required: true, defaultValue: false, input: false },
        isPasswordSetupRequired: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },
        disabledAt: { type: "date", required: false, input: false },
        deletedAt: { type: "date", required: false, input: false },
        lastSignInAt: { type: "date", required: false, input: false },
      },
    },
    // freshAge 0: the passkey password grant replaces Better Auth's 24-hour session-age check.
    session: { cookieCache: { enabled: false }, freshAge: 0 },
    databaseHooks: {
      session: {
        create: {
          // Runs after password verification, so a wrong password still answers 401 first and
          // the account state is disclosed only to someone who knows the password.
          before: async (session, context) => {
            const state = await readAccountState(db, session.userId);
            // A deleted account answers like an unregistered passkey on that path.
            if (
              state === USER_STATUS.DELETED &&
              context?.path === "/passkey/verify-authentication"
            ) {
              throw APIError.from("UNAUTHORIZED", PASSKEY_ERROR_CODES.PASSKEY_NOT_FOUND);
            }
            if (state === USER_STATUS.DELETED) {
              throw APIError.from("UNAUTHORIZED", BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD);
            }
            if (state === USER_STATUS.DISABLED) {
              throw APIError.from("FORBIDDEN", {
                code: TENON_ERRORS.ACCOUNT_DISABLED.code,
                message: "Account is disabled",
              });
            }
          },
        },
      },
    },
    rateLimit: { enabled: true, storage: "database" },
    advanced: {
      ...(tasks && { backgroundTasks: { handler: (promise) => tasks.run(promise) } }),
      // Local checkouts share one cookie host; isolate only development sessions by their public port.
      ...(config.APP_ENV === "development" && {
        cookiePrefix: `tenon-dev-${new URL(config.BETTER_AUTH_URL).port || "default"}`,
      }),
      database: { generateId: false },
      ipAddress: { ipAddressHeaders: [config.TRUSTED_IP_HEADER] },
    },
    plugins: [
      admin(),
      twoFactor({
        backupCodeOptions: { amount: 10 },
        ...(sendEmail && {
          otpOptions: {
            storeOTP: "hashed",
            sendOTP: ({ user, otp }) =>
              runEmailCallback("auth.two-factor-code", user.id, async (requestId) => {
                await sendEmail(
                  createEmailMessage("auth.two-factor-code", {
                    locale: await readEmailLocale(db, user.id),
                    assetBaseUrl: config.EMAIL_ASSET_BASE_URL,
                    to: user.email,
                    userId: user.id,
                    code: otp,
                  }),
                  { requestId },
                );
              }),
          },
        }),
      }),
      // BETTER_AUTH_URL is the browser origin; an explicit origin ignores the request's Origin header.
      passkey({
        rpID: new URL(config.BETTER_AUTH_URL).hostname,
        origin: new URL(config.BETTER_AUTH_URL).origin,
        registration: { afterVerification: consumePasskeyGrant },
      }),
      createPasskeyRegistration(),
      createSecurityAudit(config.TRUSTED_IP_HEADER, recordSecurityAudit),
    ],
    onAPIError: { onError: observeAuthError },
    // The request boundary owns diagnostics; the library logger only hands raw errors to that record.
    logger: { level: "error", log: keepAuthLibraryError },
  });
}

async function readEmailLocale(db: Db, userId: string) {
  const preference = await db.query.userPreferences.findFirst({
    columns: { locale: true },
    where: { userId },
  });
  return preference?.locale ?? "en";
}

export type Auth = ReturnType<typeof createAuth>;
