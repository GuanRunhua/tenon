import { ORPCError } from "@orpc/client";

export function getRpcErrorKey(error: unknown) {
  if (error instanceof ORPCError) {
    switch (error.code) {
      case "UNAUTHORIZED":
        return "errors.unauthorized";
      case "ACCOUNT_DISABLED":
        return "errors.accountDisabled";
      case "PASSWORD_SETUP_REQUIRED":
        return "errors.passwordSetupRequired";
      case "PASSWORD_REUSED":
        return "errors.passwordReused";
    }
  }
  return "errors.generic";
}
