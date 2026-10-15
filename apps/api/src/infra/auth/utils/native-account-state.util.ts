import { APIError } from "better-auth/api";

import { USER_STATUS } from "@tenon/contracts/schemas";

import { getAccountState } from "./account-state.util.ts";

// Better Auth types additional user fields as an open record; only a literal true marks pending setup.
type NativeSessionUser = Record<string, unknown> & {
  isPasswordSetupRequired?: unknown;
  disabledAt?: Date | null;
  deletedAt?: Date | null;
};

// Native self-service credential endpoints apply the same lifecycle precedence as protected RPCs.
export function requireActiveAccount(user: NativeSessionUser) {
  const state = getAccountState({
    isPasswordSetupRequired: user.isPasswordSetupRequired === true,
    disabledAt: user.disabledAt,
    deletedAt: user.deletedAt,
  });
  if (state === USER_STATUS.DELETED) {
    throw APIError.from("UNAUTHORIZED", {
      code: "UNAUTHORIZED",
      message: "Authentication required",
    });
  }
  if (state === USER_STATUS.DISABLED) {
    throw APIError.from("FORBIDDEN", {
      code: "ACCOUNT_DISABLED",
      message: "Account is disabled",
    });
  }
  if (state === USER_STATUS.PASSWORD_SETUP_REQUIRED) {
    throw APIError.from("FORBIDDEN", {
      code: "PASSWORD_SETUP_REQUIRED",
      message: "Password setup is required",
    });
  }
}
