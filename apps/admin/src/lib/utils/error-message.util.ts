import { DemoReadOnlyError } from "#/lib/utils/demo-mode.util.ts";
import {
  TENON_ERRORS,
  VALIDATION_RULES,
  TenonCommunicationException,
  TenonRemoteException,
  toValidationIssues,
  validationIssueSchema,
} from "@tenon/exceptions";
import type { TenonErrorCode, ValidationRuleCode } from "@tenon/exceptions";

const ERROR_KEYS = {
  [TENON_ERRORS.UNAUTHORIZED.code]: "common:errors.unauthorized",
  [TENON_ERRORS.FORBIDDEN.code]: "common:errors.forbidden",
  [TENON_ERRORS.NOT_FOUND.code]: "common:errors.notFound",
  [TENON_ERRORS.CONFLICT.code]: "common:errors.conflict",
  [TENON_ERRORS.BAD_REQUEST.code]: "common:errors.validation",
  [TENON_ERRORS.METHOD_NOT_ALLOWED.code]: "common:errors.generic",
  [TENON_ERRORS.INTERNAL_SERVER_ERROR.code]: "common:errors.generic",
  [TENON_ERRORS.IDEMPOTENCY_KEY_REUSED.code]: "common:errors.generic",
  [TENON_ERRORS.EDIT_CONFLICT.code]: "common:errors.editConflict",
  [TENON_ERRORS.PAYLOAD_TOO_LARGE.code]: "common:errors.generic",
  [TENON_ERRORS.EMAIL_SEND_FAILED.code]: "common:errors.generic",
  [TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED.code]: "common:errors.emailOutcomeUnconfirmed",
  [TENON_ERRORS.EMAIL_UNAVAILABLE.code]: "common:errors.emailUnavailable",
  [TENON_ERRORS.ACCOUNT_DISABLED.code]: "common:errors.accountDisabled",
  [TENON_ERRORS.PASSWORD_SETUP_REQUIRED.code]: "common:errors.passwordSetupRequired",
  [TENON_ERRORS.INVALID_EMAIL_OR_PASSWORD.code]: "common:errors.invalidCredentials",
  [TENON_ERRORS.INVALID_TOKEN.code]: "common:errors.resetLinkInvalid",
  [TENON_ERRORS.INVALID_PASSWORD.code]: "common:errors.invalidPassword",
  [TENON_ERRORS.RESET_PASSWORD_DISABLED.code]: "common:errors.resetUnavailable",
  [TENON_ERRORS.TOO_MANY_REQUESTS.code]: "common:errors.tooManyAttempts",
  [TENON_ERRORS.INVALID_CODE.code]: "common:errors.invalidCode",
  [TENON_ERRORS.INVALID_BACKUP_CODE.code]: "common:errors.invalidBackupCode",
  [TENON_ERRORS.TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE.code]: "common:errors.twoFactorAttempts",
  [TENON_ERRORS.INVALID_TWO_FACTOR_COOKIE.code]: "common:errors.twoFactorExpired",
  [TENON_ERRORS.OTP_HAS_EXPIRED.code]: "common:errors.emailCodeExpired",
  [TENON_ERRORS.TOTP_ALREADY_ENABLED.code]: "common:errors.authenticatorAlreadyEnabled",
  [TENON_ERRORS.TWO_FACTOR_NOT_ENABLED.code]: "common:errors.twoFactorNotEnabled",
  [TENON_ERRORS.OTP_NOT_CONFIGURED.code]: "common:errors.emailCodeUnavailable",
  [TENON_ERRORS.OTP_NOT_ENABLED.code]: "common:errors.emailCodeUnavailable",
  [TENON_ERRORS.TOTP_NOT_ENABLED.code]: "common:errors.authenticatorNotEnabled",
  [TENON_ERRORS.TOTP_NOT_CONFIGURED.code]: "common:errors.authenticatorUnavailable",
  [TENON_ERRORS.BACKUP_CODES_NOT_ENABLED.code]: "common:errors.backupCodesUnavailable",
  [TENON_ERRORS.ACCOUNT_TEMPORARILY_LOCKED.code]: "common:errors.twoFactorLocked",
  [TENON_ERRORS.PASSKEY_CONFIRMATION_REQUIRED.code]: "common:errors.passkeyConfirmationRequired",
  [TENON_ERRORS.PASSKEY_NOT_FOUND.code]: "common:errors.passkeyNotFound",
  [TENON_ERRORS.AUTHENTICATION_FAILED.code]: "common:errors.passkeyFailed",
  [TENON_ERRORS.CHALLENGE_NOT_FOUND.code]: "common:errors.passkeyChallengeExpired",
  [TENON_ERRORS.PASSWORD_REUSED.code]: "common:errors.passwordReused",
  [TENON_ERRORS.PASSWORD_SETUP_NOT_REQUIRED.code]: "common:errors.passwordAlreadySet",
  [TENON_ERRORS.USER_PROTECTED.code]: "common:errors.userProtected",
  [TENON_ERRORS.USER_STATE_CONFLICT.code]: "common:errors.userStateConflict",
  [TENON_ERRORS.EMAIL_TAKEN.code]: "common:errors.emailTaken",
  [TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.code]: "common:errors.emailBelongsToDeletedUser",
  [TENON_ERRORS.ROLE_KEY_TAKEN.code]: "common:errors.roleKeyTaken",
  [TENON_ERRORS.ROLE_KEY_BELONGS_TO_DELETED_ROLE.code]: "common:errors.roleKeyBelongsToDeletedRole",
  [TENON_ERRORS.ROLE_NAME_TAKEN.code]: "common:errors.roleNameTaken",
  [TENON_ERRORS.ROLE_NAME_BELONGS_TO_DELETED_ROLE.code]:
    "common:errors.roleNameBelongsToDeletedRole",
  [TENON_ERRORS.ROLE_STATE_CONFLICT.code]: "common:errors.roleStateConflict",
} as const satisfies Record<TenonErrorCode, string>;

