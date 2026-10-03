import { ORPCError } from "@orpc/client";

import { getRpcErrorKey } from "#/lib/utils/rpc-error.util.ts";

// The development proxy, Caddy and Cloudflare answer these when the API itself is unreachable.
const GATEWAY_STATUSES = new Set([502, 503, 504]);

export function getAuthErrorKey(error: unknown) {
  if (error instanceof ORPCError) {
    return getRpcErrorKey(error);
  }
  // fetch rejects with a TypeError when the request never reaches a server.
  if (error instanceof TypeError) {
    return "auth:errors.cannotConnect";
  }
  if (typeof error !== "object" || error === null) {
    return "common:errors.generic";
  }
  // The Better Auth client resolves failures as { code?, message?, status, statusText }.
  const code = "code" in error ? error.code : undefined;
  const status = "status" in error ? error.status : undefined;
  switch (code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "auth:errors.invalidCredentials";
    case "ACCOUNT_DISABLED":
      return "common:errors.accountDisabled";
    case "INVALID_TOKEN":
      return "auth:errors.resetLinkInvalid";
    case "RESET_PASSWORD_DISABLED":
      return "auth:errors.resetUnavailable";
  }
  if (status === 429) {
    return "auth:errors.tooManyAttempts";
  }
  if (typeof status === "number" && GATEWAY_STATUSES.has(status)) {
    return "auth:errors.cannotConnect";
  }
  return "common:errors.generic";
}
