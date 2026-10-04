import { expect, it } from "vite-plus/test";

import { TENON_ERRORS } from "#/constants/tenon-errors.constants.ts";
import { TenonBusinessException, TenonInternalException } from "#/tenon-exception.base.ts";
import { toPublicError } from "#/utils/public-error.util.ts";

it("projects registered business identity while retaining diagnostics only in the exception", () => {
  const cause = new Error("database credential diagnostic");
  const error = new TenonBusinessException(TENON_ERRORS.PASSWORD_REUSED, { cause });
  expect(error.message).toBe("The new password must differ from the current password.");
  expect(error.cause).toBe(cause);
  expect(toPublicError(error, "request-1")).toStrictEqual({
    code: "PASSWORD_REUSED",
    codeNumber: 20001,
    kind: "business",
    message: "The new password must differ from the current password.",
    requestId: "request-1",
  });
  expect(
    toPublicError(
      new TenonInternalException({ message: "internal row invariant", cause }),
      "request-2",
    ),
  ).toStrictEqual({
    code: "INTERNAL_SERVER_ERROR",
    codeNumber: 10007,
    kind: "internal",
    message: "Internal server error.",
    requestId: "request-2",
  });
});
