import { ORPCError, ValidationError } from "@orpc/server";
import type { RPCHandlerOptions } from "@orpc/server/fetch";

import { takeAuthLibraryError } from "#/infra/auth/utils/auth-error.util.ts";
import type { RequestContext } from "#/infra/orpc/types/request-context.types.ts";
import {
  TENON_ERRORS,
  TenonValidationException,
  toPublicError,
  toTenonException,
  toValidationIssues,
} from "@tenon/exceptions";

// Input validation is the only SDK validation that describes a caller mistake; output faults stay internal.
function createRpcError(error: unknown, context: RequestContext, path: readonly string[]) {
  let exception;
  try {
    exception = toTenonException(
      error instanceof ORPCError &&
        error.code === TENON_ERRORS.BAD_REQUEST.code &&
        error.cause instanceof ValidationError
        ? new TenonValidationException(TENON_ERRORS.BAD_REQUEST, {
            cause: error.cause,
            data: { issues: toValidationIssues(error.cause.issues) },
          })
        : error,
    );
  } catch (normalizationError) {
    exception = toTenonException(normalizationError);
  }
  if (exception.kind === "internal") {
    context.log.error("Unexpected RPC error", {
      error: exception,
      libraryError: takeAuthLibraryError(),
      operation: path.join("."),
    });
  }
  const tenon = toPublicError(exception, context.requestId);
  return new ORPCError(tenon.code, { message: tenon.message, data: { tenon }, cause: exception });
}

// This runs before the SDK reconciles declared errors, retaining each original service exception.
export const mapRpcErrors: NonNullable<
  RPCHandlerOptions<RequestContext>["clientInterceptors"]
>[number] = async (options) => {
  try {
    return await options.next();
  } catch (error) {
    throw createRpcError(error, options.context, options.path);
  }
};

// Decode failures happen outside procedure clients; wrap only decoding so later faults remain internal.
export const mapRpcHandlerErrors: NonNullable<
  RPCHandlerOptions<RequestContext>["interceptors"]
>[number] = async (options) => {
  try {
    return await options.next({
      ...options,
      decodeInput: async () => {
        try {
          return await options.decodeInput();
        } catch (error) {
          throw new TenonValidationException(TENON_ERRORS.BAD_REQUEST, { cause: error });
        }
      },
    });
  } catch (error) {
    // Reconciled errors already belong to the procedure boundary and must not be logged twice.
    if (error instanceof ORPCError && error.defined) {
      throw error;
    }
    throw createRpcError(error, options.context, options.path);
  }
};
