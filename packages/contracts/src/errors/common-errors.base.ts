import { oc } from "@orpc/contract";

export const base = oc.errors({
  UNAUTHORIZED: {},
  FORBIDDEN: {},
  NOT_FOUND: {},
  CONFLICT: {},
  ACCOUNT_DISABLED: {},
  PASSWORD_SETUP_REQUIRED: {},
});
