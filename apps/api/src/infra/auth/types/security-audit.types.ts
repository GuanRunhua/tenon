// The native recorder has its own identity; authenticated management writers stay non-nullable.
export type SecurityAuditEvent =
  | {
      action: "user.signIn";
      outcome: "failure";
      email: string;
      errorCode: "INVALID_EMAIL_OR_PASSWORD" | "ACCOUNT_DISABLED";
    }
  | {
      action: "user.changePassword";
      outcome: "failure";
      userId: string;
      errorCode: "INVALID_PASSWORD";
    }
  | {
      action:
        | "user.signIn"
        | "user.changePassword"
        | "user.recoverPassword"
        | "user.completePasswordSetup";
      outcome: "success";
      userId: string;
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
