import { APIError } from "better-auth/api";

import { USER_STATUS } from "@tenon/contracts/schemas";
import { TENON_ERRORS } from "@tenon/exceptions";

import { getAccountState } from "./account-state.util.ts";

// Better Auth types additional user fields as an open record; only a literal true marks pending setup.
type NativeSessionUser = Record<string, unknown> & {
  isPasswordSetupRequired?: unknown;
  disabledAt?: Date | null;
  deletedAt?: Date | null;
};

// Native self-service credential endpoints apply the same lifecycle precedence and registry
// messages as protected RPCs.
export function requireActiveAccount(user: NativeSessionUser) {
  const state = getAccountState({
    isPasswordSetupRequired: user.isPasswordSetupRequired === true,
    disabledAt: user.disabledAt,
    deletedAt: user.deletedAt,
  });
  if (state === USER_STATUS.DELETED) {
    throw APIError.from("UNAUTHORIZED", {
      code: TENON_ERRORS.UNAUTHORIZED.code,
      message: TENON_ERRORS.UNAUTHORIZED.message,
    });
  }
  if (state === USER_STATUS.DISABLED) {
    throw APIError.from("FORBIDDEN", {
      code: TENON_ERRORS.ACCOUNT_DISABLED.code,
      message: TENON_ERRORS.ACCOUNT_DISABLED.message,
    });
  }
  if (state === USER_STATUS.PASSWORD_SETUP_REQUIRED) {
    throw APIError.from("FORBIDDEN", {
      code: TENON_ERRORS.PASSWORD_SETUP_REQUIRED.code,
      message: TENON_ERRORS.PASSWORD_SETUP_REQUIRED.message,
    });
  }
}
