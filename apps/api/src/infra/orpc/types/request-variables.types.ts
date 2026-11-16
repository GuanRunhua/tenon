import type { Logger } from "#/infra/log/logger.factory.ts";

// Hono variables of every API request: correlation and logger, the access line's procedure and
// actor, and Better Auth's request-local audit and diagnostic state.
export type TenonRequestVariables = {
  twoFactorSignInUserId?: string;
  addingAuthenticatorUserId?: string;
  passkeySignInUserId?: string;
  passwordResetIdentity?: { userId: string; wasPasswordSetupRequired: boolean };
  log: Logger;
  requestId: string;
  traceId: string;
  // The oRPC session middleware names the matched procedure and its actor for the access line.
  operation?: string;
  actorId?: string;
  // Undefined outside the native Auth HTTP boundary, false before its first diagnostic.
  isAuthErrorRecorded?: boolean;
  // A raw failure Better Auth gave only to its logger, waiting for this request's single record.
  authLibraryError?: Error;
};
