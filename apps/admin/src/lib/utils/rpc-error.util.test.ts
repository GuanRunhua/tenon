import { ORPCError } from "@orpc/client";
import { expect, it } from "vitest";

import { getRpcErrorKey } from "./rpc-error.util.ts";

it("maps actionable codes to copy keys and never displays diagnostic messages", () => {
  expect(getRpcErrorKey(new ORPCError("UNAUTHORIZED"))).toBe("common:errors.unauthorized");
  expect(getRpcErrorKey(new ORPCError("ACCOUNT_DISABLED"))).toBe("common:errors.accountDisabled");
  expect(getRpcErrorKey(new ORPCError("PASSWORD_SETUP_REQUIRED"))).toBe(
    "common:errors.passwordSetupRequired",
  );
  expect(getRpcErrorKey(new ORPCError("PASSWORD_REUSED"))).toBe("common:errors.passwordReused");
  expect(getRpcErrorKey(new ORPCError("UNKNOWN", { message: "private diagnostic" }))).toBe(
    "common:errors.generic",
  );
  expect(getRpcErrorKey(new Error("private diagnostic"))).toBe("common:errors.generic");
});
