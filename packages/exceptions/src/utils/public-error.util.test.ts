import { expect, it } from "vite-plus/test";

import { TENON_ERRORS } from "#/constants/tenon-errors.constants.ts";
import { publicErrorSchema } from "#/schemas/public-error.schema.ts";
import {
  TenonBusinessException,
  TenonConflictException,
  TenonInternalException,
} from "#/tenon-exception.base.ts";
import { toTenonException } from "#/utils/normalize-exception.util.ts";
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

it("projects the deleted user's ID without exposing internal diagnostics", () => {
  expect(TENON_ERRORS).toHaveProperty("EMAIL_BELONGS_TO_DELETED_USER");
  const userId = "019a17e4-3c4b-7000-8000-000000000001";
  const cause = new Error("users_email_key rejected the credential insert");
  const error = new TenonConflictException(TENON_ERRORS.EMAIL_BELONGS_TO_DELETED_USER, {
    cause,
    data: { userId },
  });

  expect(toPublicError(error, "create-user-request")).toStrictEqual({
    code: "EMAIL_BELONGS_TO_DELETED_USER",
    codeNumber: 21004,
    kind: "conflict",
    message: "This email address belongs to a deleted user.",
    requestId: "create-user-request",
    data: { userId },
  });
  expect(error.cause).toBe(cause);
});

it("validates the deleted-user payload as one UUID with no extra fields", () => {
  const dto = {
    code: "EMAIL_BELONGS_TO_DELETED_USER",
    codeNumber: 21004,
    kind: "conflict",
    message: "This email address belongs to a deleted user.",
    requestId: "create-user-request",
    data: { userId: "019a17e4-3c4b-7000-8000-000000000001" },
  };
  expect(publicErrorSchema.safeParse(dto).success).toBe(true);
  expect(publicErrorSchema.safeParse({ ...dto, data: {} }).success).toBe(false);
  expect(publicErrorSchema.safeParse({ ...dto, data: { userId: "invalid" } }).success).toBe(false);
  expect(
    publicErrorSchema.safeParse({ ...dto, data: { ...dto.data, email: "private@example.com" } })
      .success,
  ).toBe(false);
});

it("rejects user IDs on conflict codes that declare no public data", () => {
  const cause = new Error("users_email_key rejected the insert");
  // @ts-expect-error -- CONFLICT has no public data; runtime projection still rejects untyped callers.
  const error = new TenonConflictException(TENON_ERRORS.CONFLICT, {
    cause,
    data: { userId: "019a17e4-3c4b-7000-8000-000000000001" },
  });
  const normalized = toTenonException(error);

  expect(normalized).toBeInstanceOf(TenonInternalException);
  expect(normalized.cause).toBe(error);
  expect(error.cause).toBe(cause);
  expect(toPublicError(error, "undeclared-conflict-data")).toStrictEqual({
    code: "INTERNAL_SERVER_ERROR",
    codeNumber: 10007,
    kind: "internal",
    message: "Internal server error.",
    requestId: "undeclared-conflict-data",
  });
});
