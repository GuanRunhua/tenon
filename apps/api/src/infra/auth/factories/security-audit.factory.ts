import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import { DrizzleQueryError } from "drizzle-orm";
import { tryGetContext } from "hono/context-storage";
import { z } from "zod";

import type { AuthObservationVariables } from "#/infra/auth/types/auth-observation.types.ts";
import type {
  RecordSecurityAudit,
  SecurityAuditEvent,
} from "#/infra/auth/types/security-audit.types.ts";
import { keepAuthLibraryError } from "#/infra/auth/utils/auth-error.util.ts";
import { requireActiveAccount } from "#/infra/auth/utils/native-account-state.util.ts";

const VERIFY_PATHS = [
  "/two-factor/verify-totp",
  "/two-factor/verify-otp",
  "/two-factor/verify-backup-code",
];
const PASSWORD_ACTIONS = new Map<
  string,
  Extract<SecurityAuditEvent, { errorCode: "INVALID_PASSWORD" }>["action"]
>([
  ["/change-password", "user.changePassword"],
  ["/two-factor/enable", "user.enableTwoFactor"],
  ["/two-factor/get-totp-uri", "user.enableTwoFactor"],
  ["/two-factor/disable", "user.disableTwoFactor"],
  ["/two-factor/generate-backup-codes", "user.regenerateBackupCodes"],
  ["/tenon/passkey/confirm-password", "user.addPasskey"],
]);
// Confirmation steps record wrong passwords only; their own success completes nothing.
const CONFIRMATION_PATHS = [
  "/two-factor/enable",
  "/two-factor/get-totp-uri",
  "/tenon/passkey/confirm-password",
];
const PASSKEY_SIGN_IN_PATH = "/passkey/verify-authentication";
const passkeyAssertionSchema = z.object({ response: z.object({ id: z.string() }) });
const savedPasskeySchema = z.object({ name: z.string() });

