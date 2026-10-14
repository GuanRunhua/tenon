import type { BetterAuthPlugin } from "better-auth";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { DrizzleQueryError } from "drizzle-orm";
import { tryGetContext } from "hono/context-storage";

import type { AuthObservationVariables } from "#/infra/auth/types/auth-observation.types.ts";
import type {
  RecordSecurityAudit,
  SecurityAuditEvent,
} from "#/infra/auth/types/security-audit.types.ts";
import { keepAuthLibraryError } from "#/infra/auth/utils/auth-error.util.ts";

// Registered last: native successes mean the complete endpoint, including session cleanup, succeeded.
export function createSecurityAudit(
  trustedIpHeader: string,
  record: RecordSecurityAudit | undefined,
) {
  return {
    id: "tenon-security-audit",
    hooks: {
      after: [
        {
          matcher: (context) =>
            ["/sign-in/email", "/change-password", "/reset-password"].includes(context.path ?? ""),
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
            } else if (context.path === "/change-password" && context.context.session) {
              if (!isAPIError(returned)) {
                event = {
                  action: "user.changePassword",
                  outcome: "success",
                  userId: context.context.session.user.id,
                };
              } else if (errorCode === "INVALID_PASSWORD") {
                event = {
                  action: "user.changePassword",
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
