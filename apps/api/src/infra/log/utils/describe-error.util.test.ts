import { DatabaseError } from "pg";
import { expect, it } from "vitest";

import { describeError } from "./describe-error.util.ts";

it("bounds cyclic causes and excludes arbitrary error metadata", () => {
  const secret = "private-sentinel@example.test";
  const error = new DatabaseError(secret, 0, "error");
  error.code = secret;
  error.constraint = secret;
  error.cause = error;
  expect(describeError(error)).toStrictEqual({
    errorName: "DatabaseError",
    causeName: "DatabaseError",
  });
  expect(describeError(secret)).toStrictEqual({ errorName: "UnknownError" });
  expect(
    describeError(Object.assign(new Error(secret), { name: secret, code: "ECONNRESET" })),
  ).toStrictEqual({
    errorName: "Error",
    code: "ECONNRESET",
  });
});
