import { oc } from "@orpc/contract";

import { TENON_ERRORS } from "@tenon/exceptions";

import { rpcErrorDataSchema } from "./schemas/rpc-error.schema.ts";

// Every procedure can report these validated failures; operation-specific errors stay local.
export const base = oc.errors({
  [TENON_ERRORS.UNAUTHORIZED.code]: {
    message: TENON_ERRORS.UNAUTHORIZED.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.FORBIDDEN.code]: {
    message: TENON_ERRORS.FORBIDDEN.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.NOT_FOUND.code]: {
    message: TENON_ERRORS.NOT_FOUND.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.CONFLICT.code]: {
    message: TENON_ERRORS.CONFLICT.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.BAD_REQUEST.code]: {
    message: TENON_ERRORS.BAD_REQUEST.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.IDEMPOTENCY_KEY_REUSED.code]: {
    message: TENON_ERRORS.IDEMPOTENCY_KEY_REUSED.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.INTERNAL_SERVER_ERROR.code]: {
    message: TENON_ERRORS.INTERNAL_SERVER_ERROR.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.ACCOUNT_DISABLED.code]: {
    message: TENON_ERRORS.ACCOUNT_DISABLED.message,
    data: rpcErrorDataSchema,
  },
  [TENON_ERRORS.PASSWORD_SETUP_REQUIRED.code]: {
    message: TENON_ERRORS.PASSWORD_SETUP_REQUIRED.message,
    data: rpcErrorDataSchema,
  },
});
