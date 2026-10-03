import { ORPCError } from "@orpc/client";

export function getRpcErrorKey(error: unknown) {
  if (error instanceof ORPCError) {
    switch (error.code) {
      case "UNAUTHORIZED":
        return "common:errors.unauthorized";
      case "ACCOUNT_DISABLED":
        return "common:errors.accountDisabled";
      case "PASSWORD_SETUP_REQUIRED":
        return "common:errors.passwordSetupRequired";
      case "PASSWORD_REUSED":
        return "common:errors.passwordReused";
    }
  }
  return "common:errors.generic";
}
