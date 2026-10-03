import { COMMON_ERROR_STATUS_MAP, ORPCError } from "@orpc/server";
import type { RPCHandlerOptions } from "@orpc/server/fetch";

import { describeError } from "#/infra/log/utils/describe-error.util.ts";
import type { RequestContext } from "#/infra/orpc/types/request-context.types.ts";

// The RPC handler answers 500 for any code outside oRPC's common map, and contract error maps
// carry no status, so every other declared error code needs its HTTP status here.
export const RPC_ERROR_STATUS_MAP = {
  ...COMMON_ERROR_STATUS_MAP,
  ACCOUNT_DISABLED: 403,
  PASSWORD_SETUP_REQUIRED: 403,
  PASSWORD_REUSED: 422,
  PASSWORD_SETUP_NOT_REQUIRED: 409,
} satisfies Record<string, number>;

export const mapRpcErrors: NonNullable<
  RPCHandlerOptions<RequestContext>["clientInterceptors"]
>[number] = async (interceptorOptions) => {
  const { context, procedure, path } = interceptorOptions;
  try {
    return await interceptorOptions.next();
  } catch (error) {
    if (
      error instanceof ORPCError &&
      (Object.hasOwn(procedure["~orpc"].errorMap, error.code) || error.code === "BAD_REQUEST")
    ) {
      throw error;
    }
    context.log.error("Unexpected RPC error", {
      ...describeError(error),
      path: path.join("."),
    });
    throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Internal server error" });
  }
};
