// The native recorder has its own identity; authenticated management writers stay non-nullable.
export type SecurityAuditEvent =
  | {
      action: "user.signIn";
      outcome: "failure";
      email: string;
      errorCode: "INVALID_EMAIL_OR_PASSWORD" | "ACCOUNT_DISABLED";
    }
  | {
      action: "user.signIn";
      outcome: "failure";
      userId: string;
      errorCode:
        | "INVALID_CODE"
        | "INVALID_BACKUP_CODE"
        | "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE"
        | "ACCOUNT_TEMPORARILY_LOCKED"
        | "ACCOUNT_DISABLED"
        | "PASSKEY_NOT_FOUND"
        | "AUTHENTICATION_FAILED";
    }
  | {
      action:
        | "user.changePassword"
        | "user.enableTwoFactor"
        | "user.addAuthenticator"
        | "user.disableTwoFactor"
        | "user.regenerateBackupCodes"
        | "user.addPasskey";
      outcome: "failure";
      userId: string;
      errorCode: "INVALID_PASSWORD";
    }
  | {
      action:
        | "user.signIn"
        | "user.changePassword"
        | "user.recoverPassword"
        | "user.completePasswordSetup"
        | "user.enableTwoFactor"
        | "user.addAuthenticator"
        | "user.disableTwoFactor"
        | "user.regenerateBackupCodes"
        | "user.addPasskey";
      outcome: "success";
      userId: string;
      details?: { passkeyName: string };
    };
export type SecurityAuditRequest = {
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
};
export type RecordSecurityAudit = (
  request: SecurityAuditRequest,
  event: SecurityAuditEvent,
) => Promise<void>;