const EMAIL_SEND_KEYS = {
  transient: "common:errors.emailSend.transient",
  "rate-limited": "common:errors.emailSend.rate-limited",
  quota: "common:errors.emailSend.quota",
  rejected: "common:errors.emailSend.rejected",
} as const;

const FIELD_KEYS = {
  [VALIDATION_RULES.MIN_LENGTH.code]: "common:validation.minLength",
  [VALIDATION_RULES.MAX_LENGTH.code]: "common:validation.maxLength",
  [VALIDATION_RULES.MIN_VALUE.code]: "common:validation.minValue",
  [VALIDATION_RULES.MAX_VALUE.code]: "common:validation.maxValue",
  [VALIDATION_RULES.INVALID_TYPE.code]: "common:validation.invalid",
  [VALIDATION_RULES.INVALID_FORMAT.code]: "common:validation.invalidFormat",
  [VALIDATION_RULES.INVALID_VALUE.code]: "common:validation.invalid",
  [VALIDATION_RULES.PERMISSION_READ_REQUIRED.code]: "common:validation.permissionReadRequired",
  [VALIDATION_RULES.PASSWORD_MISMATCH.code]: "common:validation.passwordMismatch",
} as const satisfies Record<ValidationRuleCode, string>;

type FieldKey =
  | (typeof FIELD_KEYS)[keyof typeof FIELD_KEYS]
  | typeof ERROR_KEYS.PASSWORD_REUSED
  | typeof ERROR_KEYS.INVALID_PASSWORD
  | typeof ERROR_KEYS.INVALID_CODE
  | typeof ERROR_KEYS.INVALID_BACKUP_CODE
  | "common:validation.minValueExclusive"
  | "common:validation.maxValueExclusive"
  | "common:validation.required"
  | "common:validation.invalidEmail";
type TranslateField = (
  key: FieldKey,
  params?: { min?: number; max?: number; inclusive?: boolean; permission?: string },
) => string;

