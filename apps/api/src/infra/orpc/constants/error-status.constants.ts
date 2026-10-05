import { TENON_ERRORS } from "@tenon/exceptions";
import type { TenonErrorCode } from "@tenon/exceptions";

type ApiErrorCode = Exclude<
  TenonErrorCode,
  | typeof TENON_ERRORS.INVALID_EMAIL_OR_PASSWORD.code
  | typeof TENON_ERRORS.INVALID_TOKEN.code
  | typeof TENON_ERRORS.RESET_PASSWORD_DISABLED.code
  | typeof TENON_ERRORS.TOO_MANY_REQUESTS.code
>;

// Better Auth owns its native responses; every code projected by our API has an explicit status.
export const ERROR_STATUS_MAP = {
  [TENON_ERRORS.UNAUTHORIZED.code]: 401,
  [TENON_ERRORS.FORBIDDEN.code]: 403,
  [TENON_ERRORS.NOT_FOUND.code]: 404,
  [TENON_ERRORS.CONFLICT.code]: 409,
  [TENON_ERRORS.BAD_REQUEST.code]: 400,
  [TENON_ERRORS.METHOD_NOT_ALLOWED.code]: 405,
  [TENON_ERRORS.INTERNAL_SERVER_ERROR.code]: 500,
  [TENON_ERRORS.ACCOUNT_DISABLED.code]: 403,
  [TENON_ERRORS.PASSWORD_SETUP_REQUIRED.code]: 403,
  [TENON_ERRORS.PASSWORD_REUSED.code]: 422,
  [TENON_ERRORS.PASSWORD_SETUP_NOT_REQUIRED.code]: 409,
  [TENON_ERRORS.USER_PROTECTED.code]: 403,
  [TENON_ERRORS.USER_STATE_CONFLICT.code]: 409,
  [TENON_ERRORS.EMAIL_TAKEN.code]: 409,
  [TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER.code]: 409,
  [TENON_ERRORS.SETUP_EMAIL_UNAVAILABLE.code]: 409,
} as const satisfies Record<ApiErrorCode, number>;
