import { ORPCError } from "@orpc/client";
import { expect, it } from "vitest";

import { getAuthErrorKey } from "./auth-error.util.ts";

it("maps Better Auth failures to copy keys and never displays server messages", () => {
  // The Better Auth client resolves failures as { code?, message?, status, statusText }.
  const cases = [
    [
      { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password", status: 401 },
      "auth:errors.invalidCredentials",
    ],
    [
      { code: "ACCOUNT_DISABLED", message: "Account is disabled", status: 403 },
      "common:errors.accountDisabled",
    ],
    [
      { message: "Too many requests. Please try again later.", status: 429 },
      "auth:errors.tooManyAttempts",
    ],
    [
      { code: "INVALID_TOKEN", message: "Invalid token", status: 400 },
      "auth:errors.resetLinkInvalid",
    ],
    [
      { code: "RESET_PASSWORD_DISABLED", message: "Disabled", status: 400 },
      "auth:errors.resetUnavailable",
    ],
    [{ status: 502, statusText: "Bad Gateway" }, "auth:errors.cannotConnect"],
    [{ status: 503, statusText: "Service Unavailable" }, "auth:errors.cannotConnect"],
    [{ status: 504, statusText: "Gateway Timeout" }, "auth:errors.cannotConnect"],
    [{ code: "UNKNOWN", message: "private diagnostic", status: 500 }, "common:errors.generic"],
  ] as const;
  expect(cases).toHaveLength(9);
  expect(cases.map(([error]) => getAuthErrorKey(error))).toStrictEqual(cases.map(([, key]) => key));
});

it("maps oRPC failures through the shared RPC mapping", () => {
  expect(getAuthErrorKey(new ORPCError("PASSWORD_REUSED"))).toBe("common:errors.passwordReused");
  expect(getAuthErrorKey(new ORPCError("ACCOUNT_DISABLED"))).toBe("common:errors.accountDisabled");
  expect(getAuthErrorKey(new ORPCError("PASSWORD_SETUP_NOT_REQUIRED"))).toBe(
    "common:errors.generic",
  );
});

it("reports a request that never reached the server as a connection failure", () => {
  expect(getAuthErrorKey(new TypeError("Failed to fetch"))).toBe("auth:errors.cannotConnect");
  expect(getAuthErrorKey(new Error("private diagnostic"))).toBe("common:errors.generic");
  expect(getAuthErrorKey(undefined)).toBe("common:errors.generic");
});