// Registered last: native successes mean the complete endpoint, including session cleanup, succeeded.
export function createSecurityAudit(
  trustedIpHeader: string,
  record: RecordSecurityAudit | undefined,
) {
  return {
    id: "tenon-security-audit",
    hooks: {
      before: [
        {
          matcher: (context) => context.path?.startsWith("/two-factor/") ?? false,
          handler: createAuthMiddleware(async (context) => {
            if (context.body?.trustDevice === true) {
              throw APIError.from("BAD_REQUEST", {
                code: "TWO_FACTOR_NOT_ENABLED",
                message: "Trusted devices are unavailable",
              });
            }
            if (context.path === "/two-factor/enable" && context.body?.method === "otp") {
              throw APIError.from("BAD_REQUEST", {
                code: "TWO_FACTOR_NOT_ENABLED",
                message:
                  "Confirm your password and verify a code to enable two-factor authentication",
              });
            }
            const session = await getSessionFromCtx(context);
            let userId = session?.user.id;
            if (session) {
              // Full-account lifecycle rules apply to native factor management as to account RPCs.
              requireActiveAccount(session.user);
              // Email-only factors are unverified; native enable would silently replace their backups.
              if (context.path === "/two-factor/enable" && session.user.twoFactorEnabled === true) {
                throw APIError.from("BAD_REQUEST", {
                  code: "TOTP_ALREADY_ENABLED",
                  message: "Two-factor authentication is already enabled",
                });
              }
              if (
                context.path === "/two-factor/verify-totp" &&
                session.user.twoFactorEnabled === true
              ) {
                const factor = await context.context.adapter.findOne<{ verified: boolean }>({
                  model: "twoFactor",
                  where: [{ field: "userId", value: session.user.id }],
                });
                // Capture the unverified factor before the native endpoint marks it verified.
                if (factor?.verified === false) {
                  tryGetContext<{ Variables: AuthObservationVariables }>()?.set(
                    "addingAuthenticatorUserId",
                    session.user.id,
                  );
                }
              }
            } else if (
              VERIFY_PATHS.includes(context.path ?? "") ||
              context.path === "/two-factor/send-otp"
            ) {
              // Capture identity before the native endpoint can consume its challenge on exhaustion.
              const cookie = context.context.createAuthCookie("two_factor");
              const identifier = await context.getSignedCookie(cookie.name, context.context.secret);
              const challenge = identifier
                ? await context.context.internalAdapter.findVerificationValue(identifier)
                : null;
              const user = challenge
                ? await context.context.internalAdapter.findUserById(challenge.value)
                : null;
              userId = user?.id;
              if (VERIFY_PATHS.includes(context.path ?? "") && userId) {
                tryGetContext<{ Variables: AuthObservationVariables }>()?.set(
                  "twoFactorSignInUserId",
                  userId,
                );
              }
            }
            // Provider removal must not turn the native hashed-code verifier into plain comparison.
            if (
              context.path === "/two-factor/verify-otp" &&
              !context.context.getPlugin("two-factor")?.options?.otpOptions?.sendOTP
            ) {
              throw APIError.from("BAD_REQUEST", {
                code: "OTP_NOT_CONFIGURED",
                message: "Email codes are unavailable",
              });
            }
            if (
              userId &&
              (context.path === "/two-factor/send-otp" || context.path === "/two-factor/verify-otp")
            ) {
              const factor = await context.context.adapter.findOne({
                model: "twoFactor",
                where: [{ field: "userId", value: userId }],
              });
              // A password-confirmed row provides backup codes and prevents stale-reset OTP reuse.
              if (!factor) {
                throw APIError.from("BAD_REQUEST", {
                  code: "TWO_FACTOR_NOT_ENABLED",
                  message: "Set up two-factor authentication before continuing",
                });
              }
            }
          }),
        },
        {
          matcher: (context) => context.path === PASSKEY_SIGN_IN_PATH,
          handler: createAuthMiddleware(async (context) => {
            // Capture the owner before rejection; an unregistered credential names no account.
            const assertion = passkeyAssertionSchema.safeParse(context.body);
            if (!assertion.success) {
              return;
            }
            const passkey = await context.context.adapter.findOne<{ userId: string }>({
              model: "passkey",
              where: [{ field: "credentialID", value: assertion.data.response.id }],
            });
            if (passkey) {
              tryGetContext<{ Variables: AuthObservationVariables }>()?.set(
                "passkeySignInUserId",
                passkey.userId,
              );
            }
          }),
        },
      ],
      after: [
        {
          matcher: (context) =>
            [
              "/sign-in/email",
              "/reset-password",
              PASSKEY_SIGN_IN_PATH,
              "/passkey/verify-registration",
              ...PASSWORD_ACTIONS.keys(),
              ...VERIFY_PATHS,
            ].includes(context.path ?? ""),
          handler: createAuthMiddleware(async (context) => {
            const requestContext = tryGetContext<{ Variables: AuthObservationVariables }>();
            if (!requestContext) {
              return;
            }
            if (!record) {
              throw new Error("HTTP authentication requires a security audit recorder");
            }
            const newSession = context.context.newSession;
            const returned = context.context.returned;
            const errorCode = isAPIError(returned) ? returned.body?.code : undefined;
            const passwordAction = context.path ? PASSWORD_ACTIONS.get(context.path) : undefined;
            let event: SecurityAuditEvent | undefined;
            if (context.path === "/sign-in/email") {
              if (!isAPIError(returned) && newSession) {
                event = { action: "user.signIn", outcome: "success", userId: newSession.user.id };
              } else if (
                (errorCode === "INVALID_EMAIL_OR_PASSWORD" || errorCode === "ACCOUNT_DISABLED") &&
                typeof context.body?.email === "string"
              ) {
                event = {
                  action: "user.signIn",
                  outcome: "failure",
                  email: context.body.email,
                  errorCode,
                };
              }
            } else if (context.path === PASSKEY_SIGN_IN_PATH) {
              const signInUserId = requestContext.get("passkeySignInUserId");
              if (!isAPIError(returned) && newSession) {
                event = { action: "user.signIn", outcome: "success", userId: newSession.user.id };
              } else if (
                signInUserId &&
                (errorCode === "ACCOUNT_DISABLED" ||
                  errorCode === "PASSKEY_NOT_FOUND" ||
                  errorCode === "AUTHENTICATION_FAILED")
              ) {
                event = {
                  action: "user.signIn",
                  outcome: "failure",
                  userId: signInUserId,
                  errorCode,
                };
              }
            } else if (context.path === "/passkey/verify-registration") {
              if (!isAPIError(returned) && context.context.session) {
                const saved = savedPasskeySchema.safeParse(returned);
                event = {
                  action: "user.addPasskey",
                  outcome: "success",
                  userId: context.context.session.user.id,
                  ...(saved.success && { details: { passkeyName: saved.data.name } }),
                };
              }
            } else if (VERIFY_PATHS.includes(context.path ?? "")) {
              const signInUserId = requestContext.get("twoFactorSignInUserId");
              const addingAuthenticatorUserId = requestContext.get("addingAuthenticatorUserId");
              if (signInUserId) {
                if (!isAPIError(returned) && newSession) {
                  event = { action: "user.signIn", outcome: "success", userId: newSession.user.id };
                } else if (
                  errorCode === "INVALID_CODE" ||
                  errorCode === "INVALID_BACKUP_CODE" ||
                  errorCode === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" ||
                  errorCode === "ACCOUNT_TEMPORARILY_LOCKED"
                ) {
                  event = {
                    action: "user.signIn",
                    outcome: "failure",
                    userId: signInUserId,
                    errorCode,
                  };
                }
              } else if (
                !isAPIError(returned) &&
                context.path === "/two-factor/verify-totp" &&
                addingAuthenticatorUserId
              ) {
                event = {
                  action: "user.addAuthenticator",
                  outcome: "success",
                  userId: addingAuthenticatorUserId,
                };
              } else if (
                !isAPIError(returned) &&
                context.context.session &&
                context.path !== "/two-factor/verify-backup-code" &&
                context.context.session.user.twoFactorEnabled !== true
              ) {
                event = {
                  action: "user.enableTwoFactor",
                  outcome: "success",
                  userId: context.context.session.user.id,
                };
              }
            } else if (passwordAction && context.context.session) {
              const action =
                context.path === "/two-factor/get-totp-uri" &&
                context.context.session.user.twoFactorEnabled === true
                  ? "user.addAuthenticator"
                  : passwordAction;
              if (!isAPIError(returned) && !CONFIRMATION_PATHS.includes(context.path ?? "")) {
                event = {
                  action,
                  outcome: "success",
                  userId: context.context.session.user.id,
                };
              } else if (errorCode === "INVALID_PASSWORD") {
                event = {
                  action,
                  outcome: "failure",
                  userId: context.context.session.user.id,
                  errorCode,
                };
              }
            } else if (context.path === "/reset-password" && !isAPIError(returned)) {
              const identity = requestContext.get("passwordResetIdentity");
              if (identity) {
                event = {
                  action: identity.wasPasswordSetupRequired
                    ? "user.completePasswordSetup"
                    : "user.recoverPassword",
                  outcome: "success",
                  userId: identity.userId,
                };
              }
            }
            if (!event) {
              return;
            }
            try {
              await record(
                {
                  requestId: requestContext.get("requestId"),
                  ipAddress: requestContext.req.header(trustedIpHeader) ?? null,
                  userAgent: requestContext.req.header("user-agent") ?? null,
                },
                event,
              );
            } catch (error) {
              if (event.action === "user.signIn" && event.outcome === "success") {
                try {
                  if (newSession) {
                    await context.context.internalAdapter.deleteSession(newSession.session.token);
                  }
                } catch (compensationError) {
                  // The SQL wrapper contains the bound session token; retain the actual driver fault.
                  const deletionError =
                    compensationError instanceof DrizzleQueryError
                      ? (compensationError.cause ?? new Error("Unaudited session deletion failed"))
                      : compensationError;
                  keepAuthLibraryError(
                    "error",
                    "Failed to remove unaudited session",
                    deletionError,
                  );
                }
                throw error;
              }
              // Lookup SQL wrappers can contain a mistyped secret; preserve the driver fault only.
              const recordingError =
                error instanceof DrizzleQueryError
                  ? (error.cause ?? new Error("Security event recording failed"))
                  : error;
              requestContext.get("log").error("Failed to record security event", {
                error: recordingError,
                action: event.action,
              });
            }
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}