// Keep structured errors in state and translate during rendering so language switches update existing feedback.
export function getErrorMessageKey(error: unknown, intent: "read" | "write" = "read") {
  if (error instanceof DemoReadOnlyError) {
    return "common:errors.demoReadOnly";
  }
  if (error instanceof TenonRemoteException) {
    if (error.code === TENON_ERRORS.EMAIL_SEND_FAILED.code) {
      const data = TENON_ERRORS.EMAIL_SEND_FAILED.data.safeParse(error.data);
      if (data.success) {
        return EMAIL_SEND_KEYS[data.data.kind];
      }
    }
    return ERROR_KEYS[error.code];
  }
  if (error instanceof TenonCommunicationException) {
    if (error.reason === "cancelled") {
      return undefined;
    }
    if (intent === "write") {
      return "common:errors.writeUnconfirmed";
    }
    if (error.reason === "timeout") {
      return "common:errors.timeout";
    }
    if (error.reason === "malformed") {
      return "common:errors.invalidResponse";
    }
    return "common:errors.cannotConnect";
  }
  return "common:errors.generic";
}

// Stored outcomes, such as an operation-log failure, keep only the code; unknown codes read as generic.
export function getErrorCodeMessageKey(code: string) {
  return isTenonErrorCode(code) ? ERROR_KEYS[code] : "common:errors.generic";
}

// A stored code is plain text; only registered codes may select registry copy.
function isTenonErrorCode(code: string): code is TenonErrorCode {
  return Object.hasOwn(ERROR_KEYS, code);
}

// Local validators and validated server issues share rule vocabulary; raw message text is never rendered.
export function getFieldErrorMessage(errors: readonly unknown[], translate: TranslateField) {
  const error = errors[0];
  if (error === undefined) {
    return undefined;
  }
  if (
    error instanceof TenonRemoteException &&
    (error.code === TENON_ERRORS.PASSWORD_REUSED.code ||
      error.code === TENON_ERRORS.INVALID_PASSWORD.code ||
      error.code === TENON_ERRORS.INVALID_CODE.code ||
      error.code === TENON_ERRORS.INVALID_BACKUP_CODE.code)
  ) {
    return translate(ERROR_KEYS[error.code]);
  }
  try {
    const parsed = validationIssueSchema.safeParse(error);
    const issue = parsed.success ? parsed.data : toValidationIssues([error])[0];
    if (issue) {
      // A one-character minimum is a presence check, and an email format gets its own wording.
      if (issue.code === VALIDATION_RULES.MIN_LENGTH.code && issue.params.min === 1) {
        return translate("common:validation.required");
      }
      if (issue.code === VALIDATION_RULES.INVALID_FORMAT.code) {
        return translate(
          issue.params.format === "email"
            ? "common:validation.invalidEmail"
            : FIELD_KEYS.INVALID_FORMAT,
        );
      }
      if (issue.code === VALIDATION_RULES.MIN_VALUE.code && !issue.params.inclusive) {
        return translate("common:validation.minValueExclusive", issue.params);
      }
      if (issue.code === VALIDATION_RULES.MAX_VALUE.code && !issue.params.inclusive) {
        return translate("common:validation.maxValueExclusive", issue.params);
      }
      return translate(FIELD_KEYS[issue.code], "params" in issue ? issue.params : undefined);
    }
  } catch {
    // Invalid validation metadata is a generic field error, never raw diagnostic text.
  }
  return translate(FIELD_KEYS.INVALID_VALUE);
}

type ErrorKey = NonNullable<ReturnType<typeof getErrorMessageKey>> | "common:errors.retryAfter";
type TranslateError = (key: ErrorKey, params?: { seconds?: number }) => string;

// Rate-limit and email-delivery feedback use validated response data; every other message depends only on identity and intent.
export function getErrorMessage(
  error: unknown,
  translate: TranslateError,
  intent: "read" | "write" = "read",
) {
  if (error instanceof TenonRemoteException && error.code === TENON_ERRORS.TOO_MANY_REQUESTS.code) {
    const data = TENON_ERRORS.TOO_MANY_REQUESTS.data.safeParse(error.data);
    if (data.success) {
      return translate("common:errors.retryAfter", { seconds: data.data.retryAfterSeconds });
    }
  }
  const key = getErrorMessageKey(error, intent);
  return key ? translate(key) : undefined;
}

// A missing transport result or nonterminal email outcome keeps the same action available to retry.
export function isUnconfirmedWrite(error: unknown) {
  return (
    (error instanceof TenonCommunicationException && error.reason !== "cancelled") ||
    (error instanceof TenonRemoteException &&
      error.code === TENON_ERRORS.EMAIL_OUTCOME_UNCONFIRMED.code)
  );
}
