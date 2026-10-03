import { ORPCError } from "@orpc/client";
import { expect, it } from "vitest";

import { getRpcErrorKey } from "./rpc-error.util.ts";

it("maps actionable codes to copy keys and never displays diagnostic messages", () => {
  expect(getRpcErrorKey(new ORPCError("UNAUTHORIZED"))).toBe("errors.unauthorized");
  expect(getRpcErrorKey(new ORPCError("ACCOUNT_DISABLED"))).toBe("errors.accountDisabled");
  expect(getRpcErrorKey(new ORPCError("PASSWORD_SETUP_REQUIRED"))).toBe(
    "errors.passwordSetupRequired",
  );
  expect(getRpcErrorKey(new ORPCError("PASSWORD_REUSED"))).toBe("errors.passwordReused");
  expect(getRpcErrorKey(new ORPCError("UNKNOWN", { message: "private diagnostic" }))).toBe(
    "errors.generic",
  );
  expect(getRpcErrorKey(new Error("private diagnostic"))).toBe("errors.generic");
});
