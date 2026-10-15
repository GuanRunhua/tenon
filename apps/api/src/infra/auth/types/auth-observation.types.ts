import type { Logger } from "#/infra/log/logger.factory.ts";

export type AuthObservationVariables = {
  twoFactorSignInUserId?: string;
  addingAuthenticatorUserId?: string;
  passkeySignInUserId?: string;
  passwordResetIdentity?: { userId: string; wasPasswordSetupRequired: boolean };
  log: Logger;
  requestId: string;
  // Undefined outside the native Auth HTTP boundary, false before its first diagnostic.
  isAuthErrorRecorded?: boolean;
  // A raw failure Better Auth gave only to its logger, waiting for this request's single record.
  authLibraryError?: Error;
};
