import { isAPIError } from "better-auth/api";
import { tryGetContext } from "hono/context-storage";
import { routePath } from "hono/route";

import type { AuthObservationVariables } from "#/infra/auth/types/auth-observation.types.ts";

function getObservationContext() {
  return tryGetContext<{ Variables: AuthObservationVariables }>();
}

// Some endpoints, such as getSession, give the raw error only to the library logger and then throw a
// causeless 500. Keep it on the request so the boundary writing that request's single record includes
// it; text-only messages describe expected client errors and are ignored.
export function keepAuthLibraryError(level: string, _message: string, ...args: unknown[]) {
  const error = args.find((arg): arg is Error => arg instanceof Error && !isAPIError(arg));
  const context = getObservationContext();
  if (level === "error" && error !== undefined && context) {
    context.set("authLibraryError", error);
  }
}

// Hands the kept library error to exactly one record.
export function takeAuthLibraryError() {
  const context = getObservationContext();
  const error = context?.get("authLibraryError");
  context?.set("authLibraryError", undefined);
  return error;
}

// Rethrow unknown failures synchronously so the owning boundary logs them before the SDK's fallback console.
export function observeAuthError(error: unknown) {
  if (!isAPIError(error)) {
    throw error;
  }
  const context = getObservationContext();
  if (error.statusCode >= 500 && context?.get("isAuthErrorRecorded") === false) {
    context.set("isAuthErrorRecorded", true);
    context.get("log").error("Authentication request failed", {
      error,
      libraryError: takeAuthLibraryError(),
      path: routePath(context),
      phase: "auth.callback",
    });
  }
}
