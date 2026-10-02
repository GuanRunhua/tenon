import { ORPCError } from "@orpc/server";
import type { RPCHandlerOptions } from "@orpc/server/fetch";

import { describeError } from "#infra/log/describe-error.ts";

import type { RequestContext } from "./request-context.ts";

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
